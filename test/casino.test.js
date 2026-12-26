const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFile}=require('node:child_process');
const {MessageFlags,PermissionFlagsBits:P,SnowflakeUtil}=require('discord.js');
const game=require('../src/casino/game');
const currency=require('../src/utils/currency');
const quests=require('../src/utils/quests');
const prizes=require('../src/casino/prizes');
const board=require('../src/casino/board');
const bowl=require('../src/casino/bowl');
const {store,createStore}=require('../src/casino/store');
const {service,createService,checkChannel}=require('../src/casino/service');
const ui=require('../src/casino/interactions');
const routes=require('../src/dashboard/casino');
const t0=Date.parse('2026-12-15T00:00:00+07:00'),day=game.periods(t0).day;
function expectCountdown(content,left) {
  assert.equal(content.split('\n')[1],'## ⏱️ Còn '+left+' giây');
  assert.doesNotMatch(content,/<t:\d+:[RT]>|Khóa lúc|Khi cập nhật còn|🔴/);
}
function json(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'raptor-xu-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return ()=>createStore(dir,{isMongo:()=>false});
}
// Đóng cả hai đầu sau từng yêu cầu để bộ đếm giờ của HTTP không chạy sang bài mô phỏng thời gian.
async function localHttp(t,app,request=global.fetch) {
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>new Promise(resolve=>{
    server.close(resolve);
    server.closeAllConnections();
  }));
  await require('node:events').once(server,'listening');
  return {
    base:'http://127.0.0.1:'+server.address().port,
    fetch:(url,opts={})=>request(url,{...opts,headers:{...opts.headers,Connection:'close'}}),
  };
}
function dice(s,...values) {
  game.advance(s,s.round.endAt,()=>values.shift(),()=>0);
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
test('normal rolls have 105 outcomes per side and all six triples refund both sides',()=>{
  const counts={tai:0,xiu:0,draw:0};
  for(let i=1;i<=6;i++)for(let j=1;j<=6;j++)for(let k=1;k<=6;k++) counts[game.outcome([i,j,k])]++;
  assert.deepEqual(counts,{tai:105,xiu:105,draw:6});
  const s=game.initial();
  for(let i=0;i<20;i++) {
    const r=game.next(s,'2','3',t0);
    game.choose(s,r,'7','tai',10,t0);
    game.choose(s,r,'8','xiu',10,t0);
    dice(s,3,3,3);
  }
  assert.equal(s.users[7].balance,5000);
  assert.equal(s.users[8].balance,5000);
  const r=game.next(s,'2','3',t0+86400000-1);
  assert.throws(()=>game.choose(s,r,'7','tai',10,t0),/hết lượt/);
  game.choose(s,r,'7','tai',10,t0+86400000);
  dice(s,6,5,4);
  assert.equal(s.history.length,21);
  assert.equal(s.users[7].balance,5010);
});
test('completed streak probabilities are exactly 50%, 30%, 15%, 4%, 1% for either side',()=>{
  for (const side of ['tai','xiu']) {
    let remaining=100;
    const lengths=[];
    for (let n=1;n<=5;n++) {
      const s=game.initial();
      s.history=Array.from({length:n},()=>({result:side}));
      const r=game.next(s,'2','3',t0);
      let repeats=0;
      // Duyệt toàn bộ miền chọn trọng số khi ba mặt không giống nhau.
      for(let pick=0;pick<3500;pick++) {
        s.round={...r};
        const raw=[1,2,3];
        game.advance(s,r.endAt,()=>raw.shift(),max=>{assert.equal(max,3500);return pick;});
        if(game.outcome(s.round.dice)===side) repeats++;
      }
      const next=remaining*repeats*210/(3500*216);
      lengths.push(remaining-next);
      remaining=next;
    }
    assert.deepEqual(lengths,[50,30,15,4,1]);
    assert.equal(remaining,0);
  }
});
test('all 216 inputs keep triples and distribute non-triples evenly on the selected side',()=>{
  for(const side of ['tai','xiu']) {
    const other=side==='tai'?'xiu':'tai';
    for(const [streak,pick,expected] of [[4,0,side],[4,3499,other],[5,0,other],[7,0,other]]) {
      const s=game.initial();
      s.history=[...Array(streak).fill(side),other].map(result=>({result}));
      const r=game.next(s,'2','3',t0);
      const sets=new Map();
      let draws=0;
      for(let i=1;i<=6;i++) for(let j=1;j<=6;j++) for(let k=1;k<=6;k++) {
        s.round={...r};
        const raw=[i,j,k];
        let calls=0;
        game.advance(s,r.endAt,()=>raw[calls++],()=>pick);
        assert.equal(calls,3);
        const rolled=s.round.dice;
        assert.ok(rolled.every(n=>Number.isInteger(n) && n>=1 && n<=6));
        if(i===j && j===k) {
          assert.deepEqual(rolled,raw);
          draws++;
        } else {
          assert.equal(game.outcome(rolled),expected);
          const key=rolled.join('');
          sets.set(key,(sets.get(key)||0)+1);
        }
      }
      assert.equal(draws,6);
      assert.equal(sets.size,105);
      for(const n of sets.values()) assert.equal(n,2);
    }
  }
});
test('a triple or an opposite result breaks the streak even when older rolls match',()=>{
  for(const stop of ['draw','tai']) {
    const s=game.initial();
    s.history=['xiu','xiu','xiu','xiu',stop,...Array(5).fill('xiu')].map(result=>({result}));
    game.next(s,'2','3',t0);
    dice(s,3,2,5);
    assert.equal(s.round.result,'xiu');
    game.next(s,'2','3',s.round.nextAt);
    dice(s,2,2,2);
    assert.equal(s.round.result,'draw');
    game.next(s,'2','3',s.round.nextAt);
    dice(s,1,2,3);
    assert.equal(s.round.result,'xiu');
  }
});
test('the sixth round keeps both choices, timing and payouts across restarts without extra messages',async t=>{
  const open=json(t);
  const ready=await open().update('1',s=>{
    for(let i=0;i<5;i++) {
      game.next(s,'2','3',t0+i*69000);
      dice(s,3,2,5);
    }
    game.advance(s,s.round.nextAt);
  });
  const r=ready.round;
  const start=t0+5*69000;
  assert.equal(r.id,6);
  assert.equal(r.endAt,start+59000);
  const fresh=game.initial();
  fresh.seq=5;
  game.next(fresh,'2','3',start);
  assert.equal(board.caption(ready,start),board.caption(fresh,start));
  const web=require('../src/dashboard/table');
  const rolling=await open().update('1',s=>{
    game.confirmChoice(s,r,'7','tai',5000,true,start);
    game.choose(s,r,'8','xiu',200,start+58999);
    const raw=[3,2,5];
    game.advance(s,r.endAt,()=>raw.shift());
  });
  assert.equal(web.model(rolling,'7',r.endAt).result,null);
  assert.deepEqual(rolling.round.dice,[4,5,2]);
  const result=await open().update('1',s=>game.advance(s,r.endAt+4000,()=>assert.fail('re-rolled')));
  assert.equal(result.history.length,6);
  assert.equal(result.history[0].result,'tai');
  assert.deepEqual(result.history[0].dice,rolling.round.dice);
  assert.equal(result.users[7].balance,10000);
  assert.equal(result.users[8].balance,4800);
  assert.deepEqual(web.model(result,'7',r.endAt+4000).result,{side:'tai',dice:[4,5,2]});
  assert.match(board.caption(result,r.endAt+4000),/4 \+ 5 \+ 2 = 11 · Tài thắng/);
  assert.equal(game.advance(result,r.endAt+4001),false);
  assert.equal(result.users[7].balance,10000);
});
test('15 minutes is a rolling cooldown across midnight and restart, also shared across clicks',async t=>{
  const open=json(t),db=open(),before=t0-60000;
  const double=await Promise.allSettled([1,2].map(()=>db.update('1',s=>game.claim(s,'2',before))));
  assert.equal(double.filter(x=>x.status==='fulfilled').length,1);
  const restart=open();
  await assert.rejects(restart.update('1',s=>game.claim(s,'2',before+899999)),/<t:\d+:R>/);
  const s=await restart.update('1',s=>game.claim(s,'2',before+900000));
  assert.equal(s.users[2].balance,5200);
  assert.equal(s.users[2].streak,2);
  assert.equal(game.claim(s,'2',before+1800000),100);
  assert.equal(game.claim(s,'3',before),100);
  assert.equal((await db.update('9',s=>game.claim(s,'2',before))).users[2].balance,5100);
});
test('old check-ins keep their timestamps across restart and follow the configured interval',async t=>{
  const open=json(t);
  await open().update('1',s=>{
    s.config.base=150;
    delete s.config.checkInMinutes;
    delete s.config.checkInMode;
    game.claim(s,'7',t0);
  });
  const db=open(),s=await db.read('1');
  assert.equal(s.config.checkInMinutes,15);
  assert.equal(s.config.checkInMode,'fixed');
  assert.equal(s.users[7].balance,5150);
  assert.throws(()=>game.claim(s,'7',t0+899999),/điểm danh lại/);
  assert.equal(game.claim(s,'7',t0+900000),150);
  const svc=createService({store:db});
  const custom={base:377,checkInMinutes:7,checkInMode:'fixed'};
  await svc.configureCheckIn('1',custom);
  assert.equal((await db.read('2')).config.checkInMinutes,15);
  const saved=await open().read('1');
  assert.deepEqual(game.checkInConfig(saved.config),custom);
  assert.throws(()=>game.claim(saved,'7',t0+419999),/điểm danh lại/);
  for(let j=1;j<=10;j++) assert.equal(game.claim(saved,'7',t0+j*420000),377);
  assert.equal(game.claim(saved,'7',t0+86400000),377);
  assert.equal(saved.users[7].balance,5150+11*377);
  const text=ui.walletView(saved,'7',[],t0+86400000).embeds[0].description;
  assert.match(text,/mỗi 7 phút/);
  assert.match(text,/cố định 377 Coin/);
  assert.doesNotMatch(text,/thưởng thêm|Lượt 1–4/);
});
test('custom check-in amounts stay integral and reject invalid settings or unsafe payouts',()=>{
  const s=game.initial();
  s.config=game.config({...s.config,base:377,checkInMinutes:1,checkInMode:'tiered'});
  const daily=Array.from({length:9},(_,j)=>game.claim(s,'7',t0+60000*j));
  assert.deepEqual(daily,[377,377,377,377,188,188,188,188,37]);
  assert.equal(game.checkInValue(1,9),1);
  for(const key of ['base','checkInMinutes']) {
    for(const bad of [0,-1,'25',1.5,null,NaN,Infinity,Number.MAX_SAFE_INTEGER]) {
      assert.throws(()=>game.config({...s.config,[key]:bad}),game.GameError);
    }
  }
  assert.throws(()=>game.config({...s.config,checkInMode:'unknown'}),game.GameError);
  const r=game.next(s,'2','3',t0);
  const u=game.wallet(s,'8',day);
  u.balance=Number.MAX_SAFE_INTEGER-100;
  game.choose(s,r,'8','tai',100,t0);
  s.config.base=1;
  assert.throws(()=>game.claim(s,'8',t0),/độ chính xác/);
  assert.equal(u.lastClaim,undefined);
  assert.equal(u.claims,0);
});
test('daily income curve, streak cap and each quest paid only once',()=>{
  const s=game.initial();
  s.config.checkInMode='tiered'; // đường cong giảm dần + thưởng chuỗi (mặc định mới là cố định)
  for(let d=7;d>0;d--) game.claim(s,'1',t0-86400000*d);
  let reward=0;
  for(let i=0;i<96;i++) reward+=game.claim(s,'1',t0+900000*i);
  assert.equal(reward,1540);
  const list=['chat','voice','daily','chat'].map(id=>({id,done:true}));
  assert.equal(game.collect(s,'1',day,list),250);
  assert.throws(()=>game.collect(s,'1',day,list),/Chưa có/);
  assert.equal(game.claim(s,'1',t0+86400000*3),100);
});
test('full wallet and custom stakes, late clicks, restart during roll, exact one settlement',async t=>{
  const open=json(t),db=open();
  const {round:ref}=await db.update('1',s=>game.next(s,'2','3',t0));
  const bets=await Promise.allSettled(['tai','xiu'].map(side=>db.update('1',s=>game.choose(s,ref,'7',side,5000,t0))));
  assert.equal(bets.filter(b=>b.status==='fulfilled').length,1);
  const s=await db.update('1',s=>game.choose(s,ref,'8','xiu',3219,t0+123));
  assert.equal(s.users[7].balance,0);
  assert.equal(s.round.endAt,t0+59000);
  for(const n of [0,-1,1.25,5001,Infinity,NaN]) assert.throws(()=>game.choose(s,ref,'9','tai',n,t0));
  assert.throws(()=>game.choose(s,ref,'9','tai',1,s.round.endAt),/khóa/);
  const roll=[5,4,3];
  await db.update('1',s=>game.advance(s,s.round.endAt,()=>roll.shift()));
  const restart=open();
  assert.deepEqual((await restart.read('1')).round.dice,[5,4,3]);
  const result=await restart.update('1',s=>game.advance(s,t0+63001));
  assert.equal(result.users[7].balance,10000);
  assert.equal(result.users[8].balance,1781);
  assert.equal(game.advance(result,t0+68999),false);
  assert.deepEqual(game.ranking(result,'week',game.periods(t0).week),[{id:'7',net:5000},{id:'8',net:-3219}]);
  assert.deepEqual(game.ranking(result,'month','2027-01'),[]);
  game.next(result,'2','3');
  assert.throws(()=>game.choose(result,ref,'7','tai',1,t0+69000),/chuyển/);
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
test('Coin grants: self gifts, large amounts and old receipts share one daily log without a quota',()=>{
  const s=game.initial(),gift={host:'1',id:'21',recipient:'1',amount:50_000_000,reason:'VIP'};
  s.budget={day,spent:10000,transactions:[{...gift,recipient:'2',id:'old',amount:10000,count:1,at:t0}]};
  assert.throws(()=>prizes.grant(s,{...gift,id:'old'},t0),/xử lý/);
  prizes.grant(s,gift,t0);
  assert.equal(s.users[1].balance,50_005_000);
  assert.throws(()=>prizes.grant(s,gift,t0),/xử lý/);
  prizes.grant(s,{...gift,id:'22',recipient:'2'},t0);
  prizes.grant(s,{...gift,id:'23',recipient:'2'},t0);
  assert.equal(s.users[2].balance,100_005_000);
  assert.deepEqual(game.ranking(s,'week',game.periods(t0).week),[]);
  assert.deepEqual(prizes.transactions(s,day).map(t=>t.id),['old','21','22','23']);
  assert.deepEqual(prizes.transactions(s,game.periods(t0+86400000).day),[]);
  assert.throws(()=>prizes.grant(s,{...gift,id:'old'},t0),/xử lý/);
});

test('an all-in of 50 million and other multi-million bets settle without limiting the amount',()=>{
  const s=game.initial(),r=game.next(s,'2','3',t0);
  game.wallet(s,'7',day).balance=50_000_000;
  game.wallet(s,'8',day).balance=7_200_000;
  assert.throws(()=>game.confirmChoice(s,r,'7','tai',50_000_001,false,t0),/Không đủ/);
  game.confirmChoice(s,r,'7','tai',50_000_000,true,t0);
  game.confirmChoice(s,r,'8','xiu',5_000_000,false,t0);
  assert.equal(game.tally(r).tai.total,50_000_000);
  dice(s,6,5,3);
  assert.equal(s.users[7].balance,100_000_000);
  assert.equal(s.users[8].balance,2_200_000);
});

test('Coin grants reject invalid amounts, reserve room for winnings and never round balances',()=>{
  const s=game.initial(),gift={host:'1',id:'9',recipient:'1',amount:500,reason:'VIP'};
  for(const amount of [0,-1,0.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>prizes.grant(s,{...gift,amount},t0),game.GameError);
  const r=game.next(s,'2','3',t0);
  game.choose(s,r,'1','tai',5000,t0);
  assert.throws(()=>prizes.grant(s,{...gift,amount:Number.MAX_SAFE_INTEGER-9999},t0),/chính xác/);
  assert.deepEqual(prizes.transactions(s,day),[]);
  assert.equal(s.users[1].balance,0);
  prizes.grant(s,{...gift,amount:Number.MAX_SAFE_INTEGER-10000},t0);
  dice(s,6,5,3);
  assert.equal(s.users[1].balance,Number.MAX_SAFE_INTEGER);
});

test('large giveaway pays all eligible winners even if another wallet fills up before the draw',()=>{
  const s=game.initial();
  prizes.create(s,{id:'123',channelId:'3',amount:50_000_000,count:2,host:'1',endsAt:t0+1000},t0);
  for(const uid of ['2','3','4']) prizes.join(s,'123','3',uid,t0);
  game.wallet(s,'2',day).balance=Number.MAX_SAFE_INTEGER;
  prizes.finish(s,'123',t0+1000,()=>0);
  assert.equal(s.users[2].balance,Number.MAX_SAFE_INTEGER);
  for(const uid of ['3','4']) assert.equal(s.users[uid].balance,50_005_000);
  assert.equal(s.draws[0].skipped,1);
  assert.throws(()=>prizes.finish(s,'123',t0+1001),/đã trả thưởng/);
});
test('giveaway: unique entries, close on time, pay actual participants and resist replays',async t=>{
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
  assert.equal(prizes.transactions(result,day).length,1);
  assert.equal(result.draws[0].winners.length,2);
  assert.equal(prizes.payload(result.draws[0]).components.length,0);
});
test('Discord table shows only the side names on the left and right, with the score at reveal only',async t=>{
  const {createCanvas}=require('@napi-rs/canvas');
  const ctx=Object.getPrototypeOf(createCanvas(1,1).getContext('2d'));
  const draw=t.mock.method(ctx,'fillText',ctx.fillText);
  const s=game.initial(),r=game.next(s,'2','3',t0);
  const art=require('../src/casino/art');
  await art.render(s,t0);
  const words=()=>draw.mock.calls.map(call=>call.arguments[0]);
  assert.ok(words().includes('TÀI') && words().includes('XỈU'));
  assert.ok(words().includes('RAPTOR'));
  assert.ok(words().includes('ĐANG MỞ'));
  assert.ok(words().includes('PHIÊN #1'));
  game.choose(s,r,'7','tai',800,t0);
  game.choose(s,r,'8','xiu',950,t0);
  await art.render(s,t0+2000);
  assert.doesNotMatch(words().join(' '),/800 Coin|950 Coin|1 người/);
  const values=[3,5,4];
  game.advance(s,r.endAt,()=>values.shift(),()=>0);
  await art.render(s,r.endAt);
  assert.ok(words().includes('800 Coin') && words().includes('950 Coin'));
  assert.equal(words().filter(w=>w==='1 người').length,2);
  assert.ok(words().includes('ĐANG LẮC'));
  assert.doesNotMatch(words().join(' '),/11\s*[–-]\s*17|4\s*[–-]\s*10|ĐIỂM|THẮNG/);
  game.advance(s,r.revealAt);
  await art.render(s,r.revealAt);
  assert.ok(words().includes('TÀI THẮNG') && words().includes('12 ĐIỂM'));
});
test('Discord board keeps balances private, supports all in and custom modal',async t=>{
  t.mock.method(Date,'now',()=>t0);
  const s=game.initial(),ref=game.next(s,'2','3',t0);
  game.wallet(s,'7',day).balance=15861;
  const common=await board.payload(s);
  assert.doesNotMatch(common.content,/15.861/);
  assert.deepEqual(common.components.slice(1).map(row=>row.toJSON().components.map(b=>b.label)),
    [['Tài','Xỉu','Ví của tôi','Lịch sử','Chuyển Coin'],['Điểm Danh','Thống kê','Top','Luật']]);
  assert.deepEqual(common.components[1].toJSON().components.slice(0,2).map(b=>b.style),[3,4]);
  const options=common.components[0].toJSON().components[0].options;
  assert.deepEqual(options.slice(-2).map(o=>o.value),['custom','all']);
  const personal=await ui.personal(s,'7','1','2',t0);
  assert.match(personal.content,/15\.861 Coin/);
  t.mock.method(store,'update',async(gid,fn)=>{fn(s);return s;});
  t.mock.method(store,'read',async()=>s);
  t.mock.method(service,'betsChanged',()=>{});

  const i={guildId:'1',channelId:'2',user:{id:'7'},message:{id:'3'},customId:'tx:1:amount',
    showModal:async m=>m.toJSON(),isFromMessage:()=>true};
  const all=await ui.handle({...i,values:['all']});
  assert.match(all.components[0].content,/Tất tay/);
  assert.match(all.components[0].content,/Xem kết quả trên bảng chung hoặc trong Ví của tôi/);
  assert.equal(all.components[2].component.value,'15861');
  assert.equal(s.users[7].balance,15861);
  const typed=await ui.handle({...i,values:['custom']});
  assert.equal(typed.components[2].component.value,undefined);
  const tai=await ui.handle({...i,customId:'tx:1:tai'});
  assert.equal(tai.components[1].component.options[0].default,true);
  let acks=0,notices=[];
  const submit={...i,customId:all.custom_id,fields:{getTextInputValue:()=>'15861',getStringSelectValues:()=>['tai']},
    async deferUpdate(){this.deferred=true;acks++;},async followUp(b){notices.push(b);}};
  s.users[7].balance++;
  await ui.handle(submit);
  assert.match(notices[0].content,/thay đổi/);
  assert.equal(notices[0].flags,MessageFlags.Ephemeral);
  s.users[7].balance--;
  await ui.handle(submit);
  assert.equal(acks,2);

  assert.equal(notices.length,1); // Thành công không sinh tin nhắn mới.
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
function checkBowl(gif,delay,fullBoard) {
  assert.equal(gif.toString('ascii',0,6),'GIF89a');
  assert.equal(gif.readUInt16LE(6),fullBoard?1200:640);
  assert.equal(gif.readUInt16LE(8),fullBoard?600:340);
  assert.ok(gif.includes('NETSCAPE2.0'));
  const frames=bowl.frames(gif);
  assert.equal(frames.length,25);
  for(const [i,{control,image}] of frames.entries()) {
    assert.equal(gif.readUInt16LE(control+4),delay);
    if(!i || !fullBoard) continue;
    // Từ khung thứ hai chỉ được đổi vùng dưới tiêu đề, giữa hai cột số Coin.
    const x=gif.readUInt16LE(image+1),y=gif.readUInt16LE(image+3);
    assert.ok(x>=380 && x+gif.readUInt16LE(image+5)<=820);
    assert.ok(y>=166 && y+gif.readUInt16LE(image+7)<=442);
  }
}
test('previews are rendered from samples, and dashboard writes require same origin and explicit action',async()=>{
  for(const phase of ['open','waiting','personal','rolling']) {
    const preview=await routes.preview(phase,59);
    checkBowl(preview,phase==='rolling'?4:8,true);
  }
  assert.equal((await routes.preview('result',59)).toString('ascii',8,12),'WEBP');
  const res={status:n=>({json:()=>n})},req=site=>({is:()=>true,get:k=>k==='Sec-Fetch-Site'?site:'casino'});
  assert.equal(routes.protect(req('same-origin'),res,()=>true),true);
  assert.equal(routes.protect(req('cross-site'),res,()=>true),403);
});

test('dashboard protects settings and gift history, checks membership and admin permission on writes',async t=>{
  const d=discord(), db=json(t)();
  t.mock.method(store,'read',db.read);
  t.mock.method(store,'update',db.update);
  await db.update('1',s=>{
    const r=game.next(s,'2','3',t0);
    game.choose(s,r,'7','tai',3200,t0);
    game.advance(s,r.endAt);
  });
  const express=require('express');
  const app=express();
  app.use(express.json());
  const guard=(req,res,next)=>{req.session={user:{id:'6'}};next();};
  routes.mount(app,guard,()=>d.client);
  const {base,fetch}=await localHttp(t,app);
  const url=base+'/dashboard/api/guilds/1/casino';
  d.guild.members.fetch=async()=>({id:'6',permissions:{has:p=>p===P.ManageGuild}});
  const response=await fetch(url);
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.admin,false);
  assert.equal(data.config.seconds,59);
  assert.equal(data.config.checkInMinutes,15);
  const preview=await fetch(url+'/preview?phase=open&seconds=59');
  assert.equal(preview.status,200);
  assert.equal(preview.headers.get('content-type'),'image/gif');
  assert.ok((await preview.arrayBuffer()).byteLength>0);
  const resultPreview=await fetch(url+'/preview?phase=result&seconds=59');
  assert.equal(resultPreview.headers.get('content-type'),'image/webp');
  assert.ok((await resultPreview.arrayBuffer()).byteLength>0);
  assert.equal((await fetch(url+'/preview?phase=open&seconds=58')).status,400);
  assert.doesNotMatch(JSON.stringify(data),/balance|dice|bets|users|3200/);
  const opts={method:'POST',headers:{'Content-Type':'application/json','X-Raptor-Action':'casino'},body:'{}'};
  const before=await db.read('1');
  const custom={base:1250,checkInMinutes:9,checkInMode:'fixed'};
  const save=cfg=>fetch(url+'/checkin',{...opts,body:JSON.stringify(cfg)});
  assert.equal((await save({...custom,checkInMinutes:0})).status,400);
  assert.equal((await save({...custom,base:-1})).status,400);
  assert.equal((await fetch(url+'/checkin',{...opts,headers:{}})).status,403);
  const saved=await save({...custom,channelId:'99',enabled:false,plays:1});
  assert.equal(saved.status,200);
  assert.deepEqual(await saved.json(),custom);
  const updated=await db.read('1');
  assert.deepEqual(updated.round,before.round);
  assert.deepEqual(updated.users,before.users);
  assert.deepEqual(updated.config,{...before.config,...custom});
  assert.deepEqual((await (await fetch(url)).json()).config,updated.config);
  assert.equal((await fetch(url+'/prize',opts)).status,403);
  assert.equal((await fetch(url,{...opts,headers:{}})).status,403);
  assert.equal((await fetch(url,{...opts,body:JSON.stringify({...game.defaults,channelId:'99'})})).status,400);
  d.guild.members.fetch=async()=>({id:'6',permissions:{has:()=>false}});
  assert.equal((await save({...custom,base:999})).status,400);
  assert.equal((await db.read('1')).config.base,1250);
  assert.equal(d.sent.length,0);
});
// Không đọc hay sửa tiến độ nhiệm vụ của bot khi kiểm thử.
function isolatedQuests(t) {
  const jsonStore=require('../src/utils/jsonStore');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'raptor-quests-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const route=file=>path.basename(file)==='quests.json'?path.join(dir,'quests.json'):file;
  for(const key of ['readJson','writeJsonAtomic']) {
    const original=jsonStore[key];
    t.mock.method(jsonStore,key,(file,...args)=>original(route(file),...args));
  }
  return dir;
}
test('claim command and wallet button share the same blocking timer and keep replies private',async t=>{
  const db=json(t)();
  isolatedQuests(t);
  t.mock.method(store,'update',db.update);
  t.mock.method(require('../src/utils/quests'),'listFor',async()=>[]);
  const i={guildId:'1',user:{id:'7'},deferReply:async body=>assert.equal(body.flags,MessageFlags.Ephemeral),editReply:async body=>body};
  const first=await require('../src/commands/fun/diemdanh').execute(i);
  assert.match(first.embeds[0].description,/5\.130 Coin/);
  assert.match(first.embeds[0].description,/mỗi 15 phút/);
  assert.match(first.embeds[0].description,/\+30 Coin/);
  const second=await ui.handle({...i,customId:'coin:daily'});
  assert.match(second.content,/điểm danh lại/);
  assert.equal((await db.read('1')).users[7].balance,5130);
});

test('public green check-in works in all phases and shares the private 15-minute cooldown with /diemdanh',async t=>{
  // Auto-update runs tests without .env. Pin the HTTPS table fixture here.
  const cfg=require('../src/config');
  const before={keepAlive:cfg.keepAlive,clientId:cfg.clientId,clientSecret:cfg.clientSecret,dashboardUrl:cfg.dashboardUrl};
  t.after(()=>Object.assign(cfg,before));
  Object.assign(cfg,{keepAlive:true,clientId:'1',clientSecret:'fixture',dashboardUrl:'https://test.example/dashboard'});
  const db=json(t)(),command=require('../src/commands/fun/diemdanh');
  let now=t0;
  t.mock.method(Date,'now',()=>now);
  isolatedQuests(t);
  t.mock.method(store,'update',db.update);
  t.mock.method(require('../src/utils/quests'),'listFor',async()=>[]);
  t.mock.method(require('../src/casino/art'),'render',async()=>Buffer.from('sample'));
  const s=await db.update('1',state=>game.next(state,'2','3',now));
  const i={guildId:'1',user:{id:'7'},message:{id:'3'},
    deferReply:async b=>assert.equal(b.flags,MessageFlags.Ephemeral),editReply:async b=>b};
  for(const phase of ['open','rolling','result']) {
    const b=await board.payload(s,now,'1');
    const buttons=b.components.at(-1).toJSON().components;
    assert.deepEqual(buttons.map(x=>x.label),['Mở bàn lớn','Điểm Danh','Thống kê','Top','Luật']);
    const daily=buttons.find(x=>x.custom_id==='coin:daily');
    assert.equal(daily.style,3);
    if(phase==='open') {
      i.customId=daily.custom_id;
      const receipt=await ui.handle(i);
      assert.match(receipt.embeds[0].description,/\+100 Coin.*5\.130 Coin/s);
      assert.doesNotMatch(b.content,/5\.130 Coin/);
      assert.match((await command.execute(i)).content,/điểm danh lại/);
    }
    now=phase==='open'?s.round.endAt:s.round.revealAt;
    game.advance(s,now,()=>3);
  }
  now=t0+15*60*1000-1;
  assert.match((await ui.handle(i)).content,/điểm danh lại/);
  now++;
  assert.match((await ui.handle(i)).embeds[0].description,/5\.230 Coin/);
  assert.equal((await db.read('1')).users[7].balance,5230);
  await db.update('1',state=>{state.config.checkInMinutes=3;state.config.base=400;});
  now+=179999;
  assert.match((await command.execute(i)).content,/điểm danh lại/);
  now++;
  assert.match((await command.execute(i)).embeds[0].description,/\+400 Coin.*5\.630 Coin.*mỗi 3 phút/s);
  assert.match((await ui.handle(i)).content,/điểm danh lại/);
});

test('wide attachment and text mode show live totals, hide other wallets and clear old embeds',async t=>{
  const s=game.initial(),r=game.next(s,'2','3',t0);
  s.history=[{result:'tai'},{result:'xiu'}];
  game.choose(s,r,'7','tai',1234,t0);
  game.choose(s,r,'8','xiu',2000,t0);
  const common=await board.payload(s,t0+1000,'1');
  assert.deepEqual(common.embeds,[]);
  assert.equal(common.files[0].name,'raptor.gif');
  checkBowl(common.files[0].attachment,8,true);
  const img=await require('@napi-rs/canvas').loadImage(common.files[0].attachment);
  assert.equal(img.width,1200);assert.equal(img.height,600);
  assert.match(common.content,/Tài · 1\.234 Coin/);
  assert.match(common.content,/Xỉu · 2\.000 Coin/);
  assert.doesNotMatch(common.content,/3\.766 Coin/);
  expectCountdown(common.content,58);
  assert.ok(!Object.hasOwn(common.files[0],'description'));
  const changed=structuredClone(s);
  game.choose(changed,changed.round,'9','tai',100,t0+2000);
  const later=await board.payload(changed,t0+57000,'1');
  expectCountdown(later.content,2);
  assert.match(later.content,/Tài · 1\.334 Coin/);
  assert.ok(common.files[0].attachment.equals(later.files[0].attachment));
  t.mock.method(store,'read',async()=>s);
  const button={customId:'tx:1:large',guildId:'1',channelId:'2',user:{id:'7'},message:{id:'3'},
    deferReply:async opts=>assert.equal(opts.flags,MessageFlags.Ephemeral),editReply:async body=>body};
  const large=await ui.handle(button);
  assert.deepEqual(large.files,[]);
  assert.match(large.content,/# Tài · 1\.234 Coin/);
  assert.match(large.content,/Xỉu → Tài/);
  assert.match(large.content,/3\.766 Coin/);
  assert.doesNotMatch(large.content,/3\.000 Coin/);
  let updates=0;
  const refreshed=await ui.handle({...button,customId:'tx:1:large:3',message:{flags:{has:()=>true}},deferUpdate:async()=>{updates++;}});
  assert.equal(updates,1);
  assert.deepEqual(refreshed.attachments,[]);
  game.advance(s,r.endAt,()=>4);
  const rolling=await board.payload(s,r.endAt,'1');
  assert.equal(rolling.files[0].name,'rolling.gif');
  assert.ok(rolling.content.includes('🎲 Mở bát <t:'+Math.ceil(r.revealAt/1000)+':R>'));
  assert.ok(!Object.hasOwn(rolling.files[0],'description'));
  const legacy=structuredClone(s);
  delete legacy.round.revealAt;
  for(const invalid of [undefined,NaN,null,0,-1,'invalid']) {
    legacy.round.revealAt=invalid;
    const text=board.caption(legacy,r.endAt);
    assert.match(text,/Đã khóa lựa chọn · Đang lắc xúc xắc…/);
    assert.doesNotMatch(text,/Mở bát|NaN|<t:/);
  }
  checkBowl(rolling.files[0].attachment,4,true);
  const alternate=structuredClone(s);
  alternate.round.dice=[1,2,3];
  const hidden=await board.payload(alternate,r.endAt,'1');
  assert.ok(rolling.files[0].attachment.equals(hidden.files[0].attachment));
  assert.doesNotMatch(rolling.content,/4 \+ 4/);
  game.advance(s,r.revealAt);
  const result=await board.payload(s,r.revealAt,'1');
  assert.equal(result.files[0].name,'raptor.webp');
  assert.ok(!Object.hasOwn(result.files[0],'description'));
  assert.match(result.content,/4 \+ 4 \+ 4 = 12 · Bộ ba/);
});
test('web link is HTTPS and contains only the guild ID, never credentials',()=>{
  const cfg={keepAlive:true,clientId:'123',clientSecret:'private',dashboardUrl:'https://bot.example.org/dashboard/'};
  assert.equal(board.tableLink('1',cfg).toJSON().url,'https://bot.example.org/taixiu/1');
  for(const dashboardUrl of ['http://example.com','https://user:secret@host.invalid','javascript:foo','https://bad.invalid/?query']) {
    assert.equal(board.tableLink('1',{...cfg,dashboardUrl}),null);
  }
  assert.equal(board.tableLink('1',{...cfg,keepAlive:false}),null);
  assert.equal(board.tableLink('1',{...cfg,clientSecret:''}),null);
});
test('A slow Discord edit cannot delay the lock or settlement',async t=>{
  const db=json(t)(),d=discord(),times=[];
  let now=t0,unblock;
  const slow=new Promise(resolve=>{unblock=resolve;});
  d.channel.messages.edit=async()=>slow;
  const svc=createService({store:db,now:()=>now,render:async()=>{times.push(now);return {};}});
  await svc.start(d.client);
  await db.update('1',s=>{const r=game.next(s,'2','3',t0);game.choose(s,r,'7','xiu',200,now);});
  t.mock.timers.enable({apis:['setTimeout']});
  const first=svc.tick('1');
  await new Promise(resolve=>setImmediate(resolve));
  const calls=t.mock.method(db,'update',db.update);
  now+=999;
  t.mock.timers.tick(999);
  assert.equal(calls.mock.callCount(),0);
  now+=1;
  t.mock.timers.tick(1);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.mock.callCount(),0); // Không đọc lại DB mỗi giây
  now=t0+59000;
  t.mock.timers.tick(58000);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal((await db.read('1')).round.phase,'rolling');
  now+=4000;
  t.mock.timers.tick(4000);
  await new Promise(resolve=>setImmediate(resolve));
  const settled=await db.read('1');
  assert.equal(settled.round.phase,'result');
  assert.equal(settled.history.length,1);
  assert.equal(times.length,1);
  unblock();await first;
  t.mock.timers.tick(1);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(times,[t0,t0+63000]);
});
test('large web table shares the Discord round, rechecks channel access and streams only notifications',async t=>{
  const table=require('../src/dashboard/table'),policy=require('../src/utils/commandPolicy');
  const d=discord(),db=json(t)();
  for(const key of ['read','update','subscribe']) t.mock.method(store,key,db[key]);
  const changed=t.mock.method(service,'betsChanged',()=>{});
  let authorized=true,settings={};
  t.mock.method(policy,'readPolicy',async()=>settings);
  d.guild.members.cache=new Map();
  d.guild.members.fetch=async({user:id})=>({id,user:{id,bot:false}});
  d.channel.permissionsFor=()=>({has:()=>authorized});
  await db.update('1',s=>game.next(s,'2','3'));
  const express=require('express'),app=express();
  app.use(express.json());
  app.use((req,res,next)=>{if(req.get('X-Test-User'))req.session={user:{id:req.get('X-Test-User')}};next();});
  table.mount(app,()=>d.client);
  const {base,fetch}=await localHttp(t,app);
  const url=base+'/taixiu/1';
  const paper=await fetch(new URL('/taixiu/art/hong-son.webp',url));
  assert.equal(paper.headers.get('content-type'),'image/webp');
  assert.equal(Buffer.from(await paper.arrayBuffer()).toString('ascii',8,12),'WEBP');
  const html=await (await fetch(url,{headers:{'X-Test-User':'7'}})).text();
  assert.match(html,/hong-son\.webp\?v=46/);
  assert.doesNotMatch(html,/ink\.webp/);
  const arena=html.match(/<section class="arena"[\s\S]*?<\/section>/)[0];
  assert.doesNotMatch(arena,/class="range"|11\s*[–-]\s*17|4\s*[–-]\s*10|ĐIỂM/);
  assert.match(html,/Xỉu từ 4 đến 10 điểm\. Tài từ 11 đến 17 điểm/);
  for(const [file,delay] of [['bowl.gif',8],['rolling.gif',4]]) {
    const gif=await fetch(new URL('/taixiu/art/'+file,url));
    assert.equal(gif.headers.get('content-type'),'image/gif');
    checkBowl(Buffer.from(await gif.arrayBuffer()),delay,false);
  }
  const headers={'X-Test-User':'7','Content-Type':'application/json','X-Raptor-Action':'casino'};
  assert.equal((await fetch(url,{redirect:'manual'})).headers.get('location'),'/dashboard/login?table=1');
  assert.equal((await fetch(url+'/state')).status,401);
  const get=()=>fetch(url+'/state',{headers});
  const a=await (await get()).json();
  assert.equal(a.balance,5000);
  const opts={method:'POST',headers,body:JSON.stringify({ref:a.ref,action:'choose',uid:'8',amount:5000,side:'tai',full:true})};
  assert.equal((await fetch(url+'/action',{...opts,headers:{...headers,'Sec-Fetch-Site':'cross-site'}})).status,403);
  authorized=false;
  assert.equal((await get()).status,403);
  assert.equal((await fetch(url+'/action',opts)).status,403);
  authorized=true;settings={disabledCommands:['taixiu']};
  assert.equal((await fetch(url+'/action',opts)).status,403);
  settings={};
  const stream=await fetch(url+'/events',{headers});
  const reader=stream.body.getReader();
  assert.match(Buffer.from((await reader.read()).value).toString(),/data: ready/);
  const result=await fetch(url+'/action',opts);
  assert.equal(result.status,200);
  assert.equal((await result.json()).balance,0);
  assert.equal(changed.mock.callCount(),1);
  assert.equal(Buffer.from((await reader.read()).value).toString(),'data: update\n\n');
  await reader.cancel();
  assert.equal((await fetch(url+'/action',opts)).status,409);
  const state=await db.read('1');
  assert.equal(state.users[8],undefined);
  assert.throws(()=>game.choose(state,state.round,'7','tai',1,Date.now()),/đã chọn/);
  await db.update('1',s=>game.advance(s,s.round.endAt,()=>6));
  const rolling=await (await get()).json();
  assert.equal(rolling.result,null);
  assert.doesNotMatch(JSON.stringify(rolling),/dice|users|bets/);
});

test('Discord and web use the same 59-second deadline, including the last millisecond',()=>{
  const s=game.initial(), r=game.next(s,'2','3',t0);
  const view=require('../src/dashboard/table').model(s,'7',t0);
  assert.equal(view.seconds,59);
  assert.equal(view.endAt,t0+59000);
  assert.equal(r.endAt,view.endAt);
  for(let n=0;n<59;n++) {
    const text=board.caption(s,t0+n*1000);
    expectCountdown(text,59-n);
    assert.equal(text,board.caption(s,t0+n*1000+999));
  }
  game.choose(s,r,'7','tai',50,view.endAt-1);
  assert.throws(()=>game.choose(s,r,'8','xiu',50,view.endAt),/khóa/);
  assert.match(board.caption(s,view.endAt),/🔒 0 giây · Đã khóa lựa chọn/);
  assert.doesNotMatch(board.caption(s,view.endAt+1),/<t:|Khóa lúc/);
  assert.throws(()=>game.config({...game.defaults,seconds:58}),/Thời lượng/);
});

test('legacy 30-second tables change on the next round only, preserving bets and later settings',async t=>{
  const open=json(t), db=open();
  const original=await db.update('1',s=>{
    s.config.seconds=30;
    const r=game.next(s,'2','3',t0);
    game.choose(s,r,'7','tai',50,t0+1000);
    delete s.config.timingVersion; // Bản ghi trước 1.0.28
  });
  const restart=open();
  assert.equal(original.round.endAt,t0+30000);
  const playing=await restart.update('1',s=>game.advance(s,t0+29000));
  assert.deepEqual(playing.round,original.round);
  const next=await restart.update('1',s=>{
    dice(s,6,5,4);
    game.advance(s,t0+40000);
  });
  assert.equal(next.users[7].balance,5050);
  assert.equal(next.round.endAt,t0+40000+59000);
  assert.equal((await open().read('1')).config.seconds,59);
  const manual=await restart.update('1',s=>{
    s.config=game.config({...s.config,seconds:30});
    dice(s,1,2,3);
  });
  const start=manual.round.nextAt;
  const saved=await open().update('1',s=>game.advance(s,start));
  assert.equal(saved.round.endAt,start+30000);
  for(const seconds of [15,45,60]) {
    const s=game.initial();
    delete s.config.timingVersion;
    s.config.seconds=seconds;
    assert.equal(game.next(s,'2','3',t0).endAt,t0+seconds*1000);
  }
});

test('continuous empty rounds keep one message and 50 results without changing wallets or plays',()=>{
  const s=game.initial();
  game.claim(s,'7',t0);
  const before=structuredClone(s.users);
  game.next(s,'2','3',t0);
  for(let i=1;i<=55;i++) {
    const r=s.round;
    assert.equal(r.id,i);
    assert.equal(r.messageId,'3');
    assert.equal(r.endAt,t0+(i-1)*69000+59000);
    assert.equal(game.advance(s,r.endAt-1),false);
    const dice=[1,2,3];
    assert.equal(game.advance(s,r.endAt,()=>dice.shift(),()=>0),true);
    assert.equal(game.advance(s,r.endAt+3999),false);
    assert.equal(game.advance(s,r.endAt+4000),true);
    assert.equal(s.round.result,Math.floor((i-1)/5)%2===0?'xiu':'tai');
    assert.equal(game.advance(s,r.endAt+9999),false);
    assert.equal(game.advance(s,r.endAt+10000),true);
  }
  assert.equal(s.history.length,50);
  assert.equal(s.history[0].id,55);
  assert.deepEqual(s.users,before);
  assert.deepEqual(game.statistics(s.history)[1],{side:'xiu',count:25,percent:50});
});
test('upgrade an idle board, close a stale popup, keep recent results private, no double payout',()=>{
  const s=game.initial();
  s.seq=3;s.round={id:3,channelId:'2',messageId:'3',phase:'waiting',bets:{},endAt:0};
  game.advance(s,t0);
  const old=s.round;
  assert.equal(old.endAt,t0+59000);
  game.choose(s,old,'7','tai',50,t0+58000);
  assert.equal(old.endAt,t0+59000);
  dice(s,6,5,4);
  const latest=structuredClone(s.users['7']);
  assert.equal(latest.recent[0].net,50);
  assert.equal(require('../src/dashboard/table').model(s,'8',t0+64000).recent.length,0);
  game.advance(s,t0+100000);
  assert.equal(s.round.id,4);
  assert.throws(()=>game.choose(s,old,'7','tai',50,t0+100000),/chuyển/);
  assert.deepEqual(s.users['7'],latest);
  assert.equal(s.history.length,1);
});
function expectText(body,left) {
  assert.deepEqual(Object.keys(body).sort(),['allowedMentions','content']);
  assert.deepEqual(body.allowedMentions,{parse:[]});
  expectCountdown(body.content,left);
}

test('idle board counts 59 to 1 using one GIF, text-only edits and zero database polling',async t=>{
  const {db,d,ref,step,render}=await panelFixture(t);
  const writes=t.mock.method(db,'update',db.update);
  const reads=t.mock.method(db,'read',db.read);
  assert.equal(ref.endAt,t0+59000);
  assert.equal(d.sent.length,1);
  expectCountdown(d.sent[0].body.content,59);
  for(let n=1;n<59;n++) {
    await step(1000);
    assert.equal(d.edited.length,n);
    assert.equal(d.edited.at(-1).id,ref.messageId);
    expectText(d.edited.at(-1).body,59-n);
  }
  await step(999);
  assert.equal(writes.mock.callCount(),0);
  assert.equal(reads.mock.callCount(),0);
  assert.equal(render.mock.callCount(),1);
  assert.equal(d.edited.length,58);
  await step(1);
  assert.equal(writes.mock.callCount(),1);
  assert.equal(d.edited.length,59);
  assert.match(d.edited.at(-1).body.content,/Đã khóa lựa chọn.*Mở bát <t:\d+:R>/s);
  assert.equal(d.edited.at(-1).body.files[0].name,'rolling.gif');
  assert.equal((await db.read('1')).round.revealAt,t0+63000);
  await step(3999);
  assert.equal(d.edited.length,59);
  await step(1);
  assert.equal(d.edited.at(-1).body.files[0].name,'raptor.webp');
  await step(6000);
  assert.equal(d.edited.length,61);
  expectCountdown(d.edited.at(-1).body.content,59);
  assert.equal(d.sent.length,1);
});

async function agedBoard(t,placement,ageMs=18*3600000) {
  const db=json(t)(),d=discord(),notices=[];
  d.client.users={send:async(uid,body)=>notices.push({uid,body})};
  let now=t0;
  t.mock.timers.enable({apis:['setTimeout']});
  const old=await d.channel.send({});
  d.messages.delete(old.id);
  old.id=SnowflakeUtil.generate({timestamp:t0-ageMs}).toString();
  d.messages.set(old.id,old);
  await db.update('1',s=>{
    Object.assign(s.config,{placement,channelId:'2'});
    const r=game.next(s,'2',old.id,now);
    game.choose(s,r,'7','tai',100,now);
  });
  const svc=createService({store:db,now:()=>now,render:async(s,at)=>({content:board.caption(s,at)})});
  const step=async ms=>{now+=ms;t.mock.timers.tick(ms);await new Promise(resolve=>setImmediate(resolve));};
  await svc.start(d.client);
  await step(0);
  assert.equal(d.sent.length,1); // Khởi động lại trong lúc nhận cược.
  await step(59000);
  assert.equal((await db.read('1')).round.phase,'rolling');
  assert.equal(d.sent.length,1);
  await db.update('1',s=>{s.round.dice=[5,4,3];});
  return {db,d,svc,old,step,notices};
}

for(const placement of ['sticky','pin']) test(placement+' renews an old board once at settlement and preserves the next deadline',async t=>{
  const {db,d,old,step,notices}=await agedBoard(t,placement,placement==='pin'?3500000:undefined);
  await step(4000);
  const saved=await db.read('1'),msg=d.sent.at(-1);
  assert.equal(d.sent.length,2);
  assert.equal(!!msg.pinned,placement==='pin');
  assert.equal(msg.body.flags,MessageFlags.SuppressNotifications);
  assert.match(msg.body.content,/5 \+ 4 \+ 3 = 12/);
  assert.equal(saved.round.messageId,msg.id);
  assert.deepEqual(d.deleted,[old.id]);
  assert.equal(saved.round.nextAt,t0+69000);
  assert.equal(saved.history.length,1);
  assert.equal(saved.users['7'].balance,5100);
  assert.equal(saved.users['7'].recent[0].net,100);
  assert.equal(notices.length,0); // 1.0.44 bỏ tin riêng kết quả, xem trên bảng chung.
  await step(6000);
  const r=(await db.read('1')).round;
  assert.equal(r.id,2);
  assert.equal(r.endAt,t0+128000);
  assert.equal(r.messageId,msg.id);
  for(let n=59;n>0;n--) {
    if(n<59) await step(1000);
    assert.equal(d.edited.at(-1).id,msg.id);
    expectCountdown(d.edited.at(-1).body.content,n);
  }
  assert.equal(notices.length,0); // 1.0.44 bỏ tin riêng kết quả.
});

for(const [placement,age] of [['normal',36000000],['sticky',60000]]) test(placement+' keeps the same link for a fixed or recent message',async t=>{
  const {db,d,old,step}=await agedBoard(t,placement,age);
  await step(4000);
  assert.equal((await db.read('1')).round.messageId,old.id);
  assert.equal(d.sent.length,1);
  assert.equal(d.deleted.length,0);
  assert.match(d.edited.at(-1).body.content,/Tài thắng/);
});

test('failed pin keeps the original board, result and timer and deletes only the failed post',async t=>{
  const {db,d,old,step,notices}=await agedBoard(t,'pin');
  const send=d.channel.send;
  d.channel.send=async body=>{
    const m=await send(body);
    m.pin=async()=>{throw new Error('private-error');};
    return m;
  };
  const warn=t.mock.method(console,'warn',()=>{});
  await step(4000);
  assert.equal((await db.read('1')).round.messageId,old.id);
  assert.deepEqual(d.deleted,[d.sent.at(-1).id]);
  assert.doesNotMatch(warn.mock.calls[0].arguments[0],/private-error/);
  assert.match(d.edited.at(-1).body.content,/Tài thắng/);
  await step(6000);
  assert.equal((await db.read('1')).round.id,2);
  assert.equal(notices.length,0); // 1.0.44 bỏ tin riêng kết quả.
});

test('a late replacement cannot overwrite the next round or remove its original board',async t=>{
  const {db,d,old,step,notices}=await agedBoard(t,'pin');
  const send=d.channel.send;
  const gate=Promise.withResolvers();
  d.channel.send=async body=>{await gate.promise;return send(body);};
  t.mock.method(console,'warn',()=>{});
  await step(4000);
  assert.equal(notices.length,0); // 1.0.44 bỏ tin riêng kết quả.
  await step(6000);
  const next=(await db.read('1')).round;
  assert.equal(next.id,2);
  assert.equal(next.messageId,old.id);
  gate.resolve();
  await step(1000);
  assert.deepEqual((await db.read('1')).round,next);
  assert.equal(d.sent.length,2);
  assert.ok(!d.sent[1].pinned);
  assert.deepEqual(d.deleted,[d.sent[1].id]);
  expectText(d.edited.at(-1).body,58);
});

test('stats privately report missing public seconds to managers only, independently of wallet ticks',async t=>{
  const {d,step,view,ref}=await panelFixture(t);
  const edit=d.channel.messages.edit;
  d.channel.messages.edit=async(id,body)=>{
    if(body.content.includes('Còn 22 giây')) throw Object.assign(new Error('hidden'),{code:30046});
    return edit(id,body);
  };
  const wallet=view('7');
  await ui.handle(wallet.i);
  for(let n=1;n<=59;n++) await step(1000);
  expectCountdown(wallet.list[37].content,22);
  const admin=view('7','stats');
  admin.i.memberPermissions.has=flag=>flag===P.ManageGuild;
  await ui.handle(admin.i);
  const [info]=admin.list[0].embeds;
  assert.match(info.description,/58\/59.*Thiếu 22/);
  assert.match(info.description,/30046 × 1/);
  assert.doesNotMatch(info.description,/hidden/);
  const member=view('8','stats');
  member.i.memberPermissions.has=()=>false;
  await ui.handle(member.i);
  assert.equal(member.list[0].embeds,undefined);
  assert.ok(d.edited.every(e=>!e.body.content.includes('30046')));
});

test('slow render, sending and pinning share one published and persisted deadline, disabling cancels it',async t=>{
  const db=json(t)(),d=discord();
  let now=t0;
  const svc=createService({store:db,now:()=>now,render:async()=>{now+=325;return {};}});
  await svc.start(d.client);
  t.mock.timers.enable({apis:['setTimeout']});
  const send=d.channel.send;
  d.channel.send=async body=>{
    now+=2500;
    const msg=await send(body);
    msg.pin=async()=>{now+=1100;};
    return msg;
  };
  const {round,config}=await svc.configure(d.guild,{...game.defaults,channelId:'2',placement:'pin'});
  assert.equal(round.endAt,t0+325+59000);
  expectCountdown(d.sent[0].body.content,59);
  assert.equal((await db.read('1')).round.endAt,round.endAt);
  await svc.configure(d.guild,{...config,enabled:false});
  now+=60000;t.mock.timers.tick(60000);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal((await db.read('1')).round,null);
  assert.equal(d.edited.length,0);
});

test('simultaneous bets update just the text, then lock, reveal and settle on time',async t=>{
  const {db,d,ref,svc,step,render}=await panelFixture(t);
  for(const [uid,side,amount] of [['7','tai',250],['8','tai',100],['9','xiu',500]]) {
    const state=await db.update('1',s=>game.choose(s,ref,uid,side,amount,Date.now()));
    svc.betsChanged('1',state);
  }
  await step(0);
  assert.equal(d.edited.length,1);
  const combined=d.edited[0].body;
  expectText(combined,59);
  assert.match(combined.content,/Tài · 350 Coin/);
  assert.match(combined.content,/Xỉu · 500 Coin/);
  await svc.tick('1');
  assert.equal(d.edited.length,1);
  await step(1000);
  expectText(d.edited.at(-1).body,58);
  await step(57999);
  expectText(d.edited.at(-1).body,1);
  const count=d.edited.length;
  assert.equal(render.mock.callCount(),1);
  const bet=await db.update('1',s=>game.choose(s,ref,'10','tai',50,Date.now()));
  svc.betsChanged('1',bet);
  await step(1);
  const rolling=d.edited.at(-1).body;
  assert.equal(rolling.files[0].name,'rolling.gif');
  assert.match(rolling.content,/Tài · 400 Coin/);
  const {round}=await db.read('1');
  assert.equal(round.revealAt,ref.endAt+4000);
  assert.ok(rolling.content.includes('Mở bát <t:'+Math.ceil(round.revealAt/1000)+':R>'));
  for(let left=4;left>=1;left--) {
    assert.equal((round.revealAt-Date.now())/1000,left);
    assert.equal(d.edited.length,count+1);
    await step(1000);
  }
  const result=await db.read('1');
  assert.equal(result.round.phase,'result');
  assert.equal(result.round.nextAt,ref.endAt+10000);
  assert.equal(result.history.length,1);
  assert.equal(result.users[10].recent.length,1);
  await step(5999);
  assert.equal(d.edited.length,count+2);
  await step(1);
  assert.equal(d.edited.length,count+3);
  assert.match(d.edited.at(-1).body.content,/Phiên #2/);
  expectCountdown(d.edited.at(-1).body.content,59);
});

test('ten fast bets across two seconds share ticks, including those on a boundary',async t=>{
  const {db,d,ref,svc,step,render}=await panelFixture(t);
  for(let n=0;n<10;n++) {
    const state=await db.update('1',s=>game.choose(s,ref,String(10+n),n%2?'tai':'xiu',100,Date.now()));
    svc.betsChanged('1',state);
    await step(0);
    await step(200);
  }
  assert.equal(Date.now(),t0+2000);
  assert.equal(d.edited.length,3);
  for(const [i,{body}] of d.edited.entries()) expectText(body,59-i);
  assert.equal(render.mock.callCount(),1);
  assert.match(d.edited.at(-1).body.content,/Tài · 500 Coin\*\* · 5 người/);
  assert.match(d.edited.at(-1).body.content,/Xỉu · 500 Coin\*\* · 5 người/);
});

test('ten bets in two seconds during a pending edit produce a single follow-up with the latest totals',async t=>{
  const {db,d,ref,svc,step}=await panelFixture(t);
  const edit=d.channel.messages.edit;
  let release,active=0,peak=0;
  d.channel.messages.edit=async(id,body)=>{
    peak=Math.max(peak,++active);
    await edit(id,body);
    if(d.edited.length===1) await new Promise(resolve=>{release=resolve;});
    active--;
  };
  for(let n=0;n<10;n++) {
    await db.update('1',s=>game.choose(s,ref,String(10+n),n%2?'tai':'xiu',100,Date.now()));
    svc.betsChanged('1');
    await step(0);
    await step(200);
  }
  assert.equal(Date.now(),t0+2000);
  assert.equal(d.edited.length,1);
  release();
  await step(0);
  await step(0);
  assert.equal(peak,1);
  assert.equal(d.edited.length,2);
  const last=d.edited[1].body;
  assert.match(last.content,/Tài · 500 Coin\*\* · 5 người/);
  assert.match(last.content,/Xỉu · 500 Coin\*\* · 5 người/);
  expectText(last,57);
  assert.equal((await db.read('1')).round.endAt,ref.endAt);
  await step(56999);
  expectText(d.edited.at(-1).body,1);
  await step(1);
  assert.match(d.edited.at(-1).body.content,/Đã khóa/);
});

test('429 drops a single tick, never logs request data and never retries a stale second',async t=>{
  const {ref,d,step,render}=await panelFixture(t);
  const warn=t.mock.method(console,'warn',()=>{});
  const calls=[],edit=d.channel.messages.edit;
  d.channel.messages.edit=async(id,body)=>{
    calls.push(body);
    if(calls.length===1 || calls.length===3) {
      throw Object.assign(new Error('private-webhook'),{status:429,retryAfter:250});
    }
    return edit(id,body);
  };
  await step(1000);
  expectText(calls[0],58);
  await step(999);
  assert.equal(calls.length,1);
  assert.equal(d.edited.length,0);
  await step(1);
  expectText(d.edited[0].body,57);
  await step(1000);
  await step(1000);
  assert.equal(calls.length,4);
  assert.equal(d.edited.length,2);
  expectText(d.edited[1].body,55);
  assert.equal(warn.mock.callCount(),1);
  assert.match(warn.mock.calls[0].arguments[0],/429/);
  assert.doesNotMatch(warn.mock.calls[0].arguments[0],/private-webhook/);
  assert.equal(render.mock.callCount(),1);
});

test('a timer firing one millisecond early never repeats the opening second',async t=>{
  const {ref,d,step}=await panelFixture(t);
  t.mock.timers.tick(1);
  await step(999);
  assert.equal(d.edited.length,0);
  await step(1);
  assert.equal(d.edited.length,1);
  expectText(d.edited[0].body,58);
});

test('a short local REST wait on the main board keeps 23, 22, 21 in sync with the private board',async t=>{
  const {REST,RESTEvents}=require('discord.js');
  const {restOptions,editText}=require('../src/casino/countdown');
  const warn=t.mock.method(console,'warn',()=>{});
  let at=t0;
  t.mock.method(Date,'now',()=>at);
  const main={},personal={},seen=[[],[]];
  const rest=new REST(restOptions(async(url,options)=>{
    const view=url.includes('/channels/')?0:1;
    const text=JSON.parse(options.body).content;
    seen[view].push(Number(text.match(/Còn (\d+) giây/)[1]));
    const limited=view===0 && seen[view].length===1;
    return new Response('{}',{headers:{'content-type':'application/json',
      'x-ratelimit-remaining':limited?'0':'1','x-ratelimit-reset-after':limited?'1.03':'0',
      'x-ratelimit-limit':'5'}});
  }));
  // Kênh cho phép gửi trở lại ngay sau ranh giới giây.
  rest.on(RESTEvents.RateLimited,info=>setImmediate(()=>{at+=info.retryAfter;}));
  const s=game.initial();
  game.next(s,'2','3',t0-36000);
  for(let n=0;n<3;n++) {
    at=t0+n*1000;
    const until=at+1000;
    const content=board.caption(s,at);
    const edit=(slot,path)=>editText(slot,Date.now,
      ()=>rest.patch(path,{auth:false,body:{content}}),until);
    await Promise.all([
      edit(main,'/channels/123456789012345678/messages/987654321012345678'),
      edit(personal,'/webhooks/123456789012345678/sample/messages/@original'),
    ]);
  }
  assert.deepEqual(seen,[[23,22,21],[23,22,21]]);
  assert.equal(main.waited,1);
  assert.equal(main.http429,undefined);
  assert.equal(warn.mock.callCount(),0);
});

test('a long preflight wait or an expired number never sends old text or logs HTTP 429',async t=>{
  const {REST}=require('discord.js');
  const {restOptions,editText}=require('../src/casino/countdown');
  const warn=t.mock.method(console,'warn',()=>{});
  let at=t0,requests=0;
  t.mock.method(Date,'now',()=>at);
  const rest=new REST(restOptions(async()=>{
    requests++;
    return new Response('{}',{headers:{'x-ratelimit-remaining':'0','x-ratelimit-reset-after':'1.6'}});
  }));
  const slot={};
  const send=()=>rest.patch('/channels/123456789012345678/messages/987654321012345678',
    {auth:false,body:{content:'test'}});
  assert.equal(await editText(slot,Date.now,send,at+1000),true);
  at+=1000;
  assert.equal(await editText(slot,Date.now,send,at+1000),false);
  at+=1000;
  assert.equal(await editText(slot,Date.now,()=>{at+=1000;return send();},at+1000),false);
  assert.equal(requests,1);
  assert.equal(warn.mock.callCount(),0);
  assert.equal(slot.retryAt,undefined);
  assert.equal(await editText(slot,Date.now,send,at+1000),true);
  assert.equal(requests,2);
});

test('discord.js REST rejects a real 429 response only in countdown requests',async t=>{
  const {REST}=require('discord.js');
  const {restOptions,editText}=require('../src/casino/countdown');
  const warn=t.mock.method(console,'warn',()=>{});
  let requests=0;
  const options=restOptions(async()=>{
    requests++;
    if(requests>1) return new Response('{}');
    return new Response(JSON.stringify({retry_after:0.05,code:30046}),{status:429,headers:{
      'content-type':'application/json','retry-after':'0.05','x-ratelimit-remaining':'0',
      'x-ratelimit-reset-after':'0.05','x-ratelimit-limit':'1',
    }});
  });
  const rest=new REST(options);
  const patch=()=>rest.patch('/channels/123456789012345678/messages/987654321012345678',
    {auth:false,body:{content:'test'}});
  const clock={};
  const ongoing=editText(clock,()=>t0,patch,t0+1000);
  assert.equal(options.rejectOnRateLimit(),false);
  await ongoing;
  assert.equal(requests,1);
  assert.equal(warn.mock.callCount(),1);
  assert.ok(clock.retryAt>t0);
  assert.equal(clock.http429,1);
  assert.equal(clock.oldLimit,1);
  await editText(clock,()=>t0,patch,t0+1000);
  assert.equal(requests,1);
  assert.equal(options.rejectOnRateLimit(),false);
  await patch();
  assert.equal(requests,2);
});

test('a late Discord reply skips missed boundaries and never queues or overlaps edits',async t=>{
  const {ref,d,step,render}=await panelFixture(t);
  const edit=d.channel.messages.edit;
  let release;
  d.channel.messages.edit=async(id,body)=>{
    await edit(id,body);
    if(d.edited.length===1) await new Promise(resolve=>{release=resolve;});
  };
  await step(1000);
  expectText(d.edited[0].body,58);
  await step(2250);
  assert.equal(d.edited.length,1);
  release();
  await step(0);
  await step(749);
  assert.equal(d.edited.length,1);
  await step(1);
  assert.equal(d.edited.length,2);
  expectText(d.edited[1].body,55);
  assert.equal(render.mock.callCount(),1);
});

test('a 1100 ms public edit still displays the next second, without blocking the wallet',async t=>{
  const {ref,d,step,view}=await panelFixture(t);
  const wallet=view('7');
  await ui.handle(wallet.i);
  let release;
  const edit=d.channel.messages.edit;
  d.channel.messages.edit=async(id,body)=>{
    await edit(id,body);
    if(d.edited.length===1) await new Promise(resolve=>{release=resolve;});
  };
  await step(1000);
  await step(1000);
  expectText(wallet.list.at(-1),57);
  assert.equal(d.edited.length,1);
  await step(100);
  release();
  await step(0);
  expectText(d.edited.at(-1).body,57);
  await step(900);
  assert.equal(d.edited.length,3);
  expectText(d.edited.at(-1).body,56);
  assert.equal(wallet.list.length,4);
});

test('private panels and settlement continue while the public edit is stuck',async t=>{
  const {ref,d,db,step,view,render}=await panelFixture(t);
  const panel=view('7','large');
  await ui.handle(panel.i);
  const info=t.mock.method(console,'info',()=>{});
  let release;
  const edit=d.channel.messages.edit;
  d.channel.messages.edit=async(id,body)=>{
    await edit(id,body);
    if(d.edited.length===1) await new Promise(resolve=>{release=resolve;});
  };
  for(let n=1;n<59;n++) {
    await step(1000);
    expectText(panel.list.at(-1),59-n);
    assert.equal(d.edited.length,1);
  }
  assert.equal(render.mock.callCount(),1);
  await step(1000);
  assert.match(panel.list.at(-1).content,/Đã khóa/);
  assert.match(info.mock.calls[0].arguments[0],/nhịp 58 .*bận 57/);
  await step(4000);
  assert.equal((await db.read('1')).round.phase,'result');
  release();
  await step(0);
  await step(0);
  assert.equal(d.edited.length,2);
  assert.equal(d.edited.at(-1).body.files[0].name,'raptor.webp');
});

test('restart reuses the stored endAt and stops editing deleted messages without stopping the game',async t=>{
  const db=json(t)(),d=discord();
  const {round}=await db.update('1',s=>game.next(s,'2','3',t0+321));
  let now=t0+14025;
  const svc=createService({store:db,now:()=>now,render:async()=>({})});
  t.mock.timers.enable({apis:['setTimeout']});
  await svc.start(d.client);
  const step=async ms=>{
    now+=ms;t.mock.timers.tick(ms);
    await new Promise(resolve=>setImmediate(resolve));
  };
  await step(0);
  expectCountdown(d.edited[0].body.content,46);
  let attempts=0;
  d.channel.messages.edit=async()=>{attempts++;throw Object.assign(new Error('gone'),{code:10008});};
  for(const uid of ['7','8']) {
    await db.update('1',s=>game.choose(s,round,uid,'tai',50,now));
    svc.betsChanged('1');
    await step(1);
  }
  await step(round.endAt-now);
  assert.equal(attempts,1);
  assert.equal((await db.read('1')).round.phase,'rolling');
});

test('moving a live board preserves its attachment and catches bets made during the move',async t=>{
  const db=json(t)(),d=discord();
  const svc=createService({store:db,now:()=>t0,render:async(s,at)=>({
    content:board.caption(s,at),files:[{name:'raptor.webp'}],
  })});
  await svc.start(d.client);
  t.mock.timers.enable({apis:['setTimeout']});
  const ref=await svc.open(d.guild,d.channel,true);
  await db.update('1',s=>game.choose(s,ref,'7','tai',100,t0));
  await svc.move(d.guild,'2');
  await svc.tick('1');
  assert.equal(d.edited.at(-1).id,d.sent.at(-1).id);
  assert.equal(d.edited.at(-1).body.files,undefined);
  const send=d.channel.send;
  d.channel.send=async body=>{
    await db.update('1',s=>game.choose(s,s.round,'8','xiu',250,t0));
    return send(body);
  };
  await svc.move(d.guild,'2');
  assert.match(d.sent.at(-1).body.content,/Xỉu · 0 Coin/);
  t.mock.timers.tick(1);
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(d.edited.at(-1).body.content,/Xỉu · 250 Coin/);
  assert.equal(d.edited.at(-1).body.files,undefined);
  await svc.tick('1');
  assert.equal(d.edited.at(-1).body.files,undefined);
});

test('Discord login returns a non-manager to their table only after state validation',async t=>{
  const realFetch=global.fetch, config=require('../src/config');
  const prior={clientId:config.clientId,clientSecret:config.clientSecret};
  t.after(()=>Object.assign(config,prior));
  config.clientId='123';config.clientSecret='mock';
  const files=require('../src/utils/jsonStore');
  t.mock.method(files,'readJson',()=>({}));
  t.mock.method(files,'writeJsonAtomic',()=>{});
  const fake=t.mock.method(global,'fetch',async url=>{
    if(url.endsWith('/oauth2/token'))return Response.json({access_token:'mock-test'});
    if(url.endsWith('/users/@me'))return Response.json({id:'7',username:'Member'});
    if(url.endsWith('/users/@me/guilds'))return Response.json([{id:'1',permissions:'0'}]);
    throw new Error('Unexpected URL');
  });
  const app=require('express')();
  require('../src/dashboard').mount(app);
  const {base,fetch:request}=await localHttp(t,app,realFetch);
  const get=(path,cookie='')=>request(base+path,{redirect:'manual',headers:{cookie}});
  const login=await get('/dashboard/login?table=1');
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const state=new URL(login.headers.get('location')).searchParams.get('state');
  assert.ok(state);
  assert.equal((await get('/dashboard/callback?code=test&state=wrong',cookie)).status,400);
  assert.equal(fake.mock.callCount(),0);
  const done=await get('/dashboard/callback?code=test&state='+state,cookie);
  assert.equal(done.headers.get('location'),'/taixiu/1');
  const loggedIn=done.headers.get('set-cookie').split(';')[0];
  assert.notEqual(cookie,loggedIn);
  assert.equal((await get('/taixiu/1',loggedIn)).status,200);
  assert.equal((await get('/dashboard/1',loggedIn)).status,302);
  assert.equal((await get('/dashboard/callback?code=test&state='+state,cookie)).status,400);
  const second = await get('/dashboard/login?game=lieng&table=1');
  const secondCookie = second.headers.get('set-cookie').split(';')[0];
  const nonce = new URL(second.headers.get('location')).searchParams.get('state');
  const back = await get('/dashboard/callback?code=test&state='+nonce,secondCookie);
  assert.equal(back.headers.get('location'),'/lieng/1');
  const member = back.headers.get('set-cookie').split(';')[0];
  assert.equal((await get('/lieng/1',member)).status,200);
  assert.equal((await get('/dashboard/1',member)).status,302);
});

test('Discord settles confirmed bets without private follow-ups, including zero balance',async t=>{
  const db=json(t)(),notes=[],deleted=[];
  let now=t0;
  const svc=createService({store:db,now:()=>now});
  t.mock.timers.enable({apis:['setTimeout']});
  t.mock.method(Date,'now',()=>now);
  t.mock.method(store,'update',db.update);

  t.mock.method(service,'betsChanged',()=>{});
  await db.update('1',s=>game.next(s,'2','3',now));
  async function bet(uid,side,amount) {
    await ui.handle({guildId:'1',channelId:'2',user:{id:uid},message:{id:'3'},customId:'tx:1:confirm:3:5000:public',
      isFromMessage:()=>true,fields:{getTextInputValue:()=>String(amount),getStringSelectValues:()=>[side]},
      async deferUpdate(){this.deferred=true;},
      async followUp(body){notes.push({uid,...body});return {id:'note-'+uid};},
      webhook:{deleteMessage:async id=>deleted.push(id)}});
  }
  await bet('7','tai',500);
  await bet('8','xiu',500);
  await bet('9','xiu',5000);
  const faces=[5,4,3];
  now+=59000;
  await db.update('1',s=>game.advance(s,now,()=>faces.shift()));
  await svc.tick('1');
  assert.equal(notes.length,0);
  now+=4000;
  await svc.tick('1');
  await svc.tick('1');
  assert.equal(notes.length,0);
  const s=await db.read('1');
  assert.equal(s.users[7].balance,5500);
  assert.equal(s.users[8].balance,4500);
  assert.equal(s.users[9].balance,0);
  assert.doesNotMatch(board.caption(s,now),/Số dư|4\.500 Coin/);
  assert.doesNotMatch(JSON.stringify(s),/webhook|followUp|note-/);
  t.mock.timers.tick(30000);
  assert.deepEqual(deleted,[]);
  assert.equal(s.users[7].recent.length,1);
  assert.equal(s.users[8].recent.length,1);
  assert.equal(s.users[9].recent.length,1);
});

test('triples preserve refund history even after a board move and later transactions',async t=>{
  const open=json(t),db=open();
  let now=t0;
  const svc=createService({store:db,now:()=>now});
  t.mock.timers.enable({apis:['setTimeout']});
  await db.update('1',s=>{
    const r=game.next(s,'2','3',now);
    game.choose(s,r,'7','xiu',500,now);
    r.messageId='4';
    game.advance(s,r.endAt,()=>3);
    now=r.revealAt;
  });

  await svc.tick('1');
  await db.update('1',s=>game.claim(s,'7',now));
  const s=await open().read('1');
  const model=require('../src/dashboard/table').model(s,'7',now);
  assert.ok(model.balance>5000);
  assert.equal(model.last.balanceAfter,5000);
  assert.equal(model.last.title,'Hoàn 500 Coin');
  assert.match(ui.walletView(s,'7',[],now).embeds[0].description,/Hoàn 500 Coin · Số dư sau phiên 5\.000 Coin/);
  delete s.users[7].recent[0].balanceAfter;
  assert.doesNotMatch(ui.walletView(s,'7',[],now).embeds[0].description,/Số dư sau phiên/);
});

test('web clock counts every second through delayed updates, then displays only the player’s own result',async t=>{
  const {JSDOM}=require('jsdom'),table=require('../src/dashboard/table');
  const s=game.initial(),r=game.next(s,'2','3',t0);
  let elapsed=0,frame,serverTime=t0;
  const {window}=new JSDOM(require('../src/dashboard/tableView').html(),{
    url:'https://bot.example.org/taixiu/1',runScripts:'dangerously',pretendToBeVisual:true,
    beforeParse(w) {
      w.performance.now=()=>elapsed;
      w.requestAnimationFrame=fn=>{frame=fn;};
      w.HTMLDialogElement.prototype.close=()=>{};
      w.fetch=async()=>({ok:true,json:async()=>table.model(s,'7',serverTime)});
    },
  });
  t.after(()=>window.close());
  const el=id=>window.document.getElementById(id);
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  await flush();
  for(let i=0;i<=59;i++) {
    elapsed=i*1000;
    frame();
    if(i===14 || i===21) {
      if(i===14) game.choose(s,r,'7','xiu',500,t0+elapsed-3000);
      serverTime=t0+elapsed-3000; // Phản hồi chậm ba giây vẫn thuộc cùng một phiên.
      window.dispatchEvent(new window.Event('online'));
      await flush();
    }
    assert.equal(el('clock').textContent,'00:'+String(59-i).padStart(2,'0'));
  }
  assert.ok(el('tai').disabled);
  await flush();
  const faces=[5,4,3];
  serverTime=r.endAt;
  game.advance(s,serverTime,()=>faces.shift());
  const rolling=table.model(s,'7',serverTime);
  assert.equal(rolling.revealAt,t0+63000);
  assert.equal(rolling.result,null);
  assert.doesNotMatch(JSON.stringify(rolling),/dice/);
  window.dispatchEvent(new window.Event('online'));
  await flush();
  for(let i=0;i<4;i++) {
    serverTime=r.endAt+i*1000;elapsed=serverTime-t0;
    frame();
    assert.equal(el('clock').textContent,String(4-i));
    assert.ok(el('notice').textContent.includes('Mở bát sau '+(4-i)+' giây'));
    assert.ok(el('faces').hidden && el('tai').disabled && el('xiu').disabled && el('amount').disabled);
  }
  serverTime=r.revealAt;elapsed=serverTime-t0;
  game.advance(s,serverTime);
  frame(); // Tự đọc lại khi hết đếm, kể cả khi không nhận SSE.
  await flush();
  assert.equal(el('clock').textContent,'12 điểm');
  assert.equal(el('notice').dataset.outcome,'loss');
  assert.match(el('notice').textContent,/Trượt -500 Coin/);
  assert.match(el('notice').textContent,/Số dư sau phiên 4\.500 Coin/);
  for(let i=0;i<6;i++) {
    elapsed=63000+i*1000;
    frame();
    assert.equal(el('next').textContent,'Phiên mới sau '+(6-i)+' giây');
  }
  serverTime=r.nextAt;elapsed=serverTime-t0;
  game.advance(s,serverTime);
  window.dispatchEvent(new window.Event('online'));
  await flush();
  assert.equal(el('clock').textContent,'00:59');
  assert.ok(!el('tai').disabled && !el('xiu').disabled);
  assert.equal(el('errbox').textContent,'');
});

test('a failed commit does not pay, and retry settles exactly once',async t=>{
  const db=json(t)();
  let now=t0;
  t.mock.timers.enable({apis:['setTimeout']});
  await db.update('1',s=>{
    const r=game.next(s,'2','3',now);
    game.choose(s,r,'7','tai',500,now);
    const faces=[5,4,3];
    game.advance(s,r.endAt,()=>faces.shift());
    now=r.revealAt;
  });
  const svc=createService({store:db,now:()=>now});

  const update=t.mock.method(db,'update');
  update.mock.mockImplementationOnce(async()=>{throw new Error('write failed');});
  await assert.rejects(svc.tick('1'),/write failed/);
  assert.equal((await db.read('1')).round.phase,'rolling');
  assert.equal((await db.read('1')).users[7].balance,4500);
  await svc.tick('1');
  await svc.tick('1');
  const s=await db.read('1');
  assert.equal(s.users[7].balance,5500);
  assert.equal(s.users[7].recent.length,1);
});

test('rolling uses the stored reveal timestamp, with no intervening Discord edits and no early payout',async t=>{
  const db=json(t)(),d=discord();
  let now=t0+321;
  const svc=createService({store:db,now:()=>now,render:async(s,at)=>({content:board.caption(s,at)})});
  await svc.start(d.client);
  t.mock.timers.enable({apis:['setTimeout']});
  const ref=await svc.open(d.guild,d.channel,true);
  const step=async ms=>{
    now+=ms;t.mock.timers.tick(ms);
    await new Promise(resolve=>process.nextTick(resolve));
  };
  await db.update('1',s=>game.choose(s,ref,'7','tai',500,now));
  svc.betsChanged('1');
  await step(59000);
  const {round}=await db.read('1');
  assert.equal(round.phase,'rolling');
  assert.equal(round.revealAt,ref.endAt+4000);
  const display=d.edited.at(-1).body.content;
  assert.ok(display.includes('Mở bát <t:'+Math.ceil(round.revealAt/1000)+':R>'));
  const count=d.edited.length;
  for(const ms of [1000,1000,1000,999]) {
    await step(ms);
    const s=await db.read('1');
    assert.equal(s.round.phase,'rolling');
    assert.equal(s.users[7].balance,4500);
    assert.equal(board.caption(s,now),display);
    assert.equal(d.edited.length,count);
  }
  await step(1);
  const result=await db.read('1');
  assert.equal(result.round.phase,'result');
  assert.equal(result.round.nextAt,round.revealAt+6000);
  assert.equal(result.users[7].recent.length,1);
  assert.equal(d.edited.length,count+1);
  await step(5999);
  assert.equal((await db.read('1')).round.phase,'result');
  await step(1);
  const next=(await db.read('1')).round;
  assert.equal(next.id,ref.id+1);
  assert.equal(next.endAt,now+59000);
  assert.equal(d.sent.length,1);
});

test('restart during rolling waits only until the saved revealAt and keeps the original dice',async t=>{
  const open=json(t),d=discord();
  const {round}=await open().update('1',s=>{
    const r=game.next(s,'2','3',t0);
    game.choose(s,r,'7','tai',500,t0);
    const faces=[5,4,3];
    game.advance(s,r.endAt,()=>faces.shift());
  });
  let now=round.revealAt-1750;
  const db=open(),svc=createService({store:db,now:()=>now,render:async(s,at)=>({content:board.caption(s,at)})});
  t.mock.timers.enable({apis:['setTimeout']});
  await svc.start(d.client);
  now+=1749;t.mock.timers.tick(1749);
  await new Promise(resolve=>process.nextTick(resolve));
  assert.equal(d.edited.length,0);
  assert.equal((await db.read('1')).round.revealAt,round.revealAt);
  now++;t.mock.timers.tick(1);
  await new Promise(resolve=>process.nextTick(resolve));
  const s=await db.read('1');
  assert.equal(d.edited.length,1);
  assert.equal(s.round.phase,'result');
  assert.deepEqual(s.round.dice,[5,4,3]);
  assert.equal(s.users[7].balance,5500);
});

test('web reveal follows server time after tab visibility changes and SSE reconnects, even with device skew',async t=>{
  const {JSDOM}=require('jsdom'),table=require('../src/dashboard/table');
  const s=game.initial(),r=game.next(s,'2','3',t0);
  game.advance(s,r.endAt,()=>4);
  let elapsed=100,serverTime=r.endAt,frame,events,hidden=false;
  const {window}=new JSDOM(require('../src/dashboard/tableView').html(),{
    url:'https://bot.example.org/taixiu/1',runScripts:'dangerously',pretendToBeVisual:true,
    beforeParse(w) {
      w.Date.now=()=>serverTime+8*3600000;
      w.performance.now=()=>elapsed;
      w.requestAnimationFrame=fn=>{frame=fn;};
      Object.defineProperty(w.document,'hidden',{get:()=>hidden});
      w.EventSource=class {constructor(){events=this;this.readyState=1;} close(){this.readyState=2;}};
      w.fetch=async()=>{
        const data=table.model(s,'7',serverTime);
        elapsed+=60; // 30 ms mỗi chiều.
        return {ok:true,json:async()=>data};
      };
    },
  });
  t.after(()=>window.close());
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const clock=()=>window.document.getElementById('clock').textContent;
  await flush();
  assert.equal(clock(),'4');
  const first=events;
  hidden=true;window.document.onvisibilitychange();
  assert.equal(first.readyState,2);
  serverTime=r.endAt+980;
  hidden=false;window.document.onvisibilitychange();
  await flush();
  assert.notEqual(events,first);
  assert.equal(clock(),'3'); // 980 + 30 ms đã qua giây đầu.
  events.onerror();
  serverTime=r.endAt+2500;
  events.onmessage({data:'ready'});
  await flush();
  assert.equal(clock(),'2');
  elapsed+=500;frame();
  assert.equal(clock(),'1');
  elapsed+=1000;serverTime=r.revealAt;frame();
  await flush();
  assert.equal(clock(),'•••');
  assert.ok(window.document.getElementById('faces').hidden);
  game.advance(s,serverTime);
  events.onmessage({data:'update'});
  await flush();
  assert.equal(clock(),'12 điểm');
  assert.equal(window.document.getElementById('errbox').textContent,'');
});

test('dashboard preview shows the opening countdown on rolling without posting anything',t=>{
  const {JSDOM}=require('jsdom'),view=require('../src/dashboard/casinoView');
  const {window}=new JSDOM(view.html,{runScripts:'outside-only'});
  t.after(()=>window.close());
  window.eval('const $=id=>document.getElementById(id),G="1",api=()=>{throw Error("unexpected request");},toast=()=>{};'+view.script);
  const phase=window.document.getElementById('tx-phase');
  phase.value='rolling';
  phase.dispatchEvent(new window.Event('input',{bubbles:true}));
  assert.match(window.document.getElementById('tx-hint').textContent,/Mở bát sau 4 giây/);
  window.document.getElementById('tx-seconds').value='59';
  for(const mode of ['personal','large']) {
    phase.value=mode;
    phase.dispatchEvent(new window.Event('input',{bubbles:true}));
    assert.match(window.document.getElementById('tx-hint').textContent,/⏱️ Còn 59 giây\n.*Ví của bạn/s);
  }
});

test('history is settled once, survives restart and shows only the viewer’s own stake and balance',async t=>{
  const open=json(t), db=open(), table=require('../src/dashboard/table');
  const s=await db.update('1',state=>{
    const r=game.next(state,'2','3',t0);
    game.choose(state,r,'7','tai',500,t0);
    game.choose(state,r,'8','xiu',100,t0);
    const faces=[5,4,3];
    game.advance(state,r.endAt,()=>faces.shift());
  });
  assert.deepEqual(s.history,[]);
  assert.deepEqual(table.model(s,'7',s.round.endAt).history,[]);
  await db.update('1',state=>game.advance(state,state.round.revealAt));
  await db.update('1',state=>game.advance(state,state.round.revealAt));
  const saved=await open().read('1');
  assert.deepEqual(saved.history,[{id:1,dice:[5,4,3],result:'tai',settledAt:t0+63000,
    totals:{tai:{total:500,count:1},xiu:{total:100,count:1}}}]);
  const own=table.model(saved,'7',t0+64000),other=table.model(saved,'8',t0+64000);
  assert.deepEqual(own.history,other.history);
  assert.equal(own.recent[0].balanceAfter,5500);
  assert.equal(other.recent[0].balanceAfter,4900);
  assert.doesNotMatch(JSON.stringify(own),/4900|bets|users/);
  assert.equal(table.model(saved,'9',t0+64000).recent.length,0);
  const {view}=require('../src/casino/history');
  const win=view(saved,'7').embeds[0];
  assert.match(win.title,/Phiên #1 · Tài thắng/);
  assert.match(win.description,/5 \+ 4 \+ 3 = 12 điểm/);
  assert.match(win.description,/<t:\d+:T>/);
  assert.match(win.fields[0].value,/1 người · 500 Coin/);
  assert.match(win.fields.at(-1).name,/Trúng \+500 Coin/);
  assert.match(win.fields.at(-1).value,/5\.500 Coin/);
  assert.match(view(saved,'8').embeds[0].fields.at(-1).name,/Trượt -100 Coin/);
  assert.match(view(saved,'9').embeds[0].fields.at(-1).value,/không tham gia/);
});

test('Discord history is ephemeral, paginates by ID across new rounds, and never edits the shared message',async t=>{
  const s=game.initial();
  for(let i=0;i<50;i++) {
    const at=t0+Math.floor(i/20)*86400000+i*69000;
    const r=game.next(s,'2','3',at);
    game.choose(s,r,'7','tai',50,at);
    dice(s,3,3,3);
  }
  const current=game.next(s,'2','3',t0+3*86400000);
  t.mock.method(store,'read',async()=>s);
  const writes=t.mock.method(store,'update',()=>{throw Error('history must be read-only');});
  const request={guildId:'1',channelId:'2',user:{id:'7'},message:{id:'3'},
    async deferReply(opts){assert.equal(opts.flags,MessageFlags.Ephemeral);},
    async editReply(body){return body;}};
  const first=await ui.handle({...request,customId:'tx:'+current.id+':history'});
  assert.match(first.embeds[0].title,/Phiên #50 · Bộ ba/);
  assert.match(first.embeds[0].fields.at(-1).name,/Hoàn 50 Coin/);
  const menu=first.components[0].toJSON().components[0];
  assert.equal(menu.options.length,10);
  assert.equal(menu.options[0].value,'50');
  assert.equal(menu.options[9].value,'41');
  const buttons=first.components[1].toJSON().components;
  assert.ok(buttons[1].disabled);
  let updates=0;
  const navigate=(customId,values)=>ui.handle({...request,customId,values,
    message:{id:'private',flags:{has:f=>f===MessageFlags.Ephemeral}},
    async deferReply(){throw Error('unexpected extra message');},async deferUpdate(){updates++;}});
  const older=await navigate(buttons[0].custom_id);
  assert.match(older.embeds[0].title,/Phiên #40 /);
  assert.match(older.embeds[0].footer.text,/Trang 2\/5/);
  const newer=await navigate(older.components[1].toJSON().components[1].custom_id);
  assert.match(newer.embeds[0].title,/Phiên #50 /);
  game.choose(s,current,'7','tai',50,t0+3*86400000);
  dice(s,1,1,1);
  assert.equal(s.history.length,50);
  assert.equal(s.users[7].recent.length,50);
  const detail=await navigate(menu.custom_id,['41']);
  assert.match(detail.embeds[0].title,/Phiên #41 /);
  assert.match(detail.embeds[0].fields.at(-1).name,/Hoàn 50 Coin/);
  const expired=await navigate(menu.custom_id,['1']);
  assert.match(expired.content,/không còn/);
  assert.deepEqual(expired.embeds,[]);
  assert.match((await navigate(buttons[2].custom_id)).embeds[0].title,/Phiên #51 /);
  assert.equal(updates,5);
  const wrongChannel=await ui.handle({...request,channelId:'4',customId:'tx:51:history'});
  assert.match(wrongChannel.content,/Bảng đã chuyển/);
  const d=discord();
  const privatePanel={...request,guild:d.guild,channelId:'4',customId:'tx:51:history:3',
    message:{id:'private',flags:{has:f=>f===MessageFlags.Ephemeral}}};
  assert.match((await ui.handle(privatePanel)).embeds[0].title,/Phiên #51 /);
  d.channel.permissionsFor=()=>({has:()=>false});
  assert.match((await ui.handle(privatePanel)).content,/Bảng đã chuyển/);
  const stats=await ui.handle({...request,customId:'tx:51:stats'});
  assert.equal(stats.content.match(/Hoàn 50 Coin/g).length,10);
  assert.equal(writes.mock.callCount(),0);
});

test('history handles empty and legacy rounds without inventing totals, timestamps or balances',async()=>{
  const {view}=require('../src/casino/history'),s=game.initial();
  const r=game.next(s,'2','3',t0);
  assert.match(view(s,'7').content,/Chưa có phiên/);
  const panel=await ui.personal(s,'7','1','2',t0,true);
  assert.ok(panel.components.some(row=>row.toJSON().components.some(c=>c.label==='Lịch sử')));
  dice(s,2,3,4);
  const boardResult=await board.payload(s,r.revealAt,'1');
  assert.ok(boardResult.components[0].toJSON().components.some(c=>c.label==='Lịch sử'));
  assert.match(view(s,'7').embeds[0].fields[0].value,/0 người · 0 Coin/);
  delete s.history[0].settledAt;
  delete s.history[0].totals;
  const legacy=view(s,'7').embeds[0];
  assert.match(legacy.description,/2 \+ 3 \+ 4 = 9 điểm/);
  assert.match(legacy.description,/chưa lưu/);
  assert.doesNotMatch(JSON.stringify(legacy),/<t:|0 người|Số dư sau phiên|undefined|NaN/);
});

test('web history keeps the selected round on updates, opens from the trail, and handles eviction',async t=>{
  const {JSDOM}=require('jsdom'),table=require('../src/dashboard/table');
  const s=game.initial();
  function complete(i) {
    const when=t0+i*69000;
    const r=game.next(s,'2','3',when);
    if(!i) game.choose(s,r,'7','tai',500,when);
    dice(s,3,4,5);
  }
  const {window}=new JSDOM(require('../src/dashboard/tableView').html(),{
    url:'https://bot.example.org/taixiu/1',runScripts:'dangerously',pretendToBeVisual:true,
    beforeParse(w) {
      w.requestAnimationFrame=()=>{};
      w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
      w.HTMLDialogElement.prototype.close=function(){this.open=false;};
      w.fetch=async()=>({ok:true,json:async()=>table.model(s,'7',s.round.revealAt)});
      complete(0);
    },
  });
  t.after(()=>window.close());
  const el=id=>window.document.getElementById(id);
  const refresh=async()=>{
    window.dispatchEvent(new window.Event('online'));
    await new Promise(resolve=>setImmediate(resolve));
  };
  await new Promise(resolve=>setImmediate(resolve));
  el('history').click();
  assert.equal(el('round-list').value,'1');
  assert.equal(el('ledger-faces').querySelectorAll('.dot').length,12);
  assert.match(el('mine-balance').textContent,/5\.500 Coin/);
  complete(1);await refresh();
  assert.equal(el('round-list').value,'1');
  el('newer').click();
  assert.equal(el('round-list').value,'2');
  assert.match(el('mine-choice').textContent,/không tham gia/);
  el('ledger-close').click();
  el('trail').querySelector('button').click();
  assert.equal(el('round-list').value,'1');
  for(let i=2;i<=50;i++) complete(i);
  await refresh();
  assert.ok(el('ledger-detail').hidden);
  assert.match(el('ledger-empty').textContent,/không còn/);
  el('newest').click();
  assert.equal(el('round-list').value,'51');
  assert.equal(el('round-list').options.length,50);
  assert.equal(el('errbox').textContent,'');
});

test('public table starts before music and recovers a missing channel on the next bet',async t=>{
  const d=discord(),db=json(t)();
  const svc=createService({store:db,now:()=>t0,render:async()=>({})});
  t.mock.timers.enable({apis:['setTimeout']});
  const ref=await svc.open(d.guild,d.channel,true);
  expectCountdown(d.sent[0].body.content,59);
  d.guild.channels.cache.clear();
  d.guild.channels.fetch=async id=>{
    assert.equal(id,'2');
    d.guild.channels.cache.set(id,d.channel);
    return d.channel;
  };
  await db.update('1',s=>game.choose(s,ref,'7','xiu',200,t0));
  svc.betsChanged('1');
  t.mock.timers.tick(0);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(d.edited.length,1);
  expectCountdown(d.edited[0].body.content,59);
  assert.match(d.edited[0].body.content,/Xỉu · 200 Coin/);
  assert.equal((await db.read('1')).round.endAt,ref.endAt);
  assert.equal(d.sent.length,1);
});

async function panelFixture(t,currency) {
  const db=json(t)(),d=discord();
  if (currency) await db.update('1',s=>{s.config.currency=currency;});
  let now=t0;
  t.mock.timers.enable({apis:['setTimeout']});
  t.mock.method(Date,'now',()=>now);
  const render=t.mock.method(require('../src/casino/art'),'render',async()=>Buffer.from('test'));
  const svc=createService({store:db,now:()=>now});
  await svc.start(d.client);
  const ref=await svc.open(d.guild,d.channel,true);
  for(const key of ['read','update']) t.mock.method(store,key,db[key]);
  for(const key of ['open','showPanel','betsChanged','clockReport']) t.mock.method(service,key,svc[key]);

  function view(uid,action='personal') {
    const list=[];
    const reply={id:'private'+uid,flags:{has:f=>f===MessageFlags.Ephemeral}};
    const i={guildId:'1',guild:d.guild,channelId:'2',channel:d.channel,user:{id:uid},
      memberPermissions:{has:()=>true},customId:'tx:1:'+action,message:{id:ref.messageId},
      async deferReply(body){assert.equal(body.flags,MessageFlags.Ephemeral);},
      async deferUpdate(){this.deferred=true;},
      async editReply(body){list.push(body);return reply;},
      webhook:{async editMessage(id,body){assert.equal(id,'@original');list.push(body);}}};
    return {i,list,reply};
  }
  const step=async ms=>{
    now+=ms;t.mock.timers.tick(ms);
    await new Promise(resolve=>setImmediate(resolve));
  };
  return {db,d,svc,ref,step,view,render};
}

test('wallet, large text and /taixiu tick together with only text and keep the original attachment',async t=>{
  const {db,d,step,view,ref,render}=await panelFixture(t);
  await db.update('1',s=>{game.wallet(s,'7',day).balance=800;});
  await step(9250);
  const wallet=view('7'),large=view('8','large'),slash=view('9');
  await ui.handle(wallet.i);
  await ui.handle(large.i);
  const command=require('../src/commands/fun/taixiu');
  assert.equal(command.data.toJSON().name,'taixiu');
  assert.equal(command.data.toJSON().dm_permission,false);
  await command.execute(slash.i);
  const reads=t.mock.method(db,'update',db.update);
  assert.match(wallet.list[0].content,/Ví của bạn · 800 Coin/);
  assert.doesNotMatch(large.list[0].content,/800 Coin/);
  assert.equal(wallet.list[0].files[0].name,'raptor.gif');
  assert.ok(!Object.hasOwn(wallet.list[0].files[0],'description'));
  assert.deepEqual(large.list[0].files,[]);
  for(let n=50;n>=1;n--) {
    if(n!==50) await step(n===49?750:1000);
    for(const {list} of [wallet,large,slash]) {
      assert.equal(list.length,51-n);
      if(n===50) expectCountdown(list[0].content,n);
      else expectText(list.at(-1),n);
    }
    expectText(d.edited.at(-1).body,n);
    assert.equal(render.mock.callCount(),3);
  }
  assert.equal(reads.mock.callCount(),0);
  await step(1000);
  assert.match(wallet.list.at(-1).content,/Đã khóa lựa chọn/);
  assert.equal(wallet.list.at(-1).files[0].name,'rolling.gif');
  assert.equal(wallet.list.at(-1).components.length,2);
  await step(3999);
  assert.equal(wallet.list.length,51);
  await step(1);
  assert.equal(wallet.list.at(-1).files[0].name,'raptor.webp');
  await step(6000);
  assert.match(wallet.list.at(-1).content,/Phiên #2/);
  await step(1000);
  for(const {list} of [wallet,large,slash]) {
    assert.equal(list.length,54);
    expectText(list.at(-1),58);
  }
  assert.ok(d.edited.every(({body})=>!/Ví của bạn|800 Coin/.test(body.content)));
});

test('refresh and modal reuse the deadline, keep balances private and retire superseded views',async t=>{
  const {ref,d,step,view}=await panelFixture(t);
  const {i,list,reply}=view('7');
  await ui.handle(i);
  await step(1000);
  const large=view('7','large');
  await ui.handle({...large.i,message:reply,customId:'tx:1:large:'+ref.messageId});
  await step(1000);
  assert.equal(list.length,2);
  assert.equal(large.list.length,2);
  expectText(large.list.at(-1),57);
  const invalid=view('8');
  invalid.reply.id=ref.messageId;
  await ui.handle(invalid.i);
  const nonPrivate=view('9');
  nonPrivate.reply.flags.has=()=>false;
  await ui.handle(nonPrivate.i);
  const modal=view('7');
  await ui.handle({...modal.i,message:reply,isFromMessage:()=>true,
    customId:'tx:1:confirm:'+ref.messageId+':5000:large',
    fields:{getTextInputValue:()=>'500',getStringSelectValues:()=>['tai']}});
  await step(1000);
  assert.equal(large.list.length,2);
  assert.equal(modal.list.length,2);
  assert.equal(modal.list[0].files,undefined);
  expectCountdown(modal.list[0].content,57);
  expectText(modal.list.at(-1),56);
  assert.match(modal.list[0].content,/Ví của bạn · 4\.500 Coin.*Đã chọn/s);
  assert.doesNotMatch(d.edited.at(-1).body.content,/4\.500/);
  assert.equal(invalid.list.length,1);
  assert.equal(nonPrivate.list.length,1);
});

test('wallet refresh and stake confirmation keep the same GIF and only change personal text and controls',async t=>{
  const {ref,d,step,view,render}=await panelFixture(t);
  const {i,list,reply}=view('7');
  await ui.handle(i);
  assert.equal(render.mock.callCount(),2);
  await ui.handle({...i,message:reply,customId:'tx:1:personal:'+ref.messageId});
  await ui.handle({...i,message:reply,isFromMessage:()=>true,
    customId:'tx:1:confirm:'+ref.messageId+':5000:personal',
    fields:{getTextInputValue:()=>'500',getStringSelectValues:()=>['tai']}});
  for(const body of list.slice(1)) {
    assert.equal(body.files,undefined);
    assert.equal(body.attachments,undefined);
  }
  assert.equal(list.at(-1).components.length,2);
  await step(0);
  await step(1000);
  expectText(list.at(-1),58);
  assert.match(list.at(-1).content,/Ví của bạn · 4\.500 Coin.*Đã chọn/s);
  assert.doesNotMatch(d.edited.at(-1).body.content,/4\.500/);
  assert.equal(render.mock.callCount(),2);
});

test('slow or closed private panels cannot stall public totals or replay intermediate bets',async t=>{
  const {step,view,d,ref,db,svc}=await panelFixture(t);
  const slow=view('7'),other=view('8');
  let release;
  slow.i.webhook.editMessage=async(id,body)=>{
    slow.list.push(body);
    if(slow.list.length===2) await new Promise(resolve=>{release=resolve;});
    else throw Object.assign(new Error('closed'),{code:10008});
  };
  await ui.handle(slow.i);
  await ui.handle(other.i);
  async function bet(uid) {
    const state=await db.update('1',s=>game.choose(s,ref,uid,'tai',100,Date.now()));
    svc.betsChanged('1',state);
    await step(1000);
  }
  await bet('10');
  await bet('11');
  await bet('12');
  assert.equal(slow.list.length,2);
  assert.equal(other.list.length,4);
  assert.match(d.edited.at(-1).body.content,/Tài · 300 Coin/);
  release();await step(0);
  assert.equal(slow.list.length,2);
  await step(1000);
  assert.equal(slow.list.length,3);
  assert.match(slow.list.at(-1).content,/Tài · 300 Coin/);
  await bet('13');
  assert.equal(slow.list.length,3);
  assert.match(other.list.at(-1).content,/Tài · 400 Coin/);
  expectText(other.list.at(-1),54);
});

test('private watching ends on a result, can be renewed, and stops on shutdown',async t=>{
  const {step,view,svc,d}=await panelFixture(t);
  const {i,list,reply}=view('7','large');
  await ui.handle(i);
  for(let n=1;n<=4;n++) {
    await step(59000);
    await step(4000);
    assert.match(list.at(-1).content,new RegExp('Phiên #'+n));
    if(n<4) assert.doesNotMatch(list.at(-1).content,/Bấm \*\*Làm mới/);
    await step(6000);
  }
  assert.match(list.at(-1).content,/Bấm \*\*Làm mới/);
  const total=list.length;
  await step(1000);
  assert.equal(list.length,total);
  await ui.handle({...i,message:reply,customId:'tx:4:large:100'});
  await step(1000);
  assert.match(list.at(-1).content,/Phiên #5/);
  expectText(list.at(-1),57);
  await svc.configure(d.guild,{...game.defaults,channelId:'2',enabled:false});
  assert.deepEqual(list.at(-1).components,[]);
  assert.match(list.at(-1).content,/Bảng đã đóng/);
  await step(10000);
  assert.equal(list.length,total+3);
});

test('settlement never DMs web or restored bets, pays once and keeps balances private',async t=>{
  const db=json(t)(),d=discord();
  t.mock.timers.enable({apis:['setTimeout']});
  const direct=[];
  d.client.users={async send(uid,body) {
    direct.push({uid,...body});
    if(uid==='11') throw new Error('private messages blocked');
  }};
  const now=t0+63000;
  const svc=createService({store:db,now:()=>now,render:async(s,at)=>({content:board.caption(s,at)})});
  await svc.start(d.client);
  await db.update('1',s=>{
    const r=game.next(s,'2','3',t0);
    for(const [uid,side,amount] of [['7','tai',500],['8','xiu',5000],['9','tai',100],['10','xiu',150],['11','tai',200]]) {
      game.choose(s,r,uid,side,amount,t0);
    }
    // Phục hồi một phiên cũ đã chốt xúc xắc.
    Object.assign(r,{phase:'rolling',dice:[5,4,3],revealAt:now});
  });


  const warn=t.mock.method(console,'warn',()=>{});
  await Promise.all([svc.tick('1'),svc.tick('1')]);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(direct,[]);
  assert.ok(d.edited.every(e=>!e.body.content.includes('Số dư')));
  assert.equal(warn.mock.callCount(),0);
  const saved=await db.read('1');
  assert.equal(saved.history.length,1);
  assert.deepEqual(['7','8','9','10','11'].map(uid=>saved.users[uid].balance),[5500,0,5100,4850,5200]);
  assert.equal(saved.users['11'].balance,5200);
  assert.equal(saved.users['11'].recent.length,1);
  assert.doesNotMatch(JSON.stringify(saved),/webhook|followUp|interaction/);
});

// ── 1.0.47 · Coin là tiền tệ duy nhất ──────────────────────────────────────
test('1.0.47 currency: coins() gắn đúng nhãn, config mặc định Coin và từ chối tiền tệ lạ',()=>{
  for(const c of ['Coin','Xu','¥','VND']) assert.equal(game.coins(1234,c),'1.234 '+c);
  assert.equal(game.coins(1234),'1.234 Coin');
  assert.deepEqual(game.CURRENCIES,['Coin','Xu','¥','VND']);
  assert.equal(game.DEFAULT_CURRENCY,'Coin');
  const s=game.initial();
  assert.equal(s.config.currency,'Coin');
  assert.equal(s.config.checkInMode,'fixed');
  // Tiền tệ lạ → về Coin, không ném (bản ghi cũ thiếu currency vẫn chạy).
  assert.equal(game.config({...s.config,currency:'BTC'}).currency,'Coin');
  assert.equal(game.config({...s.config}).currency,'Coin');
  assert.equal(game.config({...s.config,currency:'¥'}).currency,'¥');
  // checkInConfig cũng gắn nhãn tiền tệ vào thông báo lỗi.
  assert.throws(()=>game.config({...s.config,base:0,currency:'VND'}),/VND/);
});
test('1.0.47 currency: ví Coin cộng/trừ qua currency, sàn 0, BXH đọc từ ví',async t=>{
  const db=json(t)();
  // currency dùng store mặc định — trỏ nó sang store test của test này.
  const {store:realStore}=require('../src/casino/store');
  const origRead=realStore.read,origUpdate=realStore.update;
  t.after(()=>{realStore.read=origRead;realStore.update=origUpdate;});
  realStore.read=db.read;realStore.update=db.update;
  // Chưa mở ví: chỉ đọc, tính bằng 5.000 khởi điểm, không tạo ví.
  assert.equal(await currency.getBalance('1','7'),5000);
  assert.equal(await currency.addCoins('1','7',250),5250);
  assert.equal(await currency.addCoins('1','7',-300),4950);
  assert.equal(await currency.addCoins('1','7',-99999),0); // sàn 0
  assert.equal(await currency.addCoins('1','8',1000),6000);
  assert.equal(await currency.format(1234,'¥'),'1.234 ¥');
  assert.deepEqual(await currency.getTopCoins('1',10),[
    {rank:1,userId:'8',coins:6000},
  ]);
  assert.equal(await currency.getCurrency('1'),'Coin');
  // Đổi nhãn hiển thị (chỉ nhãn, số dư không đổi).
  await db.update('1',s=>{s.config.currency='Xu';});
  assert.equal(await currency.getCurrency('1'),'Xu');
  assert.equal(await currency.format(100,'Xu'),'100 Xu');
  assert.equal(await currency.getBalance('1','7'),0);
});
test('1.0.47 quests: nhiệm vụ checkin thay daily, thưởng Coin qua ví',async t=>{
  const db=json(t)();
  isolatedQuests(t);
  const gid='991',uid='991';
  // currency dùng store mặc định — trỏ nó sang store test của test này.
  const {store:realStore}=require('../src/casino/store');
  const origRead=realStore.read,origUpdate=realStore.update;
  t.after(()=>{realStore.read=origRead;realStore.update=origUpdate;});
  realStore.read=db.read;realStore.update=db.update;
  // Không còn nhiệm vụ daily, chỉ còn checkin.
  assert.ok(quests.DEFS.some(d=>d.id==='checkin'));
  assert.ok(!quests.DEFS.some(d=>d.id==='daily'));
  // Chưa điểm danh: quest checkin chưa xong.
  let p=await quests.getProgress(gid,uid);
  assert.equal(p.checkin,false);
  // Điểm danh qua casino → quest checkin hoàn thành, +30 Coin.
  await db.update(gid,s=>game.claim(s,uid,t0));
  const done=await quests.onCheckIn(gid,uid);
  assert.equal(done?.completed?.id,'checkin');
  assert.equal(done.completed.reward,30);
  assert.equal(await currency.getBalance(gid,uid),5100+30);
  p=await quests.getProgress(gid,uid);
  assert.equal(p.checkin,true);
  // Điểm danh lần 2 cùng ngày không trả thưởng quest nữa.
  const again=await quests.onCheckIn(gid,uid);
  assert.equal(again.completed,null);
  assert.equal(await currency.getBalance(gid,uid),5130);
});
test('1.0.47 migration: dry-run không ghi gì, chạy thật cộng 1:1 rồi về 0, chạy lại không đổi',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'raptor-mig-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(dir,'casino'));
  fs.writeFileSync(path.join(dir,'social.json'),JSON.stringify({
    '1':{'7':{rep:2,points:5,credits:350},'8':{rep:0,points:0,credits:0},'9':{rep:1,points:0,credits:1200}},
  }));
  const run=(args)=>new Promise((resolve,reject)=>{
    execFile(process.execPath,[path.join(__dirname,'../scripts/migrate-credits-to-coin.js'),...args],
      {cwd:path.join(__dirname,'..'),env:{...process.env,MONGODB_URI:'invalid-uri-for-json-test'}},(e,stdout,stderr)=>e?reject(new Error(stderr||e.message)):resolve(stdout));
  });
  const dry=await run(['--dry-run','--data-dir',dir]);
  assert.match(dry,/Tìm thấy 2 người có credits, tổng 1\.550 credits/);
  assert.match(dry,/\[dry\] 1 7: 5\.000 Coin \+ 350 credits → 5\.350 Coin/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'social.json'),'utf8'))['1']['7'].credits,350);
  assert.ok(!fs.existsSync(path.join(dir,'casino','1.json')));
  const real=await run(['--data-dir',dir]);
  assert.match(real,/đã chuyển 1\.550 Coin cho 2 người/);
  const social=JSON.parse(fs.readFileSync(path.join(dir,'social.json'),'utf8'));
  assert.equal(social['1']['7'].credits,0);
  assert.equal(social['1']['9'].credits,0);
  const wallet=JSON.parse(fs.readFileSync(path.join(dir,'casino','1.json'),'utf8'));
  assert.equal(wallet.users['7'].balance,5350); // 5.000 khởi điểm + 350
  assert.equal(wallet.users['9'].balance,6200); // 5.000 khởi điểm + 1.200
  const again=await run(['--data-dir',dir]);
  assert.match(again,/Không còn credits nào > 0/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'casino','1.json'),'utf8')).users['7'].balance,5350);
});

test('Coin transfer resumes after interruption, preserves existing wallets and rejects changed credits', async t=>{
  const {transfer}=require('../scripts/migrate-credits-to-coin');
  const open=json(t),db=open();
  await db.update('1',s=>{game.wallet(s,'7',day).balance=40;});
  const entry={guildId:'1',userId:'7',credits:350},entries=[entry];
  const opts={store:db,entries,log:()=>{},clear:async()=>{throw Error('interrupted');}};
  await assert.rejects(transfer(opts),/interrupted/);
  assert.equal((await open().read('1')).users[7].balance,390);
  let cleared=0;
  const resume={...opts,store:open(),clear:async()=>{cleared++;}};
  await transfer({...resume,dry:true});
  assert.equal(cleared,0);
  await transfer(resume);
  assert.equal(cleared,1);
  assert.equal((await open().read('1')).users[7].balance,390);
  await assert.rejects(transfer({...resume,entries:[{...entry,credits:351}]}),/Biên nhận/);
  assert.equal(cleared,1);
  assert.equal((await db.read('2')).users[7],undefined);
});

test('Coin debit rechecks available funds on each write, including simultaneous purchases',async t=>{
  const db=json(t)();
  t.mock.method(store,'update',db.update);
  const results=await Promise.all([1,2].map(()=>currency.spendCoins('1','7',4000)));
  assert.deepEqual(results,[{paid:true,balance:1000},{paid:false,balance:1000}]);
  for(const invalid of [-1,0,0.2,Infinity]) await assert.rejects(currency.spendCoins('1','7',invalid));
  assert.equal((await db.read('1')).users['7'].balance,1000);
});

test('quest rewards survive interrupted progress writes and concurrent requests without double payment',async t=>{
  const db=json(t)();
  isolatedQuests(t);
  t.mock.method(store,'update',db.update);
  const jsonStore=require('../src/utils/jsonStore');
  jsonStore.writeJsonAtomic.mock.mockImplementationOnce(()=>{throw Error('interrupted');});
  await assert.rejects(quests.onCheckIn('1','7'),/interrupted/);
  assert.equal((await db.read('1')).users[7].balance,5030);
  await quests.onCheckIn('1','7');
  assert.equal((await db.read('1')).users[7].balance,5030);
  assert.equal((await quests.getProgress('1','7')).rewarded.checkin,true);
  await Promise.all(Array.from({length:21},()=>quests.bumpChat('1','7')));
  assert.equal((await db.read('1')).users[7].balance,5080);
});

test('Mongo migration retries a version conflict and recovers a missing clear without double credit',async()=>{
  const {transfer}=require('../scripts/migrate-credits-to-coin');
  let doc, writes=0, cleared=0;
  const collection={
    findOne:async()=>structuredClone(doc),
    async replaceOne(filter,s) {
      writes++;
      if(!doc) {
        doc=game.initial();
        game.wallet(doc,'7',day).balance=100;
        doc.version++;
        throw Object.assign(new Error('duplicate'),{code:11000});
      }
      assert.equal(filter.version,doc.version);
      doc=structuredClone(s);
      return {matchedCount:1};
    }
  };
  const mongo={isMongo:()=>true,mongoose:{connection:{collection:()=>collection}}};
  const opts={entries:[{guildId:'1',userId:'7',credits:350}],store:createStore('',mongo),
    log:()=>{},clear:async()=>{cleared++;}};
  await transfer({...opts,dry:true});
  assert.equal(writes,0);
  assert.equal(cleared,0);
  await assert.rejects(transfer({...opts,clear:async()=>{throw Error('stopped');}}),/stopped/);
  assert.equal(doc.users[7].balance,450);
  await transfer({...opts,store:createStore('',mongo)});
  assert.equal(doc.users[7].balance,450);
  assert.equal(writes,2);
  assert.equal(cleared,1);
});

test('one private Coin wallet for check-in, shop, gacha and quests even without a game board',async t=>{
  const db=json(t)();
  isolatedQuests(t);
  t.mock.method(store,'update',db.update);
  t.mock.method(store,'read',db.read);
  t.mock.method(require('../src/utils/activity'),'record',async()=>{});
  t.mock.method(require('../src/utils/guildSettings'),'getGuildSettings',async()=>({
    shopItems:[{id:'item',name:'Thẻ',price:500}],
    gachaCfg:{cost:100,prizes:[{name:'Vé',weight:1}]}
  }));
  await db.update('1',s=>{s.config.enabled=false;s.config.currency='Xu';});
  const replies=[];
  const i={guildId:'1',user:{id:'7'},guild:{members:{fetch:async()=>({})}},
    deferReply:async p=>assert.equal(p.flags,MessageFlags.Ephemeral),editReply:async p=>p,
    reply:async p=>{assert.equal(p.flags,MessageFlags.Ephemeral);replies.push(p);}};
  assert.match((await ui.handle(i,'diemdanh')).embeds[0].description,/5\.130 Xu/);
  for(const [cmd,sub] of [['economy/shop','list'],['economy/shop','buy'],['economy/gacha','info'],['economy/gacha','open'],['fun/quests','']]){
    i.options={getSubcommand:()=>sub,getString:()=>'item'};
    await require('../src/commands/'+cmd).execute(i);
    const bal=await currency.getBalance('1','7');
    assert.ok(replies.at(-1).embeds[0].data.description.includes(game.coins(bal,'Xu')));
  }
  assert.equal(await currency.getBalance('1','7'),4530);
  assert.equal(await currency.getBalance('2','7'),5000);
});

test('chosen currency survives the first countdown edit and a bet, including the dashboard preview',async t=>{
  const {db,d,ref,svc,step}=await panelFixture(t,'¥');
  await step(1000);
  expectText(d.edited.at(-1).body,58);
  assert.match(d.edited.at(-1).body.content,/Tài · 0 ¥/);
  const state=await db.update('1',s=>game.choose(s,ref,'7','tai',100,Date.now()));
  svc.betsChanged('1',state);
  await step(1000);
  expectText(d.edited.at(-1).body,57);
  assert.match(d.edited.at(-1).body.content,/Tài · 100 ¥/);
  const art=require('../src/casino/art');
  art.render.mock.mockImplementation(async s=>s.config.currency);
  assert.equal(await routes.preview('result',59,'VND'),'VND');
  await assert.rejects(routes.preview('open',59,'invalid'),/không hợp lệ/);
});

test('Discord Coin distribution: owner or Administrator only, including self gifts and giveaway coin',async t=>{
  const db=json(t)(),d=discord(),user={id:'6',bot:false};
  t.mock.method(store,'read',db.read);
  t.mock.method(store,'update',db.update);
  t.mock.method(require('../src/utils/activity'),'record',async()=>{});
  const draw=t.mock.method(service,'startDraw',async()=>({id:'777',url:'https://example.org'}));
  const give=require('../src/commands/fun/tangcoin'),raffle=require('../src/commands/giveaway/giveaway');
  d.guild.ownerId='1';
  d.guild.members.fetch=async id=>({id,user});
  let grants=new Set([P.ManageGuild,P.ManageRoles,P.ManageChannels]);
  const replies=[];
  const i={guild:d.guild,guildId:d.guild.id,user,id:'101',memberPermissions:{has:p=>grants.has(p)},
    member:{roles:{highest:{position:999}}},channel:{guildId:'1',permissionsFor:()=>({has:()=>true})},
    options:{getSubcommand:()=>'coin',getUser:()=>user,getString:()=>null,getChannel:()=>null,
      getInteger:key=>key==='winners'?3:50_000_000},
    deferReply:async opts=>assert.equal(opts.flags,MessageFlags.Ephemeral),
    editReply:async body=>replies.push(body.content||body)};
  await give.execute(i);
  await raffle.execute(i);
  assert.equal(draw.mock.callCount(),0);
  assert.equal(replies.length,2);
  for(const msg of replies) assert.match(msg,/Administrator/);
  assert.deepEqual((await db.read('1')).users,{});
  grants=new Set([P.Administrator]);
  assert.throws(()=>prizes.admin({...i,guildId:'77'}),/Administrator/);
  await give.execute(i);
  assert.equal((await db.read('1')).users[6].balance,50_005_000);
  await give.execute(i);
  assert.match(replies.at(-1),/đã được xử lý/);
  await raffle.execute(i);
  assert.equal(draw.mock.callCount(),1);
  assert.equal(draw.mock.calls[0].arguments[1].amount,50_000_000);
  grants.clear();
  d.guild.ownerId=user.id;
  await give.execute({...i,id:'102'});
  assert.equal((await db.read('1')).users[6].balance,100_005_000);
  await raffle.execute(i);
  assert.equal(draw.mock.callCount(),2);
});

test('Dashboard rechecks Administrator on each gift, binds self to session and hides transactions from managers',async t=>{
  const d=discord(),db=json(t)();
  t.mock.method(store,'read',db.read);
  t.mock.method(store,'update',db.update);
  t.mock.method(require('../src/utils/activity'),'record',async()=>{});
  const draw=t.mock.method(service,'startDraw',async()=>({id:'77'}));
  const express=require('express'),app=express();
  app.use(express.json());
  routes.mount(app,(req,res,next)=>{req.session={user:{id:'6'}};next();},()=>d.client);
  const {base,fetch}=await localHttp(t,app);
  const url=base+'/dashboard/api/guilds/1/casino';
  const post=data=>fetch(url+'/prize',{method:'POST',headers:{'Content-Type':'application/json','X-Raptor-Action':'casino'},body:JSON.stringify(data)});
  let administrator=false;
  d.guild.ownerId='1';
  d.guild.members.fetch=async q=>{
    if(typeof q==='object')assert.deepEqual(q,{user:'6',force:true});
    const id=q.user||q;
    return {id,user:{id,bot:false},roles:{highest:{position:99}},permissions:{has:p=>
      [P.ManageRoles,P.ManageGuild].includes(p)||(administrator && p===P.Administrator)}};
  };
  const gift={type:'self',recipient:'77',amount:50_000_000,requestId:'selftest1',host:'77',admin:true};
  const raffle={type:'draw',channelId:'2',amount:4_000_000,count:3,duration:10};
  for(const body of [gift,{...gift,type:'gift'},raffle])assert.equal((await post(body)).status,403);
  assert.equal(draw.mock.callCount(),0);
  assert.deepEqual((await db.read('1')).users,{});
  administrator=true;
  assert.equal((await post(gift)).status,200);
  assert.equal((await post(gift)).status,400);
  assert.equal((await post({...gift,type:'gift',recipient:'6',requestId:'direct123'})).status,200);
  const s=await db.read('1');
  assert.equal(s.users[6].balance,100_005_000);
  assert.equal(s.users[77],undefined);
  const adminView=await (await fetch(url)).json();
  assert.equal(adminView.admin,true);
  assert.equal(adminView.activity.length,2);
  assert.equal(adminView.activity[0].recipient,'6');
  assert.equal(adminView.remaining,undefined);
  administrator=false;
  assert.equal((await post({...gift,requestId:'new-request'})).status,403);
  const managerView=await (await fetch(url)).json();
  assert.equal(managerView.admin,false);
  assert.deepEqual(managerView.activity,[]);
  d.guild.ownerId='6';
  assert.equal((await post({...gift,type:'gift',requestId:'direct124'})).status,200);
  assert.equal((await db.read('1')).users[77].balance,50_005_000);
  assert.equal((await post(raffle)).status,200);
  assert.equal(draw.mock.callCount(),1);
});

test('web transfer checks session, member access and policy, binds confirmed amount and never exposes the other balance',async t=>{
  const d=discord(),db=json(t)(),settings={};
  for(const key of ['read','update']) t.mock.method(store,key,db[key]);
  t.mock.method(require('../src/utils/commandPolicy'),'readPolicy',async()=>settings);
  d.guild.members.cache=new Map();
  d.guild.members.fetch=async({user:id})=>({id,user:{id,username:'Minh',bot:id==='9'}});
  let access=true;
  d.channel.permissionsFor=()=>({has:()=>access});
  await db.update('1',s=>game.next(s,'2','3'));
  const express=require('express'),app=express();
  app.use(express.json());
  app.use((req,res,next)=>{req.session={user:{id:req.get('X-Test-User')}};next();});
  require('../src/dashboard/table').mount(app,()=>d.client);
  const {base,fetch}=await localHttp(t,app);
  const url=base+'/taixiu/1';
  const headers={'Content-Type':'application/json','X-Raptor-Action':'casino','X-Test-User':'7'};
  const post=(body,extra={})=>fetch(url+'/action',{method:'POST',headers:{...headers,...extra},body:JSON.stringify(body)});
  const html=await (await fetch(url,{headers})).text();
  assert.match(html,/id="history"[^>]*>Lịch sử<\/button><button id="transfer"/);
  const request={action:'previewTransfer',uid:'10',recipient:'8',amount:2000};
  assert.equal((await post(request,{'Sec-Fetch-Site':'cross-site'})).status,403);
  assert.equal((await post({...request,recipient:'9'})).status,409);
  const preview=await (await post(request)).json();
  assert.equal(preview.remaining,3000);
  assert.equal(preview.username,'Minh');
  assert.ok(!preview.balance);
  const confirm={action:'confirmTransfer',id:preview.id,recipient:'10',uid:'10',amount:1};
  assert.equal((await post(confirm,{'X-Test-User':'8'})).status,409);
  settings.disabledCommands=['chuyencoin'];
  assert.equal((await post(confirm)).status,403);
  assert.equal((await (await fetch(url+'/state',{headers})).json()).canTransfer,false);
  settings.disabledCommands=[];
  access=false;
  assert.equal((await post(confirm)).status,403);
  access=true;
  assert.deepEqual((await db.read('1')).users,{});
  const receipt=await (await post(confirm)).json();
  assert.deepEqual(receipt,{recipient:'8',amount:2000,label:'Coin',balance:3000});
  assert.equal((await post(confirm)).status,409);
  const saved=await db.read('1');
  assert.equal(saved.users['8'].balance,7000);
  assert.equal(saved.users['7'].balance,3000);
  assert.ok(!saved.users['10']);
  assert.doesNotMatch(await (await fetch(url+'/state',{headers})).text(),/transfers|7000 Coin/);
});
