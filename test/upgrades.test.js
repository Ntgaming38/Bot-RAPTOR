const test = require('node:test');
const assert = require('node:assert/strict');
const art = require('../src/music/art');

test('five backgrounds and the rainy variant render distinct WebP cards offline', async () => {
  const cards = new Set();
  for (const { value } of art.choices) {
    const b = await art.image(value, { currentTrack: { title: 'Nhìn Em Lần Cuối '.repeat(12), author: 'Việt Mino Remix' },
      node: { isPaused: () => false, getTimestamp: () => ({ progress: 36 }) } });
    assert.equal(b.subarray(8, 12).toString(), 'WEBP');
    cards.add(require('node:crypto').hash('sha256', b));
  }
  assert.equal(cards.size, 6);
  assert.deepEqual(art.choices.at(-1), { value:'arcade',name:'05 · Tokyo Arcade' });
  assert.ok((await art.image('../', null)).length > 1024);
});

const settings = require('../src/utils/guildSettings');
const board = require('../src/music/board');
const { PermissionFlagsBits: P } = require('discord.js');
test('persistent music board edits a single message, restores it and rejects obsolete controls', async t => {
  const st = {};
  t.mock.method(settings, 'getGuildSettings', async () => st);
  t.mock.method(settings, 'saveGuildSettings', async (_, patch) => Object.assign(st, patch));
  const user = { id: 'bot' }, guild = { id: 'g', members: { me: {} }, channels: { cache: new Map() } };
  const client = { user, player: { nodes: { get: () => null } }, commands: new Map() };
  let sent = 0, edits = 0, deleted = 0, data;
  const message = { id: 'm', channelId: 'c', author: user, edit: async () => { edits++; }, delete: async () => { deleted++; } };
  const channel = { guild, id: 'c', messages: { fetch: async () => message },
    permissionsFor: () => ({ has: p => p !== P.AttachFiles }), send: async payload => { sent++; data = payload; return message; } };
  guild.channels.cache.set('c', channel);
  await Promise.all([board.configure(client, guild, channel, 'setup'), board.configure(client, guild, channel, 'setup')]);
  assert.equal(sent, 1);
  assert.deepEqual(data.components.map(r => r.toJSON().components.length), [4,4,4,3,1]);
  const path = require.resolve('../src/music/board');
  delete require.cache[path];
  const fresh = require(path);
  await fresh.refresh(client, guild);
  assert.equal(edits, 2);
  assert.equal(sent, 1);
  await board.configure(client, guild, channel, 'remove');
  assert.equal(deleted, 1);
  let reply;
  await board.handle({ customId: 'rp:board:deck:play', guildId: 'g', message, channelId: 'c', user, reply: p => { reply = p; } }, client);
  assert.match(reply.content, /hiệu lực/);
});
test('board ignores other channels and bots, and requires voice before searching', async t => {
  const st = { musicBoardChannelId: 'c' };
  t.mock.method(settings, 'getGuildSettings', async () => st);
  let replies = 0;
  const msg = { guild: { id: 'g' }, member: {}, content: 'song', author: { id: '42' }, channelId: 'c',
    channel: { send: async () => { replies++; } }, client: { commands: new Map([['play', require('../src/commands/music/play')]]) } };
  assert.equal(await board.request({ ...msg, channelId: 'other' }, st), false);
  assert.equal(await board.request({ ...msg, author: { bot: true } }, st), false);
  assert.equal(await board.request(msg, st), true);
  assert.equal(replies, 1);
});

const room = require('../src/music/room');
test('DJ policy protects controls, permits requests and lets administrators manage music', () => {
  const st = { musicDjRoleId: 'dj' };
  assert.match(room.restriction({}, 'disconnect', st), /DJ/);
  assert.equal(room.restriction({}, 'play', st), null);
  assert.equal(room.restriction({ member: { roles: { cache: new Set(['dj']) } } }, 'pause', st), null);
  assert.equal(room.restriction({ memberPermissions: { has: p => p === P.ManageGuild } }, 'sleep', st), null);
});
test('skip needs a strict majority, without bots, duplicate voters, outsiders or prior votes', async () => {
  let skips = 0;
  const q = { currentTrack: {}, node: { skip() { skips++; } },
    channel: { members: new Map(['1','2','3','4','bot'].map(id => [id, { id, user: { bot: id === 'bot' } }])) } };
  for (const id of ['1','1','bot','x','2']) await room.vote(q, id);
  assert.equal(skips, 0);
  q.currentTrack = {};
  assert.match(await room.vote(q, '3'), /1\/3/);
  q.channel.members.delete('4');
  await Promise.all([room.vote(q, '1'), room.vote(q, '2')]);
  assert.equal(skips, 1);
  room.reset(q);
  assert.match(await room.vote(q, '1'), /1\/2/);
});
test('queue checks canonical YouTube URLs, batches and member caps before inserting', t => {
  const song = url => ({ url, requestedBy: { id: '1' } });
  const st = { musicMemberLimit: 2 }, list = [song('https://a.com/foo')];
  const q = { guild: { id: 'g' }, currentTrack: song('https://youtu.be/abc?t=20'), tracks: { toArray: () => list }, addTrack(t) { list.push(t); } };
  t.mock.method(settings, 'lastKnown', () => st);
  room.install(q);
  assert.throws(() => q.addTrack(song('https://music.youtube.com/watch?v=abc')), /đang phát/);
  assert.throws(() => q.addTrack({ tracks: [song('b'),song('c')] }), /tối đa/);
  q.addTrack(song('b'));
  assert.equal(list.length, 2);
  assert.throws(() => q.addTrack(song('c')), /tối đa/);
  room.guardTracks(q, song('b'), { musicPreventDuplicates: false, musicMemberLimit: 0 });
});
test('sleep cancels, respects replacement sessions, and clears the snapshot on intentional exit', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 100 });
  let left = 0, cleared = 0;
  const q = { guild: { id: 'g' }, delete() { left++; } };
  let current = q;
  const client = { player: { nodes: { get: () => current } } };
  t.mock.method(require('../src/utils/musicPersist'), 'clear', async () => { cleared++; return true; });
  room.sleep(client, q, 200);
  room.sleep(client, q, 0);
  t.mock.timers.tick(100);
  room.sleep(client, q, 300);
  current = {};
  t.mock.timers.tick(100);
  assert.equal(left, 0);
  current = q;
  room.sleep(client, q, 400);
  t.mock.timers.tick(100);
  assert.equal(left, 1);
  assert.equal(cleared, 1);
});
test('24/7 suppresses idle disconnect, but turning it off restores the normal delay', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let left = 0;
  const st = { musicStay: true };
  t.mock.method(settings, 'lastKnown', () => st);
  const guild = { id: 'other', members: {} };
  const q = { guild, options: {}, tracks: { size: 0 }, isPlaying: () => false, delete: () => { left++; } };
  const events = new (require('node:events').EventEmitter)();
  const client = { player: { nodes: { get: () => q }, events } };
  const guard = require('../src/music/voiceGuard');
  guard.registerVoiceGuard(client, { clear() {} }, { tryAutoplay: async () => false });
  events.emit('emptyQueue', q);
  await Promise.resolve();
  t.mock.timers.tick(60000);
  assert.equal(left, 0);
  st.musicStay = false;
  guard.resumeTimers(client, guild);
  t.mock.timers.tick(60000);
  assert.equal(left, 1);
});

test('shared and pinned songs isolate guilds and enforce stable ID and removal rights', async t => {
  const fs = require('node:fs'), path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'raptor-shelf-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const lib = require('../src/music/collection').makeStore(path.join(dir, 's.json'));
  const song = { url: 'https://youtu.be/music', title: 'Bài hát' };
  await Promise.all(['1','2'].map(id => lib.saveSong('g', 'shared', id, song)));
  assert.equal((await lib.shelf('g', 'pin')).length, 0);
  assert.equal((await lib.shelf('x', 'shared')).length, 0);
  const list = await lib.shelf('g','shared');
  assert.equal(list.length, 1);
  assert.equal(await lib.removeSong('g','shared',list[0].id,'2',false), false);
  assert.equal(await lib.removeSong('g','shared',list[0].id,'2',true), true);
  await lib.saveSong('g','shared','1',song);
  assert.notEqual((await lib.shelf('g','shared'))[0].id, list[0].id);
  for (let month = 9; month <= 12; month++) await lib.log('g', song, 1, 12345, ['1'], '2026-' + String(month).padStart(2,'0'));
  const stats = await lib.stats('g');
  assert.equal(stats.plays, 4);
  assert.equal(stats.months['2026-12'].listeners['1'], 12345);
  assert.deepEqual(Object.keys(stats.months), ['2026-10','2026-11','2026-12']);
  assert.match(require('../src/music/rank').badge(360000000), /Huyền thoại/);
});
test('lyrics follow timestamps, including centiseconds, pauses, seeking and song changes', async t => {
  const { parse, frame, live } = require('../src/music/liveLyrics');
  const syncedLyrics = '[00:01.20]one\n[00:03.035]two\n[00:05.90]three';
  const lines = parse(syncedLyrics);
  assert.equal(lines[0].at,1200);
  assert.match(frame(lines,3035), /▶ two/);
  assert.match(frame(lines,1200), /▶ one/);
  t.mock.timers.enable({ apis: ['setInterval'] });
  const track = {}, edits = [];
  let value = 2000, paused = false;
  const q = { currentTrack: track, node: { isPaused: () => paused, getTimestamp: () => ({ current: { value } }) } };
  const i = { user: { id: '1' }, guildId: 'g', editReply: async p => edits.push(p),
    client: { player: { lyrics: { search: async () => [{ syncedLyrics }] } } } };
  assert.equal(await live(i,q,track,'song'),true);
  paused = true; value = 7000;
  t.mock.timers.tick(3000);
  assert.equal(edits.length, 1);
  paused = false;
  t.mock.timers.tick(3000);
  await Promise.resolve();
  assert.equal(edits.length, 2);
  q.currentTrack = {}; value = 1500;
  t.mock.timers.tick(3000);
  assert.equal(edits.length, 2);
});
function allowRemoteForTest(t){
  const old=process.env.AI_ALLOW_EXTERNAL;
  process.env.AI_ALLOW_EXTERNAL='true';
  t.after(()=>{if(old===undefined)delete process.env.AI_ALLOW_EXTERNAL;else process.env.AI_ALLOW_EXTERNAL=old;});
}
test('AI DJ respects opt-in, strips links and falls back without sending user context', async t => {
  allowRemoteForTest(t);
  const ai = require('../src/utils/aiChat');
  const dj = require('../src/commands/music/aidj');
  t.mock.method(ai, 'keyConfigured', () => true);
  const call = t.mock.method(ai, 'callModel', async (_cfg, turns) => {
    assert.deepEqual(turns,[{ role:'user', content:'Thư giãn' }]);
    return 'Tên bài - Nghệ sĩ\n@everyone - test\nhttps://bad.com - test';
  });
  await dj.suggestions({}, 'chill', '1');
  assert.equal(call.mock.callCount(),0);
  const st = { aiChatCfg: { enabled: true, provider:'gemini' } };
  assert.deepEqual((await dj.suggestions(st,'chill','1')).list, ['Tên bài - Nghệ sĩ']);
  call.mock.mockImplementation(async () => { throw Error('offline'); });
  assert.match((await dj.suggestions(st,'night','1')).source, /có sẵn/);
});
test('AI retry omits unsupported reasoning parameter without relying on Discord message scope', async t => {
  allowRemoteForTest(t);
  const ai = require('../src/utils/aiChat');
  const bodies = [];
  t.mock.method(global, 'fetch', async (_, opts) => {
    bodies.push(JSON.parse(opts.body));
    if (bodies.length === 1) return new Response('unsupported reasoning', { status: 400 });
    return Response.json({ choices: [{ message: { content: 'OK' } }] });
  });
  assert.equal(await ai.callModel({ model: 'sample', persona: 'test' }, []), 'OK');
  assert.equal(bodies[1].reasoning_effort, undefined);
});

const dashboard = require('../src/dashboard/music');
test('music web routes enforce guild access, reject stale moves and save the updated queue', async t => {
  const express = require('express');
  const app = express();
  app.use(express.json());
  const songs = [{ id:'a', title:'A' },{ id:'b', title:'B' }];
  let saved = 0;
  const q = { tracks: { size: 2, toArray: () => songs }, currentTrack: { id:'x',title:'X' },
    node: { isPaused: () => false, getTimestamp: () => null, move(from,to) { songs.splice(to,0,songs.splice(from,1)[0]); } } };
  const client = { player: { nodes: { get: () => q } }, saveMusicQueue() { saved++; }, isReady: () => true };
  t.mock.method(settings, 'getGuildSettings', async () => ({}));
  t.mock.method(require('../src/music/diag'), 'recentMusicEvents', () => [
    { guildId:'server',type:'playerError',ts:1,detail:'403 private details' },
    { guildId:'other',type:'error',ts:2,detail:'unrelated' },
  ]);
  dashboard.mount(app, (req,res,next) => req.params.gid === 'server' ? next() : res.sendStatus(403), () => client);
  const server = app.listen(0,'127.0.0.1');
  await require('node:events').once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  const root = 'http://127.0.0.1:' + server.address().port + '/dashboard/api/guilds/server/music';
  assert.equal((await fetch(root.replace('server','other'))).status,403);
  const view = await (await fetch(root)).json();
  assert.equal(view.health.errors.length,1);
  assert.doesNotMatch(JSON.stringify(view),/private details/);
  const send = (from,to,site = 'same-origin') => fetch(root+'/move', { method:'POST', headers: {
    'Content-Type':'application/json','X-Raptor-Action':'music','Sec-Fetch-Site':site }, body:JSON.stringify({ from,to,version:view.version }) });
  assert.equal((await send(0,1,'cross-site')).status,403);
  assert.equal((await send(0,3)).status,400);
  assert.equal((await send(0,1)).status,200);
  assert.equal((await send(0,1)).status,409);
  assert.equal(songs[0].id,'b');
  assert.equal(saved,1);
});
test('dashboard settings reject unknown themes, cross-server roles and invalid limits', () => {
  const guild = { id:'g', roles:{cache:new Set(['dj'])} };
  const st = { musicDjRoleId:'dj', musicTheme:'sakura', musicMemberLimit:0,
    musicDefaultVolume:null, musicStay:false, musicPreventDuplicates:true, musicVote:false };
  assert.deepEqual(dashboard.options({ ...st, ignored:true },guild),st);
  for (const bad of [{musicDjRoleId:'other'},{musicTheme:'other'},{musicMemberLimit:-1},{musicStay:'false'}]) {
    assert.equal(dashboard.options({ ...st, ...bad },guild),null);
  }
  const html = require('../src/dashboard/views').guild('g',{ username:'example' });
  for (const [,script] of html.matchAll(/<script>([\s\S]+?)<\/script>/g)) assert.doesNotThrow(() => new Function(script));
  assert.match(html, /id="u-queue"/);
  assert.match(html, /id="u-chart2"/);
});
test('loads all expected new commands and serializes the live board with real attachments', async t => {
  const cmds = await require('../src/deploy-commands').loadCommands();
  const commands = new Map(cmds.map(c => [c.data.name, c]));
  for (const name of ['musicboard','theme','previous','musicsettings','sleep','voteskip','shared','pin','musicrank','wrapped','aidj']) {
    assert.equal(commands.get(name).data.toJSON().name,name);
  }
  const st = { musicTheme:'rain' };
  t.mock.method(settings,'getGuildSettings',async () => st);
  t.mock.method(settings,'saveGuildSettings',async (_,patch) => Object.assign(st, patch));
  const guild = { id:'board-test', members:{ me:{} }, channels:{ cache:new Map() } };
  let card;
  const channel = { id:'text',guild,permissionsFor:()=>({has:()=>true}), send:async data=>{
    card = data;
    return {id:'m',channelId:'text',edit:async data=>{card=data;},delete:async()=>{}};
  } };
  guild.channels.cache.set('text',channel);
  const member = {id:'123',user:{id:'123'},voice:{channel:{id:'voice'}}};
  const q = { currentTrack:{ id:'song', title:'Đêm Tokyo', requestedBy:member.user }, channel:{id:'voice',members:new Map([['123',member]])},
    node:{volume:65,isPaused:()=>false,getTimestamp:()=>null}, tracks:{size:1,toArray:()=>[{title:'Bài 2',durationMS:81000}]} };
  const client = { user:{id:'bot'}, player:{nodes:{ get:()=>q }},commands };
  await board.configure(client,guild,channel,'setup');
  assert.match(card.embeds[0].toJSON().description,/1:21/);
  assert.ok(card.files[0].attachment.length > 1024);
  const actions = card.components.map(c=>c.toJSON());
  assert.equal(actions.length,5);
  assert.ok(actions[4].components[0].options.length <= 25);
  st.musicTheme = 'arcade';
  await board.refresh(client,guild,false);
  assert.deepEqual(card.attachments,[]);
  assert.deepEqual(card.allowedMentions.parse,[]);
  assert.match(card.files[0].description,/Tiếp theo · Bài 2/);
  assert.equal(card.components.length,2);
  assert.equal(card.components[1].toJSON().components[0].custom_id,'rp:board:deck:more');
  assert.match(card.embeds[0].toJSON().footer.text,/Gửi tên bài/);
  st.musicTheme = 'rain';
  await board.refresh(client,guild,false);
  assert.equal(card.components.length,5);
  assert.match(card.embeds[0].toJSON().description,/1:21/);
  const i = {guildId:guild.id, guild, member, user:member.user, message:{id:'m'},channelId:'text',customId:'rp:board:deck:play'};
  let modal;
  await require('../src/utils/panelActions').handle({...i,showModal:b=>{modal=b.toJSON();}}, client);
  assert.equal(modal.custom_id, 'rp:123:form:play');
  await board.configure(client,guild,channel,'remove');
});
test('disconnect cancels only this server’s pending automatic picks', async () => {
  const suggest = require('../src/music/suggest');
  const a = suggest.setPending(suggest.pickStore,{guildId:'g',expiresAt:Date.now()+10000});
  const b = suggest.setPending(suggest.pickStore,{guildId:'x',expiresAt:Date.now()+10000});
  suggest.cancelPending('g');
  assert.equal(suggest.pickStore.has(a), false);
  assert.equal(suggest.pickStore.has(b), true);
  suggest.cancelPending('x');
});

test('text requests play the first search result or direct link and recheck the voice channel', async t => {
  const fs = require('node:fs'), path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'raptor-requests-'));
  t.after(() => fs.rmSync(dir, { recursive:true, force:true }));
  require('../src/music/diag').__setFileForTest(path.join(dir,'diag.json'));
  const st = { musicBoardChannelId:'text' };
  t.mock.method(settings, 'getGuildSettings', async () => st);
  const author = { id:'1' };
  const guild = { id:'requests', members:{ me:{ voice:{} },cache:new Map() } };
  const voice = { guild, id:'voice', permissionsFor:()=>({has:()=>true}) };
  const member = { voice:{ channel:voice,channelId:'voice' } };
  guild.members.cache.set(author.id,member);
  const targets = [], searches = [];
  const player = { nodes:{get:()=>null}, search:async query => {
    searches.push(query);
    if (query === 'left') member.voice.channelId = null;
    return { tracks:[{url:'https://soundcloud.com/example/one'},{url:'https://soundcloud.com/example/two'}] };
  }, play:async (vc,target,opts) => {
    opts.afterSearch({});
    assert.equal(vc,voice);
    assert.equal(opts.requestedBy,author);
    targets.push(target);
    return {track:{title:'example'}};
  } };
  const msg = { author, member, guild, channelId:'text', channel:{ send:async () => {} }, react:async()=>{},
    client:{ player, commands:new Map([['play',require('../src/commands/music/play')]]) } };
  for (const content of ['sc hello','https://soundcloud.com/example/direct','sc left']) {
    await board.request({ ...msg, content },st);
  }
  assert.deepEqual(searches,['hello','left']);
  assert.deepEqual(targets,['https://soundcloud.com/example/one','https://soundcloud.com/example/direct']);
});
