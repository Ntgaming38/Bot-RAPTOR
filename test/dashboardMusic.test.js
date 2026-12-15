const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const dash = require('../src/dashboard/music');
const settings = require('../src/utils/guildSettings');
const lib = require('../src/music/collection');
const room = require('../src/music/room');
const board = require('../src/music/board');
const { PermissionFlagsBits:P } = require('discord.js');

async function fixture(t) {
  const app = express();
  const st = {};
  let admin = true, skipped = 0, saves = 0;
  const guild = { id:'g', members:{cache:new Map(),me:{voice:{channelId:'vc'}}}, channels:{cache:new Map()} };
  const channel = { id:'vc', members:new Map(), permissionsFor:() => ({ has:()=>true }), guild };
  const add = id => {
    const member = { id, displayName:'Listener '+id,user:{id,bot:false}, voice:{channel,channelId:'vc'},
      permissions:{has:p=>admin && p===P.ManageGuild} };
    guild.members.cache.set(id,member);
    channel.members.set(id,member);
    return member;
  };
  const me = add('1');
  add('2'); add('3');
  const track = { id:'song', title:'Song', url:'https://youtu.be/0909mbJpvGY', requestedBy:me.user };
  const tracks = [{...track,id:'a'},{...track,id:'b'}];
  const q = { guild, channel,currentTrack:track,
    tracks:{get size(){return tracks.length;},toArray:()=>tracks, shuffle:()=>tracks.reverse(), clear:()=>{tracks.length=0;}},
    node:{ volume:30,totalDuration:120000, isPaused:()=>false, getTimestamp:()=>({ current:{value:9000,label:'00:09'} }),
      seek:ms => {q.ms=ms; return true;}, skip:()=>{ skipped++;return true; },remove:n=>tracks.splice(n,1)[0] },
    filters:{}, isPlaying:()=>true,
    setRepeatMode:mode=>{q.repeatMode=mode;} };
  const client = { guilds:{cache:new Map([['g',guild]])},player:{nodes:{get:()=>q},
    search:async()=>({tracks:[track]}),lyrics:{search:async()=>[{syncedLyrics:'[00:01.00]first\n[00:10.00]last'}]}},
    isReady:()=>true,saveMusicQueue:()=>saves++ };
  t.mock.method(settings,'getGuildSettings',async()=>st);
  t.mock.method(settings,'saveGuildSettings',async(gid,v)=>Object.assign(st,v));
  t.mock.method(require('../src/music/diag'),'recentMusicEvents',()=>[]);
  app.use(express.json());
  app.use((req,res,next)=>{ req.session={user:{id:req.get('X-UID') || '1'}}; next(); });
  dash.mount(app,(req,res,next)=>req.params.gid === 'g' ? next() : res.sendStatus(403),()=>client);
  const server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{room.cancelSleep(q);server.closeAllConnections();server.close();});
  const url = 'http://127.0.0.1:'+server.address().port+'/dashboard/api/guilds/g/music';
  const state = async()=> (await fetch(url)).json();
  async function send(action,body={},status=200,user='1') {
    const res = await fetch(url+'/tools/'+action,{method:'POST',headers:{'X-UID':user,'Content-Type':'application/json','X-Raptor-Action':'music'},
      body:JSON.stringify({ version:dash.revision(q), ...body })});
    const data=await res.json();
    assert.equal(res.status,status,action+' '+JSON.stringify(data));
    return data;
  }
  return {url,guild,q,me,st,client,state,send,revoke:()=>{admin=false;},skips:()=>skipped,saves:()=>saves};
}

test('web votes share the Discord ballot, reject outsiders and reset on track changes', async t => {
  const f=await fixture(t);
  await f.send('voteskip');
  await f.send('voteskip');
  assert.equal((await f.state()).ballot.votes,1);
  await room.vote(f.q,'2');
  assert.equal(f.skips(),1);
  const {version}=await f.state();
  f.q.currentTrack={...f.q.currentTrack,id:'new'};
  await f.send('voteskip',{version},409);
  assert.equal((await f.state()).ballot.votes,0);
  f.me.voice.channel=null;
  await f.send('voteskip',{},403);
  f.revoke();
  await f.send('sleep',{minutes:1},403);
});
test('web controls validate minutes, EQ, seek, autoplay, queue changes and maintenance',async t=>{
  const f=await fixture(t);
  await f.send('sleep',{minutes:721},400);
  await f.send('sleep',{minutes:15});
  assert.ok((await f.state()).deadline>Date.now());
  await f.send('sleep',{minutes:0});
  assert.equal(room.deadline(f.q),0);
  assert.equal(f.saves(),2);
  await f.send('seek',{time:'01:30'});
  assert.equal(f.q.ms,90000);
  const pcm = new (require('node:stream').PassThrough)();
  t.after(()=>pcm.end());
  const eq = require('../src/music/equalizer');
  await eq.afterCreateStream(pcm,f.q,f.q.currentTrack);
  const resampler = {sampleRate:48000,setSampleRate(rate){this.sampleRate=rate;}};
  const bands = {setEQ(values){this.gain=values[0].gain;}};
  f.q.filters={resampler,equalizer:bands};
  await f.send('equalizer',{preset:'invalid'},400);
  await f.send('equalizer',{preset:'bassboost'});
  assert.equal((await f.state()).preset,'bassboost');
  assert.equal(bands.gain,0.25);
  await f.send('equalizer',{preset:'nightcore'});
  assert.equal(resampler.sampleRate,60000);
  assert.equal(bands.gain,0);
  const update=bands.setEQ;
  bands.setEQ=()=>{throw Error('unavailable');};
  await f.send('equalizer',{preset:'off'},409);
  assert.equal((await f.state()).preset,'nightcore');
  assert.equal(resampler.sampleRate,60000);
  bands.setEQ=update;
  await f.send('equalizer',{preset:'off'});
  assert.equal((await f.state()).preset,'off');
  assert.equal(resampler.sampleRate,48000);
  await f.send('loop',{mode:'queue'});
  assert.equal((await f.state()).loop,'queue');
  await f.send('autoplay',{enabled:true});
  assert.equal(f.st.musicAutoplay,true);
  await f.send('shuffle');
  assert.equal(f.q.tracks.toArray()[0].id,'b');
  await f.send('remove',{index:-1},409);
  await f.send('remove',{index:0});
  assert.equal(f.q.tracks.size,1);
  await f.send('clearqueue');
  assert.equal(f.q.tracks.size,0);
  f.st.disabledCommands=['disconnect'];
  await f.send('sleep',{minutes:10},403);
  f.st.maintenanceGroups=['music'];
  await f.send('autoplay',{enabled:false},403);
  await f.send('aidj',{mood:'chill'},403);
});
test('web board uses guild text channels and checks the previous message before replacement',async t=>{
  const f=await fixture(t);
  const ch = {id:'text',type:0,guild:f.guild,permissionsFor:()=>({has:()=>true})};
  f.guild.channels.cache.set(ch.id,ch);
  const mock=t.mock.method(board,'configure',async()=> 'done');
  await f.send('board',{mode:'setup',channelId:'missing',previous:null},400);
  await f.send('board',{mode:'setup',channelId:'text',previous:null});
  assert.equal(mock.mock.calls[0].arguments[2],ch);
  f.st.musicBoardMessageId='new';
  await f.send('board',{mode:'remove',previous:'old'},409);
  await f.send('board',{mode:'remove',previous:'new'});
  assert.equal(mock.mock.callCount(),2);
  assert.ok(board.controls(f.q)[4].toJSON().components[0].options.every(o=>o.description?.length>10));
});
test('AI DJ, synced lyrics, monthly statistics, badges and check use the same providers as Discord',async t=>{
  const f=await fixture(t);
  assert.ok((await f.send('aidj',{mood:'night'})).list.length);
  await f.send('aidj',{mood:'unknown'},400);
  assert.equal((await f.send('lyrics')).lines[1].at,10000);
  t.mock.method(lib,'stats',async()=>({months:{'2026-12':{plays:1,ms:3610000,listeners:{'1':3610000},songs:{one:{title:'One',plays:1}}}}}));
  const data = await f.send('stats',{month:'2026-12'});
  assert.match(data.self,/Đam mê/);
  assert.equal(data.songs[0].title,'One');
  await f.send('stats',{month:'2026-17'},400);
  t.mock.method(require('../src/music/check'),'musicCheck',async()=> '**Voice**');
  assert.equal((await f.send('musiccheck')).report,'Voice');
});
test('web requests are bound to session and server, expire and never expose stream URLs',async t=>{
  const f=await fixture(t);
  const call=t.mock.method(require('../src/music/suggest'),'playUrl',async()=>({queue:f.q,track:f.q.currentTrack}));
  await f.send('search',{query:'https://example.net/private'},400);
  const {items}=await f.send('search',{query:'sc hit song'});
  const {id}=items[0];
  assert.equal(items[0].url,undefined);
  await f.send('play',{kind:'search',id},409,'2');
  await f.send('play',{kind:'search',id});
  assert.equal(call.mock.calls[0].arguments[1].requestedBy.id,'1');
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  t.mock.timers.tick(305000);
  await f.send('play',{kind:'search',id},409);
  assert.equal(call.mock.callCount(),1);
});
test('shared, pin, history and personal libraries use stored records and OAuth identity',async t=>{
  const f=await fixture(t);
  const one={...f.q.currentTrack,id:'stable'};
  const read=t.mock.method(lib,'favorites',async()=>[one]);
  t.mock.method(lib,'shelf',async()=>[one]);
  t.mock.method(require('../src/music/history'),'list',async()=>[one]);
  const save=t.mock.method(lib,'saveSong',async()=> 'ok');
  const drop=t.mock.method(lib,'removeSong',async()=>true);
  const lists=require('../src/utils/playlists');
  const put=t.mock.method(lists,'save',async()=>3);
  t.mock.method(lists,'get',async()=>({tracks:[one]}));
  const call=t.mock.method(require('../src/music/suggest'),'playUrl',async()=>({queue:f.q,track:one}));
  for (const kind of ['favorite','shared','pin','history']) {
    const data=await f.send('browse',{kind,uid:'2'});
    assert.equal(data.items[0].url,undefined);
    await f.send('play',{kind,id:'stable'});
    await f.send('play',{kind,id:'old'},409);
  }
  assert.deepEqual(read.mock.calls[0].arguments,['g','1']);
  await f.send('save',{kind:'pin',uid:'2'});
  assert.equal(save.mock.calls[0].arguments[2],'1');
  await f.send('drop',{kind:'shared',id:'stable'});
  assert.equal(drop.mock.calls[0].arguments[3],'1');
  await f.send('save',{kind:'playlist',name:'night'});
  assert.equal(put.mock.calls[0].arguments[3].length,3);
  await f.send('play',{kind:'playlist',id:'night'});
  await f.send('play',{kind:'shared',id:null});
  assert.equal(call.mock.callCount(),6);
  f.st.disabledCommands=['play'];
  await f.send('play',{kind:'pin',id:'stable'},403);
});

test('Dashboard serves the Arcade cover, saves the selection and reflects Discord theme changes', async t => {
  const {url,state,st} = await fixture(t);
  assert.equal((await state()).musicTheme,'galaxy');
  const art = await fetch(new URL('/dashboard/music-art/arcade',url));
  assert.equal(art.headers.get('content-type'),'image/webp');
  assert.equal(Buffer.from(await art.arrayBuffer()).subarray(8,12).toString(),'WEBP');
  const save = () => fetch(url+'/settings',{
    method:'PUT', headers:{'Content-Type':'application/json','X-Raptor-Action':'music'},
    body:JSON.stringify({musicTheme:'arcade',musicStay:true,musicVote:false,musicPreventDuplicates:true,
      musicDjRoleId:null,musicDefaultVolume:null,musicMemberLimit:5}),
  });
  st.disabledCommands = ['theme'];
  assert.equal((await save()).status,403);
  assert.equal(st.musicTheme,undefined);
  st.disabledCommands = [];
  assert.equal((await save()).status,200);
  assert.equal((await state()).musicTheme,'arcade');
  st.musicTheme = 'gaming';
  assert.equal((await state()).musicTheme,'gaming');
});

test('Authenticated music preview is read-only and only accepts known themes',async t=>{
  const f=await fixture(t);
  const url=f.url+'/preview/arcade';
  const res=await fetch(url);
  assert.equal(res.status,200);
  assert.equal(res.headers.get('content-type'),'image/webp');
  assert.equal(Buffer.from(await res.arrayBuffer()).toString('ascii',8,12),'WEBP');
  assert.equal((await fetch(f.url+'/preview/not-a-theme')).status,404);
  assert.equal((await fetch(url.replace('/g/music','/other/music'))).status,403);
  assert.deepEqual(f.st,{});
  assert.equal(f.saves(),0);
});
