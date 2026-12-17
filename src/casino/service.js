const { ChannelType, MessageFlags, PermissionFlagsBits: P, SnowflakeUtil }=require('discord.js');
const game=require('./game');
const {check}=game;
const board=require('./board');
const prizes=require('./prizes');
const {createPanels}=require('./panels');
const {editText}=require('./countdown');
const {store:defaultStore}=require('./store');
const warn=e=>console.warn('[casino]',e.message);
const active=r=>r && (r.phase==='rolling' || (r.phase==='open' && Object.keys(r.bets).length>0));
function checkChannel(channel,pin) {
  check(channel?.type===ChannelType.GuildText,'Chọn kênh văn bản của server.');
  const p=channel.permissionsFor(channel.guild.members.me);
  check(p?.has([P.ViewChannel,P.SendMessages,P.AttachFiles,P.EmbedLinks,P.ReadMessageHistory]),
    'Bot cần quyền xem kênh, đọc lịch sử, gửi tin nhắn, nhúng liên kết và đính kèm tệp.');
  if(pin) check(p.has(P.PinMessages),'Bot thiếu quyền ghim tin nhắn.');
}
async function fetchMessage(channel,id) {
  try { return await channel.messages.fetch({message:id,force:true}); }
  catch(e) { if(e.code===10008) return null; throw e; }
}
async function remove(channel,id) {
  if(!channel) return;
  const msg=await fetchMessage(channel,id);
  if(msg?.author.id!==channel.client.user.id) return;
  await msg.delete().catch(()=>msg.edit({components:[],content:'Bảng đã đóng. Dùng /taixiu để tìm bảng hiện tại.'}));
}
// Mỗi tin chỉ gửi một ảnh khi mở phiên. Tổng Coin thay đổi trong phần chữ.
function openImageKey(r) {
  return [r.channelId,r.messageId,r.id,r.endAt].join(':');
}
// Dùng thời điểm Discord tạo tin, kể cả khi bot vừa khởi động lại.
function createdAt(id) {
  return /^\d{17,20}$/.test(id)?SnowflakeUtil.timestampFrom(id):null;
}
function dueForRenewal({round:r,config:cfg}) {
  const created=createdAt(r.messageId);
  return cfg.enabled && ['sticky','pin'].includes(cfg.placement) && created!==null &&
    r.nextAt+cfg.seconds*1000+4000>=created+3600000;
}
function clockSummary(clock) {
  const r=clock.state.round, created=createdAt(r.messageId);
  const missed=[];
  for(let n=clock.from;n>0;n--) if(!clock.seen.has(n)) missed.push(n);
  const age=created===null?'':' · Tuổi tin '+Math.max(0,Math.floor((r.endAt-created)/60000))+' phút';
  return [
    'Phiên #'+r.id+age,
    'Discord xác nhận **'+(clock.from-missed.length)+'/'+clock.from+'** mốc trước giờ khóa'+
      (missed.length?' · Thiếu '+missed.slice(0,8).join(', ')+(missed.length>8?'…':''):''),
    'Sửa chữ chậm nhất '+clock.maxMs+' ms · Bận '+clock.busy+' · Bỏ nhịp '+clock.limited,
    'HTTP 429 × '+(clock.http429||0)+' · Mã 30046 × '+(clock.oldLimit||0)+' · Lỗi khác '+clock.errors,
  ].join('\n');
}
function createService({store=defaultStore,now=Date.now,render=board.payload}={}) {
  let client;
  const panels=createPanels(now);
  const locks=new Map(), timers=new Map(), moves=new Map(), sticky=new Map(), draws=new Map();
  function serial(gid,fn) {
    const job=(locks.get(gid)||Promise.resolve()).catch(()=>{}).then(fn);
    locks.set(gid,job);
    return job.finally(()=>{ if(locks.get(gid)===job) locks.delete(gid); });
  }
  function remember(gid,s) {
    if(s.round && s.config.enabled && s.config.placement==='sticky') {
      sticky.set(gid,{ channel:s.round.channelId, last:sticky.get(gid)?.last??now() });
    } else {
      sticky.delete(gid);
      clearTimeout(moves.get(gid));
      moves.delete(gid);
    }
  }
  function wake(gid,delay=0) {
    const old=timers.get(gid);
    if(old && old.at<=now()+delay) return;
    clearTimeout(old?.timer);
    const timer=setTimeout(()=>{
      timers.delete(gid);
      tick(gid).catch(e=>{warn(e);wake(gid,10000);});
    },Math.max(0,delay));
    timer.unref();
    timers.set(gid,{timer,at:now()+delay});
  }
  function plan(gid,s) {
    const r=s.round;
    // Khóa, mở bát và trả xu theo giờ máy chủ, độc lập với đồng hồ hiển thị.
    if(r?.phase==='open') wake(gid,r.endAt-now());
    if(r?.phase==='rolling') wake(gid,r.revealAt-now());
    if(r?.phase==='result') wake(gid,(r.nextAt||0)-now());
  }
  function resume(gid,s) {
    if(!s.round || timers.has(gid)) return;
    // Khi nối lại giữa lúc lắc, chỉ hẹn theo mốc đã lưu, không sửa lại tin.
    const r=s.round;
    if(r.phase==='rolling' && Number.isSafeInteger(r.revealAt) && r.revealAt>now()) plan(gid,s);
    else wake(gid);
  }
  const editing=new Map(), clocks=new Map(), unavailable=new Map();
  const reported=new Set(), reports=new Map(), renewAfter=new Map();
  function track(gid,s,postedLeft=0) {
    const r=s.round, old=clocks.get(gid);
    if(!postedLeft && old && r?.phase==='open' && old.key===openImageKey(r)) {
      if(s.version>=old.version) {
        old.state={round:r,history:s.history,config:s.config};
        old.version=s.version;
      }
      return old;
    }
    clearTimeout(old?.timer);
    if(old && r?.phase==='rolling' && old.key===openImageKey(r)) reports.set(gid,clockSummary(old));
    if(!r) {reports.delete(gid);renewAfter.delete(gid);}
    if(old && old.samples && (old.busy || old.errors || old.waited || old.limited || old.missing || !old.reported)) {
      console.info('[casino-clock] Phiên #'+old.state.round.id+' · nhịp '+old.samples+
        ' · Discord xác nhận '+old.sent+' · bận '+old.busy+' · giới hạn '+old.limited+
        ' · chờ ngắn '+(old.waited||0)+' · HTTP 429 '+(old.http429||0)+
        ' · 30046 '+(old.oldLimit||0)+' · lỗi '+old.errors+' · thiếu kênh '+old.missing+' · chậm nhất '+old.maxMs+'ms');
    }
    clocks.delete(gid);
    if(r?.phase!=='open') return;
    // clock.state chỉ giữ round + history + config (đủ để board.caption vẽ
    // lại mà không đọc lại DB mỗi giây). Không có config thì mặc định Coin.
    const clock={key:openImageKey(r),state:{round:r,history:s.history,config:s.config},version:s.version,posted:postedLeft>0,
      from:Math.min(60,postedLeft||board.secondsLeft(r,now())),seen:new Set(postedLeft?[postedLeft]:[]),
      samples:0,busy:0,sent:0,limited:0,errors:0,missing:0,maxMs:0,reported:reported.has(gid)};
    reported.add(gid);
    clocks.set(gid,clock);
    nextSecond(gid,clock);
    return clock;
  }
  function nextSecond(gid,clock,at=now()) {
    if(!clock || clocks.get(gid)!==clock) return;
    clearTimeout(clock.timer);
    const r=clock.state.round,left=board.secondsLeft(r,at);
    if(left<=1) return; // plan() chịu trách nhiệm khóa, kể cả khi Discord đang bận.
    const delay=r.endAt-at-(left-1)*1000;
    clock.timer=setTimeout(()=>{
      const firedAt=now();
      if(clocks.get(gid)!==clock || firedAt>=r.endAt) return;
      // Nhịp hiển thị độc lập với thời gian Discord xử lý từng tin nhắn.
      nextSecond(gid,clock,firedAt);
      if(firedAt<at+delay) return; // Hẹn chạy hơi sớm, số giây chưa đổi.
      panels.pulse(gid);
      clock.samples++;
      if(editing.has(gid)) {
        clock.busy++;
        clock.missed=true;
        return;
      }
      editBoard(gid,clock.state,true).catch(()=>console.warn('[casino] Bỏ một nhịp cập nhật đồng hồ.'));
    },delay).unref();
  }
  function betsChanged(gid,s) {
    // Đưa tổng đã ghi vào bộ nhớ trước khi đánh thức bảng. Nếu trùng nhịp,
    // chỉ một lần sửa mang cả số giây và tổng mới.
    const clock=clocks.get(gid);
    if(s && clock && s.round?.phase==='open' && clock.key===openImageKey(s.round)) {
      if(s.version<clock.version) return;
      track(gid,s);
      panels.sync(gid,s);
    }
    const pending=editing.get(gid);
    if(pending) pending.refresh=true;
    else wake(gid);
  }
  async function tick(gid) {
    // Chốt kết quả sau khi ghi thành công, kể cả khi bảng đang bận hoặc đã bị xóa.
    let settled=false;
    const s=await store.update(gid,state=>{
      const changed=game.advance(state,now());
      // Khi Mongo thử lại, chỉ lần ghi thực sự chốt phiên mới được xử lý.
      settled=changed && state.round.phase==='result';
      return changed;
    });
    remember(gid,s);
    track(gid,s);
    panels.sync(gid,s);
    const r=s.round;
    if(!r) {unavailable.delete(gid);return;}
    plan(gid,s);
    // Chỉ một lần sau khi đã trả xu. Không chuyển tin giữa lúc nhận cược
    // hoặc lắc, không đợi Discord mới lên lịch phiên tiếp theo.
    if(settled && dueForRenewal(s) && !unavailable.has(gid) && (renewAfter.get(gid)||0)<=now()) {
      return serial(gid,()=>renewBoard(gid,r));
    }
    return editBoard(gid,s);
  }
  async function renewBoard(gid,expected) {
    const s=await store.read(gid),r=s.round;
    if(r?.phase!=='result' || r.id!==expected.id || r.messageId!==expected.messageId ||
      now()>=r.nextAt || !dueForRenewal(s)) return;
    const guild=client?.guilds.cache.get(gid),channel=guild?.channels.cache.get(r.channelId);
    if(!channel) return editBoard(gid,s);
    try {
      await replace(guild,s,channel,s.config,false,r.nextAt);
    } catch {
      // Thiếu quyền đăng/ghim hoặc quá hạn. Không lặp liên tục khi có lỗi.
      renewAfter.set(gid,now()+300000);
      console.warn('[casino] Chưa làm mới được bảng chính sau phiên #'+r.id+'.');
      if(now()<r.nextAt) return editBoard(gid,s);
    }
  }
  async function editBoard(gid,s,beat=false) {
    const r=s.round, clock=clocks.get(gid);
    const pending=editing.get(gid);
    if(pending) {
      if(!beat) pending.refresh=true;
      return;
    }
    const job={refresh:false,obsolete:false};
    editing.set(gid,job);
    try {
      if(clock && !beat) panels.pulse(gid);
      const blocked=unavailable.get(gid);
      if(blocked?.id===r.messageId && blocked.until>now()) return;
      unavailable.delete(gid);
      const guild=client?.guilds.cache.get(gid);
      let channel=guild?.channels.cache.get(r.channelId);
      if(!channel && guild?.available!==false && guild?.channels.fetch && !beat) {
        channel=await guild.channels.fetch(r.channelId);
      }
      if(!channel && clock) clock.missing++;
      if(!channel || job.obsolete || clocks.get(gid)!==clock) return;
      const textOnly=beat || clock?.posted;
      const payload=textOnly?{allowedMentions:{parse:[]}}:{...await render(s,now(),gid),attachments:[]};
      if(job.obsolete || clocks.get(gid)!==clock || (!clock && job.refresh)) return;
      if(clock) {
        const at=now(),left=board.secondsLeft(r,at);
        if(!left || clock.last===left) return;
        clock.last=left;
        payload.content=board.caption(clock.state,at);
      }
      const send=()=>channel.messages.edit(r.messageId,payload);
      if(textOnly) {
        const start=now();
        const until=r.endAt-(clock.last-1)*1000;
        if(await editText(clock,now,send,until)) {clock.sent++;clock.seen.add(clock.last);job.success=true;}
        else clock.limited++;
        clock.maxMs=Math.max(clock.maxMs,now()-start);
      }
      else {
        await send();
        if(clock) {clock.posted=true;clock.seen.add(clock.last);}
      }
    } catch(e) {
      if(clock && e.code===30046) {clock.oldLimit=(clock.oldLimit||0)+1;clock.limited++;return;}
      if(![10008,50013,10003,50001].includes(e.code)) {
        // Lỗi sửa chữ chỉ bỏ một nhịp, không hẹn lại cả phiên.
        if(beat || clock?.posted) {clock.errors++;return;}
        throw e;
      }
      if(job.obsolete) return;
      console.warn(`[casino] Tạm dừng cập nhật bảng phiên #${r.id} · Discord ${e.code}`);
      unavailable.set(gid,{id:r.messageId,until:e.code===10008?Infinity:now()+60000});
    } finally {
      editing.delete(gid);
      if(job.refresh) wake(gid);
      if(clock && clocks.get(gid)===clock && clock.missed) {
        const at=now(),left=board.secondsLeft(r,at);
        clock.missed=false;
        // Phản hồi vừa vượt ranh giới giây. Chỉ gửi số hiện tại nếu còn
        // đủ nửa giây để đọc, không phát lại các số đã qua.
        if(job.success && !job.refresh && left && clock.last===left+1 && r.endAt-at-(left-1)*1000>=500) {
          editBoard(gid,clock.state,true).catch(()=>{clock.errors++;});
        }
      }
    }
  }
  // Gửi trước, chuyển con trỏ bằng một lần ghi rồi mới dọn tin cũ của bot.
  async function replace(guild,s,channel,cfg,reset,deadline=Infinity) {
    client??=guild.client || channel?.client;
    const gid=guild.id, old=s.round;
    const preview={...s,config:cfg,round:reset?null:s.round};
    if(cfg.enabled) {
      check(channel?.guild.id===gid,'Kênh không thuộc server.');
      checkChannel(channel,cfg.placement==='pin');
      check(!s.lieng?.config.enabled || channel.id!==s.lieng.config.channelId,'Kênh này đang dùng cho Liêng. Hãy chọn kênh riêng.');
      if(!preview.round) game.next(preview,channel.id,'',now());
    }
    let message, saved, openedAt, postedLeft;
    try {
      if(cfg.enabled) {
        const payload=await render(preview,now(),gid);
        if(preview.round.phase==='open') {
          const at=now();
          // Chốt một mốc sau khi dựng ảnh. Gửi chậm hoặc ghim chậm không được
          // làm giờ khóa đã gửi lệch với giờ khóa lưu trong cơ sở dữ liệu.
          if(!preview.round.messageId) {
            openedAt=at;
            preview.round.endAt=at+cfg.seconds*1000;
          }
          payload.content=board.caption(preview,at);
          postedLeft=board.secondsLeft(preview.round,at);
        }
        check(now()<deadline,'Phiên vừa kết thúc.');
        message=await channel.send({...payload,flags:MessageFlags.SuppressNotifications});
        check(now()<deadline,'Phiên vừa kết thúc.');
        if(cfg.placement==='pin') await message.pin();
      }
      saved=await store.update(gid,state=>{
        check(s.seq===state.seq && state.round?.messageId===old?.messageId &&
          state.round?.phase===old?.phase,'Bảng vừa thay đổi, vui lòng thử lại.');
        check(now()<deadline,'Phiên vừa kết thúc.');
        if(reset) check(!active(state.round),'Đã có người chọn Coin. Hãy chờ phiên kết thúc.');
        check(!cfg.enabled || !state.lieng?.config.enabled || channel.id!==state.lieng.config.channelId,'Kênh này đang dùng cho Liêng. Hãy chọn kênh riêng.');
        state.config=cfg;
        if(reset) state.round=null;
        if(cfg.enabled) {
          if(!state.round) game.next(state,channel.id,message.id,openedAt);
          state.round.messageId=message.id;
        }
      });
    } catch(e) {
      if(message) await message.delete().catch(warn);
      throw e;
    }
    unavailable.delete(gid);
    renewAfter.delete(gid);
    clearTimeout(moves.get(gid));
    moves.delete(gid);
    remember(gid,saved);
    if(sticky.has(gid)) sticky.get(gid).last=now();
    clearTimeout(timers.get(gid)?.timer);
    timers.delete(gid);
    // Bỏ lần sửa tin cũ. Có thể có lượt chọn mới trong lúc chuyển bảng.
    const pending=editing.get(gid);
    if(pending) {
      pending.obsolete=true;
      pending.refresh=false;
    }
    const clock=track(gid,saved,postedLeft);
    panels.sync(gid,saved);
    if(clock && Object.keys(preview.round.bets).length!==Object.keys(saved.round.bets).length) wake(gid);
    plan(gid,saved);
    if(old) await remove(guild.channels.cache.get(old.channelId),old.messageId).catch(warn);
    return saved;
  }
  function configureCheckIn(gid,input) {
    const settings=game.checkInConfig(input);
    return serial(gid,()=>store.update(gid,s=>{Object.assign(s.config,settings);}));
  }
  function configure(guild,input) {
    return serial(guild.id,async()=>{
      const cfg=game.config(input);
      const s=await store.read(guild.id);
      check(!active(s.round),'Hãy đợi phiên đang chơi kết thúc trước khi đổi cài đặt.');
      return replace(guild,s,guild.channels.cache.get(cfg.channelId),cfg,true);
    });
  }
  function open(guild,channel,admin) {
    return serial(guild.id,async()=>{
      const s=await store.read(guild.id);
      check(s.config.enabled,'Tài Xỉu đang tắt.');
      const target=s.config.channelId?guild.channels.cache.get(s.config.channelId):channel;
      if(s.round && target && (await fetchMessage(target,s.round.messageId))) {
        client??=guild.client || target.client;
        // Khôi phục cả bảng đã có nếu server vắng mặt khi bot khởi động.
        resume(guild.id,s);
        return s.round;
      }
      check(admin,'Nhờ quản trị viên mở /taixiu để đăng bảng tại kênh chơi.');
      check(target,'Kênh cũ không còn. Chọn lại kênh trong Dashboard.');
      const saved=await replace(guild,s,target,{...s.config,channelId:target.id},false);
      return saved.round;
    });
  }
  function move(guild,channelId) {
    return serial(guild.id,async()=>{
      const s=await store.read(guild.id),r=s.round;
      if(!r || r.channelId!==channelId || s.config.placement!=='sticky') return;
      if(r.phase==='rolling' || (r.phase==='open' && r.endAt-now()<=5000)) {
        queueMove(guild,channelId,10000);
        return;
      }
      await replace(guild,s,guild.channels.cache.get(channelId),s.config,false);
    });
  }
  function queueMove(guild,id,delay) {
    const gid=guild.id;
    if(moves.has(gid)) return;
    const timer=setTimeout(()=>{
      moves.delete(gid);
      const t=sticky.get(gid);
      if(t?.channel!==id) return;
      const wait=t.last+30000-now();
      if(wait>0) return queueMove(guild,id,wait);
      t.last=now();
      move(guild,id).catch(warn);
    },delay);
    timer.unref();
    moves.set(gid,timer);
  }
  function onChat(message) {
    const t=sticky.get(message.guild.id);
    if(!t || t.channel!==message.channelId || message.author.bot || message.system) return;
    queueMove(message.guild,t.channel,Math.max(3000,t.last+30000-now()));
  }
  function schedule(gid,id,delay) {
    const key=gid+':'+id;
    clearTimeout(draws.get(key));
    const timer=setTimeout(()=>{
      draws.delete(key);
      resolveDraw(gid,id).catch(e=>{warn(e);schedule(gid,id,30000);});
    },Math.max(0,Math.min(delay,2147483647)));
    timer.unref();
    draws.set(key,timer);
  }
  async function startDraw(channel,opts) {
    const gid=channel.guild.id;
    checkChannel(channel,false);
    const preview=await store.read(gid);
    prizes.create(preview,{...opts,id:'preview',channelId:channel.id},now());
    const msg=await channel.send(prizes.payload(opts,preview.config?.currency));
    try {
      await store.update(gid,s=>prizes.create(s,{...opts,id:msg.id,channelId:channel.id},now()));
    } catch(e) { await msg.delete().catch(warn); throw e; }
    schedule(gid,msg.id,opts.endsAt-now());
    return msg;
  }
  function resolveDraw(gid,id,early=false) {
    return serial(gid,async()=>{
      const s=await store.update(gid,state=>{
        const d=prizes.find(state,id);
        if(!d || d.winners || (!early && d.endsAt>now())) return false;
        prizes.finish(state,id,now());
      });
      const d=prizes.find(s,id);
      if(!d) return;
      if(!d.winners) return schedule(gid,id,d.endsAt-now());
      if(!d.pending) return d;
      const channel=client?.guilds.cache.get(gid)?.channels.cache.get(d.channelId);
      try {
        if(!channel) throw Object.assign(new Error('Chưa tìm thấy kênh giveaway.'),{code:10003});
        await channel.messages.edit(id,prizes.payload(d,s.config?.currency));
      } catch(e) {
        if(![10003,10008,50013].includes(e.code)) {
          schedule(gid,id,60000);
          warn(e);
          return d;
        }
      }
      await store.update(gid,state=>{const d=prizes.find(state,id);if(d) d.pending=false;});
      return d;
    });
  }
  async function start(c) {
    client=c;
    try {
      for(const gid of await store.active()) {
        if(!client.guilds.cache.has(gid)) continue;
        const s=await store.read(gid);
        remember(gid,s);
        resume(gid,s);
        for(const d of s.draws||[]) if(!d.winners || d.pending) schedule(gid,d.id,d.winners?0:d.endsAt-now());
      }
    } catch(e) { warn(e);setTimeout(()=>start(c),30000).unref(); }
  }
  function showPanel(i,s,large,refresh,keepImage) {
    client??=i.guild?.client;
    if(client) resume(i.guildId,s);
    return panels.show(i,s,large,refresh,keepImage);
  }
  return {start,open,configure,configureCheckIn,wake,betsChanged,onChat,tick,move,startDraw,resolveDraw,showPanel,
    syncWallets:panels.sync,clockReport:gid=>reports.get(gid)};
}
module.exports={ createService,service:createService(),checkChannel };
