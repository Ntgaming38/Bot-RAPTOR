const { ChannelType, MessageFlags, PermissionFlagsBits: P }=require('discord.js');
const game=require('./game');
const {check}=game;
const board=require('./board');
const prizes=require('./prizes');
const {createNotices}=require('./results');
const {createPanels}=require('./panels');
const {store:defaultStore}=require('./store');
const {version}=require('../../package.json');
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
  await msg.delete().catch(()=>msg.edit({components:[],content:'Bảng đã đóng. Dùng /casino để tìm bảng hiện tại.'}));
}
// Đồng hồ nằm trong phần chữ. Ảnh bảng chung chỉ thay đổi khi có lượt chọn
// mới hoặc đổi phiên. Mỗi tin Discord cần giữ đúng tệp đã gửi cho tin đó.
function openImageKey(r,messageId=r.messageId) {
  if(r.phase!=='open') return null;
  const {tai,xiu}=game.tally(r);
  return [messageId,r.id,tai.count,tai.total,xiu.count,xiu.total].join(':');
}
function createService({store=defaultStore,now=Date.now,render=board.payload}={}) {
  let client,confirmed=false;
  const notices=createNotices();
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
  const editing=new Map(), openImages=new Map(), unavailable=new Map(), clocks=new Map();
  function resetClock(gid,s,shown) {
    clearTimeout(clocks.get(gid)?.timer);
    clocks.delete(gid);
    panels.sync(gid,s);
    if(s.round?.phase!=='open') return;
    const clock={round:s.round,history:s.history,version:s.version,shown};
    clocks.set(gid,clock);
    nextSecond(gid,clock,shown);
    return clock;
  }
  function betsChanged(gid,s) {
    // Gộp tất cả lượt chọn đã lưu vào lần sửa tin kế tiếp, giữ nguyên lịch khóa.
    const clock=clocks.get(gid);
    if(!clock || clock.round.id!==s.round.id || clock.round.messageId!==s.round.messageId) {
      wake(gid);
      return;
    }
    if(s.version<clock.version) return;
    clock.round=s.round;
    clock.version=s.version;
    panels.sync(gid,s,true);
  }
  function nextSecond(gid,clock,shown) {
    if(!clock || clocks.get(gid)!==clock) return;
    clearTimeout(clock.timer);
    const {round}=clock, at=now(), left=round.endAt-at;
    if(left<=0) return;
    const seconds=board.secondsLeft(round,at);
    // Căn theo hạn thật. Nếu đã lỡ nhịp, bỏ qua các số cũ.
    const boundary=left-(seconds-1)*1000;
    const catchUp=shown>seconds && (boundary>=500 || seconds===1);
    if(seconds===1 && !catchUp) return;
    clock.timer=setTimeout(()=>{
      if(clocks.get(gid)!==clock || now()>=round.endAt) return;
      // Lên lịch trước khi tìm kênh hoặc gửi yêu cầu. Một nhịp lỗi không thể
      // làm mất cả phần đếm còn lại. Không xếp hàng khi Discord đang bận.
      nextSecond(gid,clock);
      panels.pulse(gid);
      if(editing.has(gid)) return;
      const state={round:clock.round,history:clock.history};
      editBoard(gid,state,clock).catch(warn);
    },catchUp?0:boundary).unref();
  }
  async function tick(gid) {
    // Chỉ báo kết quả sau khi ghi thành công, kể cả khi bảng đang bận hoặc đã bị xóa.
    const s=await store.update(gid,state=>game.advance(state,now()));
    notices.deliver(gid,s);
    remember(gid,s);
    const r=s.round,clock=resetClock(gid,s);
    if(!r) {openImages.delete(gid);unavailable.delete(gid);return;}
    plan(gid,s);
    return editBoard(gid,s,clock);
  }
  async function editBoard(gid,s,clock) {
    const r=s.round;
    const blocked=unavailable.get(gid);
    if(blocked?.id===r.messageId && blocked.until>now()) return;
    unavailable.delete(gid);
    const pending=editing.get(gid);
    if(pending) {
      // Không xếp hàng các khung hình cũ. Đọc lại phiên mới nhất khi Discord sẵn sàng.
      pending.refresh=true;
      return;
    }
    const job={refresh:false};
    editing.set(gid,job);
    let shown;
    try {
      const guild=client?.guilds.cache.get(gid);
      let channel=guild?.channels.cache.get(r.channelId);
      if(!channel && guild?.available!==false && guild?.channels.fetch && (!clock || !clock.fetched)) {
        // Sau khi nối lại, có thể Discord chưa đưa kênh vào cache.
        if(clock) clock.fetched=true;
        channel=await guild.channels.fetch(r.channelId);
      }
      if(!channel || job.refresh || (clock && clocks.get(gid)!==clock)) return;
      const key=openImageKey(r);
      const textOnly=key && openImages.get(gid)===key;
      const payload=textOnly?{allowedMentions:{parse:[]}}:{...await render(s,now(),gid),attachments:[]};
      if(job.refresh || (clock && clocks.get(gid)!==clock)) return;
      if(clock) {
        // Tính lại sau khi dựng GIF, ngay trước khi gửi.
        const at=now();
        shown=board.secondsLeft(r,at);
        if(!shown) return;
        payload.content=board.caption(s,at);
      }
      const edited=await channel.messages.edit(r.messageId,payload);
      if(clock && clocks.get(gid)!==clock) return;
      if(clock) {
        if(!confirmed && clock.shown>shown && edited?.content===payload.content) {
          confirmed=true;
          console.log(`[casino] v${version} · Discord đã xác nhận đồng hồ phiên #${r.id} · ${clock.shown} → ${shown} giây`);
        }
        clock.shown=shown;
      }
      if(key) openImages.set(gid,key);
      else openImages.delete(gid);
    } catch(e) {
      if(![10008,50013,10003,50001].includes(e.code)) throw e;
      // Dừng cập nhật nếu bảng đã bị xóa hoặc bot mất quyền.
      if(clock && clocks.get(gid)!==clock) return;
      console.warn(`[casino] Tạm dừng cập nhật bảng phiên #${r.id} · Discord ${e.code}`);
      unavailable.set(gid,{id:r.messageId,until:e.code===10008?Infinity:now()+60000});
    } finally {
      editing.delete(gid);
      if(job.refresh) wake(gid);
      else if(shown && !unavailable.has(gid)) nextSecond(gid,clock,shown);
    }
  }
  // Gửi trước, chuyển con trỏ bằng một lần ghi rồi mới dọn tin cũ của bot.
  async function replace(guild,s,channel,cfg,reset) {
    client??=guild.client || channel?.client;
    const gid=guild.id, old=s.round;
    const preview={...s,config:cfg,round:reset?null:s.round};
    if(cfg.enabled) {
      check(channel?.guild.id===gid,'Kênh không thuộc server.');
      checkChannel(channel,cfg.placement==='pin');
      if(!preview.round) game.next(preview,channel.id,'',now());
    }
    let message, saved, shown;
    try {
      if(cfg.enabled) {
        const payload=await render(preview,now(),gid);
        if(preview.round.phase==='open') {
          const at=now();
          // Phiên mới bắt đầu sau khi gửi. Chuyển bảng phải giữ nguyên hạn cũ.
          if(!preview.round.messageId) preview.round.endAt=at+cfg.seconds*1000;
          shown=board.secondsLeft(preview.round,at);
          payload.content=board.caption(preview,at);
        }
        message=await channel.send({...payload,flags:MessageFlags.SuppressNotifications});
        if(cfg.placement==='pin') await message.pin();
      }
      saved=await store.update(gid,state=>{
        check(s.seq===state.seq && state.round?.messageId===old?.messageId &&
          state.round?.phase===old?.phase,'Bảng vừa thay đổi, vui lòng thử lại.');
        if(reset) check(!active(state.round),'Đã có người chọn xu. Hãy chờ phiên kết thúc.');
        state.config=cfg;
        if(reset) state.round=null;
        if(cfg.enabled) {
          if(!state.round) game.next(state,channel.id,message.id,now());
          state.round.messageId=message.id;
        }
      });
    } catch(e) {
      if(message) await message.delete().catch(warn);
      throw e;
    }
    unavailable.delete(gid);
    remember(gid,saved);
    if(sticky.has(gid)) sticky.get(gid).last=now();
    clearTimeout(timers.get(gid)?.timer);
    timers.delete(gid);
    // Lưu đúng nội dung ảnh đã gửi. Có thể có lượt chọn mới trong lúc chuyển bảng.
    const clock=resetClock(gid,saved,shown);
    if(clock) {
      const key=openImageKey(preview.round,message.id);
      openImages.set(gid,key);
      if(key!==openImageKey(saved.round)) wake(gid);
    } else openImages.delete(gid);
    plan(gid,saved);
    if(old) await remove(guild.channels.cache.get(old.channelId),old.messageId).catch(warn);
    return saved;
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
      check(admin,'Nhờ quản trị viên mở /casino để đăng bảng tại kênh chơi.');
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
    const msg=await channel.send(prizes.payload(opts));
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
        await channel.messages.edit(id,prizes.payload(d));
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
  function showPanel(i,s,large,refresh) {
    client??=i.guild?.client;
    if(client) resume(i.guildId,s);
    return panels.show(i,s,large,refresh);
  }
  return {start,open,configure,wake,betsChanged,onChat,tick,move,startDraw,resolveDraw,watchResult:notices.watch,showPanel};
}
module.exports={ createService,service:createService(),checkChannel };
