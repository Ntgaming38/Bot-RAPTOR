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
