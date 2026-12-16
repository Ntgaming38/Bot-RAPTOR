const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { setImmediate: flush } = require('node:timers/promises');
const { GuildQueueEvent: Event } = require('discord-player');
const { PermissionFlagsBits, MessageFlags } = require('discord.js');
const { loadCommands } = require('../src/deploy-commands');
const route = require('../src/events/interactionCreate');
const menu = require('../src/utils/helpMenu');
const actions = require('../src/utils/panelActions');
const policy = require('../src/utils/commandPolicy');
const settings = require('../src/utils/guildSettings');
const { makeStore } = require('../src/music/collection');
const { parseTime } = require('../src/commands/music/seek');
const { register, changeStream } = require('../src/music/monitor');
const radio = require('../src/music/radio');
const ai = require('../src/utils/aiChat');
const ops = require('../src/utils/operations');
const { explain } = require('../src/music/errors');
const check = require('../src/music/check');
const db = require('../src/db');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'raptor-panel-'));
require('../src/music/diag').__setFileForTest(path.join(tmp, 'diag.json'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let commands;
test.before(async () => { commands = new Map((await loadCommands()).map(c => [c.data.name, c])); });

function fixture(admin = false) {
  const user = { id: '123' };
  const voice = { id: 'room', permissionsFor: () => ({ has: () => true }),
    members: new Map([['123', { id: '123', user }], ['456', { id: '456', user: { bot: true } }]]) };
  const guild = { id: 'guild', members: { me: { voice: { channelId: voice.id, channel: voice } } } };
  const track = { title: 'Tên bài', url: 'https://soundcloud.com/example/track', raw: {}, source: 'soundcloud' };
  const node = { volume: 55, totalDuration: 120_000, streamTime: 0, playbackTime: 0,
    isPaused: () => false, getTimestamp: () => ({ progress: 30, total: { value: 120000, label: '02:00' }, current: { label: '00:36' } }) };
  const q = { guild, node, currentTrack: track, channel: voice, isPlaying: () => true,
    tracks: { size: 0, toArray: () => [] }, filters: {} };
  const player = { nodes: { get: () => q }, events: new EventEmitter() };
  const client = { isReady: () => true, ws: { ping: 12 }, player, commands: new Map(commands) };
  const replies = [];
  const respond = async payload => { replies.push(payload); };
  const i = { client, guild, guildId: guild.id, member: { voice: { channel: voice, channelId: voice.id } },
    user, memberPermissions: { has: v => admin && v === PermissionFlagsBits.ManageGuild },
    reply: respond, deferReply: respond, editReply: respond, update: respond, showModal: respond,
    isChatInputCommand: () => false, isModalSubmit: () => false };
  return { client, player, i, q, node, voice, track, replies };
}

test('all registered commands appear exactly once and all menus fit Discord limits', () => {
  const { client, i } = fixture(true);
  i.memberPermissions = { has: () => true };
  assert.ok(!commands.has('panel'));
  const shown = [];
  for (const key of ['home', 'commands', 'entertainment', ...menu.categories.map(c => c.key === 'music' ? 'songs' : c.key)]) {
    const view = menu.render(i, client, key);
    const rows = view.components.map(r => r.toJSON());
    const embed = view.embeds[0].toJSON();
    assert.ok((embed.fields || []).every(f => f.value.length <= 1024));
    assert.ok(rows.length <= 5);
    const ids = new Set();
    for (const row of rows) {
      assert.ok(row.components.length <= 5);
      for (const item of row.components) {
        assert.ok(item.custom_id.length <= 100 && !ids.has(item.custom_id));
        ids.add(item.custom_id);
        if (item.options) assert.ok(item.options.length <= 25 && row.components.length === 1);
        if (item.custom_id.includes(':pick:')) shown.push(...item.options.map(o => o.value));
      }
    }
  }
  assert.deepEqual(shown.sort(), [...commands.keys()].sort());
  assert.ok(commands.size <= 100);
  for (const cmd of commands.values()) assert.ok(cmd.data.toJSON().description.length <= 100);
});

test('home sends a private panel with image when available, otherwise text controls', async () => {
  const { client, i, replies } = fixture();
  await menu.open(i, client);
  assert.equal(replies[0].flags, MessageFlags.Ephemeral);
  assert.ok(!replies[1].files);
  assert.equal(replies[1].embeds[0].toJSON().fields.length, 2);
  i.appPermissions = { has: () => true };
  await menu.open(i, client);
  if (replies[3].files) assert.equal(replies[3].files[0].attachment.subarray(1, 4).toString(), 'PNG');
  assert.match(replies[3].embeds[0].toJSON().footer.text, new RegExp(require('../package.json').version.replaceAll('.', '[.]')));
});

test('music view refreshes while open, then stops on navigation', async t => {
  const { client, i, replies } = fixture();
  t.mock.timers.enable({ apis: ['setInterval'] });
  await menu.open(i, client, 'music');
  t.mock.timers.tick(15000);
  await flush();
  assert.equal(replies.length, 2);
  assert.match(replies[1].embeds[0].toJSON().description, /00:36/);
  i.message = { flags: { has: flag => flag === MessageFlags.Ephemeral } };
  i.deferUpdate = async () => { i.deferred = true; };
  await menu.open(i, client, 'home', true);
  t.mock.timers.tick(15000);
  assert.equal(replies.length, 3);
});

test('menu checks owner, ManageGuild, voice, and dashboard on every click', async t => {
  const { client, i, replies } = fixture();
  for (const id of ['rp:999:do:play', 'rp:123:do:maintenance', 'rp:123:do:errorlog', 'rp:123:do:ai:on']) {
    await actions.handle({ ...i, customId: id }, client);
  }
  assert.ok(replies.every(p => /không|quyền/.test(p.content)));
  i.member.voice.channel = { id: 'other' };
  await route.execute({ ...i, customId: 'rp:123:do:pause' }, client);
  assert.match(replies.at(-1).embeds[0].toJSON().description, /cùng kênh/);
  t.mock.method(settings, 'getGuildSettings', async () => ({ disabledCommands: ['play'] }));
  await actions.handle({ ...i, customId: 'rp:123:do:play' }, client);
  assert.match(replies.at(-1).content, /Dashboard/);
});

test('play modal, volume limit and actual command execution through interactionCreate', async () => {
  const { client, i, node, replies } = fixture();
  await route.execute({ ...i, customId: 'rp:123:do:play' }, client);
  assert.equal(replies[0].toJSON().custom_id, 'rp:123:form:play');
  node.setVolume = v => { node.volume = v; };
  for (const v of ['10001', '-1', '0', '85']) {
    await route.execute({ ...i, customId: 'rp:123:form:volume', isModalSubmit: () => true,
      fields: { getTextInputValue: () => v } }, client);
    assert.equal(node.volume, Number(v) > 100 || Number(v) < 0 ? 55 : Number(v));
  }
});

test('typed command links preserve Discord native role and user pickers', async () => {
  const { client, i, replies } = fixture();
  client.application = { commands: { cache: { find: () => ({ id: '987' }) } } };
  i.guild.commands = client.application.commands;
  await actions.handle({ ...i, customId: 'rp:123:pick:ticket', values: ['ticket'] }, client);
  assert.match(replies.at(-1).embeds[0].description, /<\/ticket close:987>/);
});

test('destructive action requires a second click and rechecks policy', async t => {
  const { client, i, replies } = fixture();
  await actions.handle({ ...i, customId: 'rp:123:do:clearqueue' }, client);
  const confirm = replies[0].components[0].toJSON().components[0].custom_id;
  assert.equal(confirm, 'rp:123:confirm:clearqueue');
  t.mock.method(settings, 'getGuildSettings', async () => ({ maintenanceGroups: ['music'] }));
  await actions.handle({ ...i, customId: confirm }, client);
  assert.match(replies.at(-1).content, /bảo trì/);
  assert.equal(await policy.musicAvailable(i.guildId), false);
  assert.equal(await policy.allowed(i, client, 'disconnect'), true);
  assert.equal(await policy.allowed(i, client, 'musiccheck'), true);
});

test('maintenance group command changes only the selected guild and can be reversed', async t => {
  const { client, i } = fixture(true);
  let st = { maintenanceGroups: ['ai'] };
  t.mock.method(settings, 'getGuildSettings', async () => st);
  t.mock.method(settings, 'saveGuildSettings', async (id, patch) => { assert.equal(id, i.guildId); st = patch; });
  const mode = value => actions.handle({ ...i, customId: 'rp:123:mode:maintenance:music', values: [value] }, client);
  await mode('on');
  assert.deepEqual(st.maintenanceGroups, ['ai', 'music']);
  await mode('off');
  assert.deepEqual(st.maintenanceGroups, ['ai']);
  assert.equal(await ai.maybeReply({}, st), false);
});

test('seek rejects time outside duration and malformed positions without skipping', async () => {
  assert.equal(parseTime('01:05:11'), 3911000);
  assert.equal(parseTime('85'), 85000);
  for (const bad of ['1:60', '1:2', '-1', 'NaN', '']) assert.ok(Number.isNaN(parseTime(bad)));
  const { i, node, client } = fixture();
  const calls = [];
  node.seek = ms => { calls.push(ms); return true; };
  for (const v of ['02:00', '01:30']) {
    await actions.handle({ ...i, customId: 'rp:123:form:seek', isModalSubmit: () => true, fields: { getTextInputValue: () => v } }, client);
  }
  assert.deepEqual(calls, [90000]);
});

test('Discord EQ handles valid presets live, rejecting invalid, paused and stale requests', async t => {
  const { client, i, q, replies } = fixture();
  const eq = require('../src/music/equalizer');
  const input = new (require('node:stream').PassThrough)();
  t.after(() => input.end());
  await eq.afterCreateStream(input, q, q.currentTrack);
  const calls = [];
  q.filters.equalizer = { setEQ: bands => calls.push(bands[0].gain) };
  q.filters.resampler = { sampleRate: 48000, setSampleRate(rate) { this.sampleRate = rate; } };
  const select = value => actions.handle({ ...i, customId: 'rp:123:choice:equalizer', values: [value] }, client);
  await select('invalid');
  assert.deepEqual(calls, []);
  await select('vaporwave');
  assert.equal(q.filters.resampler.sampleRate, 38400);
  await select('vaporwave');
  assert.deepEqual(calls, [0]);
  assert.match(replies.at(-1).content, /Đang dùng Slowed/);
  q.node.isPaused = () => true;
  await select('bassboost');
  assert.equal(eq.current(q), 'vaporwave');
  q.node.isPaused = () => false;
  q.isTransitioning = () => true;
  await select('off');
  assert.equal(eq.current(q), 'vaporwave');
  q.isTransitioning = () => false;
  await commands.get('equalizer').execute({ ...i, options: { getString: () => 'bassboost' } }, client);
  assert.equal(q.filters.resampler.sampleRate, 48000);
  assert.deepEqual(calls, [0, 0.25]);
  assert.equal(eq.current(q), 'bassboost');
  assert.equal(eq.current({}), 'off');
  q.currentTrack = {};
  await select('karaoke');
  assert.equal(eq.current(q), 'bassboost');
  assert.match(replies.at(-1).content, /chưa sẵn sàng/);
});

test('favorites are stable, unique, bounded and isolated by member and guild', async () => {
  const file = path.join(tmp, 'music.json');
  const store = makeStore(file);
  const { track } = fixture();
  await Promise.all([store.add('g', 'a', track), store.add('g', 'a', track)]);
  const [entry] = await store.favorites('g', 'a');
  assert.equal((await makeStore(file).favorites('g', 'a')).length, 1);
  assert.equal((await store.favorites('g', 'b')).length, 0);
  assert.equal((await store.favorites('x', 'a')).length, 0);
  await Promise.all(Array.from({ length: 26 }, (_, n) => store.add('g', 'a', { ...track, url: track.url + n })));
  assert.equal((await store.favorites('g', 'a')).length, 25);
  assert.equal(await store.remove('g', 'a', entry.id), true);
  assert.equal(await store.remove('g', 'a', entry.id), false);
});

test('Mongo stats use the selected backend even on failure, and serialize writes', async t => {
  const file = path.join(tmp, 'not-used.json');
  const store = makeStore(file);
  const { track } = fixture();
  let row;
  t.mock.method(db, 'isMongo', () => true);
  t.mock.method(db.MusicLibrary, 'findOne', () => ({ lean: async () => structuredClone(row) }));
  const write = t.mock.method(db.MusicLibrary, 'updateOne', async (_, patch) => { row = patch.$set; });
  await Promise.all([store.log('g', track, 1, 3000, ['111']), store.log('g', track, 0, 2000, ['111'])]);
  const s = await store.stats('g');
  assert.equal(s.listeners['111'], 5000);
  assert.equal(s.plays, 1);
  write.mock.mockImplementation(async () => { throw new Error('down'); });
  await assert.rejects(store.log('g', track, 1, 100, []));
  assert.equal(fs.existsSync(file), false);
});

test('watchdog ignores pauses, limits one replay, and records active listeners', async () => {
  const { client, q, node, player, track } = fixture();
  const writes = [];
  let t = 0, retries = 0, skips = 0, paused = false;
  const watch = register(client, { log: async (...args) => writes.push(args) }, () => t);
  try {
    node.isPaused = () => paused;
    node.skip = () => skips++;
    q.filters.triggerReplay = async () => { retries++; return true; };
    player.events.emit(Event.PlayerStart, q, track);
    t = node.streamTime = 10000;
    watch.tick();
    assert.deepEqual(writes.at(-1).slice(2), [0, 10000, ['123']]);
    paused = true;
    t += 40000; watch.tick();
    paused = false;
    t += 20000; watch.tick();
    assert.equal(retries, 0);
    t += 10000; watch.tick(); await flush();
    assert.equal(retries, 1);
    t += 30000; watch.tick();
    assert.equal(skips, 1);
    player.events.emit(Event.QueueDelete, q);
    t += 50000; watch.tick();
    assert.equal(skips, 1);
  } finally { watch.stop(); }
});

test('a track change during recovery never skips the next song', async () => {
  const { client, q, player, track } = fixture();
  const watch = register(client, { log: async () => {} });
  try {
    player.events.emit(Event.PlayerStart, q, track);
    q.filters.triggerReplay = async () => { q.currentTrack = {}; return false; };
    q.node.skip = () => assert.fail('skipped new song');
    assert.equal(await watch.recover(q, track), false);
    assert.equal(await changeStream(q, async () => true), true);
  } finally { watch.stop(); }
});

test('radio respects pending songs, the last listener leaving and explicit stop', async () => {
  const { client, q, i, voice, player, track } = fixture();
  let count = 0;
  player.search = async () => ({ tracks: [{ ...track, url: track.url + count }] });
  player.play = async () => { count++; return { track, queue: q }; };
  q.setRepeatMode = () => {};
  assert.ok(await radio.start(client, i, voice, 'jazz'));
  assert.equal(count, 0);
  q.isPlaying = () => false;
  assert.ok(await radio.resume(client, q));
  assert.equal(count, 1);
  voice.members.delete('123');
  assert.equal(await radio.resume(client, q), false);
  assert.equal(radio.current(i.guildId), undefined);
  assert.equal(count, 1);
  radio.stop(i.guildId);
});

test('diagnostics hide raw messages and expire a slow provider', async () => {
  assert.match(explain(new Error('Sign in to confirm')), /YouTube/);
  assert.match(explain(new Error('50013')), /quyền/);
  assert.match(explain(new Error('FFmpeg')), /FFmpeg/);
  assert.doesNotMatch(explain(new Error('raw cookie=private')), /private/);
  assert.match(await check.probe('Test', () => new Promise(() => {}), 5), /quá hạn/);
  const { i, player } = fixture();
  assert.match(check.voiceStatus(i, player), /chưa có kết nối/);
  i.guild.members.me.voice.serverMute = true;
  assert.match(check.voiceStatus(i, player), /tắt tiếng/);
});

test('service supervisor never overlaps and recovers a failed tick on its own', async () => {
  let active = 0;
  const job = ops.supervise({}, 'test', async () => { active++; await flush(); if (active === 1) throw new Error('private'); }, 10_000);
  try {
    await Promise.all([job.run(), job.run()]);
    assert.equal(active, 1);
    assert.equal(job.failures, 1);
    await job.run();
    assert.equal(job.failures, 0);
    assert.ok(job.lastOk);
  } finally { job.stop(); }
});

test('error log filters servers and throttles critical owner notifications', async t => {
  const { client } = fixture();
  const dm = t.mock.method(require('../src/utils/healthWatch'), 'dmOwner', async () => true);
  ops.report(client, 'command', 'another', 'other');
  for (let i = 0; i < 3; i++) ops.report(client, 'db', null, 'MongoDB', true);
  assert.equal(dm.mock.callCount(), 1);
  assert.ok(!ops.recent('guild').some(e => e.guildId === 'another'));
  assert.doesNotMatch(JSON.stringify(ops.recent('guild')), /private/);
});

test('AI reset only clears the current channel', () => {
  for (const id of [1, 2]) ai.pushHistory('g:' + id, { role: 'user', content: 'hi' }, 'ok');
  ai.clearHistory('g', '1');
  assert.equal(ai.getHistory('g:1').length, 0);
  assert.equal(ai.getHistory('g:2').length, 2);
});

test('yt-dlp interruption retries at front once, while a normal finish never does', () => {
  const { client, player, q, track } = fixture();
  const watch = register(client, { log: async () => {} });
  const retries = [];
  q.insertTrack = (t, index) => retries.push([t, index]);
  try {
    for (const interrupted of [false, true, true]) {
      player.events.emit(Event.PlayerStart, q, track);
      track.raw.interrupted = interrupted;
      player.events.emit(Event.PlayerFinish, q, track);
    }
    assert.deepEqual(retries, [[track, 0]]);
  } finally { watch.stop(); }
});

test('radio search cannot reconnect after stop during a slow response', async () => {
  const { client, player, q, i, voice, track } = fixture();
  q.isPlaying = () => false;
  q.setRepeatMode = () => {};
  player.search = async () => {
    radio.stop(i.guildId);
    return { tracks: [track] };
  };
  player.play = () => assert.fail('radio started after stop');
  assert.equal(await radio.start(client, i, voice, 'jazz'), false);
});

test('diagnostic panel combines host probes but never sends audio into a room', async t => {
  const { client, i, player, replies } = fixture(true);
  const fallback = require('../src/music/fallback');
  let youtube = 0, searches = 0;
  t.mock.method(fallback, 'createYtdlpStream', async () => { youtube++; return { destroy() {} }; });
  player.search = async () => { searches++; return { tracks: [{}] }; };
  player.play = () => assert.fail('diagnostics must never join');
  await Promise.all(['musiccheck', 'diagnose'].map(name => commands.get(name).execute(i, client)));
  assert.equal(searches, 1);
  assert.equal(youtube, require('../src/config').youtubeEnabled ? 1 : 0);
  const body = JSON.stringify(replies);
  for (const label of ['YouTube', 'FFmpeg', 'yt-dlp', 'Voice', 'SoundCloud', 'CPU', 'AI Chat']) assert.ok(body.includes(label));
  if (process.env.MONGODB_URI) assert.ok(!body.includes(process.env.MONGODB_URI));
});

test('Atlas errors do not silently enable commands and diagnostics stay accessible', async t => {
  const { client, i, replies } = fixture(true);
  i.guildId = 'offline-guild';
  t.mock.method(settings, 'getGuildSettings', async () => { throw new Error('offline'); });
  assert.equal(await policy.allowed(i, client, 'pause'), false);
  assert.match(replies[0].content, /cấu hình/);
  assert.equal(await policy.allowed(i, client, 'diagnose'), true);
  assert.equal(await policy.allowed(i, client, 'disconnect'), true);
});

test('changelog exposes the current release, and errorlog never returns raw provider errors', async () => {
  const { i, client, replies } = fixture(true);
  await commands.get('changelog').execute(i, client);
  const notes = replies.at(-1).embeds[0].toJSON();
  assert.match(notes.fields[0].name, new RegExp(require('../package.json').version.replaceAll('.', '[.]')));
  require('../src/music/diag').logMusicEvent({ guildId: i.guildId, type: 'error', detail: 'private-text-123' });
  await commands.get('errorlog').execute(i, client);
  assert.doesNotMatch(replies.at(-1).embeds[0].toJSON().description, /private-text/);
});

test('Tokyo Arcade uses three context buttons, current music data and a compact annotated menu', async t => {
  const { client, i, q, voice, track, node, player } = fixture();
  const board = require('../src/music/board');
  const { loadImage } = require('@napi-rs/canvas');
  t.mock.method(settings, 'getGuildSettings', async () => ({ musicTheme:'arcade' }));
  i.appPermissions = { has:p => p === PermissionFlagsBits.AttachFiles };
  const render = async (labels, height) => {
    const view = await board.musicView(i,client);
    const rows = view.components.map(row => row.toJSON().components);
    assert.deepEqual(rows.map(r => r.length),[3,1]);
    assert.deepEqual(rows[0].map(b => b.label), labels);
    assert.ok(rows[0].every(b => !b.disabled && b.custom_id.startsWith('rp:123:deck:')));
    const items = rows[1][0].options;
    assert.ok(items.length <= 25 && items.every(o => o.description?.length > 10));
    assert.equal(new Set(items.map(o => o.value)).size,items.length);
    const file = view.files[0];
    const image = await loadImage(file.attachment);
    assert.deepEqual([image.width,image.height],[1000,height]);
    assert.equal(view.embeds[0].toJSON().image.url,'attachment://raptor.webp');
    return { description:file.description, actions:items.map(o => o.value) };
  };
  q.currentTrack = null;
  player.nodes.get = () => null;
  const idle = ['Tìm bài','Radio','Playlist'];
  const empty = await render(idle,554);
  assert.match(empty.description,/Hôm nay nghe gì/);
  assert.ok(!empty.actions.includes('disconnect'));
  player.nodes.get = () => q;
  assert.ok((await render(idle,554)).actions.includes('disconnect'));
  q.currentTrack = track;
  track.requestedBy = { username:'Gen.G' };
  track.bridgedTrack = { title:'Nguyệt Hồng Phai', author:'Việt Mino Remix' };
  voice.members.set('deaf',{ user:{}, voice:{deaf:true} });
  q.tracks.toArray = () => [{ title:'Vở Kịch Của Em' }];
  const playing = await render(['Tạm dừng','Tiếp','Thêm bài'],656);
  assert.match(playing.description,/ĐANG PHÁT · Nguyệt Hồng Phai/);
  assert.match(playing.description,/Gen.G.*1 người nghe/);
  assert.match(playing.description,/00:36 \/ 02:00/);
  assert.match(playing.description,/Vở Kịch Của Em\n55%.*1 bài chờ/);
  for (const op of ['disconnect','volume','queue','loop','favorite:add','equalizer','radio','playlist']) {
    assert.ok(playing.actions.includes(op),op);
  }
  node.isPaused = () => true;
  q.repeatMode = require('discord-player').QueueRepeatMode.TRACK;
  const paused = await render(['Phát tiếp','Tiếp','Thêm bài'],656);
  assert.match(paused.description,/TẠM DỪNG/);
  assert.match(paused.description,/Tiếp theo · Nguyệt Hồng Phai/);
  q.repeatMode = require('discord-player').QueueRepeatMode.QUEUE;
  const { snapshot } = require('../src/music/arcade');
  assert.equal(snapshot(q).next,'Vở Kịch Của Em');
  q.tracks.toArray = () => [];
  assert.equal(snapshot(q).next,'Nguyệt Hồng Phai');
});

test('Arcade without AttachFiles keeps private controls and refreshes when music starts or ends', async t => {
  const { i, client, replies, q, track } = fixture();
  t.mock.method(settings,'getGuildSettings',async () => ({musicTheme:'arcade'}));
  t.mock.timers.enable({ apis:['setInterval'] });
  t.after(() => menu.stopLive(i.guildId + ':' + i.user.id));
  q.currentTrack = null;
  await commands.get('nowplaying').execute(i,client);
  assert.equal(replies[0].flags,MessageFlags.Ephemeral);
  assert.match(replies[0].embeds[0].toJSON().description,/Hôm nay nghe gì/);
  q.currentTrack = track;
  t.mock.timers.tick(15000);
  await flush();
  assert.ok(!replies[1].files);
  assert.deepEqual(replies[1].attachments,[]);
  assert.match(replies[1].embeds[0].toJSON().description,/Tên bài/);
  assert.equal(replies[1].components[0].toJSON().components[0].custom_id,'rp:123:deck:pause');
  q.currentTrack = null;
  t.mock.timers.tick(15000);
  await flush();
  assert.match(replies[2].embeds[0].toJSON().description,/Hôm nay nghe gì/);
});

test('Arcade deck routes through the command policy, validates owners and confirms disconnect', async t => {
  const { i, client, replies } = fixture(true);
  const st = {};
  t.mock.method(settings,'getGuildSettings',async () => st);
  t.mock.method(settings,'saveGuildSettings',async (_,patch) => Object.assign(st,patch));
  await actions.handle({...i,customId:'rp:123:choice:theme',values:['arcade']},client);
  assert.equal(st.musicTheme,'arcade');
  const click = (key,owner='123') => actions.handle({...i,customId:'rp:'+owner+':deck:more',values:[key]},client);
  await click('volume');
  assert.equal(replies.at(-1).toJSON().custom_id,'rp:123:form:volume');
  await click('disconnect');
  assert.equal(replies.at(-1).components[0].toJSON().components[0].custom_id,'rp:123:confirm:disconnect');
  await click('volume','999');
  assert.match(replies.at(-1).content,/không còn hiệu lực/);
  st.disabledCommands = ['volume'];
  await click('up');
  assert.match(replies.at(-1).content,/Dashboard/);
  await click('volume');
  assert.match(replies.at(-1).content,/Dashboard/);
});

test('/taixiu replaces /casino and keeps the previous command block on buttons', async t => {
  const {client,i,replies}=fixture();
  assert.ok(client.commands.has('taixiu'));
  assert.ok(!client.commands.has('casino'));
  t.mock.method(db,'isMongo',()=>true);
  t.mock.method(db.GuildSettings,'findOne',()=>({lean:async()=>({disabledCommands:['casino','rank']})}));
  i.guildId='legacy-taixiu';
  i.customId='tx:1:tai';
  const st=await settings.getGuildSettings(i.guildId);
  assert.deepEqual(st.disabledCommands,['taixiu','rank']);
  await route.execute(i,client);
  assert.match(replies[0].content,/\/taixiu đang tắt/);
  const handle=t.mock.method(require('../src/casino/interactions'),'handle',async()=>{});
  t.mock.method(settings,'getGuildSettings',async()=>({disabledCommands:[]}));
  await route.execute(i,client);
  assert.equal(handle.mock.callCount(),1);
  await actions.handle({...i,customId:'rp:123:pick:fun',values:['taixiu']},client);
  assert.equal(handle.mock.callCount(),2);
  assert.equal(handle.mock.calls[1].arguments[1],'taixiu');
});

function privateClick(i, customId, values) {
  return { ...i, customId, values, message: { flags: { has: flag => flag === MessageFlags.Ephemeral } },
    async deferUpdate() { this.deferred = true; } };
}

test('B2.1 opens one private home, swaps pages, filters permissions and restores personal data', async t => {
  const { client, i, replies } = fixture();
  const state = require('../src/casino/game').initial();
  state.config.currency = 'Xu';
  state.config.base = 250;
  state.users['123'] = { balance: 50000000 };
  const original = structuredClone(state);
  t.mock.method(require('../src/casino/store').store, 'read', async () => state);
  t.mock.method(require('../src/utils/quests'), 'listFor', async () => [{done:true}, {done:true}, {done:false}]);
  i.user.username = 'Thủy';
  i.appPermissions = { has: () => true };
  await commands.get('help').execute(i, client);
  assert.equal(replies[0].flags, MessageFlags.Ephemeral);
  const view = replies[1];
  const ids = v => v.components.flatMap(r => r.toJSON().components.map(c => c.custom_id.slice(7)));
  assert.deepEqual(ids(view), ['view:commands','view:entertainment','do:play','daily:home','do:taixiu']);
  assert.equal(view.components[1].toJSON().components[1].style, 3);
  if (view.files) {
    const file = view.files[0];
    assert.match(file.description, /50\.000\.000 Xu · Nhiệm vụ 2\/3 · Nhận 250 Xu/);
    assert.equal(file.attachment.readUInt32BE(16), 896);
    assert.equal(file.attachment.readUInt32BE(20), 686);
  }
  const click = (action, values) => actions.handle(privateClick(i, 'rp:123:' + action, values), client);
  await click('view:commands');
  assert.deepEqual(replies.at(-1).attachments, []);
  assert.ok(!replies.at(-1).files);
  assert.ok(!menu.commandsFor(client, 'fun', i).some(c => c.data.name === 'tangcoin'));
  assert.ok(!menu.commandsFor(client, 'ai', i).length);
  await click('nav', ['music']);
  assert.ok(ids(replies.at(-1)).includes('pick:music'));
  await click('view:entertainment');
  assert.ok(ids(replies.at(-1)).includes('do:shop:list'));
  assert.ok(ids(replies.at(-1)).includes('view:home'));
  await click('view:home');
  assert.deepEqual(ids(replies.at(-1)), ids(view));
  assert.deepEqual(state, original);
  const second = { ...i, user: { id: '456', username: 'Minh' }, appPermissions: null };
  await menu.open(second, client);
  const text = replies.at(-1).embeds[0].toJSON();
  assert.match(text.title, /Minh/);
  assert.match(text.fields[1].value, /^5\.000 Xu/);
  assert.deepEqual(state, original);
});

test('private check-in obeys dashboard and owner, pays once, updates wallet and quest in place', async t => {
  const { client, i, replies } = fixture();
  const game = require('../src/casino/game');
  const store = require('../src/casino/store').store;
  const quests = require('../src/utils/quests');
  const state = game.initial();
  state.config.base = 150;
  state.config.checkInMinutes = 25;
  let completed = false;
  t.mock.method(store, 'read', async () => structuredClone(state));
  t.mock.method(store, 'update', async (gid, fn) => { fn(state); return structuredClone(state); });
  t.mock.method(quests, 'listFor', async () => [{ done: completed }]);
  const award = t.mock.method(quests, 'onCheckIn', async () => {
    completed = true;
    state.users['123'].balance += 30;
    return { completed: { balance: state.users['123'].balance, reward: 30, name: 'Điểm danh' } };
  });
  const st = { disabledCommands: ['diemdanh'] };
  t.mock.method(settings, 'getGuildSettings', async () => st);
  const id = 'rp:123:daily:home';
  await actions.handle(privateClick(i, id), client);
  assert.match(replies.at(-1).content, /Dashboard/);
  st.disabledCommands = [];
  await actions.handle(privateClick(i, 'rp:456:daily:home'), client);
  await actions.handle({ ...i, customId: id }, client);
  assert.deepEqual(state.users, {});
  await actions.handle(privateClick(i, id), client);
  const result = replies.at(-1);
  assert.match(result.content, /150 Coin.*\n.*30 Coin/);
  assert.ok(result.content.includes('<t:' + Math.ceil((state.users['123'].lastClaim + 25*60000)/1000) + ':R>'));
  assert.match(result.embeds[0].toJSON().fields[1].value, /5\.180 Coin\nNhiệm vụ 1\/1\nLúc \d{2}:\d{2} \(VN\)/);
  await actions.handle(privateClick(i, 'rp:123:daily:entertainment'), client);
  assert.match(replies.at(-1).content, /điểm danh lại/);
  assert.equal(award.mock.callCount(), 1);
  assert.equal(state.users['123'].balance, 5180);
});

test('public or legacy buttons cannot replace a public message with a private profile', async t => {
  const { i, client, replies } = fixture();
  t.mock.method(require('../src/casino/store').store, 'read', async () => { throw new Error('offline'); });
  await actions.handle({ ...i, customId: 'rp:123:view:home', message: { flags: { has: () => false } } }, client);
  assert.equal(replies[0].flags, MessageFlags.Ephemeral);
  assert.match(replies[1].embeds[0].toJSON().fields[1].value, /Ví chưa tải được/);
});

test('tiered preview matches actual reward across Vietnamese midnight without changing claims', () => {
  const game = require('../src/casino/game');
  const s = game.initial();
  s.config.checkInMode = 'tiered';
  s.config.base = 100;
  const u = s.users['123'] = { day: '2026-12-16', claim: '2026-12-16', streak: 3, claims: 4, balance: 5000 };
  for (const [time, expected] of [['2026-12-16T16:40Z', 50], ['2026-12-16T17:00Z', 130]]) {
    const now = Date.parse(time);
    const before = structuredClone(u);
    assert.equal(game.checkInQuote(s.config, u, game.periods(now).day).reward, expected);
    assert.deepEqual(u, before);
    assert.equal(game.claim(s, '123', now), expected);
  }
});

test('legacy AI and music shortcuts open /help privately and respect disabled commands', async t => {
  const { client, i, replies } = fixture();
  const st = { aiChatCfg: { enabled: true }, disabledCommands: ['play', 'diemdanh', 'coin'] };
  t.mock.method(settings, 'getGuildSettings', async () => st);
  t.mock.method(settings, 'lastKnown', () => st);
  const read = t.mock.method(require('../src/casino/store').store, 'read', async () => { throw Error('unexpected read'); });
  await actions.handle({ ...i, customId: 'rp:123:ask:panel' }, client);
  assert.equal(replies[0].flags, MessageFlags.Ephemeral);
  const home = replies[1];
  assert.equal(read.mock.callCount(), 0);
  assert.equal(home.components[1].toJSON().components.length, 1);
  assert.equal(home.components[1].toJSON().components[0].label, 'Tài Xỉu');
  assert.doesNotMatch(home.embeds[0].toJSON().fields[0].value, /play|coin/);
  await actions.handle(privateClick(i, 'rp:123:deck:more', ['panel']), client);
  assert.equal(replies.length, 3);
  assert.deepEqual(replies[2].attachments, []);
  st.disabledCommands.push('help');
  await actions.handle({ ...i, customId: 'rp:123:ask:panel' }, client);
  assert.match(replies.at(-1).content, /help đang tắt/);
});

test('ManageGuild alone does not expose giveaway Coin or /tangcoin in command directory', async () => {
  const { client, i, replies } = fixture(true);
  assert.ok(!menu.commandsFor(client, 'fun', i).some(cmd => cmd.data.name === 'tangcoin'));
  const click = () => actions.handle(privateClick(i, 'rp:123:pick:giveaway', ['giveaway']), client);
  await click();
  assert.match(replies.at(-1).embeds[0].description, /giveaway start/);
  assert.doesNotMatch(replies.at(-1).embeds[0].description, /giveaway coin/);
  i.guild.ownerId = i.user.id;
  await click();
  assert.match(replies.at(-1).embeds[0].description, /giveaway coin/);
});
