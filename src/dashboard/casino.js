const {PermissionFlagsBits:P,ChannelType}=require('discord.js');
const {store}=require('../casino/store');
const game=require('../casino/game');
const prizes=require('../casino/prizes');
const {service}=require('../casino/service');
const board=require('../casino/board');
const art=require('../casino/art');
const {check,coins}=game;

async function preview(phase,seconds,currency=game.DEFAULT_CURRENCY) {
  check(game.CURRENCIES.includes(currency),'Tiền tệ không hợp lệ.');
  const s=game.initial(),now=Date.now();
  s.config.seconds=seconds;
  s.config.currency=currency;
  s.seq=41;
  s.history=['tai','xiu','xiu','draw','tai','xiu'].map(result=>({result}));
  const r=game.next(s,'1','2',now);
  if(phase!=='waiting') {
    game.choose(s,r,'3','tai',200,now);
    game.choose(s,r,'4','xiu',1000,now);
    game.choose(s,r,'5','tai',500,now);
    if(phase==='result'||phase==='rolling') {
      const dice=[3,5,4];
      game.advance(s,r.endAt,()=>dice.shift(),()=>0); // Giữ kết quả Tài 12 điểm đúng với mẫu.
      if(phase==='result') game.advance(s,r.revealAt);
    }
  }
  return art.render(s,now,phase==='personal'?5000:undefined);
}
function protect(req,res,next) {
  if(!req.is('application/json') || req.get('X-Raptor-Action')!=='casino' ||
    (req.get('Sec-Fetch-Site') && req.get('Sec-Fetch-Site')!=='same-origin')) {
    return res.status(403).json({error:'Yêu cầu không hợp lệ.'});
  }
  return next();
}
function mount(app,guard,getClient) {
  const path='/dashboard/api/guilds/:gid/casino';
  const route=fn=>async(req,res)=>{
    try {
      const guild=getClient()?.guilds.cache.get(req.params.gid);
      check(guild,'Bot chưa sẵn sàng.');
      res.set('Cache-Control','private, no-store');
      await fn(req,res,guild);
    } catch(e) {
      if(e instanceof game.GameError) return res.status(400).json({error:e.message});
      console.warn('[dashboard casino]',e.message);
      res.status(503).json({error:'Không thể hoàn thành. Kiểm tra quyền bot và kết nối.'});
    }
  };
  async function manager(req,guild) {
    const m=await guild.members.fetch({user:req.session.user.id,force:true});
    check(m.id===req.session.user.id && (m.permissions.has(P.ManageGuild) || prizes.canGrant(guild,m.id,m.permissions)),
      'Bạn không có quyền quản lý server.');
    return m;
  }
  const lg=require('../lieng/game');
  const tables=require('../lieng/service');
  app.get(path+'/lieng',guard,route(async(req,res,guild)=>{
    const member=await manager(req,guild),s=await store.read(guild.id),t=s.lieng||lg.fresh();
    const channels=[...guild.channels.cache.values()].filter(ch=>ch.type===ChannelType.GuildText &&
      (!s.config.enabled || ![s.config.channelId,s.round?.channelId].includes(ch.id)) &&
      ch.permissionsFor(member)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory])).map(({id,name})=>({id,name}));
    const visible=channels.some(c=>c.id===t.config.channelId);
    res.json({channels,config:{...t.config,channelId:visible?t.config.channelId:''},currency:s.config.currency,
      bank:t.bank,fundingVersion:t.fundingVersion||0,admin:prizes.canGrant(guild,member.id,member.permissions),
      playing:!!t.hand,link:visible && t.messageId?tables.url(guild.id,t):null});
  }));
  app.post(path+'/lieng',guard,protect,route(async(req,res,guild)=>{
    const member=await manager(req,guild),cfg=lg.config(req.body);
    if(cfg.enabled) check(guild.channels.cache.get(cfg.channelId)?.permissionsFor(member)?.has([P.ViewChannel,P.SendMessages,P.ReadMessageHistory]),
      'Chọn kênh bạn có thể xem và gửi tin.');
    await tables.service.configure(guild,cfg);
    res.json({ok:true});
  }));
  app.post(path+'/lieng/fund',guard,protect,route(async(req,res,guild)=>{
    const member=await manager(req,guild);
    if(!prizes.canGrant(guild,member.id,member.permissions)) return res.status(403).json({error:'Chỉ chủ server hoặc Administrator được nạp quỹ.'});
    const {amount,version}=req.body;
    await store.update(guild.id,s=>lg.fund(s,member.id,amount,version,Date.now()));
    require('../utils/activity').record(guild.id,'lieng',member.id+' nạp quỹ BOT Liêng '+amount).catch(()=>{});
    res.json({ok:true});
  }));
  app.get(path,guard,route(async(req,res,guild)=>{
    const member=await manager(req,guild),s=await store.read(guild.id);
    const channels=[...guild.channels.cache.values()].filter(c=>c.type===ChannelType.GuildText &&
      c.permissionsFor(member)?.has([P.ViewChannel,P.SendMessages])).map(({id,name})=>({id,name}));
    const admin=prizes.canGrant(guild,member.id,member.permissions);
    res.json({config:s.config,channels,admin,hasTableLink:!!board.tableLink(guild.id),
      link:s.round && channels.some(c=>c.id===s.round.channelId)?board.url(guild.id,s.round):null,
      activity:admin?prizes.transactions(s,game.periods(Date.now()).day).slice(-6).reverse():[]});
  }));
  app.get(path+'/preview',guard,route(async(req,res)=>{
    const {phase,seconds}=req.query;
    check(['waiting','open','rolling','result','personal'].includes(phase) && game.durations.includes(Number(seconds)),'Mẫu không hợp lệ.');
    res.type(phase==='result'?'webp':'gif').send(await preview(phase,Number(seconds),req.query.currency));
  }));
  app.post(path,guard,protect,route(async(req,res,guild)=>{
    const member=await manager(req,guild);
    const cfg=game.config(req.body);
    if(cfg.enabled) check(guild.channels.cache.get(cfg.channelId)?.permissionsFor(member)?.has([P.ViewChannel,P.SendMessages]),
      'Chọn kênh bạn có thể gửi tin.');
    const s=await service.configure(guild,cfg);
    res.json({link:s.round?board.url(guild.id,s.round):null});
  }));
  app.post(path+'/checkin',guard,protect,route(async(req,res,guild)=>{
    await manager(req,guild);
    const saved=await service.configureCheckIn(guild.id,req.body);
    res.json(game.checkInConfig(saved.config));
  }));
  app.post(path+'/prize',guard,protect,route(async(req,res,guild)=>{
    const member=await manager(req,guild),host=member.id;
    if(!prizes.canGrant(guild,host,member.permissions))
      return res.status(403).json({error:'Chỉ chủ server hoặc người có quyền Quản trị viên (Administrator) được phát Coin.'});
    const {type,amount,count,duration,channelId,requestId}=req.body;
    const label=(await store.read(guild.id)).config?.currency || 'Coin';
    check(Number.isSafeInteger(amount) && amount>0,'Nhập số '+label+' nguyên dương trong phạm vi lưu trữ.');
    let note;
    if(type==='gift' || type==='self') {
      const recipient=type==='self'?host:req.body.recipient;
      check(typeof recipient==='string' && /^\d{1,20}$/.test(recipient),'Nhập ID Discord của người nhận.');
      const target=recipient===host ? member : await guild.members.fetch(recipient).catch(()=>null);
      check(target && !target.user.bot,'Không tìm thấy thành viên trong server.');
      check(typeof requestId==='string' && /^[a-z0-9-]{8,60}$/.test(requestId),'Mã yêu cầu không hợp lệ.');
      await store.update(guild.id,s=>prizes.grant(s,{id:host+'-'+requestId,host,recipient,amount,reason:'Quà của quản trị viên'},Date.now()));
      note=host+' tặng '+coins(amount,label)+' cho '+recipient;
    } else {
      check(type==='draw' && [5,10,30,60].includes(duration),'Kiểm tra thời lượng giveaway.');
      const ch=guild.channels.cache.get(channelId);
      check(ch?.permissionsFor(member)?.has([P.ViewChannel,P.SendMessages]),'Chọn kênh bạn có thể gửi tin.');
      const msg=await service.startDraw(ch,{host,count,amount,endsAt:Date.now()+duration*60000});
      note=host+' mở '+count+' giải × '+coins(amount,label)+' · '+msg.id;
    }
    require('../utils/activity').record(guild.id,'giveaway',note).catch(()=>{});
    res.json({ok:true});
  }));
}
module.exports={mount,preview,protect};
