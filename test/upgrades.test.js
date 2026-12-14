const test = require('node:test');
const assert = require('node:assert/strict');
const art = require('../src/music/art');

test('four approved backgrounds and the rainy variant render distinct WebP cards offline', async () => {
  const cards = new Set();
  for (const { value } of art.choices) {
    const b = await art.image(value, { currentTrack: { title: 'Nhìn Em Lần Cuối '.repeat(12), author: 'Việt Mino Remix' },
      node: { isPaused: () => false, getTimestamp: () => ({ progress: 36 }) } });
    assert.equal(b.subarray(8, 12).toString(), 'WEBP');
    cards.add(require('node:crypto').hash('sha256', b));
  }
  assert.equal(cards.size, 5);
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
