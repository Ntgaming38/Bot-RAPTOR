const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {MessageFlags,PermissionFlagsBits:P}=require('discord.js');
const game=require('../src/casino/game');
const prizes=require('../src/casino/prizes');
const board=require('../src/casino/board');
const {store,createStore}=require('../src/casino/store');
const {service,createService,checkChannel}=require('../src/casino/service');
const ui=require('../src/casino/interactions');
const routes=require('../src/dashboard/casino');
const t0=Date.parse('2026-12-15T00:00:00+07:00'),day=game.periods(t0).day;
function json(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'raptor-xu-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return ()=>createStore(dir,{isMongo:()=>false});
}
function dice(s,...values) {
  game.advance(s,s.round.endAt,()=>values.shift());
  game.advance(s,s.round.revealAt);
}
function discord() {
  const messages=new Map(),sent=[],deleted=[],edited=[];
  const client={user:{id:'888'},guilds:{cache:new Map()}};
  const guild={id:'1',members:{me:{}},channels:{cache:new Map()}};
  const channel={id:'2',client,guild,type:0,guildId:'1',permissionsFor:()=>({has:()=>true}),
    async send(body) {
      const msg={id:String(sent.length+100),author:client.user,body,
        async delete(){deleted.push(this.id);messages.delete(this.id);},
        async pin(){this.pinned=true;}};
      messages.set(msg.id,msg);sent.push(msg);return msg;
    },
    messages:{
      async fetch({message}) {
        if(!messages.has(message))throw Object.assign(new Error('gone'),{code:10008});
        return messages.get(message);
      },
      async edit(id,body){edited.push({id,body});},
    }};
  guild.channels.cache.set(channel.id,channel);client.guilds.cache.set(guild.id,guild);
  return {client,guild,channel,sent,deleted,edited,messages};
}
test('216 equally likely outcomes, fair payouts, no history bias',()=>{
  const counts={tai:0,xiu:0,draw:0};
  for(let i=1;i<=6;i++)for(let j=1;j<=6;j++)for(let k=1;k<=6;k++) counts[game.outcome([i,j,k])]++;
  assert.deepEqual(counts,{tai:105,xiu:105,draw:6});
  const s=game.initial();
  for(let i=0;i<20;i++) {
    const r=game.next(s,'2','3');
    game.choose(s,r,'7','tai',10,t0);
    game.choose(s,r,'8','xiu',10,t0);
    dice(s,3,3,3);
  }
  assert.equal(s.users[7].balance,5000);
  assert.equal(s.users[8].balance,5000);
  const r=game.next(s,'2','3');
  assert.throws(()=>game.choose(s,r,'7','tai',10,t0),/hết lượt/);
  game.choose(s,r,'7','tai',10,t0+86400000);
  dice(s,6,5,4);
  assert.equal(s.history.length,20);
  assert.equal(s.users[7].balance,5010);
});
test('30 minutes is a rolling cooldown across midnight and restart, also shared across clicks',async t=>{
  const open=json(t),db=open(),before=t0-60000;
  const double=await Promise.allSettled([1,2].map(()=>db.update('1',s=>game.claim(s,'2',before))));
  assert.equal(double.filter(x=>x.status==='fulfilled').length,1);
  const restart=open();
  await assert.rejects(restart.update('1',s=>game.claim(s,'2',before+1799999)),/<t:\d+:R>/);
  const s=await restart.update('1',s=>game.claim(s,'2',before+1800000));
  assert.equal(s.users[2].balance,5210);
  assert.equal(s.users[2].streak,2);
  assert.equal(game.claim(s,'2',before+3600000),100);
  assert.equal(game.claim(s,'3',before),100);
  assert.equal((await db.update('9',s=>game.claim(s,'2',before))).users[2].balance,5100);
});
test('daily income curve, streak cap and each quest paid only once',()=>{
  const s=game.initial();
  for(let d=7;d>0;d--) game.claim(s,'1',t0-86400000*d);
  let reward=0;
  for(let i=0;i<48;i++) reward+=game.claim(s,'1',t0+game.cooldown*i);
  assert.equal(reward,1060);
  const list=['chat','voice','daily','chat'].map(id=>({id,done:true}));
  assert.equal(game.collect(s,'1',day,list),250);
  assert.throws(()=>game.collect(s,'1',day,list),/Chưa có/);
  assert.equal(game.claim(s,'1',t0+86400000*3),100);
});
test('full wallet and custom stakes, late clicks, restart during roll, exact one settlement',async t=>{
  const open=json(t),db=open();
  const {round:ref}=await db.update('1',s=>game.next(s,'2','3'));
  const bets=await Promise.allSettled(['tai','xiu'].map(side=>db.update('1',s=>game.choose(s,ref,'7',side,5000,t0))));
  assert.equal(bets.filter(b=>b.status==='fulfilled').length,1);
  const s=await db.update('1',s=>game.choose(s,ref,'8','xiu',3219,t0+123));
  assert.equal(s.users[7].balance,0);
  assert.equal(s.round.endAt,t0+30000);
  for(const n of [0,-1,1.25,5001,Infinity,NaN]) assert.throws(()=>game.choose(s,ref,'9','tai',n,t0));
  assert.throws(()=>game.choose(s,ref,'9','tai',1,s.round.endAt),/khóa/);
  const roll=[5,4,3];
  await db.update('1',s=>game.advance(s,s.round.endAt,()=>roll.shift()));
  const restart=open();
  assert.deepEqual((await restart.read('1')).round.dice,[5,4,3]);
  const result=await restart.update('1',s=>game.advance(s,t0+34001));
  assert.equal(result.users[7].balance,10000);
  assert.equal(result.users[8].balance,1781);
  assert.equal(game.advance(result,t0+99999),false);
  assert.deepEqual(game.ranking(result,'week',game.periods(t0).week),[{id:'7',net:5000},{id:'8',net:-3219}]);
  assert.deepEqual(game.ranking(result,'month','2027-01'),[]);
  game.next(result,'2','3');
  assert.throws(()=>game.choose(result,ref,'7','tai',1,t0+40000),/chuyển/);
});
test('Mongo compare-and-swap retries concurrent writes without crediting twice',async()=>{
  let doc;
  const c={findOne:async()=>structuredClone(doc),async replaceOne(filter,s) {
    if((doc?.version??0)!==filter.version)throw Object.assign(new Error('duplicate'),{code:11000});
    doc=structuredClone(s);
    return {matchedCount:1};
  }};
  const database={isMongo:()=>true,mongoose:{connection:{collection:()=>c}}};
  const calls=await Promise.allSettled(['1','1','2'].map(uid=>createStore('',database).update('1',s=>game.claim(s,uid,t0))));
  assert.equal(calls.filter(x=>x.status==='fulfilled').length,2);
  assert.deepEqual([doc.users[1].balance,doc.users[2].balance],[5100,5100]);
});
test('admin-only grants cannot be self-gifts, bypass a shared budget, or affect rankings',()=>{
  const s=game.initial(),gift={host:'1',id:'21',recipient:'2',amount:2000,reason:'VIP'};
  assert.throws(()=>prizes.admin({guildId:'1',memberPermissions:{has:()=>false}}),/Quản trị viên/);
  prizes.admin({guildId:'1',memberPermissions:{has:p=>p===P.Administrator}});
  assert.throws(()=>prizes.grant(s,{...gift,recipient:'1'},t0),/tự tặng/);
  prizes.grant(s,gift,t0);
  assert.equal(s.users[2].balance,7000);
  assert.throws(()=>prizes.grant(s,gift,t0),/xử lý/);
  assert.deepEqual(game.ranking(s,'week',game.periods(t0).week),[]);
  assert.throws(()=>prizes.create(s,{id:'22',host:'7',count:5,amount:2000,endsAt:t0+1000},t0),/Ngân sách/);
  assert.throws(()=>prizes.grant(s,{...gift,id:'22',amount:2001},t0),/2.000/);
});
test('giveaway: unique entries, close on time, release unused budget and resist replays',async t=>{
  const db=json(t)();
  await db.update('1',s=>prizes.create(s,{id:'123',channelId:'3',amount:500,count:3,host:'1',endsAt:t0+1000},t0));
  const join=(id,now=t0)=>db.update('1',s=>prizes.join(s,'123','3',id,now));
  await assert.rejects(join('1'),/Người tổ chức/);
  await Promise.all([join('2'),join('3')]);
  await assert.rejects(join('2'),/tham gia rồi/);
  await assert.rejects(join('4',t0+1000),/đóng/);
  const ends=await Promise.allSettled([0,1].map(()=>db.update('1',s=>prizes.finish(s,'123',t0+1000))));
  assert.equal(ends.filter(x=>x.status==='fulfilled').length,1);
  const result=await db.read('1');
  assert.equal(result.users[2].balance,5500);
  assert.equal(result.users[3].balance,5500);
  assert.equal(result.budget.spent,1000);
  assert.equal(result.draws[0].winners.length,2);
  assert.equal(prizes.payload(result.draws[0]).components.length,0);
});
test('Discord board keeps balances private, supports all in and custom modal',async t=>{
  const s=game.initial(),ref=game.next(s,'2','3');
  game.wallet(s,'7',day).balance=15861;
  const common=await board.payload(s);
  assert.doesNotMatch(common.content,/15.861/);
  assert.equal(common.components[1].toJSON().components.length,5);
  const options=common.components[0].toJSON().components[0].options;
  assert.deepEqual(options.slice(-2).map(o=>o.value),['custom','all']);
  const personal=await ui.personal(s,'7','1','2',t0);
  assert.match(personal.content,/15\.861 xu/);
  const confirm=ui.confirmation(s,'7',ref,t0,'all');
  assert.match(confirm.content,/Tất tay/);
  assert.equal(s.users[7].balance,15861);
  const id=confirm.components[0].toJSON().components[0].custom_id;
  const i={guildId:'1',channelId:'2',user:{id:'7'},message:{id:'3'},customId:id,
    deferReply:async({flags})=>assert.equal(flags,MessageFlags.Ephemeral),editReply:async body=>body};
  t.mock.method(store,'update',async(gid,fn)=>{fn(s);return s;});
  t.mock.method(service,'wake',()=>{});
  const modal=await ui.handle({...i,customId:'tx:1:amount',values:['custom'],showModal:async m=>m.toJSON()});
  assert.equal(modal.custom_id,'tx:1:input:3:');
  t.mock.method(store,'read',async()=>s);
  const typed=await ui.handle({...i,customId:modal.custom_id,fields:{getTextInputValue:()=>'1011'}});
  assert.match(typed.content,/1\.011/);
  s.users[7].balance++;
  assert.match((await ui.handle(i)).content,/thay đổi/);
  s.users[7].balance--;
  assert.match((await ui.handle(i)).content,/Còn \*\*0 xu/);
  assert.equal(s.users[7].balance,0);
  assert.equal(s.round.bets[7].amount,15861);
});
test('sticky moves only the bot board, keeps bets and deadline, refuses busy reconfiguration',async t=>{
  const db=json(t)(),d=discord();
  const svc=createService({store:db,now:()=>t0,render:async()=>({})});
  await svc.start(d.client);
  await assert.rejects(svc.open(d.guild,d.channel,false),/quản trị/);
  const [r1,r2]=await Promise.all([svc.open(d.guild,d.channel,true),svc.open(d.guild,d.channel,true)]);
  assert.equal(r1.messageId,r2.messageId);
  const state=await db.update('1',s=>game.choose(s,r1,'7','xiu',5000,t0));
  await svc.move(d.guild,'2');
  const moved=await db.read('1');
  assert.equal(moved.round.id,r1.id);
  assert.deepEqual(moved.round.bets,state.round.bets);
  assert.equal(moved.round.endAt,state.round.endAt);
  assert.deepEqual(d.deleted,[r1.messageId]);
  assert.throws(()=>game.verify(moved,r1),/chuyển/);
  await assert.rejects(svc.configure(d.guild,{...moved.config,enabled:false}),/kết thúc/);
});
test('pin permission checked and deleted table recovered without starting another round',async t=>{
  const d=discord(),db=json(t)();
  const svc=createService({store:db,render:async()=>({})});
  assert.throws(()=>checkChannel({...d.channel,permissionsFor:()=>({has:p=>p!==P.PinMessages})},true),/ghim/);
  const saved=await svc.configure(d.guild,{...game.defaults,channelId:'2',placement:'pin'});
  assert.equal(d.sent[0].pinned,true);
  d.messages.clear();
  const fixed=await svc.open(d.guild,d.channel,true);
  assert.equal(fixed.id,saved.round.id);
  assert.notEqual(fixed.messageId,saved.round.messageId);
  await svc.configure(d.guild,{...saved.config,enabled:false});
  assert.equal((await db.read('1')).round,null);
});
test('recover giveaway from disk even if publication or settlement is retried',async t=>{
  const open=json(t),db=open(),d=discord();
  const svc=createService({store:db,now:()=>t0});
  const msg=await svc.startDraw(d.channel,{host:'1',count:1,amount:500,endsAt:t0+10000});
  await db.update('1',s=>prizes.join(s,msg.id,'2','2',t0));
  const restart=createService({store:open(),now:()=>t0+11000});
  await restart.start(d.client);
  await restart.resolveDraw('1',msg.id);
  await restart.resolveDraw('1',msg.id);
  assert.equal((await db.read('1')).users[2].balance,5500);
  assert.equal(d.edited.length,1);
});
test('previews are rendered from samples, and dashboard writes require same origin and explicit action',async()=>{
  for(const phase of ['open','result','waiting']) assert.equal((await routes.preview(phase,30)).toString('ascii',8,12),'WEBP');
  assert.equal(fs.readFileSync(board.gif).toString('ascii',0,3),'GIF');
  const res={status:n=>({json:()=>n})},req=site=>({is:()=>true,get:k=>k==='Sec-Fetch-Site'?site:'casino'});
  assert.equal(routes.protect(req('same-origin'),res,()=>true),true);
  assert.equal(routes.protect(req('cross-site'),res,()=>true),403);
});

test('dashboard reads only settings and budget, checks membership and admin permission on writes',async t=>{
  const d=discord(), db=json(t)();
  t.mock.method(store,'read',db.read);
  t.mock.method(store,'update',db.update);
  await db.update('1',s=>{
    const r=game.next(s,'2','3');
    game.choose(s,r,'7','tai',3200,t0);
    game.advance(s,r.endAt);
  });
  const express=require('express');
  const app=express();
  app.use(express.json());
  const guard=(req,res,next)=>{req.session={user:{id:'6'}};next();};
  routes.mount(app,guard,()=>d.client);
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await require('node:events').once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port+'/dashboard/api/guilds/1/casino';
  d.guild.members.fetch=async()=>({id:'6',permissions:{has:p=>p===P.ManageGuild}});
  const response=await fetch(url);
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.admin,false);
  assert.doesNotMatch(JSON.stringify(data),/balance|dice|bets|users|3200/);
  const opts={method:'POST',headers:{'Content-Type':'application/json','X-Raptor-Action':'casino'},body:'{}'};
  assert.equal((await fetch(url+'/prize',opts)).status,400);
  assert.equal((await fetch(url,{...opts,headers:{}})).status,403);
  assert.equal((await fetch(url,{...opts,body:JSON.stringify({...game.defaults,channelId:'99'})})).status,400);
  assert.equal(d.sent.length,0);
});
test('claim command and wallet button share the same blocking timer and keep replies private',async t=>{
  const db=json(t)();
  t.mock.method(store,'update',db.update);
  t.mock.method(require('../src/utils/quests'),'listFor',async()=>[]);
  const i={guildId:'1',user:{id:'7'},deferReply:async body=>assert.equal(body.flags,MessageFlags.Ephemeral),editReply:async body=>body};
  const first=await require('../src/commands/fun/diemdanh').execute(i);
  assert.match(first.embeds[0].description,/5\.100 xu/);
  const second=await ui.handle({...i,customId:'coin:daily'});
  assert.match(second.content,/điểm danh lại/);
  assert.equal((await db.read('1')).users[7].balance,5100);
});
