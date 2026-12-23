const {test}=require('node:test');
const assert=require('node:assert/strict');
const {MessageFlags}=require('discord.js');
const ai=require('../src/utils/aiChat');
const vps=require('../src/utils/aiVps');
const actions=require('../src/utils/aiActions');
const panel=require('../src/utils/panelActions');
const settings=require('../src/utils/guildSettings');
const {store}=require('../src/casino/store');
const game=require('../src/casino/game');

let seq=0;
function setup(t,config={}){
  const old={...process.env};
  const env={AI_VPS_ENABLED:'true',AI_VPS_KEY:'private-test', AI_VPS_URL:'https://model.example.test/v1',AI_VPS_MODEL:'unit-vps'};
  Object.assign(process.env,env);
  t.after(()=>{for(const key of Object.keys(env))if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];});
  const st={aiChatCfg:{provider:'vps',enabled:true,channelId:'20',...config}};
  t.mock.method(settings,'getGuildSettings',async()=>st);
  const replies=[],client={user:{id:'42'},commands:new Map()};
  const guild={id:String(700+(++seq)),name:'Nhóm thử',memberCount:9,members:{me:{voice:{}},cache:new Map()},channels:{cache:new Map()}};
  t.after(()=>ai.clearGuild(guild.id));
  let clock=Date.now();
  t.mock.method(Date,'now',()=>clock);
  const reply=async body=>{replies.push(body);return body;};
  const author={id:'15',username:'An'};
  const msg={client,guild,author,member:{permissions:{has:()=>false}},id:'29',channelId:'20',channel:{sendTyping:async()=>{}},reply};
  async function ask(content,overrides={}){
    clock+=5000;
    const n=replies.length;
    const done=await ai.maybeReply({...msg,content,...overrides},st);
    return done&&replies.length>n ? replies.at(-1) : null;
  }
  const jump=ms=>{clock+=ms;};
  return {st,replies,ask,jump,client,guild,msg};
}

test('default off ignores legacy credentials, old guild choices, mentions and chat actions',async t=>{
  const {ask,st}=setup(t);
  const net=t.mock.method(global,'fetch',async()=>{throw Error('unexpected request');});
  for(const provider of ['local','gemini','bridge',undefined]){
    st.aiChatCfg.provider=provider;
    assert.equal(await ask('Xin chào'),null);
    assert.equal(await ask('Mở nhạc đi'),null);
    assert.equal(actions.canUse(st,'20'),false);
  }
  st.aiChatCfg.provider='vps';
  process.env.AI_VPS_ENABLED='false';
  assert.deepEqual(vps.health(),{status:'off',local:false});
  assert.equal(await ask('Tôi còn bao nhiêu Coin?'),null);
  assert.equal(await ask('Chào RAPTOR'),null);
  assert.equal((await require('../src/commands/music/aidj').suggestions(st,'chill','1')).source,'Gợi ý có sẵn');
  assert.equal(net.mock.callCount(),0);
});

test('remote request uses only server-owned settings, has no tool calls or key leaks and does not run output',async t=>{
  const {ask,st}=setup(t,{model:'old',url:'https://untrusted.test',tone:'playful'});
  const request=t.mock.method(global,'fetch',async(url,req)=>{
    assert.equal(url,'https://model.example.test/v1/chat/completions');
    assert.equal(req.redirect,'error');
    assert.equal(req.headers.Authorization,'Bearer private-test');
    const body=JSON.parse(req.body);
    assert.equal(body.model,'unit-vps');
    assert.match(body.messages[0].content,/dí dỏm/i);
    assert.equal(body.messages.at(-1).content,'Xin chào');
    assert.equal(body.tools,undefined);
    assert.doesNotMatch(req.body,/private-test|untrusted|old/);
    return Response.json({choices:[{message:{content:'Mở nhạc đi @everyone'}}]});
  });
  const run=t.mock.method(actions,'handle',async()=>false);
  assert.equal((await ask('Xin chào')).content,'Mở nhạc đi everyone');
  assert.equal(run.mock.callCount(),0);
  assert.equal(request.mock.callCount(),1);
  assert.doesNotMatch(JSON.stringify(ai.cfgOf(st)),/private-test|model.example|untrusted/);
  assert.match((await ask('a'.repeat(2001))).content,/chia thành/);
  assert.equal(request.mock.callCount(),1);
});

test('a missing, insecure or invalid connection never sends a chat request',async t=>{
  const {ask}=setup(t);
  const request=t.mock.method(global,'fetch',async()=>{throw Error('unexpected request');});
  for (const [key,value] of [['KEY',''],['MODEL',''],['URL',''],['URL','http://model.test/v1'],['URL','https://a:b@x.test'],['URL','https://x.test/?token=1'],['ENABLED','false']]) {
    const k='AI_VPS_'+key,prev=process.env[k];
    process.env[k]=value;
    assert.equal(vps.configured(),false);
    assert.equal(await ask('Mở nhạc đi'),null);
    process.env[k]=prev;
  }
  assert.equal(request.mock.callCount(),0);
});

test('remote errors never trigger other providers or echo private response bodies',async t=>{
  const {ask,guild}=setup(t);
  const net=t.mock.method(global,'fetch',async()=>new Response('sensitive upstream text',{status:503}));
  const reply=await ask('Xin chào');
  assert.match(reply.content,/mất kết nối/);
  assert.doesNotMatch(reply.content,/sensitive/);
  assert.equal(net.mock.callCount(),1);
  assert.deepEqual(ai.getHistory(ai.conversationKey(guild.id,'20','15')),[]);
});

test('nickname, preferred address and interests are isolated per user, guild and channel, expire and reset',async t=>{
  const {ask,st,guild,jump}=setup(t,{channelId:null});
  t.mock.method(vps,'chat',async()=>'Chào');
  const say=(text,opts={})=>ask(text,{mentions:{users:new Set(['42'])},...opts});
  await say('Xưng em, gọi tôi là Sư Phụ nhé');
  await say('Mình thích đọc sách');
  assert.match((await say('Tên mình là gì?')).content,/Sư Phụ/);
  assert.match((await say('Mình thích gì?')).content,/đọc sách/);
  for(const other of [{author:{id:'22'}},{channelId:'99'},{guild:{id:'9'}}])
    assert.doesNotMatch((await say('Tên mình là gì?',other)).content,/Sư Phụ/);
  await say('Quên mình đi');
  assert.equal(ai.getHistory(ai.conversationKey(guild.id,'20','15')).length,0);
  assert.doesNotMatch((await say('Mình thích gì?')).content,/đọc sách/);
  await say('Gọi tôi là Nam');
  jump(30*60_000);
  assert.doesNotMatch((await say('Tên tôi là gì?')).content,/Nam/);
  await say('Gọi tôi là Hoa');
  ai.clearHistory(guild.id,'20');
  assert.doesNotMatch((await say('Tên tôi là gì?')).content,/Hoa/);
  st.aiChatCfg.memory=false;
  await say('Gọi mình là Bông');
  assert.doesNotMatch((await say('Tôi tên gì?')).content,/Bông/);
  assert.deepEqual(ai.getHistory(ai.conversationKey(guild.id,'20','15')),[]);
});

test('no replies to bots, webhooks, disabled AI, another channel or an untagged message outside a dedicated channel',async t=>{
  const {ask,st}=setup(t);
  t.mock.method(vps,'chat',async()=>'Chào');
  for(const overrides of [{author:{id:'6',bot:true}},{webhookId:'2'},{channelId:'21',mentions:{users:new Set(['42'])}}])
    assert.equal(await ask('Tôi còn bao nhiêu Coin?',overrides),null);
  st.aiChatCfg.channelId=null;
  assert.equal(await ask('Chào'),null);
  const mentions={users:new Set(['42'])};
  assert.match((await ask('<@42> chào',{mentions})).content,/Chào/);
  st.disabledCommands=['ai'];
  assert.equal(await ask('<@42> chào',{mentions}),null);
  st.disabledCommands=[];
  st.maintenanceGroups=['ai'];
  assert.equal(await ask('<@42> chào',{mentions}),null);
  st.maintenanceGroups=[];
  st.aiChatCfg.enabled=false;
  assert.equal(await ask('<@42> chào',{mentions}),null);
});

test('changing channel or clearing memory while a reply is being generated discards the stale answer',async t=>{
  const {ask,st,guild,replies}=setup(t);
  let ready,finish;
  t.mock.method(vps,'chat',()=>new Promise(resolve=>{finish=resolve;ready();}));
  for(const mode of ['reset','channel']){
    const started=new Promise(resolve=>{ready=resolve;});
    const task=ask('Chuyện hôm qua');
    await started;
    if(mode==='channel')st.aiChatCfg.channelId='21';
    else ai.clearHistory(guild.id,'20');
    finish('Tin trả lời cũ');
    await task;
    assert.deepEqual(replies,[]);
    assert.deepEqual(ai.getHistory(ai.conversationKey(guild.id,'20','15')),[]);
  }
});

test('wallet is owner-only and private, querying check-in status never claims or spends Coin',async t=>{
  const {ask,client,guild,st}=setup(t);
  const wallet=game.initial();
  game.wallet(wallet,'15',game.periods(Date.now()).day).balance=7824;
  const update=t.mock.method(store,'update',async(g,fn)=>{assert.equal(g,guild.id);assert.equal(fn(wallet),false);return wallet;});
  t.mock.method(require('../src/utils/quests'),'listFor',async()=>[]);
  client.commands.set('coin',require('../src/commands/fun/coin'));
  for(const text of ['Hôm nay tôi điểm danh chưa?','Tôi còn bao nhiêu Coin?']){
    const body=await ask(text);
    assert.doesNotMatch(JSON.stringify(body),/7824|7\.824/);
    assert.equal(body.components[0].toJSON().components[0].custom_id,'rp:15:ask:coin');
  }
  assert.equal(update.mock.callCount(),0);
  const click=async id=>{
    let sent;
    const capture=async body=>{sent=body;};
    await panel.handle({customId:'rp:15:ask:coin',user:{id},guildId:guild.id,channelId:'20',
    reply:capture,deferReply:async b=>assert.equal(b.flags,MessageFlags.Ephemeral),editReply:capture},client);
    return sent;
  };
  assert.match((await click('77')).content,/không hợp lệ/);
  assert.equal(update.mock.callCount(),0);
  assert.match((await click('15')).embeds[0].description,/7\.824 Coin/);
  st.disabledCommands=['coin'];
  assert.match((await click('15')).content,/đang tắt/);
  st.aiChatCfg.actions=false;
  assert.match((await click('15')).content,/không còn khả dụng/);
  assert.match((await ask('Mở nhạc Sơn Tùng đi')).content,/đang tắt/);
  assert.equal(update.mock.callCount(),1);
  assert.equal(wallet.users['15'].balance,7824);
});

test('Vietnamese song requests preserve accents and reject quoted or negated commands',()=>{
  for(const text of ['Raptor mở nhạc Sơn Tùng đi','Raptor ơi, bật bài Sơn Tùng nhé','phat nhac Sơn Tùng','Cho mình nghe Sơn Tùng'])
    assert.deepEqual(actions.parse(text),{cmd:'play',query:'Sơn Tùng'});
  for(const text of ['đừng mở nhạc Sơn Tùng','Mở nhạc được không?','Bạn có biết mở nhạc không','"Tạm dừng nhạc"','Hãy xử lý một phép tính','Ban người này','Mở bài văn nghị luận'])assert.equal(actions.parse(text),null);
  assert.equal(actions.parse('Ai đang đứng đầu bảng xếp hạng?'),'top');
  assert.equal(actions.parse('Điểm danh đi'),'diemdanh');
  assert.equal(actions.parse('mở bảng quản trị'),'moderation');
  assert.deepEqual(actions.parse('âm lượng 30%'),{cmd:'volume',volume:30});
});

test('music chat reuses actual voice and DJ checks and command restrictions, without a paid model',async t=>{
  const {ask,client,guild,msg,st}=setup(t);
  const active=[];
  const q={node:{setPaused:async v=>active.push(v),setVolume:async n=>active.push(n)}};
  client.player={nodes:{get:()=>q}};
  for(const name of ['pause','resume','volume'])client.commands.set(name,require('../src/commands/music/'+name));
  assert.match((await ask('Tạm dừng nhạc')).content,/voice/);
  msg.member.voice={channel:{id:'12'}};
  guild.members.me.voice={channel:{id:'13'}};
  assert.match((await ask('Tạm dừng nhạc')).content,/cùng kênh/);
  guild.members.me.voice.channel.id='12';
  st.musicDjRoleId='role';
  assert.match((await ask('Tạm dừng nhạc')).content,/DJ/);
  msg.member.roles={cache:new Set(['role'])};
  st.disabledCommands=['pause'];
  assert.match((await ask('Tạm dừng nhạc')).content,/đang tắt/);
  st.disabledCommands=[];
  assert.equal(active.length,0);
  await ask('Tạm dừng nhạc');await ask('Tiếp tục phát nhạc');await ask('Âm lượng 30%');
  assert.deepEqual(active,[true,false,30]);
  await ask('Âm lượng 9999%');
  assert.equal(active.length,3);
});

test('public server data is available offline and rules stop being visible when channel becomes private',async t=>{
  const {ask,guild}=setup(t);
  guild.roles={everyone:{}};
  let visible=true;
  guild.channels.cache.set('30',{id:'30',name:'nội-quy',type:0,permissionsFor:()=>({has:()=>visible}),
    messages:{fetch:async()=>new Map([['1',{content:'Không spam.'}]])}});
  assert.match((await ask('Nội quy server là gì?')).content,/Không spam/);
  visible=false;
  assert.doesNotMatch((await ask('Nội quy server là gì?')).content,/Không spam/);
  assert.match((await ask('Server có bao nhiêu thành viên?')).content,/9 thành viên/);
});

test('RAPTOR plays the requested song once and rechecks the channel after a slow search',async t=>{
  const {ask,guild,msg,client,st}=setup(t);
  const {join}=require('node:path'),fs=require('node:fs');
  const dir=fs.mkdtempSync(join(require('node:os').tmpdir(),'ai-music-'));
  require('../src/music/diag').__setFileForTest(join(dir,'diag.json'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const voice={id:'v',guild,permissionsFor:()=>({has:()=>true})};
  msg.member.voice={channelId:'v',channel:voice};
  guild.members.cache.set(msg.author.id,msg.member);
  client.commands.set('play',require('../src/commands/music/play'));
  const queries=[],targets=[];
  client.player={nodes:{get:()=>null},search:async query=>{
    queries.push(query);
    if(queries.length===2)st.aiChatCfg.channelId='999';
    return {tracks:[{url:'https://soundcloud.com/example/test'}]};
  },play:async(vc,target,options)=>{
    options.afterSearch({});
    targets.push([vc.id,target,options.requestedBy.id]);
    return {track:{title:'test'}};
  }};
  msg.react=async()=>{};
  msg.channel.send=async()=>null;
  await ask('Raptor mở nhạc Sơn Tùng đi');
  await ask('Bật bài Nắng ấm xa dần nhé');
  assert.deepEqual(queries,['Sơn Tùng','Nắng ấm xa dần']);
  assert.deepEqual(targets,[['v','https://soundcloud.com/example/test','15']]);
});

test('the user can forget their own chat even while on cooldown and other users retain theirs',async t=>{
  const {ask,msg,st}=setup(t);
  await ask('Gọi mình là Sen');
  await ask('Gọi mình là Rùa',{author:{id:'16'}});
  await ask('Tôi thích đọc truyện');
  assert.equal(await ai.maybeReply({...msg,content:'Quên mình đi'},st),true);
  assert.doesNotMatch((await ask('Tên tôi là gì?')).content,/Sen/);
  assert.match((await ask('Tên tôi là gì?',{author:{id:'16'}})).content,/Rùa/);
});

test('AI gives a concrete check-in explanation from guild config without changing a wallet',async t=>{
  const {ask,guild}=setup(t);
  const config={base:420,checkInMinutes:23,currency:'Xu',checkInMode:'fixed'};
  t.mock.method(store,'read',async gid=>{assert.equal(gid,guild.id);return {config};});
  const update=t.mock.method(store,'update',()=>assert.fail('wallet change'));
  const first=await ask('Điểm danh mỗi lần được bao nhiêu xu, phải chờ bao lâu?');
  assert.match(first.content,/420 Xu/);
  assert.match(first.content,/23 phút/);
  config.checkInMode='tiered';
  const second=await ask('Hướng dẫn điểm danh');
  assert.match(second.content,/420 Xu.*210 Xu.*42 Xu/);
  assert.equal(update.mock.callCount(),0);
  assert.equal(actions.parse('Top 3 cách học tiếng Nhật là gì?'),null);
  assert.equal(actions.parse('Nhiệm vụ của CPU là gì?'),null);
});

test('compound server questions cover all requested counts and exclude private voice',async t=>{
  const {ask,guild}=setup(t);
  guild.roles={everyone:{}};
  for(const [id,visible] of [['v1',true],['v2',false]]){
    guild.channels.cache.set(id,{id,type:2,permissionsFor:()=>({has:()=>visible})});
    guild.members.cache.set(id,{displayName:visible?'An':'Private',voice:{channelId:id},presence:{status:'online'}});
  }
  const body=await ask('Server có bao nhiêu thành viên, bao nhiêu người đang online và bao nhiêu người trong voice?');
  assert.match(body.content,/9 thành viên.*2 người đang online.*phòng thoại công khai có 1 người/s);
  assert.doesNotMatch(body.content,/Private/);
});

test('Money questions only open the wallet for direct balance requests',()=>{
  for(const text of ['RAPTOR ơi, tôi còn bao nhiêu tiền?', 'Xem ví của tôi', 'Tôi còn bao nhiêu Coin?', 'Mình có bao nhiêu tiền trong ví?'])
    assert.equal(actions.parse(text),'coin');
  for(const text of ['Mình có 120.000 đồng, mua 3 quyển vở giá 15.000 đồng mỗi quyển. Mình còn bao nhiêu tiền?', 'Mua một chiếc xe máy hết bao nhiêu tiền?', 'Tiền điện tháng này bao nhiêu tiền?'])
    assert.equal(actions.parse(text),null);
});

test('Split long answers at Discord boundaries without losing text, breaking emoji or reopening pings',async t=>{
  const {ask,replies,guild}=setup(t);
  const exact='A'.repeat(1900);
  assert.deepEqual(ai.splitAnswer(exact),[exact]);
  const answer='Mở đầu '+ '⚡🌏'.repeat(1600)+' @everyone đoạn cuối.';
  t.mock.method(vps,'chat',async()=>answer);
  await ask('Viết bài về Trái Đất');
  assert.ok(replies.length>=3);
  assert.equal(replies.map(r=>r.content).join(''),ai.sanitize(answer));
  assert.ok(replies.every(r=>r.content.length<=1900 && !/[\uD800-\uDBFF]$/.test(r.content) && !r.allowedMentions.parse.length && !r.allowedMentions.repliedUser));
  const turns=ai.getHistory(ai.conversationKey(guild.id,'20','15'));
  assert.equal(turns.length,2);
  assert.equal(turns[1].content,ai.sanitize(answer));
  const code='\x60\x60\x60js\n'+'let x = 1;\n'.repeat(440)+'\x60\x60\x60';
  const parts=ai.splitAnswer(code);
  assert.ok(parts.length>1 && parts.every(s=>s.startsWith('\x60\x60\x60js\n') && s.endsWith('\x60\x60\x60') && s.length<=1900));
});

test('Splitting stops if a channel is disabled before the next part',async t=>{
  const {ask,st,guild}=setup(t);
  let count=0;
  t.mock.method(vps,'chat',async()=>'x'.repeat(4200));
  await ask('Viết bài về Trái Đất',{reply:async()=>{count++;st.aiChatCfg.enabled=false;}});
  assert.equal(count,1);
  assert.equal(ai.getHistory(ai.conversationKey(guild.id,'20','15')).length,0);
});

test('Queue edits its own notice, updates position and removes cancelled jobs',async t=>{
  const {ask,guild}=setup(t);
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const timers=[],original=setTimeout;
  t.mock.method(global,'setTimeout',(fn,ms,...args)=>{
    if(ms!==1500)return original(fn,ms,...args);
    timers.push(fn);
    return {unref(){}};
  });
  let release,calls=0;
  t.mock.method(vps,'chat',async()=>++calls===1?new Promise(resolve=>{release=resolve;}):'Đã xong.');
  const events=[];
  const options=id=>({author:{id},reply:async body=>{
    events.push([id,body.content]);
    return {edit:async b=>events.push([id,b.content]),delete:async()=>events.push([id,'deleted'])};
  }});
  const a=ask('Bài học đầu tiên',options('26'));
  await flush();
  const b=ask('Bài học thứ hai',options('27'));
  const c=ask('Bài học thứ ba',options('28'));
  await flush();
  assert.equal(ai.workload().waiting,2);
  for(const fn of timers)fn();
  await flush();
  assert.match(events.find(([id])=>id==='28')[1],/\*\*2\*\*/);
  ai.clearHistory(guild.id,'20','27');
  await flush();
  assert.equal(ai.workload().waiting,1);
  assert.ok(events.some(([id,text])=>id==='27' && text==='deleted'));
  assert.match(events.filter(([id])=>id==='28').at(-1)[1],/\*\*1\*\*/);
  release('Hoàn thành.');
  await Promise.all([a,b,c]);
  await flush();
  assert.equal(calls,2);
  assert.equal(events.filter(([id])=>id==='28').at(-1)[1],'Đã xong.');
  assert.equal(ai.workload().active+ai.workload().waiting,0);
});

test('Remote chat includes four recent pairs, respects memory opt-out and keeps the new question',async t=>{
  const {ask,st}=setup(t);
  const calls=[];
  t.mock.method(global,'fetch',async(url,req)=>{
    calls.push(JSON.parse(req.body));
    return Response.json({choices:[{message:{content:'Mình đang đọc.'}}]});
  });
  for(let i=0;i<6;i++)await ask('Giải thích chủ đề số '+i);
  const body=calls.at(-1);
  assert.equal(body.max_tokens,768);
  assert.equal(body.messages.length,10);
  assert.equal(body.messages[1].content,'Giải thích chủ đề số 1');
  assert.equal(body.messages.at(-1).content,'Giải thích chủ đề số 5');
  st.aiChatCfg.memory=false;
  await ask('Giải thích chủ đề tiếp theo');
  assert.equal(calls.at(-1).messages.length,2);
});
