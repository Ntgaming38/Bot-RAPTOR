const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { MessageFlags, PermissionFlagsBits: P } = require('discord.js');
const { initial } = require('../src/casino/game');
const { createStore, store } = require('../src/casino/store');
const { createService, validate } = require('../src/lieng/service');
const { deal, score, split, face } = require('../src/lieng/cards');
const g = require('../src/lieng/game');
const view = require('../src/lieng/view');
const person = (id) => ({ id: String(id), name: 'P' + id });
const cfg = { ...g.defaults, enabled: true, channelId: '99' };
function fixture(balances = [], mode = 'wallet') {
  const s = initial(),
    t = (s.lieng = g.fresh());
  s.config.currency = 'Xu';
  t.config = { ...cfg, mode };
  balances.forEach((balance, i) => {
    s.users[i + 1] = { balance };
    g.lobby(s, person(i + 1), { type: 'join' }, 0);
  });
  return s;
}
const start = (s) => g.lobby(s, person(1), { type: 'start' }, 1);
const act = (s, id, type, amount) => g.act(s, String(id), { type, amount }, 2);
const total = (s) => Object.values(s.users).reduce((n, u) => n + u.balance, s.lieng.bank);
test('52 distinct cards, low/high straights, pictures and score order', () => {
  const deck = deal(17).flat();
  assert.equal(new Set(deck).size, 51);
  for (const n of deck) assert.ok(n >= 0 && n < 52);
  const order = [
    [0, 1, 2],
    [48, 49, 50],
    [0, 44, 48],
    [40, 44, 48],
    [0, 4, 8],
    [40, 41, 44],
    [4, 5, 16],
    [36, 40, 44],
  ];
  assert.deepEqual(
    order.map((x) => score(x).name),
    ['Sáp A', 'Sáp K', 'Liêng A', 'Liêng K', 'Liêng 3', 'Ảnh', '9 điểm', 'Liêng Q'],
  );
  assert.equal(score([0, 4, 48]).value, 3);
  assert.equal(score([40, 4, 25]).value, 9);
  assert.equal(score([36, 37, 40]).value, 0);
});
test('short all-ins only win matched layers, excess returned and ties split', () => {
  const s = fixture([100, 300, 900]);
  start(s);
  const t = s.lieng;
  t.hand.players.forEach((p, i) => {
    p.cards = [
      [0, 1, 2],
      [4, 8, 12],
      [16, 17, 22],
    ][i];
  });
  act(s, 2, 'all');
  act(s, 3, 'call');
  assert.deepEqual(
    Object.values(s.users).map((u) => u.balance),
    [300, 400, 600],
  );
  assert.deepEqual(
    t.history[0].pots.map((p) => p.amount),
    [300, 400],
  );
  const a = { cards: [0, 1, 2], bet: 35 },
    b = { cards: [12, 13, 14], bet: 100 },
    c = { cards: [8, 9, 11], bet: 150 };
  assert.deepEqual(split([a, b, c]).awards, [105, 130, 50]);
  assert.deepEqual(
    split([
      { ...a, fold: true },
      { ...b, cards: [40, 41, 48] },
      { ...c, cards: [44, 45, 49] },
    ]).awards,
    [0, 118, 167],
  );
});
test('no table cap, many raises, all-in and uncalled refund with one shared wallet', () => {
  const s = fixture([5000000000, 5000000000]);
  start(s);
  assert.throws(() => act(s, 2, 'fold'), /lượt/);
  assert.throws(() => act(s, 1, 'raise', 5000000000), /số dư/);
  for (let i = 0; i < 24; i++) act(s, (i % 2) + 1, 'raise', 1000000 * (i + 1));
  act(s, 1, 'all');
  act(s, 2, 'fold');
  assert.equal(s.lieng.hand, null);
  assert.equal(total(s), 10000000000);
  assert.equal(s.lieng.history[0].pots[1].refund, true);
  assert.ok(s.lieng.history[0].rows.every((r) => !r.cards.length));
});
test('ante locked before others join, no double deposit, bank counts only once', () => {
  const s = fixture([30000000]);
  g.lobby(s, person(1), { type: 'ante', amount: 5000000 }, 0);
  assert.throws(() => g.lobby(s, person(1), { type: 'bot' }, 0), /Quỹ/);
  g.fund(s, '1', 15000000, 0, 0);
  assert.throws(() => g.fund(s, '1', 100, 0, 0), /đã thay đổi/);
  for (let j = 0; j < 3; j++) g.lobby(s, person(1), { type: 'bot' }, 0);
  start(s);
  assert.equal(s.lieng.hand, null);
  assert.equal(s.lieng.history[0].total, 20000000);
  assert.equal(total(s), 30000000);
});
test('BOT play is bounded by its stack, practice never debits wallets, new users take the next seats', () => {
  for (const mode of ['practice', 'wallet']) {
    for (let n = 0; n < 75; n++) {
      const s = fixture([10000], mode);
      if (mode === 'wallet') g.fund(s, '1', 5000, 0, 0);
      for (let j = 0; j < 5; j++) g.lobby(s, person(1), { type: 'bot' }, 0);
      start(s);
      g.lobby(s, person(2), { type: 'join' }, 2);
      act(s, 1, 'all');
      let moves = 0;
      while (s.lieng.hand) {
        assert.ok(++moves < 200);
        g.tick(s, s.lieng.hand.until);
      }
      assert.equal(total(s), 10000);
      assert.equal(g.owner(s.lieng), '2');
      assert.equal(s.lieng.seats.length, 1);
      if (mode === 'practice') assert.deepEqual(s.users, { 1: { balance: 10000 } });
    }
  }
});
test('human timeout checks or folds, prolonged interruption refunds all players exactly once', () => {
  const s = fixture([1000, 2000]);
  start(s);
  g.tick(s, 20001);
  assert.equal(g.current(s.lieng).id, '2');
  act(s, 2, 'raise', 400);
  g.tick(s, s.lieng.hand.until);
  assert.equal(s.users[1].balance, 900);
  assert.equal(s.users[2].balance, 2100);
  const x = fixture([1000]);
  g.fund(x, '1', 500, 0, 0);
  g.lobby(x, person(1), { type: 'bot' }, 0);
  start(x);
  g.tick(x, 90000);
  assert.equal(g.tick(x, 91000), false);
  assert.equal(x.lieng.bank, 500);
  assert.equal(x.users[1].balance, 500);
  assert.equal(x.lieng.history[0].cancel, true);
});
test('only the owner sees cards through ephemeral interactions, static channel link elsewhere', async (t) => {
  const s = fixture([2000, 5000]);
  start(s);
  t.mock.method(store, 'read', async () => s);
  const pub = await view.board(s);
  assert.match(pub.embeds[0].footer.text, /chơi một mình/);
  assert.ok(pub.files[0].attachment.length > 10000);
  const p = s.lieng.hand.players[0];
  const cards = p.cards.map(face).join(' ');
  assert.ok(!pub.content.includes(cards));
  const handle = require('../src/lieng/interactions').handle;
  const i = {
    customId: 'lg:view:1',
    user: person(1),
    guildId: '11',
    channelId: '99',
    guild: { channels: { cache: new Map([['99', { id: '99', permissionsFor: () => ({ has: () => true }) }]]) } },
    async deferReply(o) {
      assert.equal(o.flags, MessageFlags.Ephemeral);
      this.deferred = true;
    },
    editReply: (o) => o,
  };
  const own = await handle(i);
  assert.ok(own.content.includes(cards), own.content);
  assert.equal(own.files.length, 1);
  assert.ok(!(await handle({ ...i, user: person(3) })).files);
  const link = await handle({ ...i, channelId: '77' });
  assert.match(link.content, /<#99>/);
  assert.match(link.content, /Thêm BOT/);
});

function channelFixture(test) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lieng-'));
  test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const db = createStore(tmp, { isMongo: () => false }),
    messages = new Map();
  const guild = { id: '11', client: { user: { id: 'bot' } }, members: { me: {} }, channels: { cache: new Map() } };
  let seq = 0;
  const ch = {
    id: '99',
    type: 0,
    permissionsFor: () => ({ has: () => true }),
    async send(data) {
      const id = String(++seq);
      const msg = {
        id,
        data,
        author: guild.client.user,
        pin: async () => {
          msg.pinned = true;
        },
        delete: async () => messages.delete(id),
      };
      messages.set(id, msg);
      return msg;
    },
    messages: {
      fetch: async (id) => messages.get(id),
      edit: async (id, data) => {
        if (!messages.has(id)) throw Object.assign(new Error('missing'), { code: 10008 });
        messages.get(id).data = data;
      },
    },
  };
  guild.channels.cache.set('99', ch);
  const render = async (s) => ({ content: 'v' + s.lieng.revision });
  const service = createService(db, () => 100, render);
  return { db, guild, ch, messages, service, render };
}
test('separate channel, pin check, sticky replacement, deleted board and disabled cleanup', async (t) => {
  const { db, guild, ch, messages, service } = channelFixture(t);
  const pin = { ...cfg, placement: 'pin' };
  const s = fixture();
  s.config.channelId = '99';
  assert.throws(() => validate(guild, cfg, s), /Tài Xỉu/);
  ch.permissionsFor = () => ({ has: (p) => p !== P.PinMessages });
  await assert.rejects(service.configure(guild, pin), /ghim/);
  ch.permissionsFor = () => ({ has: () => true });
  await service.configure(guild, pin);
  assert.equal(messages.get('1').pinned, true);
  await service.configure(guild, cfg);
  assert.deepEqual([...messages.keys()], ['2']);
  await service.sync(guild, '2');
  assert.deepEqual([...messages.keys()], ['3']);
  messages.delete('3');
  await service.sync(guild);
  assert.equal((await db.read('11')).lieng.messageId, '4');
  ch.send = async () => {
    throw Error('offline');
  };
  await assert.rejects(service.configure(guild, cfg), /offline/);
  assert.equal(messages.size, 1);
  await service.configure(guild, { ...cfg, enabled: false });
  assert.equal(messages.size, 0);
});
test('stale click, wrong channel, queued writes, restart recovery and move during a hand', async (t) => {
  const { db, guild, service, render } = channelFixture(t);
  await service.configure(guild, cfg);
  const run = (id, type, rev, ch = '99') => service.perform(guild, ch, person(id), { type }, rev, '1');
  await assert.rejects(run(1, 'join', 1, '88'), /đúng kênh/);
  await run(1, 'join', 1);
  await run(2, 'join', 2);
  const results = await Promise.allSettled([run(1, 'start', 3), run(1, 'start', 3)]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const s = await db.read('11');
  assert.equal(s.users[1].balance, 4900);
  await assert.rejects(service.configure(guild, cfg), /chờ/);
  await service.sync(guild, '1');
  assert.deepEqual((await db.read('11')).lieng.hand, s.lieng.hand);
  const restarted = createService(db, () => 100000, render);
  await restarted.sync(guild);
  await restarted.sync(guild);
  const x = await db.read('11');
  assert.equal(x.users[1].balance, 5000);
  assert.equal(x.lieng.history.length, 1);
  assert.equal(x.lieng.history[0].cancel, true);
});

test('quick solo training needs no funds, then switches back to the server wallet', () => {
  const s = fixture();
  g.lobby(s, person(1), { type: 'train' }, 0);
  assert.equal(g.label(s), 'điểm tập');
  assert.equal(s.lieng.hand.players.length, 4);
  g.finish(s, 1, true);
  assert.equal(g.label(s), 'Xu');
  assert.deepEqual(s.users, {});
  assert.equal(s.lieng.bank, 0);
});

test('raises use exact percentages and stale wallet amounts cannot authorize all-in', async () => {
  const s = fixture([1001, 2000]);
  start(s);
  const menu = await view.personal(s, '1', true);
  const keys = menu.components[0].toJSON().components;
  assert.equal(keys.length, 5);
  assert.match(keys[2].custom_id, /^lg:p75:901:/);
  g.act(s, '1', { type: 'raise', percent: 75, expected: 901 }, 4);
  assert.equal(s.users[1].balance, 226);
  s.users[2].balance++;
  assert.throws(() => g.act(s, '2', { type: 'all', expected: 1900 }, 5), /thay đổi/);
  assert.equal(s.users[2].balance, 1901);
});

test('server managers cannot fund BOTs, only Administrator or owner can, API hides all hands', async (t) => {
  const s = fixture([2000, 2000]);
  start(s);
  const routes = {},
    reads = {};
  const app = {
    get: (k, ...handlers) => {
      reads[k] = handlers.at(-1);
    },
    post: (k, ...handlers) => {
      routes[k] = handlers.at(-1);
    },
  };
  const granted = new Set([P.ManageGuild]);
  const member = { id: '1', permissions: { has: (k) => granted.has(k) } };
  const { guild } = channelFixture(t);
  guild.members.fetch = async () => member;
  const request = { params: { gid: '11' }, session: { user: { id: '1' } }, body: { amount: 100, version: 0 } };
  const response = {
    set() {},
    status(code) {
      this.code = code;
      return this;
    },
    json(data) {
      this.data = data;
    },
  };
  t.mock.method(store, 'read', async () => s);
  t.mock.method(store, 'update', async (gid, fn) => {
    fn(s);
    return s;
  });
  t.mock.method(require('../src/utils/activity'), 'record', async () => {});
  require('../src/dashboard/casino').mount(
    app,
    () => {},
    () => ({ guilds: { cache: new Map([['11', guild]]) } }),
  );
  await reads['/dashboard/api/guilds/:gid/casino/lieng'](request, response);
  assert.equal(response.data.playing, true);
  assert.doesNotMatch(JSON.stringify(response.data), /players|cards|history|seats/);
  const fund = routes['/dashboard/api/guilds/:gid/casino/lieng/fund'];
  await fund(request, response);
  assert.equal(response.code, 403);
  assert.equal(s.lieng.bank, 0);
  g.finish(s, 3, true);
  granted.add(P.Administrator);
  await fund(request, response);
  assert.equal(response.data.ok, true);
  assert.equal(s.lieng.bank, 100);
  assert.equal(s.users[1].balance, 1900);
  granted.delete(P.Administrator);
  guild.ownerId = '1';
  request.body.version = 1;
  await fund(request, response);
  assert.equal(s.lieng.bank, 200);
});

test('loss of channel permissions refunds the whole hand without sending to a fallback channel', async (t) => {
  const { db, guild, service, ch } = channelFixture(t);
  await service.configure(guild, cfg);
  for (const [id, type, rev] of [
    [1, 'join', 1],
    [2, 'join', 2],
    [1, 'start', 3],
  ])
    await service.perform(guild, '99', person(id), { type }, rev, '1');
  ch.permissionsFor = () => ({ has: () => false });
  await assert.rejects(service.sync(guild), /Bot cần quyền/);
  const s = await db.read('11');
  assert.equal(s.lieng.hand, null);
  assert.equal(s.lieng.history[0].cancel, true);
  assert.equal(s.users[1].balance, 5000);
  assert.equal(s.users[2].balance, 5000);
});
