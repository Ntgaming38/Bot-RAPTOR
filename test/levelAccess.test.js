const {test}=require('node:test');
const assert=require('node:assert/strict');
const express=require('express');
const {once}=require('node:events');
const db=require('../src/db');
const settings=require('../src/utils/guildSettings');
const dashboard=require('../src/dashboard');

function discord(){
  const sent=[],guild={id:'80',name:'Gaming',ownerId:'20',members:{me:{}},channels:{cache:new Map()}};
  const target={id:'81',guildId:guild.id,type:0,permissionsFor:()=>({has:()=>true}),
    send:async body=>sent.push(body)};
  guild.channels.cache.set(target.id,target);
  const client={guilds:{cache:new Map([[guild.id,guild]])},isReady:()=>true,application:{owner:{id:'10'}}};
  return {guild,target,client,sent};
}

async function mount(t,client) {
  const app=express();
  dashboard.setClient(client);
  app.use((req,res,next)=>{
    const id=req.get('X-User');
    if(id) req.session={user:{id,username:'Member',guilds:id==='20'?[{id:'80',permissions:'32'}]:[]}};
    next();
  });
  dashboard.mount(app);
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();dashboard.setClient(null);});
  await once(server,'listening');
  return (id,path,body)=>fetch('http://127.0.0.1:'+server.address().port+'/dashboard/api/'+path,{
    method:body?'PUT':'GET',headers:{'Content-Type':'application/json',...(id?{'X-User':id}:{})},
    body:body?JSON.stringify(body):undefined,
  });
}

test('only bot owner sees joined names and IDs, without inheriting guild management access',async t=>{
  const {client}=discord(),prev=process.env.BOT_OWNER_ID;
  t.after(()=>{if(prev===undefined)delete process.env.BOT_OWNER_ID;else process.env.BOT_OWNER_ID=prev;});
  process.env.BOT_OWNER_ID='99';
  client.guilds.cache.set('30',{id:'30',name:'AAA <test>',ownerId:'10',members:['private']});
  const request=await mount(t,client),list=id=>request(id,'owner/guilds');
  assert.equal((await list()).status,401);
  for(const id of ['10','20','42'])assert.equal((await list(id)).status,403);
  const response=await list('99');
  assert.match(response.headers.get('Cache-Control'),/no-store/);
  assert.deepEqual(await response.json(),{guilds:[{id:'30',name:'AAA <test>'},{id:'80',name:'Gaming'}]});
  assert.equal((await request('99','guilds/80/settings')).status,403);
  delete process.env.BOT_OWNER_ID;
  assert.equal((await list('10')).status,200);
  assert.equal((await list('20')).status,403);
  client.application.owner={id:'100',ownerId:'11'};
  assert.equal((await list('100')).status,403);
  assert.equal((await list('11')).status,200);
  client.isReady=()=>false;
  assert.equal((await list('11')).status,503);
});

test('leveling requires explicit opt-in and a writable channel in the same guild',async t=>{
  const {client,guild,target,sent}=discord();
  let record=null;
  t.mock.method(db,'isMongo',()=>true);
  t.mock.method(db.GuildSettings,'findOne',()=>({lean:async()=>record}));
  t.mock.method(db.GuildSettings,'updateOne',async (_,patch)=>{
    record=new db.GuildSettings({guildId:guild.id,...record,...patch.$set}).toObject();
  });
  const request=await mount(t,client),save=body=>request('20','guilds/80/settings',body);
  const initial=await (await save()).json();
  assert.equal(initial.levelEnabled,false);
  assert.equal(initial.levelUpChannelId,null);
  assert.equal((await request('10','guilds/80/settings',{levelEnabled:true})).status,403);
  assert.equal((await save({levelEnabled:'false'})).status,400);
  for(const channel of [{id:'1',type:2},{id:'2',guildId:'90'},{id:'3',permissionsFor:()=>({has:()=>false})}]) {
    guild.channels.cache.set(channel.id,{...target,...channel});
    assert.equal((await save({levelEnabled:true,levelUpChannelId:channel.id})).status,400);
  }
  assert.equal((await save({levelUpChannelId:'404'})).status,400);
  assert.equal((await save({levelEnabled:true,levelUpMessage:true,levelUpChannelId:'81'})).status,200);
  await save({xpMin:5});
  const persisted=await (await save()).json();
  assert.equal(persisted.levelEnabled,true);
  assert.equal(persisted.levelUpChannelId,'81');
  assert.deepEqual(sent,[]);
  await save({levelUpChannelId:null});
  assert.equal((await (await save()).json()).levelUpChannelId,null);
});

test('chat and voice award XP only when enabled and never fall back to another channel or DM',async t=>{
  const {client,guild,target,sent}=discord(), cfg={voiceXpEnabled:true,voiceXpPerMin:10,levelUpMessage:true};
  const other=[],user={id:'8',tag:'Test',bot:false},member={id:user.id,user,voice:{},send:async body=>other.push(body)};
  const message={guild,author:user,member,content:'sample',channelId:'9',channel:{send:async body=>other.push(body)}};
  guild.channels.cache.set('15',{id:'15',isVoiceBased:()=>true,members:new Map([[member.id,member]])});
  t.mock.method(settings,'getGuildSettings',async()=>cfg);
  const levels=require('../src/utils/levels');
  const chat=t.mock.method(levels,'addXp',async()=>({leveled:true,level:2}));
  const voice=t.mock.method(levels,'addXpAmount',async()=>({leveled:true,level:3}));
  t.mock.method(levels,'applyLevelRewards',async()=>{});
  t.mock.method(require('../src/utils/activity'),'record',async()=>{});
  for(const name of ['bumpChat','bumpVoice']) t.mock.method(require('../src/utils/quests'),name,async()=>null);
  t.mock.method(require('../src/utils/automod'),'checkAutomod',async()=>false);
  t.mock.method(require('../src/utils/customCommands'),'handleMessage',async()=>true);
  t.mock.method(require('../src/casino/service').service,'onChat',()=>{});
  const event=require('../src/events/messageCreate');
  const {tickVoiceXp}=require('../src/utils/voiceXp');
  const tick=async()=>{await event.execute(message);await tickVoiceXp(client);};
  await tick();
  cfg.levelEnabled=false;
  await tick();
  assert.equal(chat.mock.callCount(),0);assert.equal(voice.mock.callCount(),0);
  cfg.levelEnabled=true;
  await tick();
  assert.equal(chat.mock.callCount(),1);assert.equal(voice.mock.callCount(),1);
  assert.deepEqual(sent,[]);
  cfg.levelUpChannelId='81';
  await tick();
  assert.equal(sent.length,2);
  assert.match(sent[0].content,/level 2/);
  assert.match(sent[1].content,/level 3/);
  cfg.levelUpMessage=false;
  await tick();
  cfg.levelUpMessage=true;
  target.permissionsFor=()=>({has:()=>false});
  await tick();
  guild.channels.cache.delete('81');
  await tick();
  assert.equal(sent.length,2);
  assert.deepEqual(other,[]);
});

test('disabled levels also pause scheduled leaderboards and prevent public rank replies',async t=>{
  t.mock.method(settings,'getGuildSettings',async()=>({levelEnabled:false}));
  const client={guilds:{fetch:async()=>assert.fail('Không được tìm kênh khi đã tắt')}};
  t.mock.method(db,'isMongo',()=>true);
  t.mock.method(db.LeaderboardSettings,'findOne',()=>({lean:async()=>({channelId:'81'})}));
  assert.equal(await require('../src/utils/leaderboardSettings').updateLeaderboardChannel(client,'80'),null);
  const {MessageFlags}=require('discord.js');
  const i={guildId:'80',options:{getSubcommand:()=>'show'},reply:async p=>p};
  for(const name of ['rank','leaderboard','setxp','setlevel']) {
    const body=await require('../src/commands/level/'+name).execute(i);
    assert.equal(body.flags,MessageFlags.Ephemeral);
    assert.match(body.content,/đang tắt/);
  }
  assert.equal(require('../src/utils/telegramControl')._test.togglePatch('leveling',{},true),null);
});

test('AI server settings require a manager, cannot enable external services and preserve existing customizations',async t=>{
  const {client}=discord(), old=process.env.AI_ALLOW_EXTERNAL;
  t.after(()=>{if(old===undefined) delete process.env.AI_ALLOW_EXTERNAL;else process.env.AI_ALLOW_EXTERNAL=old;});
  delete process.env.AI_ALLOW_EXTERNAL;
  let st={aiChatCfg:{provider:'gemini',enabled:true,persona:'Tự nhiên',model:'custom'}};
  t.mock.method(settings,'getGuildSettings',async()=>st);
  t.mock.method(settings,'saveGuildSettings',async(gid,patch)=>{assert.equal(gid,'80');st={...st,...patch};});
  t.mock.method(require('../src/utils/aiLocal'),'status',async()=>({model:'local',ready:true}));
  const request=await mount(t,client), save=body=>request('20','guilds/80/aichat',body);
  assert.equal((await request('10','guilds/80/aichat',{enabled:true})).status,403);
  assert.equal((await (await save()).json()).provider,'local');
  for(const provider of ['gemini','bridge'])assert.equal((await save({provider})).status,403);
  assert.equal((await save({channelId:'1'})).status,400);
  assert.equal((await save({actions:'false'})).status,400);
  assert.equal((await save({channelId:'81',actions:false,memory:false,tone:'formal'})).status,200);
  const cfg=await (await save()).json();
  assert.equal(cfg.enabled,true);assert.equal(cfg.external,false);
  assert.equal(cfg.actions,false);assert.equal(cfg.memory,false);
  assert.equal(cfg.channelId,'81');assert.equal(cfg.tone,'formal');
  assert.equal(cfg.persona,'Tự nhiên');
  assert.equal(cfg.local.ready,true);
});

test('Only the bot owner can explicitly install the pinned local model, even for a server admin',async t=>{
  const {client}=discord(),request=await mount(t,client),local=require('../src/utils/aiLocal');
  const prev=process.env.BOT_OWNER_ID;
  delete process.env.BOT_OWNER_ID;
  t.after(()=>{if(prev==null) delete process.env.BOT_OWNER_ID;else process.env.BOT_OWNER_ID=prev;});
  t.mock.method(local,'canInstall',()=>true);
  const activate=t.mock.method(local,'enable',async()=>({phase:'checking'}));
  const confirm={confirm:'qwen3:0.6b'};
  assert.equal((await request(null,'owner/ai',confirm)).status,401);
  assert.equal((await request('20','owner/ai',confirm)).status,403);
  assert.equal((await request('10','owner/ai',{confirm:'other'})).status,400);
  assert.equal(activate.mock.callCount(),0);
  const response=await request('10','owner/ai',confirm);
  assert.equal(response.status,202);
  assert.equal((await response.json()).local.phase,'checking');
  assert.equal(activate.mock.callCount(),1);
  assert.deepEqual(activate.mock.calls[0].arguments,[]);
});

test('Model comparisons and switches require bot ownership and a valid tested model',async t=>{
  const {client}=discord(),request=await mount(t,client),local=require('../src/utils/aiLocal');
  const prev=process.env.BOT_OWNER_ID;
  process.env.BOT_OWNER_ID='10';
  t.after(()=>{if(prev==null) delete process.env.BOT_OWNER_ID;else process.env.BOT_OWNER_ID=prev;});
  const select=t.mock.method(local,'selectModel',name=>name==='qwen3:4b-instruct');
  const compare=t.mock.method(local,'compareModels',()=>true);
  t.mock.method(local,'status',async()=>({model:'qwen3:1.7b',pending:{model:'qwen3:4b-instruct'}}));
  for(const body of [{select:'qwen3:4b-instruct'},{confirm:'compare-1.7b-4b'}]){
    assert.equal((await request(null,'owner/ai',body)).status,401);
    assert.equal((await request('20','owner/ai',body)).status,403);
    assert.equal((await request('10','owner/ai',body)).status,202);
  }
  assert.equal(select.mock.callCount(),1);
  assert.equal(compare.mock.callCount(),1);
  assert.equal((await request('10','owner/ai',{select:'not-approved'})).status,409);
});

test('VPS status and idle-only AI restart require bot ownership even for a guild owner',async t=>{
  const {client}=discord(),request=await mount(t,client);
  const prev=process.env.BOT_OWNER_ID;
  process.env.BOT_OWNER_ID='10';
  t.after(()=>{if(prev==null)delete process.env.BOT_OWNER_ID;else process.env.BOT_OWNER_ID=prev;});
  const snapshot=t.mock.method(require('../src/utils/botOperations'),'snapshot',async()=>({ai:{ready:true}}));
  const restart=t.mock.method(require('../src/utils/aiLocal'),'restart',()=>true);
  let active=1,waiting=1;
  t.mock.method(require('../src/utils/aiChat'),'workload',()=>({active,waiting}));
  const body={confirm:'restart-ai'};
  for(const [id,code] of [[null,401],['20',403]]){
    assert.equal((await request(id,'owner/operations')).status,code);
    assert.equal((await request(id,'owner/ai',body)).status,code);
  }
  assert.equal(snapshot.mock.callCount(),0);
  const result=await request('10','owner/operations');
  assert.match(result.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await result.json(),{ai:{ready:true}});
  assert.equal((await request('10','owner/ai',body)).status,409);
  active=0;
  assert.equal((await request('10','owner/ai',body)).status,409);
  waiting=0;
  assert.equal(restart.mock.callCount(),0);
  assert.equal((await request('10','owner/ai',body)).status,202);
  assert.equal(restart.mock.callCount(),1);
});
