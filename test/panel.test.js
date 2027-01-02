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

function section(view, index) {
  return view.components[index].toJSON().components;
}
const controls = (view, index) => section(view, index).flatMap(item => item.components || []);
const contents = (view, index) => section(view, index).map(x => x.content || '').join('\n');

test('C3 lists every registered command once and renders every instruction within Discord limits', () => {
  const { client, i } = fixture(true);
  i.memberPermissions = { has: () => true };
  i.user.id = '12345678901234567890';
  assert.ok(!commands.has('panel'));
  const shown = [];
  function verify(view) {
    assert.equal(view.flags, MessageFlags.IsComponentsV2);
    assert.equal(view.components.length, 3);
    const ids = new Set();
    let total = 3;
    for (const n of [0, 1, 2]) {
      const children = section(view, n);
      total += children.length;
      assert.ok(children.length <= 10);
      for (const child of children) {
        if (child.components) assert.ok(child.components.length <= 5);
      }
      for (const item of controls(view, n)) {
        total++;
        assert.ok(item.custom_id.length <= 100 && !ids.has(item.custom_id));
        ids.add(item.custom_id);
        if (item.options) assert.ok(item.options.length <= 25 && item.options.length > 0);
      }
    }
    assert.ok(total <= 40);
    assert.ok(contents(view, 0).length + contents(view, 1).length + contents(view, 2).length <= 4000);
  }
  verify(menu.render(i, client));
  for (const { key } of menu.categories) {
    const view = menu.render(i, client, key);
    verify(view);
    const section = menu.sectionFor(key);
    const n = section === 'wallet' ? 2 : section === 'entertainment' ? 1 : 0;
    const picker = controls(view, n).find(c => c.custom_id.endsWith(':guide:' + key));
    for (const other of [0,1,2].filter(x => x !== n)) {
      assert.ok(!controls(view,other).some(c => c.custom_id.endsWith(':guide:' + key)));
    }
    for (const { value } of picker.options) {
      if (value === 'home') continue;
      assert.ok(contents(view,n).includes('`/' + value + '`'));
      shown.push(value);
      const cmd = menu.render(i, client, key, {}, null, '', value);
      verify(cmd);
      assert.ok(contents(cmd, n).includes('/' + value));
      const sub = controls(cmd, n).find(c => c.custom_id.includes(':detail:'));
      for (const o of sub?.options || []) {
        const selected = menu.render(i, client, key, {}, null, '', value, o.value);
        verify(selected);
        assert.ok(contents(selected, n).includes('/' + value + ' ' + o.value));
      }
    }
  }
  assert.deepEqual(shown.sort(), [...commands.keys()].sort());
  assert.ok(commands.size <= 100);
  // Lệnh menu chuột phải của Discord không có mô tả (không cho phép đặt) nên bỏ qua kiểm tra này.
  for (const cmd of commands.values()) { const d = cmd.data.toJSON().description; if (d !== undefined) assert.ok(d.length <= 100); }
});

test('C3 sends one private response with three separate banners, or text headings when uploads are unavailable', async () => {
  const { client, i, replies } = fixture();
  await menu.open(i, client);
  assert.equal(replies[0].flags, MessageFlags.Ephemeral);
  assert.ok(!replies[1].files);
  assert.match(contents(replies[1], 0), /Hướng dẫn lệnh/);
  assert.match(contents(replies[1], 1), /Giải trí/);
  assert.match(contents(replies[1], 2), /Ví của tôi/);
  i.appPermissions = { has: () => true };
  await menu.open(i, client);
  const view = replies[3];
  assert.equal(view.flags, MessageFlags.IsComponentsV2);
  assert.ok(!view.embeds && !view.content);
  assert.equal(view.files.length, 3);
  for (const [n, file] of view.files.entries()) {
    assert.equal(file.attachment.subarray(1, 4).toString(), 'PNG');
    assert.equal(file.attachment.readUInt32BE(16), 704);
    assert.equal(file.attachment.readUInt32BE(20), 130);
    const header = section(view, n)[0];
    assert.equal(header.items[0].media.url, 'attachment://' + file.name);
    assert.equal(header.items[0].description, file.description);
  }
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
  return { ...i, customId, values, message: { flags: { has: flag => [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2].includes(flag) } },
    async deferUpdate() { this.deferred = true; } };
}

test('C3 separates read-only help from live actions and keeps each balance private', async t => {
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
  const ids = (v,n) => controls(v,n).map(c => c.custom_id.slice(7));
  assert.deepEqual(view.components.map(c => c.toJSON().accent_color), [0x56d8fa,0xff86b8,0xffbf58]);
  assert.deepEqual(ids(view,0), ['nav:commands']);
  assert.deepEqual(ids(view,1), ['nav:entertainment','do:play','do:join','do:taixiu','do:lieng','do:quests']);
  assert.deepEqual(ids(view,2), ['guide:wallet','daily:home','do:chuyencoin','do:coin']);
  assert.equal(controls(view,2)[1].style, 3);
  assert.match(view.files[2].description, /50\.000\.000 Xu/);
  assert.match(contents(view,1), /Nhiệm vụ 2\/3/);
  assert.match(contents(view,2), /Điểm danh \+250 Xu/);
  const click = async (action, values) => {
    await actions.handle(privateClick(i, 'rp:123:' + action, values), client);
    return replies.at(-1);
  };
  assert.ok(!menu.commandsFor(client, 'wallet', i).some(c => c.data.name === 'tangcoin'));
  assert.ok(!menu.commandsFor(client, 'ai', i).length);
  const group = await click('nav:entertainment', ['music']);
  assert.deepEqual(group.attachments, []);
  assert.ok(ids(group,1).includes('guide:music'));
  const play = t.mock.method(client.commands.get('play'), 'execute', async () => {});
  const shown = await click('guide:music', ['play']);
  assert.equal(play.mock.callCount(),0);
  assert.match(contents(shown,1), /\/play song:/);
  assert.deepEqual(controls(shown,1).filter(c=>c.label).map(c=>c.label),['Phát nhạc','Đọc tin nhắn','Tài Xỉu','Liêng','Nhiệm vụ']);
  const collapsed = await click('nav', ['home']);
  assert.deepEqual(ids(collapsed,0), ['nav:commands']);
  assert.deepEqual(state, original);
  const second = { ...i, user: { id: '456', username: 'Minh' } };
  await menu.open(second, client);
  const next = replies.at(-1);
  assert.match(next.files[2].description, /5\.000 Xu/);
  assert.ok(view.files[0].attachment.equals(next.files[0].attachment));
  assert.ok(view.files[1].attachment.equals(next.files[1].attachment));
  assert.ok(!view.files[2].attachment.equals(next.files[2].attachment));
  assert.deepEqual(state, original);
});

test('C3 registers /help without arguments and opens home even with an old group option', async () => {
  const { i, client, replies } = fixture();
  const help = commands.get('help');
  assert.deepEqual(help.data.toJSON().options ?? [], []);
  await help.execute({ ...i, options: { getString: () => 'music' } }, client);
  const home = replies.at(-1);
  assert.equal(home.components.length, 3);
  assert.ok(!controls(home,1).some(c => c.custom_id.endsWith('guide:music')));
  const usage = contents(menu.render(i, client, 'utility', {}, null, '', 'help'),0);
  assert.match(usage, /`\/help`/);
  assert.doesNotMatch(usage, /group/);
});

test('C3 in-panel group selection, subcommands, permissions, ownership and old music embeds', async () => {
  const { i, client, replies } = fixture(true);
  const click = async (id, value) => {
    await actions.handle(privateClick(i, id, [value]), client);
    return replies.at(-1);
  };
  await click('rp:123:nav:entertainment', 'music');
  assert.ok(controls(replies.at(-1),1).some(c => c.custom_id.endsWith('guide:music')));
  const view = await click('rp:123:guide:giveaway', 'giveaway');
  const sub = controls(view,0).at(-1);
  assert.ok(!sub.options.some(o => o.value === 'coin'));
  assert.match((await click(sub.custom_id,'coin')).content,/không hợp lệ/);
  assert.match((await click('rp:456:guide:music','play')).content,/không hợp lệ/);
  const guide = await click(sub.custom_id, 'start');
  assert.match(contents(guide,0), /giveaway start/);
  assert.match(contents(guide,0), /prize/);
  const old = privateClick(i, 'rp:123:view:home');
  old.message.flags.has = f => f === MessageFlags.Ephemeral;
  await actions.handle(old, client);
  assert.deepEqual(replies.at(-1).embeds, []);
  assert.equal(replies.at(-1).content, null);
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
  const id = 'rp:123:daily:home:music:play';
  await actions.handle(privateClick(i, id), client);
  assert.match(replies.at(-1).content, /Dashboard/);
  st.disabledCommands = [];
  await actions.handle(privateClick(i, 'rp:456:daily:home'), client);
  await actions.handle({ ...i, customId: id }, client);
  assert.deepEqual(state.users, {});
  await actions.handle(privateClick(i, id), client);
  const result = replies.at(-1);
  assert.match(contents(result,2), /150 Coin.*\n.*30 Coin/);
  assert.ok(contents(result,2).includes('<t:' + Math.ceil((state.users['123'].lastClaim + 25*60000)/1000) + ':R>'));
  assert.match(contents(result,2), /5\.180 Coin/);
  assert.match(contents(result,1), /Nhiệm vụ 1\/1/);
  assert.match(contents(result,1), /\/play song:/);
  await actions.handle(privateClick(i, 'rp:123:daily:entertainment'), client);
  assert.match(contents(replies.at(-1),2), /điểm danh lại/);
  assert.equal(award.mock.callCount(), 1);
  assert.equal(state.users['123'].balance, 5180);
});

test('public or legacy buttons cannot replace a public message with a private profile', async t => {
  const { i, client, replies } = fixture();
  t.mock.method(require('../src/casino/store').store, 'read', async () => { throw new Error('offline'); });
  await actions.handle({ ...i, customId: 'rp:123:view:home', message: { flags: { has: () => false } } }, client);
  assert.equal(replies[0].flags, MessageFlags.Ephemeral);
  assert.match(contents(replies[1],2), /Ví chưa tải được/);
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
  t.mock.method(require('../src/utils/aiVps'),'configured',()=>true);
  const st = { aiChatCfg: { enabled: true, provider:'vps' }, disabledCommands: ['play', 'diemdanh', 'coin'] };
  t.mock.method(settings, 'getGuildSettings', async () => st);
  t.mock.method(settings, 'lastKnown', () => st);
  const read = t.mock.method(require('../src/casino/store').store, 'read', async () => { throw Error('unexpected read'); });
  await actions.handle({ ...i, customId: 'rp:123:ask:panel' }, client);
  assert.equal(replies[0].flags, MessageFlags.Ephemeral);
  const home = replies[1];
  assert.equal(read.mock.callCount(), 0);
  assert.deepEqual(controls(home,1).filter(c=>c.label).map(c=>c.label), ['Đọc tin nhắn','Tài Xỉu','Liêng','Nhiệm vụ']);
  assert.deepEqual(controls(home,2).filter(c=>c.label).map(c=>c.label), ['Chuyển tiền']);
  assert.doesNotMatch(contents(home,0), /play|coin/);
  await actions.handle(privateClick(i, 'rp:123:deck:more', ['panel']), client);
  assert.equal(replies.length, 3);
  assert.deepEqual(replies[2].attachments, []);
  st.disabledCommands.push('help');
  await actions.handle({ ...i, customId: 'rp:123:ask:panel' }, client);
  assert.match(replies.at(-1).content, /help đang tắt/);
});

test('ManageGuild alone does not expose giveaway Coin or /tangcoin in command directory', async () => {
  const { client, i, replies } = fixture(true);
  assert.ok(!menu.commandsFor(client, 'wallet', i).some(cmd => cmd.data.name === 'tangcoin'));
  const click = () => actions.handle(privateClick(i, 'rp:123:pick:giveaway', ['giveaway']), client);
  await click();
  assert.match(replies.at(-1).embeds[0].description, /giveaway start/);
  assert.doesNotMatch(replies.at(-1).embeds[0].description, /giveaway coin/);
  i.guild.ownerId = i.user.id;
  await click();
  assert.match(replies.at(-1).embeds[0].description, /giveaway coin/);
});

test('C3 fallback retries only rendering when an uploaded image fails after check-in', async t => {
  const { i, client } = fixture();
  const checkIn = t.mock.method(require('../src/casino/interactions'), 'checkIn', async () => 'Đã nhận 100 Coin');
  const click = privateClick(i, 'rp:123:daily:home:fun:chuyencoin');
  click.appPermissions = { has: () => true };
  const attempts = [];
  click.editReply = async payload => {
    attempts.push(payload);
    if (attempts.length === 1) throw Object.assign(new Error('file rejected'), { code: 50013 });
  };
  await actions.handle(click,client);
  assert.equal(attempts.length, 2);
  assert.equal(checkIn.mock.callCount(), 1);
  assert.ok(!attempts[1].files);
  assert.match(contents(attempts[1],2), /chuyencoin nguoi_nhan/);
  assert.match(contents(attempts[1],2), /Đã nhận 100 Coin/);
  assert.deepEqual(attempts[1].attachments, []);
  assert.equal(attempts[1].content, undefined);
});

test('C3 command lookup never executes a command and action buttons still launch their forms', async t => {
  const { i, client, replies } = fixture();
  const click = async (id, choice) => {
    await route.execute(privateClick(i, 'rp:123:' + id, choice ? [choice] : undefined), client);
    return replies.at(-1);
  };
  const pay = t.mock.method(client.commands.get('chuyencoin'), 'showForm', async () => {});
  const guide = await click('guide:fun', 'chuyencoin');
  assert.match(contents(guide,2), /nguoi_nhan/);
  assert.equal(pay.mock.callCount(),0);
  await click('do:chuyencoin');
  assert.equal(pay.mock.callCount(),1);
  assert.equal((await click('do:play')).toJSON().custom_id, 'rp:123:form:play');
  t.mock.method(settings,'getGuildSettings',async()=>({disabledCommands:['help']}));
  assert.match((await click('guide:fun','chuyencoin')).content,/help đang tắt/);
});

test('C3 routes every category and shortcut to just one panel and hides empty groups', async t => {
  const { i, client, replies } = fixture();
  i.memberPermissions = { has: () => true };
  const home = menu.render(i, client);
  const options = n => controls(home,n)[0].options.map(o => o.value);
  assert.deepEqual(options(0), ['level','utility','ticket','giveaway','moderation','ai','system']);
  assert.deepEqual(options(1), ['music','tts','library','fun']);
  assert.deepEqual(options(2), ['home','chuyencoin','coin','diemdanh','shop','tangcoin']);
  assert.doesNotMatch(contents(home,0), /giải trí|trò chơi|nhạc|ví của tôi/i);
  for (const n of [1,2]) {
    const names = options(n).flatMap(key => n === 1 ? menu.commandsFor(client,key,i).map(c => c.data.name) : [key]);
    for (const b of controls(home,n).filter(c=>c.label)) {
      assert.ok(names.includes(b.custom_id.includes(':daily:') ? 'diemdanh' : b.custom_id.split(':').pop()));
    }
  }
  await actions.handle(privateClick(i,'rp:123:nav:commands',['music']),client);
  assert.match(replies.at(-1).content,/không hợp lệ/);
  const disabledCommands = menu.commandsFor(client, 'library', i).map(c=>c.data.name);
  t.mock.method(settings,'lastKnown',()=>({disabledCommands}));
  assert.ok(!controls(menu.render(i,client),1)[0].options.some(o=>o.value==='library'));
});

test('C3 refresh shows the actual zero or large balance, server currency and transfer modal without renaming slash options', async t => {
  const { i, client, replies } = fixture();
  const game = require('../src/casino/game');
  const state = game.initial();
  i.appPermissions = { has: () => true };
  t.mock.method(require('../src/casino/store').store,'read',async gid => {
    assert.equal(gid,i.guildId);
    return structuredClone(state);
  });
  for (const [index,unit] of game.CURRENCIES.entries()) {
    state.config.currency = unit;
    const amount = index ? 1234567890 + index : 0;
    state.users['123'] = { balance:amount };
    const click = async (event,value) => {
      await actions.handle(privateClick(i,'rp:123:'+event, value ? [value] : undefined),client);
      return replies.at(-1);
    };
    const home = await click('guide:wallet','home');
    assert.equal(home.files[2].description,'Ví của tôi · '+game.coins(amount,unit));
    assert.equal(controls(home,2).find(b=>b.custom_id.endsWith('do:chuyencoin')).label,'Chuyển '+unit);
    const help = await click('guide:wallet','chuyencoin');
    assert.ok(contents(help,2).includes('Chuyển '+unit));
    assert.ok(contents(help,2).includes('so_coin'));
    if (unit !== 'Coin') assert.doesNotMatch(JSON.stringify(help.components),/\bCoin\b/);
    const modal = (await click('do:chuyencoin')).toJSON();
    assert.equal(modal.title,'Chuyển '+unit);
    assert.equal(modal.components[1].label,'Số '+unit);
    assert.equal(require('../src/casino/board').transferButton(unit).toJSON().label,modal.title);
  }
});

test('C3 listens only for committed changes in the selected wallet and edits only the latest private board', async t => {
  const { i, client } = fixture();
  const { store, createStore } = require('../src/casino/store');
  const data = createStore(path.join(tmp,'wallet-test'),{isMongo:()=>false});
  i.guildId = '935';
  const id = i.guildId+':'+i.user.id;
  t.after(()=>menu.stopLive(id));
  t.mock.method(store,'read',data.read);
  t.mock.method(store,'watchWallet',data.watchWallet);
  const views = [];
  i.editReply = async payload => {
    views.push(payload);
    return { flags: { has: flag => flag === MessageFlags.Ephemeral } };
  };
  await menu.open(i,client);
  await menu.open(i,client,'songs',false,'','play');
  await data.update('935',s=>{s.users['456']={balance:50};});
  await data.update('936',s=>{s.users['123']={balance:60};});
  assert.equal(store.read.mock.callCount(),2);
  await data.update('935',s=>{s.users['123']={balance:0};});
  await data.update('935',s=>{s.config.currency='VND';});
  await new Promise(resolve=>setTimeout(resolve,1400));
  assert.equal(views.length,3);
  assert.match(contents(views.at(-1),2),/\*\*0 VND\*\*/);
  assert.match(contents(views.at(-1),1),/\/play song:/);
  assert.equal(store.read.mock.callCount(),3);
});
