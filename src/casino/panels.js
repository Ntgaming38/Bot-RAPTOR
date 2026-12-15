const {MessageFlags}=require('discord.js');
const game=require('./game');
const {coins}=game;
const results=require('./results');
const {row,button,url,selector,display,tableLink,summary}=require('./board');
const watchMs=5*60_000;

// Các nút xác nhận riêng gắn với đúng phiên, tin nhắn gốc và số xu đã hiển thị.
function detail(s,uid,gid,channelId,now,large) {
  const r=s.round, u=game.wallet(s,uid,game.periods(now).day);
  const last=results.latest(u);
  const stake=r.phase!=='result' && r.bets[uid];
  const left=Math.max(0,s.config.plays-u.plays);
  const personalLines=[
    (large?'# ':'## ')+'🪙 Ví của bạn · '+coins(u.balance),
    left+' lượt còn lại · [Bảng chung]('+url(gid,r)+')',
    stake?'Đã chọn **'+game.label[stake.side]+'** · '+coins(stake.amount):'',
    last?'Kết quả '+results.summary(last):'',
    channelId!==r.channelId?'Mở bảng chung để chơi trong kênh <#'+r.channelId+'>.':'',
  ];
  return {stake,left,balance:u.balance,lines:'\n'+personalLines.filter(Boolean).join('\n')};
}
async function personal(s,uid,gid,channelId,now,large=false,view=detail(s,uid,gid,channelId,now,large)) {
  const {stake,left,balance,lines}=view;
  const r=s.round, prefix='tx:'+r.id+':', suffix=':'+r.messageId;
  const body=await display(s,now,balance,large);
  const playing=r.phase==='open' && now<r.endAt;
  body.content+=lines;
  if(channelId===r.channelId) {
    if(playing && !stake && left) body.components.push(selector(prefix,r.messageId));
    const views=[
      button(prefix+(large?'personal':'large')+suffix,large?'Xem ảnh':'Chữ lớn'),
      button(prefix+(large?'large':'personal')+suffix,'Làm mới'),
      button(prefix+'history'+suffix,'Lịch sử'),
    ];
    body.components.push(row(...views));
  } else body.components.push(row(button(prefix+'history'+suffix,'Lịch sử')));
  body.components.push(row(...[tableLink(gid),button('coin:view','Ví & nhiệm vụ'),button('coin:daily','Điểm danh',3)].filter(Boolean)));
  return body;
}

// Bảng riêng dùng chung nhịp với bảng công khai. Mỗi người chỉ theo dõi một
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
  async function paint(p,first) {
    const {state:s,gid,uid,channelId,large}=p;
    const at=now();
    const full=!!first || p.drawn!==s;
    let body,reply,view,finish=false;
    if(!s) {
      body={content:'Bảng đã đóng hoặc chuyển kênh. Dùng /casino để mở lại.',attachments:[],components:[]};
    } else if(full) {
      view=detail(s,uid,gid,channelId,at,large);
      body=await personal(s,uid,gid,channelId,at,large,view);
      body.attachments=[];
      // Tính lại sau khi dựng GIF. Dừng ở kết quả cuối cùng trước hạn,
      // tránh bỏ lại một đồng hồ đang đếm dở.
      body.content=summary(s,now(),large)+view.lines;
      if(s.round.phase==='result' && s.round.nextAt+s.config.seconds*1000+4000>=p.until) {
        body.content+='\n'+(channelId===p.source?'Bấm **Làm mới**':'Dùng /casino')+' để tiếp tục theo dõi.';
        finish=true;
      }
    } else {
      const content=summary(s,at,large)+p.lines;
      if(content===p.content) return;
      body={content,allowedMentions:{parse:[]}};
    }
    if(!active(p) || (!first && p.state!==s)) return;
    if(first) {
      reply=await first.editReply(body);
      // @original chỉ được dùng tiếp sau khi Discord xác nhận tin riêng.
      if(!s || !reply?.id || reply.id===s.round.messageId || !reply.flags?.has(MessageFlags.Ephemeral)
        || !first.webhook?.editMessage) {stop(p);return reply;}
      p.webhook=first.webhook;
      p.id=reply.id;
    } else await p.webhook.editMessage('@original',body);
    if(!s || finish) stop(p);
    if(view) p.lines=view.lines;
    p.drawn=s;
    p.content=body.content;
    return reply;
  }
  function update(p) {
    if(p.busy || !active(p)) return;
    p.busy=paint(p).catch(e=>{
      // Khi tin riêng bị đóng hoặc webhook hết hạn, dừng hẳn.
      if((e.status>=400 && e.status<500 && e.status!==429) || [10008,10015,50027].includes(e.code)) stop(p);
    }).finally(()=>{
      p.busy=null;
      if(p.changed) {p.changed=false;update(p);}
    });
  }
  async function show(i,s,large=false,refresh=false) {
    const gid=i.guildId,uid=i.user.id;
    const old=groups.get(gid)?.get(uid);
    if(old) stop(old);
    if(!groups.has(gid)) groups.set(gid,new Map());
    const p={gid,uid,channelId:i.channelId,large,source:s.round.channelId,state:snapshot(s,uid),until:now()+watchMs};
    groups.get(gid).set(uid,p);
    p.expiry=setTimeout(()=>stop(p),watchMs).unref();
    try {
      p.busy=refresh && old?.busy && old.id===i.message?.id
        ? old.busy.then(()=>paint(p,i)) : paint(p,i);
      return await p.busy;
    } catch(e) {
      stop(p);
      throw e;
    } finally {
      p.busy=null;
      if(p.changed) {p.changed=false;update(p);}
    }
  }
  function sync(gid,s,defer=false) {
    for(const p of groups.get(gid)?.values()||[]) {
      if(!p.state || s.version<=p.state.version) continue;
      p.state=s.config.enabled && s.round?.channelId===p.source?snapshot(s,p.uid):null;
      if(defer) continue;
      if(p.busy) p.changed=true;
      else update(p);
    }
  }
  function pulse(gid) {
    for(const p of groups.get(gid)?.values()||[]) update(p);
  }
  return {show,sync,pulse};
}
module.exports={personal,createPanels};
