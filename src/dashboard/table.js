// Bàn lớn cho thành viên. Dùng cùng phiên Discord, ví và lịch khóa với bảng trong kênh.
const {PermissionFlagsBits:P}=require('discord.js');
const {store}=require('../casino/store');
const {service}=require('../casino/service');
const game=require('../casino/game');
const board=require('../casino/board');
const results=require('../casino/results');
const policy=require('../utils/commandPolicy');
const {protect}=require('./casino');
const transfers=require('../casino/transfers');
const {check,GameError}=game;
const bowl=require('../casino/bowl');
const art=require('../casino/art');
const {background}=require('../casino/scene');

function model(s,uid,now) {
  const r=s.round, u=game.wallet(s,uid,game.periods(now).day);
  const h=results.latest(u);
  const currency=s.config?.currency || game.DEFAULT_CURRENCY;
  // Không trả nguyên bản ghi. Trước khi hiện kết quả, xúc xắc đã được lưu ở máy chủ.
  return {
    now,ref:{id:r.id,channelId:r.channelId,messageId:r.messageId},phase:r.phase,
    seconds:s.config.seconds,checkInMinutes:s.config.checkInMinutes,endAt:r.endAt,revealAt:r.revealAt,nextAt:r.nextAt,totals:game.tally(r),
    currency,
    result:r.phase==='result'?{side:r.result,dice:r.dice}:null,
    history:s.history.slice().reverse().map(({id,result,dice,settledAt,totals})=>({
      id,result,dice,settledAt,totals:totals && {tai:totals.tai,xiu:totals.xiu},
    })),
    statistics:game.statistics(s.history),
    recent:(u.recent||[]).map(entry=>({...entry,title:results.title(entry,currency)})),
    balance:u.balance,left:Math.max(0,s.config.plays-u.plays),
    last:h && {id:h.id,net:h.net,balanceAfter:h.balanceAfter,title:results.title(h,currency),detail:h.amount?results.detail(h,currency):''},
    choice:r.bets[uid]?{side:r.bets[uid].side,amount:r.bets[uid].amount}:null,
  };
}
function mount(app,getClient) {
  const base='/taixiu/:gid';
  const valid=id=>typeof id==='string' && /^\d{1,20}$/.test(id);
  for(const file of ['ink.webp',background]) {
    app.get('/taixiu/art/'+file,(_req,res)=>{
      res.sendFile(file,{root:art.dir,maxAge:'1d'});
    });
  }
  for(const file of ['bowl.gif','rolling.gif']) {
    app.get('/taixiu/art/'+file,(_req,res)=>{
      res.set('Cache-Control','public, max-age=86400').type('gif').send(bowl.forWeb(file==='rolling.gif'));
    });
  }
  app.get(base,(req,res)=>{
    if(!valid(req.params.gid)) return res.sendStatus(404);
    if(!req.session?.user) return res.redirect('/dashboard/login?table='+req.params.gid);
    res.set({'X-Frame-Options':'DENY','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'});
    res.send(require('./tableView').html());
  });
  async function handle(req,res) {
    res.set('Cache-Control','private, no-store');
    const gid=req.params.gid, uid=req.session?.user?.id;
    if(!valid(uid)) return res.status(401).json({error:'Phiên đăng nhập đã hết hạn. Tải lại trang để đăng nhập.'});
    const client=getClient(), guild=client?.guilds.cache.get(gid);
    const fail=()=>res.status(403).json({error:'Bạn cần là thành viên và có quyền xem kênh chơi.'});
    if(!valid(gid)||!guild) return fail();
    const write=req.method==='POST';
    try {
      const member=(!write && guild.members.cache.get(uid)) ||
        await guild.members.fetch({user:uid,force:write}).catch(()=>null);
      if(!member || member.user.bot) return fail();
      const [s,settings]=await Promise.all([store.read(gid),policy.readPolicy(gid)]);
      if(!s.config.enabled || !s.round) return res.status(404).json({error:'Chưa có bàn chơi. Nhờ quản trị viên mở /taixiu trong kênh Discord.'});
      const ch=guild.channels.cache.get(s.round.channelId);
      if(!ch?.permissionsFor(member)?.has([P.ViewChannel,P.ReadMessageHistory])) return fail();
      if(!settings) return res.status(503).json({error:'Chưa đọc được cài đặt. Đang kết nối lại…'});
      const denied=policy.reason(settings,{data:{name:'taixiu'},group:'fun'});
      if(denied) return res.status(403).json({error:denied});
      if(req.path.endsWith('/events')) {
        // Không gửi số dư trên SSE. Trang tải trạng thái qua đường có xét lại quyền.
        res.set({'Content-Type':'text/event-stream','X-Accel-Buffering':'no','Cache-Control':'no-cache, no-transform'});
        res.write('retry: 2000\ndata: ready\n\n');
        let dirty;
        const off=store.subscribe(gid,()=>{
          if(dirty) return;
          dirty=setTimeout(()=>{dirty=null;res.write('data: update\n\n');},100);
        });
        const heartbeat=setInterval(()=>res.write(': keepalive\n\n'),15000);
        const reconnect=setTimeout(()=>res.end(),300000);
        res.on('close',()=>{off();clearInterval(heartbeat);clearTimeout(reconnect);clearTimeout(dirty);});
        return;
      }
      const transferDenied = policy.reason(settings, {data:{name:'chuyencoin'},group:'fun'});
      let state=s;
      if(write) {
        const {action,ref,amount,side,full}=req.body||{};
        if (['previewTransfer','confirmTransfer','cancelTransfer'].includes(action)) {
          if (transferDenied) return res.status(403).json({error:transferDenied});
          const tx = action==='previewTransfer'
            ? await transfers.preview(guild,uid,req.body.recipient,amount)
            : await transfers.resolve(guild,uid,req.body.id,action==='confirmTransfer');
          return res.json(tx);
        }
        check(ref && action==='choose','Thao tác không hợp lệ.');
        // Kiểm tra đúng kênh đã xét quyền, sau đó kiểm tra lại trên bản ghi khi ghi ví.
        game.verify(s,ref);
        state=await store.update(gid,current=>{
          game.confirmChoice(current,ref,uid,side,amount,full,Date.now());
        });
        service.betsChanged(gid,state);
      }
      res.json({...model(state,uid,Date.now()),canTransfer:!transferDenied,guild:guild.name,channel:ch.name,link:board.url(gid,state.round)});
    } catch(e) {
      if(e instanceof GameError) return res.status(409).json({error:e.message});
      console.warn('[taixiu]',e.message);
      res.status(503).json({error:'Không đọc được bàn chơi. Đang kết nối lại…'});
    }
  }
  app.get(base+'/state',handle);
  app.get(base+'/events',handle);
  app.post(base+'/action',protect,handle);
}
module.exports={model,mount};
