const {MessageFlags}=require('discord.js');
const game=require('./game');
const {coins}=game;
const results=require('./results');
const {row,button,dailyButton,transferButton,url,selector,display,tableLink,summary,secondsLeft}=require('./board');
const {editText}=require('./countdown');
const watchMs=5*60_000;

// Các nút xác nhận riêng gắn với đúng phiên, tin nhắn gốc và số Coin đã hiển thị.
function details(s,uid,gid,channelId,now,large) {
  const r=s.round, u=game.wallet(s,uid,game.periods(now).day);
  const currency=s.config.currency || game.DEFAULT_CURRENCY;
  const last=results.latest(u);
  const stake=r.phase!=='result' && r.bets[uid];
  const left=Math.max(0,s.config.plays-u.plays);
  const personalLines=[
    (large?'# ':'## ')+'🪙 Ví của bạn · '+coins(u.balance,currency),
    left+' lượt còn lại · [Bảng chung]('+url(gid,r)+')',
    stake?'Đã chọn **'+game.label[stake.side]+'** · '+coins(stake.amount,currency):'',
    last?'Kết quả '+results.summary(last,currency):'',
    channelId!==r.channelId?'Mở bảng chung để chơi trong kênh <#'+r.channelId+'>.':'',
  ];
  return {stake,left,balance:u.balance,lines:'\n'+personalLines.filter(Boolean).join('\n')};
}
async function personal(s,uid,gid,channelId,now,large=false,keepImage=false) {
  const r=s.round, prefix='tx:'+r.id+':', suffix=':'+r.messageId;
  const {stake,left,balance,lines}=details(s,uid,gid,channelId,now,large);
  const body=keepImage?{content:summary(s,now,large),components:[],allowedMentions:{parse:[]}}
    :await display(s,now,balance,large);
  const playing=r.phase==='open' && now<r.endAt;
  body.content+=lines;
  if(channelId===r.channelId) {
    if(playing && !stake && left) body.components.push(selector(prefix,r.messageId,'',s.config.currency || game.DEFAULT_CURRENCY));
    const views=[
      button(prefix+(large?'personal':'large')+suffix,large?'Xem ảnh':'Chữ lớn'),
      button(prefix+(large?'large':'personal')+suffix,'Làm mới'),
      button(prefix+'history'+suffix,'Lịch sử'),transferButton(s.config?.currency),
    ];
    body.components.push(row(...views));
  } else body.components.push(row(button(prefix+'history'+suffix,'Lịch sử'),transferButton(s.config?.currency)));
  body.components.push(row(...[tableLink(gid),button('coin:view','Ví & nhiệm vụ'),dailyButton()].filter(Boolean)));
  return body;
}

// Bảng riêng dùng chung nhịp với bảng công khai. Mỗi người theo dõi một
// phản hồi trong mỗi server. Không lưu webhook vào dữ liệu phiên hoặc nhật ký.
function createPanels(now) {
  const groups=new Map();
  const active=p=>groups.get(p.gid)?.get(p.uid)===p;
  function stop(p) {
    if(!active(p)) return;
    clearTimeout(p.expiry);
    const group=groups.get(p.gid);
    group.delete(p.uid);
    if(!group.size) groups.delete(p.gid);
  }
  function snapshot(s,uid) {
    const user=s.users[uid];
    return {version:s.version,config:s.config,round:s.round,history:s.history,
      users:user?{[uid]:{...user}}:{}};
  }
  async function paint(p,first,keepImage=false) {
    const {gid,uid,channelId,large}=p;
    let s=p.state;
    const at=now();
    let body,reply,finish=false;
    if(!s) {
      body={content:'Bảng đã đóng hoặc chuyển kênh. Dùng /taixiu để mở lại.',attachments:[],components:[]};
    } else {
      body=await personal(s,uid,gid,channelId,at,large,keepImage);
      if(!keepImage) body.attachments=[];
      if(s.round.phase==='open') {
        // Có thể có lượt đặt trong lúc vẽ ảnh đầu phiên. Cùng phiên thì
        // giữ ảnh và lấy lại tổng mới, khác pha thì sync sẽ thay cả bảng.
        if(!p.changed && p.state) s=p.state;
        const sentAt=now();
        p.last=secondsLeft(s.round,sentAt);
        p.lines=details(s,uid,gid,channelId,sentAt,large).lines;
        body.content=summary(s,sentAt,large)+p.lines;
      }
      // Dừng ở kết quả cuối cùng trước hạn theo dõi.
      if(s.round.phase==='result' && s.round.nextAt+s.config.seconds*1000+4000>=p.until) {
        body.content+='\n'+(channelId===p.source?'Bấm **Làm mới**':'Dùng /taixiu')+' để tiếp tục theo dõi.';
        finish=true;
      }
    }
    if(!active(p) || (!first && p.changed)) return;
    if(first) {
      reply=await first.editReply(body);
      // @original chỉ được dùng tiếp sau khi Discord xác nhận tin riêng.
      if(!s || !reply?.id || reply.id===s.round.messageId || !reply.flags?.has(MessageFlags.Ephemeral)
        || !first.webhook?.editMessage) {stop(p);return reply;}
      p.webhook=first.webhook;
      p.id=reply.id;
    } else await p.webhook.editMessage('@original',body);
    if(!s || finish) stop(p);
    return reply;
  }
  async function text(p) {
    const {state:s,gid,uid,channelId,large}=p;
    const at=now(),left=secondsLeft(s.round,at);
    if(!left || p.last===left) return;
    p.last=left;
    if(!p.lines) p.lines=details(s,uid,gid,channelId,at,large).lines;
    const content=summary(s,at,large)+p.lines;
    const until=s.round.endAt-(left-1)*1000;
    await editText(p,now,()=>p.webhook.editMessage('@original',{content,allowedMentions:{parse:[]}}),until);
  }
  function update(p,onlyText=false) {
    if(p.busy || !active(p)) return;
    p.busy=(onlyText?text(p):paint(p)).catch(e=>{
      // Khi tin riêng bị đóng hoặc webhook hết hạn, dừng hẳn.
      if((e.status>=400 && e.status<500 && e.status!==429) || [10008,10015,50027].includes(e.code)) stop(p);
    }).finally(()=>{
      p.busy=null;
      if(p.changed) {p.changed=false;update(p);}
    });
  }
  async function show(i,s,large=false,refresh=false,keepImage=false) {
    const gid=i.guildId,uid=i.user.id;
    const old=groups.get(gid)?.get(uid);
    const sameMessage=refresh && old?.id && old.id===i.message?.id;
    if(sameMessage && old.large===large && old.state?.round.phase==='open'
      && s.round.phase==='open' && old.state.round.id===s.round.id) keepImage=true;
    if(old) stop(old);
    if(!groups.has(gid)) groups.set(gid,new Map());
    const p={gid,uid,channelId:i.channelId,large,source:s.round.channelId,state:snapshot(s,uid),until:now()+watchMs};
    groups.get(gid).set(uid,p);
    p.expiry=setTimeout(()=>stop(p),watchMs).unref();
    try {
      p.busy=sameMessage && old.busy
        ? old.busy.then(()=>paint(p,i,keepImage)) : paint(p,i,keepImage);
      return await p.busy;
    } catch(e) {
      stop(p);
      throw e;
    } finally {
      p.busy=null;
      if(p.changed) {p.changed=false;update(p);}
    }
  }
  function sync(gid,s) {
    for(const p of groups.get(gid)?.values()||[]) {
      if(!p.state || s.version<=p.state.version) continue;
      const before=p.state.round;
      p.state=s.config.enabled && s.round?.channelId===p.source?snapshot(s,p.uid):null;
      p.lines=null;
      if(p.state && before.phase==='open' && s.round.phase==='open' &&
         before.id===s.round.id && before.messageId===s.round.messageId) continue;
      if(p.busy) p.changed=true;
      else update(p);
    }
  }
  function pulse(gid) {
    for(const p of groups.get(gid)?.values()||[]) {
      if(p.webhook && p.state?.round.phase==='open') update(p,true);
    }
  }
  return {show,sync,pulse};
}
module.exports={personal,createPanels};
