'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const express=require('express');
const {PermissionFlagsBits:flags,MessageFlags}=require('discord.js');
const {Ark,ERRORS,pins}=require('../src/ark/service');
const {mountArk}=require('../src/ark/routes');
const {DiscordArk,scoped,registerSeparate,payload}=require('../src/ark/discord');
const chooser=require('../src/dashboard/chooser');
const owner='1'.repeat(18),guild='2'.repeat(18),admin='3'.repeat(18),guest='4'.repeat(18);
const manager='5'.repeat(18),outside='6'.repeat(18),other='7'.repeat(18);
const map='ark-the-island',target='ark-ragnarok';
const env={GUILD_ID:guild,BOT_OWNER_ID:owner};
const snapshot={metrics:{cpu:60,ram:8.3,ramTotal:28,disk:56,diskTotal:145,address:'private'},
  maps:[{id:map,state:'online',players:[],pve:true,max:5,mods:[{id:'1234',enabled:true}],admin:'private'},
    {id:target,state:'exited',max:5}]};
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'raptor-ark-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  let clock=Date.now();
  const file=path.join(dir,'ark.json');
  const a=new Ark({file,env,now:()=>clock});
  const active=new Map([[owner,0n],[admin,flags.Administrator],[manager,flags.ManageGuild],[guest,0n]]);
  const g={id:guild,members:{async fetch({user,force,cache}){
    assert.ok(force&&!cache);
    if(!active.has(user))throw Error('not a member');
    return {id:user,user:{bot:false},guild:g,permissions:{has:bit=>!!(active.get(user)&bit)}};
  }}};
  const client={isReady:()=>true,user:{id:'9'.repeat(18)},guilds:{cache:new Map([[guild,g],[other,{id:other,ownerId:outside}]])}};
  return {a,client,active,file,advance:ms=>{clock+=ms;}};
}
async function paired(t){
  const f=fixture(t);
  const {token}=f.a.pair(f.a.beginPair());
  await f.a.poll(f.client,token,{snapshot});
  return {...f,token};
}

test('ARK disabled without both pins, slash never global or in another guild',async()=>{
  assert.equal(pins({}),null);
  assert.equal(pins({BOT_OWNER_ID:owner}),null);
  assert.equal(pins({...env,ARK_GUILD_ID:'invalid'}),null);
  const ark={pin:pins(env)};
  for(const gid of ['',null,other])assert.deepEqual(scoped([{name:'ark'}],gid,ark),[]);
  const commands=scoped([{name:'coin'}],guild,ark);
  assert.equal(commands[1].name,'ark');
  assert.ok(commands[1].options.some(x=>x.name==='panel'));
  const calls=[];
  const rest={post:(...args)=>calls.push(args)};
  await registerSeparate(rest,owner,guild,ark);
  await registerSeparate(rest,owner,null,ark);
  assert.equal(calls.length,1);
  assert.match(calls[0][0],new RegExp('/guilds/'+guild+'/commands$'));
  assert.equal(calls[0][1].body.name,'ark');
});
test('web roles require current membership, not a second guild, nickname grants or ManageGuild',async t=>{
  const {a,active,client,file}=fixture(t);
  for(const [id,role] of [[owner,'owner'],[admin,'admin'],[manager,null],[guest,null],[outside,null]]){
    assert.equal(await a.webRole(client,id),role);
    const html=chooser.html({id,username:'fixture'},[],role);
    assert.equal(html.includes('href="/dashboard/ark"'),!!role);
  }
  await assert.rejects(a.grant(client,outside,true));
  await assert.rejects(a.grant(client,Number(guest),true));
  await a.grant(client,guest,true);
  assert.equal(await a.webRole(client,guest),'guest');
  active.delete(guest);
  assert.equal(await a.webRole(client,guest),null);
  await a.grant(client,guest,false);
  active.set(guest,0n);
  assert.equal(await a.webRole(client,guest),null);
  active.set(admin,0n);
  assert.equal(await a.webRole(client,admin),null);
  assert.equal(await a.webRole({...client,isReady:()=>false},owner),null);
  assert.equal(fs.statSync(file).mode&0o777,0o600);
});
test('HTTP protects deep links, status, grants, actions, pairing, disconnect and cross-site writes',async t=>{
  const {a,client}=fixture(t);
  const app=express();
  app.set('trust proxy',1);app.use(express.json());
  app.use((req,res,next)=>{req.session={user:{id:req.get('actor'),guilds:[{id:guild,owner:true}]}};next();});
  mountArk(app,()=>client,a);
  const s=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>s.once('listening',resolve));
  t.after(()=>s.close());
  const base='http://127.0.0.1:'+s.address().port,api='/dashboard/api/ark/';
  const call=(id,op,q,extra={})=>fetch(base+(op.startsWith('/')?op:api+op),{
    method:q?'POST':'GET',body:q?JSON.stringify(q):undefined,
    headers:{actor:id||'','X-Forwarded-Proto':'https',Origin:'https://127.0.0.1:'+s.address().port,
      'Content-Type':'application/json','X-Raptor-Ark':'1',...extra}});
  assert.equal((await call(null,'status')).status,401);
  for(const id of [outside,manager,guest]){
    for(const endpoint of ['status','/dashboard/ark','/dashboard/ark/art.webp'])
      assert.equal((await call(id,endpoint)).status,403);
  }
  const q={id:guest,allow:true,actor:owner,role:'owner'};
  assert.equal((await call(owner,'access',q,{Origin:'https://untrusted.example'})).status,403);
  assert.equal((await call(owner,'access',q,{'X-Raptor-Ark':''})).status,403);
  assert.equal((await call(owner,'access',q)).status,200);
  for(const id of [admin,guest]){
    const status=await (await call(id,'status')).json();
    assert.equal(status.role,id===admin?'admin':'guest');
    for(const key of ['grants','history','agent','board'])assert.ok(!(key in status));
    const html=await (await call(id,'/dashboard/ark')).text();
    assert.ok(html.includes('CHỈ XEM'));
    assert.ok(!html.includes('id="ark-grant"'));
    for(const endpoint of ['access','action','pair','disconnect']){
      assert.equal((await call(id,endpoint,q)).status,403);
    }
  }
  assert.equal((await call(owner,'access',{id:guest,allow:false})).status,200);
  assert.equal((await call(guest,'status')).status,403);
  assert.equal((await call(owner,'/ark-agent/v1/poll',{})).status,403);
});
test('pairing expires once, credentials rotate, snapshots filter out private data',async t=>{
  const {a,client,file,advance}=fixture(t);
  const old=a.beginPair();
  advance(300001);
  assert.throws(()=>a.pair(old));
  const code=a.beginPair(),{token}=a.pair(code);
  assert.throws(()=>a.pair(code));
  assert.ok(!fs.readFileSync(file,'utf8').includes(token));
  await a.poll(client,token,{snapshot});
  assert.equal(a.view().fresh,true);
  assert.ok(!JSON.stringify(a.view('owner')).includes('private'));
  advance(90001);assert.deepEqual(a.view().maps,[]);
  assert.throws(()=>a.request(owner,'web',{action:'save',map}));
  const next=a.pair(a.beginPair());
  await assert.rejects(a.poll(client,token,{}));
  assert.deepEqual(new Ark({file,env:{...env,ARK_GUILD_ID:other}}).data.grants,[]);
  a.disconnect();
  await assert.rejects(a.poll(client,next.token,{}));
});
test('queue confirms exact operation and rechecks owner, then delivers only once',async t=>{
  const {a,client,active,token,advance}=await paired(t);
  const q={action:'switch',map,target,command:'never'};
  for(const id of [admin,guest,manager,outside])assert.throws(()=>a.request(id,'web',q));
  assert.throws(()=>a.request(owner,'web',{action:'shell',map}));
  assert.throws(()=>a.request(owner,'web',{action:'start',map:target}));
  const {confirm}=a.request(owner,'web',q);
  assert.throws(()=>a.request(owner,'discord',q,confirm));
  const stale=a.request(owner,'web',q);
  advance(46000);
  assert.throws(()=>a.request(owner,'web',q,stale.confirm));
  const next=a.request(owner,'web',q);
  const r=a.request(owner,'web',q,next.confirm);
  assert.throws(()=>a.request(owner,'web',q));
  const out=await Promise.all([a.poll(client,token,{}),a.poll(client,token,{})]);
  assert.equal(out.filter(x=>x.job).length,1);
  const job=out.find(x=>x.job).job;
  assert.equal(job.id,r.queued);assert.equal(job.command,undefined);
  await a.poll(client,token,{result:{id:r.queued,ok:true},snapshot});
  assert.equal(a.view('owner').history[0].status,'done');
  assert.throws(()=>a.request(owner,'web',q,next.confirm));
  a.request(owner,'web',{action:'save',map});
  active.delete(owner);
  assert.deepEqual(await a.poll(client,token,{}),{});
  assert.equal(a.view('owner').history[0].error,'denied');
});
test('occupied or unknown player list blocks disruption, no fallback to stale data',async t=>{
  const {a,client,token,advance}=await paired(t);
  for(const players of [['player'],null]){
    const v=structuredClone(snapshot);
    v.maps[0].players=players;
    await a.poll(client,token,{snapshot:v});
    for(const action of ['stop','restart','switch'])assert.throws(()=>a.request(owner,'web',{action,map,target}));
  }
  await a.poll(client,token,{snapshot});
  advance(80000);
  a.request(owner,'web',{action:'save',map});
  advance(12000);
  assert.deepEqual(await a.poll(client,token,{}),{});
  assert.equal(a.view('owner').history[0].error,'offline');
});
test('A1 renders image and 4 control rows, only owner in pinned guild may interact',async t=>{
  const {a,client}=await paired(t);
  const data=await payload(a.view(),map);
  assert.ok(data.files[0].attachment.length>10000);
  assert.deepEqual(data.components.map(r=>r.toJSON().components.length),[1,3,3,2]);
  const d=new DiscordArk(a);
  a.persist({board:{channel:'chan',message:'pinned',selected:map}});
  for(const [id,gid,msg] of [[admin,guild,'pinned'],[guest,guild,'pinned'],[owner,other,'pinned'],[owner,guild,'forged']]){
    let result;
    const i={guildId:gid,user:{id},customId:'ark:save:'+map,inGuild:()=>true,channelId:'chan',
      message:{author:client.user,id:msg},isChatInputCommand:()=>false,
      reply:async r=>{result=r;},editReply:async r=>{result=r;},deferReply:async()=>{i.deferred=true;}};
    await d.handle(i,client);
    assert.equal(result.content,ERRORS.denied);
    if(!i.deferred)assert.equal(result.flags,MessageFlags.Ephemeral);
    assert.equal(a.job,null);
  }
  let response;
  const i={guildId:guild,user:{id:owner},isChatInputCommand:()=>true,inGuild:()=>true,
    options:{getSubcommand:()=>'save',getString:()=>map},
    deferReply:async()=>{i.deferred=true;},editReply:async r=>{response=r;}};
  await d.handle(i,client);
  assert.ok(response.content.includes('Đã xếp'));
  assert.equal(a.job.origin,'discord');
});

test('first web setup belongs to one verified bot owner and one owned server only',async t=>{
  const {client,file}=fixture(t);
  const a=new Ark({file,env:{}});
  client.application={owner:{ownerId:owner,id:outside}};
  const g=client.guilds.cache.get(guild);
  g.ownerId=owner;g.name='<RAPTOR>';
  client.guilds.fetch=async opts=>{assert.equal(opts.force,true);return client.guilds.cache.get(opts.guild);};
  for(const id of [admin,manager,guest,outside]){
    assert.deepEqual(await a.choices(client,id),[]);
    await assert.rejects(a.setup(client,id,other));
  }
  assert.deepEqual(await a.choices(client,owner),[{id:guild,name:g.name}]);
  const html=require('../src/ark/view').setupPage(await a.choices(client,owner));
  assert.ok(html.includes('&lt;RAPTOR&gt;'));
  await assert.rejects(a.setup(client,owner,other));
  const calls=await Promise.allSettled([a.setup(client,owner,guild),a.setup(client,owner,guild)]);
  assert.equal(calls.filter(x=>x.status==='fulfilled').length,1);
  assert.deepEqual(a.pin,{guild,owner});
  assert.deepEqual(await a.choices(client,owner),[]);
  await assert.rejects(a.setup(client,owner,guild));
  const restored=new Ark({env:{},file});
  assert.equal(await restored.webRole(client,owner),'owner');
  assert.equal(await restored.webRole(client,admin),'admin');
  client.application.owner.ownerId=outside;
  assert.equal(await restored.webRole(client,owner),null);
  assert.equal(await restored.webRole(client,outside),null);
  assert.equal(await restored.webRole(client,admin),null);
  assert.deepEqual(await new Ark({env:{GUILD_ID:'invalid'},file}).choices(client,outside),[]);
});
