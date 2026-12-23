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
const total = (s) => Object.values(s.users).reduce((n, u) => n + u.balance, 0);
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
const sit = (s, id, type, amount) => g.lobby(s, person(id), { type, amount }, 5);
const seats = (s) => s.lieng.seats.map((p) => p.id);
test('unlimited BOT matches a large all-in without touching another wallet or the old bank', () => {
  const s = fixture([50000000]);
  const t = s.lieng;
  t.bank = 37;
  s.users[9] = { balance: 1000 };
  sit(s, 1, 'bot');
  sit(s, 1, 'ante', 5000000);
  assert.deepEqual(seats(s), ['1', 'b0']);
  start(s);
  const [human, bot] = t.hand.players;
  human.cards = [0, 1, 2];
  bot.cards = [12, 13, 14];
  assert.equal(g.chips(s, bot), Infinity);
  assert.equal(Object.hasOwn(bot, 'stack'), false);
  const saved = JSON.parse(JSON.stringify(s));
  assert.equal(g.chips(saved, saved.lieng.hand.players[1]), Infinity);
  act(s, 1, 'all');
  assert.equal(s.users[1].balance, 0);
  act(s, 'b0', 'call');
  assert.equal(t.history[0].total, 100000000);
  assert.equal(s.users[1].balance, 100000000);
  assert.deepEqual(s.users[9], { balance: 1000 });
  assert.equal(t.bank, 37);
  assert.equal(s.users.b0, undefined);
  assert.equal(g.stake(t), 5000000);
  assert.ok(t.seats.every((p) => !p.cards && !p.bet));
  start(s);
  assert.equal(g.current(t).id, 'b0');
  act(s, 'b0', 'raise', 80000000);
  act(s, 1, 'fold');
  assert.equal(s.users[1].balance, 95000000);
  assert.equal(t.bank, 37);
  assert.equal(t.history[0].pots[1].refund, true);
  assert.deepEqual(seats(s), ['1', 'b0']);
  sit(s, 1, 'leave');
  assert.deepEqual(seats(s), []);
  assert.equal(g.stake(t), cfg.ante);
});
test('a solo fold keeps the BOT, shows the result for six seconds and redeals after a reload', async () => {
  const s = fixture([1000]);
  sit(s, 1, 'bot');
  start(s);
  act(s, 1, 'fold');
  const saved = JSON.parse(JSON.stringify(s));
  assert.equal(g.deadline(saved.lieng), 6002);
  assert.equal(g.tick(saved, 6001), false);
  assert.equal(saved.users[1].balance, 900);
  assert.deepEqual(seats(saved), ['1', 'b0']);
  const pub = await view.board(saved);
  assert.doesNotMatch(pub.content, /Hết chờ/);
  assert.match(pub.content, /Tự chia ván mới/);
  assert.ok(pub.components[0].toJSON().components.some((c) => c.label === 'Chơi tiếp' && !c.disabled));
  assert.throws(() => sit(saved, 2, 'start'), /chủ bàn/);
  g.tick(saved, 6002);
  assert.equal(g.tick(saved, 6002), false);
  assert.equal(saved.users[1].balance, 800);
  assert.equal(saved.lieng.seq, 2);
  assert.deepEqual(saved.lieng.hand.players.map((p) => p.bet), [100, 100]);
  sit(saved, 1, 'leave');
  assert.equal(saved.users[1].balance, 800);
  act(saved, 'b0', 'fold');
  assert.equal(saved.users[1].balance, 1000);
  assert.deepEqual(seats(saved), []);
  assert.equal(saved.lieng.ready, undefined);
});
test('five BOTs stay through all-ins, no BOT-only raising loop, practice never debits a wallet', () => {
  for (const mode of ['practice', 'wallet']) {
    for (let n = 0; n < 75; n++) {
      const s = fixture([10000], mode);
      for (let j = 0; j < 5; j++) sit(s, 1, 'bot');
      assert.throws(() => sit(s, 1, 'bot'), /6 ghế/);
      assert.throws(() => sit(s, 2, 'join'), /6 ghế/);
      start(s);
      assert.throws(() => sit(s, 2, 'join'), /6 ghế/);
      act(s, 1, 'all');
      let moves = 0;
      while (s.lieng.hand) {
        assert.ok(++moves <= 5);
        g.tick(s, s.lieng.hand.until);
      }
      const row = s.lieng.history[0].rows[0];
      assert.equal(total(s), mode === 'wallet' ? row.award : 10000);
      assert.deepEqual(seats(s), ['1', 'b0', 'b1', 'b2', 'b3', 'b4']);
      if (mode === 'practice') assert.deepEqual(s.users, { 1: { balance: 10000 } });
      sit(s, 1, 'leave');
      assert.deepEqual(seats(s), []);
    }
  }
});
test('queued players enter automatically, a new host keeps the BOT until the last human leaves', () => {
  const s = fixture([5000, 5000]);
  sit(s, 1, 'bot');
  assert.throws(() => sit(s, 2, 'ante', 1000), /chủ bàn/);
  start(s);
  sit(s, 3, 'join');
  sit(s, 4, 'join');
  sit(s, 4, 'leave');
  sit(s, 1, 'leave');
  act(s, 1, 'fold');
  act(s, 2, 'fold');
  assert.deepEqual(seats(s), ['2', '3', 'b0']);
  assert.equal(g.owner(s.lieng), '2');
  assert.throws(() => sit(s, 2, 'start'), /tự chia/);
  assert.equal(s.lieng.hand, null);
  assert.equal(s.users[2].balance, 4900);
  assert.equal(s.users[3], undefined);
  g.tick(s, g.deadline(s.lieng));
  assert.ok(s.lieng.hand);
  assert.equal(s.users[2].balance, 4800);
  assert.equal(s.users[3].balance, 4900);
  g.finish(s, 8, true);
  sit(s, 2, 'leave');
  assert.deepEqual(seats(s), ['3', 'b0']);
  sit(s, 3, 'leave');
  assert.deepEqual(seats(s), []);
});
test('a broke host leaves at the next deal and other players continue at the same stake', () => {
  const s = fixture([150, 5000]);
  sit(s, 1, 'bot');
  start(s);
  act(s, 1, 'fold');
  act(s, 2, 'fold');
  assert.equal(s.users[2].balance, 4900);
  assert.equal(s.lieng.hand, null);
  g.tick(s, g.deadline(s.lieng));
  assert.deepEqual(seats(s), ['2', 'b0']);
  assert.equal(s.users[1].balance, 50);
  assert.equal(s.users[2].balance, 4800);
});
test('a legacy in-flight BOT settles exactly once and the following hand ignores the stored bank', () => {
  const s = fixture([1000]);
  sit(s, 1, 'bot');
  start(s);
  s.lieng.bank = 0;
  s.lieng.hand.players[1].stack = 400;
  g.tick(s, 90002);
  assert.equal(g.tick(s, 190000), false);
  assert.equal(s.lieng.bank, 500);
  assert.equal(s.users[1].balance, 1000);
  start(s);
  assert.equal(s.lieng.bank, 500);
  assert.equal(g.chips(s, g.current(s.lieng)), Infinity);
  act(s, 'b0', 'fold');
  assert.equal(s.lieng.bank, 500);
  assert.equal(s.users[1].balance, 1100);
});
test('human-only tables keep playing with the queue until all humans exit', () => {
  const s = fixture([1000, 1000]);
  start(s);
  sit(s, 3, 'join');
  act(s, 1, 'fold');
  assert.deepEqual(seats(s), ['1', '2', '3']);
  g.tick(s, 6002);
  assert.equal(s.lieng.seq, 2);
  assert.equal(s.users[3].balance, 4900);
  sit(s, 1, 'leave');
  sit(s, 2, 'leave');
  sit(s, 3, 'leave');
  act(s, 2, 'fold');
  act(s, 3, 'fold');
  assert.deepEqual(seats(s), []);
  assert.equal(g.deadline(s.lieng), 0);
  assert.equal(g.tick(s, 600000), false);
});
test('human timeout checks or folds, prolonged interruption refunds all players exactly once', () => {
  const s = fixture([1000, 2000]);
  start(s);
  assert.equal(g.deadline(s.lieng), 30001);
  assert.equal(g.tick(s, 20001), false);
  assert.equal(g.tick(s, 30000), false);
  assert.equal(g.current(s.lieng).id, '1');
  g.tick(s, 30001);
  assert.equal(g.current(s.lieng).id, '2');
  act(s, 2, 'raise', 400);
  g.tick(s, s.lieng.hand.until);
  assert.equal(s.users[1].balance, 900);
  assert.equal(s.users[2].balance, 2100);
  const x = fixture([1000]);
  g.lobby(x, person(1), { type: 'bot' }, 0);
  start(x);
  g.tick(x, 90002);
  assert.equal(g.tick(x, 91000), false);
  assert.deepEqual(seats(x), ['1', 'b0']);
  assert.equal(x.users[1].balance, 1000);
  assert.equal(x.lieng.history[0].cancel, true);
});
test('only the owner sees cards through ephemeral interactions, static channel link elsewhere', async (t) => {
  const s = fixture([2000, 5000]);
  start(s);
  t.mock.method(store, 'read', async () => s);
  const pub = await view.board(s);
  assert.deepEqual(pub.embeds, []);
  assert.match(pub.content, /chơi một mình/);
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
  const guild = { id: '11', client: { user: { id: 'bot' } }, members: { me: {}, fetch: async id => ({id, user: person(id)}) }, channels: { cache: new Map() } };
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

test('simultaneous timers deal only once, reject old buttons and refund after a long interruption', async (t) => {
  const { db, guild, service, render } = channelFixture(t);
  await service.configure(guild, cfg);
  const run = (id, type, rev) => service.perform(guild, '99', person(id), { type }, rev, '1');
  await run(1, 'join', 1);
  await run(2, 'join', 2);
  await run(1, 'bot', 3);
  await run(1, 'start', 4);
  await run(1, 'fold', 5);
  const before = await run(2, 'fold', 6);
  const rev = before.lieng.revision;
  assert.equal(before.lieng.hand, null);
  assert.equal(before.users[1].balance, 4900);
  t.mock.method(require('../src/utils/commandPolicy'), 'readPolicy', async () => ({}));
  const timer = createService(db, () => before.lieng.nextAt, render);
  await Promise.all([timer.sync(guild), timer.sync(guild)]);
  const both = await db.read('11');
  assert.equal(both.lieng.seq, 2);
  assert.equal(both.users[1].balance, 4800);
  assert.equal(both.users[2].balance, 4800);
  await assert.rejects(run(2, 'start', rev), /thay đổi/);
  const restarted = createService(db, () => 100000, render);
  await restarted.sync(guild, null, true);
  await restarted.sync(guild, null, true);
  const after = await db.read('11');
  assert.equal(after.users[1].balance, 4900);
  assert.equal(after.users[2].balance, 4900);
  assert.equal(after.lieng.history.length, 2);
  assert.deepEqual(seats(after), ['1', '2', 'b0']);
  assert.deepEqual(after.lieng.ready, []);
  assert.equal(g.deadline(after.lieng), 0);
});
test('waiting players keep practice mode when the host leaves, resetting the channel clears training', async (t) => {
  const { db, guild, service } = channelFixture(t);
  await service.configure(guild, cfg);
  await db.update(guild.id, (s) => {
    sit(s, 1, 'train');
    sit(s, 2, 'join');
    sit(s, 1, 'leave');
    g.finish(s, 7, true);
  });
  const after = await db.read(guild.id);
  assert.deepEqual(seats(after), ['2', 'b0', 'b1', 'b2']);
  assert.equal(g.label(after), 'điểm tập');
  assert.deepEqual(after.users, {});
  await service.configure(guild, cfg);
  const reset = await db.read(guild.id);
  assert.equal(g.label(reset), reset.config.currency);
  assert.deepEqual(seats(reset), []);
  assert.equal(reset.lieng.ready, undefined);
});
test('a failed deal or a conflicting wallet update cannot corrupt existing balances', async (t) => {
  const { db, guild, service } = channelFixture(t);
  await service.configure(guild, cfg);
  await db.update(guild.id, (s) => {
    sit(s, 1, 'join');
    sit(s, 1, 'bot');
    s.users[1] = { balance: Number.MAX_SAFE_INTEGER };
  });
  await assert.rejects(db.update(guild.id, start), /độ chính xác/);
  const before = await db.read(guild.id);
  assert.equal(before.lieng.hand, null);
  assert.equal(before.users[1].balance, Number.MAX_SAFE_INTEGER);
  await db.update(guild.id, (s) => {
    s.users[1].balance = 1000;
    start(s);
  });
  await assert.rejects(db.update(guild.id, (s) => {
    s.users[1].balance = Number.MAX_SAFE_INTEGER;
  }), /độ chính xác/);
  const after = await db.read(guild.id);
  assert.equal(after.users[1].balance, 900);
  assert.equal(after.lieng.hand.players[1].bet, 100);
});

test('quick solo training stays free through rematches and returns to wallet mode on exit', () => {
  const s = fixture();
  g.lobby(s, person(1), { type: 'train' }, 0);
  assert.equal(g.label(s), 'điểm tập');
  assert.equal(s.lieng.hand.players.length, 4);
  g.finish(s, 1, true);
  assert.deepEqual(seats(s), ['1', 'b0', 'b1', 'b2']);
  assert.equal(g.label(s), 'điểm tập');
  start(s);
  g.finish(s, 5, false);
  assert.equal(g.label(s), 'điểm tập');
  sit(s, 1, 'leave');
  assert.equal(g.label(s), 'Xu');
  assert.deepEqual(s.users, {});
  assert.deepEqual(seats(s), []);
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

test('dashboard has no fund transfer endpoint or bank fields and hides private hands', async (t) => {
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
  require('../src/dashboard/casino').mount(
    app,
    () => {},
    () => ({ guilds: { cache: new Map([['11', guild]]) } }),
  );
  await reads['/dashboard/api/guilds/:gid/casino/lieng'](request, response);
  assert.equal(response.data.playing, true);
  assert.doesNotMatch(JSON.stringify(response.data), /players|cards|history|seats/);
  assert.equal(routes['/dashboard/api/guilds/:gid/casino/lieng/fund'], undefined);
  assert.equal(g.fund, undefined);
  assert.doesNotMatch(JSON.stringify(response.data), /bank|fundingVersion/);
  assert.equal(s.users[1].balance, 1900);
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

test('AI uses 360 independent samples and can fold, check or raise without seeing opponents', () => {
  const { equity, strategy } = require('../src/lieng/cards');
  let draws = 0;
  assert.equal(equity([0, 1, 2], 5, () => { draws++; return 0; }), 1);
  assert.equal(draws, 360 * 3 * 5);
  const data = { opponents: 2, cards: [36,37,40], due: 900, pot: 1200, ante: 100,
    canRaise: true, raises: 0, difficulty: 'normal' };
  assert.equal(strategy(data, () => 0.9).type, 'fold');
  assert.equal(strategy({ ...data, due: 0, canRaise: false }, () => 0.9).type, 'call');
  const raise = strategy({ ...data, cards: [0,1,2] }, () => 0.4);
  assert.equal(raise.type, 'raise');
  assert.ok(raise.amount > data.due);
});

test('only the owner sets AI seats before a hand, mode survives restart and clears on last exit', () => {
  const state = fixture([5000, 5000]);
  const setup = (s, n, smart, id = 1) => g.lobby(s, person(id), { type: 'setup', count: n, smart }, 0);
  assert.equal(g.smart(state.lieng), true);
  assert.throws(() => setup(state, 2, false, 2), /chủ bàn/);
  assert.throws(() => setup(state, 5, false), /6 ghế/);
  assert.throws(() => setup(state, 1, 'false'), /kiểu đối thủ/);
  setup(state, 4, false);
  assert.throws(() => setup(state, 2, true), /ghế/);
  start(state);
  assert.throws(() => setup(state, 4, true), /chủ bàn/);
  const s = JSON.parse(JSON.stringify(state));
  assert.equal(g.smart(s.lieng), false);
  g.finish(s, 10, true);
  assert.deepEqual(seats(s), ['1','2','b0','b1','b2','b3']);
  sit(s, 2, 'start');
  setup(s, 4, true);
  assert.deepEqual(s.lieng.ready, []);
  sit(s, 2, 'start');
  sit(s, 1, 'start');
  assert.equal(g.smart(s.lieng), true);
  delete s.lieng.hand.smart;
  assert.equal(g.smart(s.lieng), false);
  g.finish(s, 10, true);
  assert.equal(g.smart(s.lieng), true);
  setup(s, 4, false);
  sit(s, 1, 'leave');
  assert.equal(seats(s).length, 5);
  sit(s, 2, 'leave');
  assert.equal(seats(s).length, 0);
  assert.equal(g.smart(s.lieng), true);
});

test('L4 limits private cards and wallet to their owner and hides folded hands in history', () => {
  const { model } = require('../src/dashboard/liengTable');
  const s = fixture([10000, 8123456]);
  start(s);
  s.lieng.hand.players[0].cards = [0,4,8];
  s.lieng.hand.players[1].cards = [48,49,50];
  const mine = model(s, '1');
  assert.deepEqual(mine.cards, ['A♠','2♠','3♠']);
  assert.equal(mine.currency, 'Xu');
  assert.equal(mine.balance, 9900);
  assert.equal(mine.turn, true);
  assert.doesNotMatch(JSON.stringify(mine), /8123356|K♣|Sáp K|"id":|"stack":|avatar/);
  const watching = model(s, '3');
  assert.deepEqual(watching.cards, []);
  assert.equal(watching.turn, false);
  assert.ok(!s.users[3]);
  act(s, 1, 'fold');
  const after = model(s, '3');
  assert.equal(after.history[0].rows.every(p => !p.cards.length && !p.hand), true);
  assert.doesNotMatch(JSON.stringify(after), /"id":|2♠|K♠/);
});

test('an existing Discord message and a new /lieng both show the same large table button', async t => {
  const config = require('../src/config');
  const orig = { ...config };
  t.after(() => Object.assign(config, orig));
  Object.assign(config, { keepAlive: true, clientId: '123', clientSecret: 'test', dashboardUrl: 'http://unsafe.test/' });
  assert.equal(view.tableLink('11'), null);
  config.dashboardUrl = 'https://raptor.example/dashboard/';
  const { db, guild, ch, messages, service } = channelFixture(t);
  const initial = await service.configure(guild, cfg);
  const s = await service.perform(guild, '99', person(1), { type: 'join' }, initial.lieng.revision, '1');
  await service.perform(guild, '99', person(1), { type: 'bot' }, s.lieng.revision, '1');
  const client = { guilds: { cache: new Map([['11', guild]]) } };
  const restarted = createService(db, () => 100);
  assert.equal(restarted.hasLargeBoard(), false);
  const edit = ch.messages.edit;
  ch.messages.edit = async (id, data) => {
    await edit(id, data);
    return { id, components: data.components.map(row => row.toJSON()) };
  };
  await restarted.start(client);
  assert.equal(restarted.hasLargeBoard(), true);
  const board = messages.get('1').data;
  const rows = board.components.map(row => row.toJSON().components);
  assert.equal(rows[0][0].url, 'https://raptor.example/lieng/11');
  assert.ok(rows.every(r => r.length <= 5));
  assert.match(board.content, /Liêng L4.*AI chiến thuật/s);
  assert.ok(rows.flat().some(b => b.label === 'Đổi sang BOT thường'));
  assert.deepEqual(seats(await db.read('11')), ['1','b0']);
  t.mock.method(store, 'read', db.read);
  const reply = await require('../src/lieng/interactions').handle({
    guildId: '11', guild, channelId: '99',
    async deferReply({flags}) { assert.equal(flags, MessageFlags.Ephemeral); this.deferred = true; },
    editReply: data => data,
  }, true);
  assert.equal(reply.components[0].toJSON().components[0].url, rows[0][0].url);
  await restarted.configure(guild, { ...cfg, enabled: false });
  assert.equal(restarted.hasLargeBoard(), false);
});

test('large table and Discord share one hand, membership, channel policy and revision guards', async t => {
  const { db, guild, ch, service } = channelFixture(t);
  await service.configure(guild, cfg);
  const member = { id: '1', displayName: 'P1', user: { displayAvatarURL: () => '' } };
  guild.members.cache = new Map([['1', member]]);
  guild.members.fetch = async ({user}) => guild.members.cache.get(user);
  const client = { guilds: { cache: new Map([['11', guild]]) } };
  let uid, settings = {};
  t.mock.method(require('../src/utils/commandPolicy'), 'readPolicy', async () => settings);
  const express = require('express'), app = express();
  app.use(express.json());
  app.use((req, res, next) => { if (uid) req.session = { user: { id: uid } }; next(); });
  require('../src/dashboard/liengTable').mount(app, () => client, db, service);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { server.closeAllConnections(); server.close(); });
  await require('node:events').once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/lieng/11';
  const get = (part = '/state') => fetch(base + part, { redirect: 'manual' });
  const post = (body, key = 'casino') => fetch(base + '/action', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Raptor-Action': key },
    body: JSON.stringify(body),
  });
  assert.equal((await get('')).headers.get('location'), '/dashboard/login?game=lieng&table=11');
  assert.equal((await get()).status, 401);
  uid = '9';
  assert.equal((await get()).status, 403);
  uid = '1';
  assert.equal((await get('')).headers.get('x-frame-options'), 'DENY');
  const allowed = ch.permissionsFor;
  ch.permissionsFor = () => ({has: () => false});
  assert.equal((await get()).status, 403);
  ch.permissionsFor = allowed;
  settings.disabledCommands = ['lieng'];
  assert.equal((await get()).status, 403);
  settings = {};
  const initial = await (await get()).json();
  const body = { type: 'join', ref: initial.ref, id: '9', name: 'impostor' };
  assert.equal((await post(body, '')).status, 403);
  assert.equal((await post({ ...body, ref: { ...body.ref, messageId: '2' } })).status, 409);
  const joined = await (await post(body)).json();
  assert.equal(joined.seats[0].name, 'P1');
  const setup = await (await post({ type: 'setup', count: 1, smart: true, ref: joined.ref })).json();
  assert.equal(setup.seats.length, 2);
  const begin = () => post({type:'start',ref:setup.ref});
  const responses = await Promise.all([begin(), begin()]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200,409]);
  const playing = await responses.find(r => r.ok).json();
  assert.equal(playing.balance, initial.balance - cfg.ante);
  assert.equal(playing.cards.length, 3);
  const active = await db.read('11');
  assert.deepEqual(playing.cards, g.current(active.lieng).cards.map(face));
  const all = {type:'all',ref:playing.ref,expected:playing.balance};
  await db.update('11', state => { state.users[1].balance += 50; });
  assert.equal((await post(all)).status, 409);
  await service.perform(guild, ch.id, person(1), { type: 'fold' }, playing.ref.revision, playing.ref.messageId);
  const result = await (await get()).json();
  assert.equal(result.rematch, true);
  assert.equal(result.smart, true);
  assert.equal(result.seats[1].bot, 0);
  assert.equal(result.balance, playing.balance + 50);
  assert.equal(result.history[0].rows[0].cards.length, 0);
  assert.equal((await post(all)).status, 409);
  guild.members.fetch = async () => null;
  assert.equal((await post({ type: 'start', ref: result.ref })).status, 403);
});

test('mobile web controls select seats, hide the hand and show the same AI rematch', async t => {
  const root = path.resolve(__dirname, '../src/dashboard/lieng');
  const { JSDOM } = require('jsdom');
  const { model } = require('../src/dashboard/liengTable');
  const s = fixture([5000]);
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), {
    url: 'https://example.test/lieng/11', runScripts: 'outside-only', pretendToBeVisual: true,
  });
  const { window } = dom;
  t.after(() => window.close());
  const doc = window.document, el = id => doc.getElementById(id);
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const payloads = [];
  el('dialog').showModal = function() { this.open = true; };
  el('dialog').close = function() { this.open = false; };
  window.fetch = async (url, opts) => {
    if (opts.body) {
      const body = JSON.parse(opts.body);
      payloads.push(body);
      assert.equal(body.ref.revision, s.lieng.revision);
      if (body.type === 'fold') g.act(s, '1', body, Date.now());
      else g.lobby(s, person(1), body, Date.now());
    }
    return Response.json({ ...model(s, '1'), guild: 'Example', channel: 'table' });
  };
  window.eval(fs.readFileSync(path.join(root,'app.js'), 'utf8'));
  await flush();
  assert.equal(el('balance').textContent, '5.000 Xu');
  el('setup').click();
  assert.equal(doc.querySelector('[data-mode="ai"]').getAttribute('aria-pressed'), 'true');
  doc.querySelector('[data-seat="1"]').click();
  el('apply').click();
  await flush();
  assert.equal(payloads[0].smart, true);
  assert.equal(el('players').querySelectorAll('.seat').length, 1);
  el('start').click();
  assert.equal(el('dialog').open, false);
  await flush();
  assert.equal(el('seconds').textContent, '30');
  assert.equal(el('hand').querySelectorAll('.card').length, 3);
  el('eye').click();
  assert.equal(el('hand').querySelectorAll('.card').length, 0);
  el('fold').click();
  await flush();
  assert.match(el('status').textContent, /Tự chia/);
  assert.equal(el('seconds').textContent, '6');
  assert.match(el('start').textContent, /Chơi tiếp/);
  assert.match(el('players').textContent, /Luna/);
  assert.equal(el('players').querySelectorAll('.card').length, 0);
  el('ante').click();
  assert.equal(el('value').min, '1');
  el('value').value = '25';
  el('value').dispatchEvent(new window.Event('input'));
  assert.equal(el('confirm').disabled, false);
  el('confirm').click();
  await flush();
  assert.match(el('start').textContent, /25 Xu/);
  el('start').click();
  assert.equal(el('dialog').open, false);
  await flush();
  assert.deepEqual(payloads.map(p=>p.type), ['setup','start','fold','ante','start']);
  assert.equal(s.lieng.seq, 2);
  assert.deepEqual(s.lieng.hand.players.map(p => p.bet), [25,25]);
  assert.equal(s.users[1].balance, 4875);
});

test('a table host can select a positive stake below the server suggestion even on a small balance', () => {
  const s = fixture();
  s.lieng.config.ante = 1000000;
  s.users[1] = { balance: 50 };
  s.users[2] = { balance: 60 };
  sit(s, 1, 'join');
  assert.equal(g.owner(s.lieng), '1');
  for (const n of [0, -1, 1.5, '12', NaN, Infinity, 51]) {
    assert.throws(() => sit(s, 1, 'ante', n), /Mức cược/);
  }
  assert.throws(() => sit(s, 2, 'join'), /không đủ/);
  sit(s, 1, 'ante', 1);
  assert.equal(g.stake(s.lieng), 1);
  assert.equal(s.lieng.config.ante, 1000000);
  sit(s, 2, 'join');
  start(s);
  assert.deepEqual(s.lieng.hand.players.map(p => p.bet), [1, 1]);
  assert.equal(s.users[1].balance, 49);
  assert.throws(() => sit(s, 1, 'ante', 20), /chủ bàn/);
  g.finish(s, 5, true);
  assert.equal(g.stake(s.lieng), 1000000);
});

test('changing a stake with seated guests never reuses their old decision or debits them early', async () => {
  const { model } = require('../src/dashboard/liengTable');
  const s = fixture([1000, 1000]);
  sit(s, 1, 'bot');
  sit(s, 1, 'ante', 25);
  assert.equal(model(s, '2').rematch, false);
  assert.equal(model(s, '2').readyCount, 0);
  const board = await view.board(s);
  assert.match(board.content, /Đã đổi mức cược/);
  assert.match(board.content, /Bắt đầu/);
  sit(s, 2, 'start');
  assert.equal(model(s, '2').ready, true);
  assert.equal(total(s), 2000);
  sit(s, 1, 'ante', 200);
  assert.equal(model(s, '2').ready, false);
  start(s);
  assert.equal(s.lieng.hand, null);
  assert.equal(total(s), 2000);
  sit(s, 2, 'start');
  assert.deepEqual(s.lieng.hand.players.map(p => p.bet), [200, 200, 200]);
  assert.equal(s.lieng.firstReady, undefined);
  g.finish(s, 10, true);
  assert.equal(model(s, '2').rematch, true);
  sit(s, 2, 'start');
  sit(s, 1, 'ante', 200);
  assert.equal(model(s, '2').ready, true);
  sit(s, 1, 'ante', 90);
  assert.equal(model(s, '2').ready, false);
  start(s);
  assert.equal(total(s), 2000);
  sit(s, 2, 'start');
  assert.equal(s.lieng.seq, 2);
  assert.equal(total(s), 1820);
  assert.equal(g.stake(s.lieng), 90);
});

test('Discord allows a non-admin host to set the opening stake and rejects outdated submissions', async t => {
  const { db, guild, service } = channelFixture(t);
  const handle = require('../src/lieng/interactions').handle;
  const local = require('../src/lieng/service').service;
  t.mock.method(local, 'perform', service.perform);
  t.mock.method(store, 'read', db.read);
  await service.configure(guild, { ...cfg, ante: 10000 });
  const run = (uid, customId, amount) => handle({
    guildId: guild.id, channelId: '99', guild, customId, message: {id: '1'},
    user: { ...person(uid), displayAvatarURL: () => '' },
    member: {displayName: 'P' + uid, permissions: {has: () => false}},
    fields: {getTextInputValue: () => amount},
    async deferReply() { this.deferred = true; },
    editReply: o => o, reply: o => o, showModal: m => m.toJSON(),
  });
  await run(1, 'lg:join:1');
  const form = await run(1, 'lg:ante:2');
  assert.equal(form.custom_id, 'lg:set:2');
  assert.match((await run(2, 'lg:ante:2')).content, /chủ bàn/);
  await run(1, form.custom_id, '25');
  assert.equal(g.stake((await db.read('11')).lieng), 25);
  assert.match((await run(1, form.custom_id, '3000')).content, /thay đổi/);
  await run(1, 'lg:bot:3');
  await run(1, 'lg:start:4');
  await run(1, 'lg:fold:5');
  const before = await db.read('11');
  assert.equal(before.users[1].balance, 4975);
  const key = 'lg:start:' + before.lieng.revision;
  await Promise.all([run(1, key), run(1, key)]);
  const after = await db.read('11');
  assert.equal(after.lieng.seq, 2);
  assert.equal(after.users[1].balance, 4950);
  assert.deepEqual(seats(after), ['1','b0']);
  await service.perform(guild, '99', person('b0'), {type:'fold'}, after.lieng.revision, '1');
});

test('last player gets a BOT at deal time, and stopping during results cancels the next debit', () => {
  const s = fixture([5000, 5000]);
  start(s);
  sit(s, 1, 'leave');
  act(s, 1, 'fold');
  assert.deepEqual(seats(s), ['2']);
  const before = total(s);
  g.tick(s, g.deadline(s.lieng));
  assert.deepEqual(seats(s), ['2', 'b0']);
  assert.equal(total(s), before - 100);
  act(s, 'b0', 'fold');
  const when = g.deadline(s.lieng), end = total(s);
  sit(s, 2, 'leave');
  assert.equal(g.tick(s, when), false);
  assert.equal(total(s), end);
  assert.deepEqual(seats(s), []);
  assert.equal(s.lieng.seq, 2);
});

test('auto play stops when the last wallet cannot cover the ante, even after a transfer', () => {
  const s = fixture([1000]);
  sit(s, 1, 'bot');
  start(s);
  act(s, 1, 'fold');
  s.users[1].balance = 99;
  g.tick(s, 6002);
  assert.equal(g.deadline(s.lieng), 0);
  assert.deepEqual(seats(s), []);
  assert.equal(s.users[1].balance, 99);
  assert.equal(s.lieng.seq, 1);
  assert.equal(s.lieng.history.length, 1);
});

test('a change of stake cancels the automatic timer for guests until the new stake is accepted', async () => {
  const { model } = require('../src/dashboard/liengTable');
  const s = fixture([5000, 5000]);
  start(s);
  act(s, 1, 'fold');
  const old = model(s, '1', 2);
  assert.equal(old.auto, true);
  assert.equal(old.timerMs, 6000);
  const buttons = (await view.board(s)).components[0].toJSON().components;
  assert.ok(!buttons.some(b => b.label === 'Chơi tiếp'));
  assert.ok(buttons.some(b => b.label === 'Rời bàn'));
  sit(s, 1, 'ante', 5);
  assert.equal(model(s, '2').auto, false);
  assert.equal(g.tick(s, old.until), false);
  sit(s, 1, 'start');
  assert.equal(total(s), 10000);
  sit(s, 2, 'start');
  assert.equal(total(s), 9990);
  act(s, 2, 'fold');
  g.tick(s, g.deadline(s.lieng));
  assert.equal(total(s), 9990);
  assert.equal(s.lieng.seq, 3);
  assert.equal(g.stake(s.lieng), 5);
});

test('play continues across many hands without another click, timer drift or practice wallet writes', () => {
  const s = fixture();
  sit(s, 1, 'train');
  for (let n = 1; n <= 35; n++) {
    const h = s.lieng.hand;
    assert.equal(s.lieng.seq, n);
    assert.equal(h.players.length, 4);
    if (g.current(s.lieng).bot) assert.ok(h.until - h.started <= 3000);
    else assert.equal(h.until - h.started, 30000);
    g.finish(s, h.started + 1000, false);
    assert.equal(g.deadline(s.lieng), h.started + 7000);
    g.tick(s, g.deadline(s.lieng));
  }
  assert.equal(s.lieng.history.length, 15);
  assert.deepEqual(s.users, {});
  assert.deepEqual(seats(s), ['1', 'b0', 'b1', 'b2']);
});

test('legacy hands and long outages never start unattended wallet charges', () => {
  for (const legacy of [true, false]) {
    const s = fixture([1000]);
    sit(s, 1, 'bot');
    start(s);
    if (legacy) delete s.lieng.hand.continuous;
    act(s, 1, 'fold');
    if (!legacy) g.tick(s, 66003);
    assert.equal(g.deadline(s.lieng), 0);
    assert.deepEqual(s.lieng.ready, []);
    assert.equal(s.users[1].balance, 900);
    assert.equal(s.lieng.seq, 1);
  }
});

test('auto deal rechecks membership, policy, channel and safe amounts before debiting', async t => {
  let settings;
  t.mock.method(require('../src/utils/commandPolicy'), 'readPolicy', async () => settings);
  for (const reason of ['left', 'permission', 'disabled', 'channel', 'precision']) {
    const { db, guild, ch, render } = channelFixture(t);
    const service = createService(db, () => 6002, render);
    settings = reason === 'disabled' ? {disabledCommands: ['lieng']} : {};
    if (reason === 'left') guild.members.fetch = async () => { throw Object.assign(new Error('unknown'), {code: 10007}); };
    if (reason === 'channel' || reason === 'permission')
      ch.permissionsFor = member => ({has: () => reason !== 'channel' && member === guild.members.me});
    const value = reason === 'precision' ? Number.MAX_SAFE_INTEGER : 900;
    await db.update('11', s => {
      Object.assign(s, fixture([1000]));
      s.lieng.messageId = '1';
      sit(s, 1, 'bot');
      start(s);
      act(s, 1, 'fold');
      s.users[1].balance = value;
    });
    if (reason === 'channel' || reason === 'precision') await assert.rejects(service.sync(guild), /Bot cần quyền|độ chính xác/);
    else await service.sync(guild);
    const saved = await db.read('11');
    assert.equal(saved.lieng.seq, 1);
    assert.equal(saved.lieng.hand, null);
    assert.equal(g.deadline(saved.lieng), 0);
    assert.equal(saved.users[1].balance, value);
    if (reason === 'left' || reason === 'permission') assert.deepEqual(seats(saved), []);
  }
});

test('quick play and automatic deal racing at the deadline debit just once in either order', async t => {
  t.mock.method(require('../src/utils/commandPolicy'), 'readPolicy', async () => ({}));
  for (const manualFirst of [true, false]) {
    const { db, guild, render } = channelFixture(t);
    let at = 6001;
    const service = createService(db, () => at, render);
    const table = await service.configure(guild, cfg);
    const before = await db.update(guild.id, s => {
      Object.assign(s, fixture([1000]));
      s.lieng.messageId = table.lieng.messageId;
      sit(s, 1, 'bot');
      start(s);
      act(s, 1, 'fold');
    });
    const quick = () => service.perform(guild, '99', person(1), {type: 'start'}, before.lieng.revision, '1');
    if (manualFirst) await quick();
    at = 6002;
    await service.sync(guild);
    if (!manualFirst) await assert.rejects(quick(), /thay đổi/);
    const after = await db.read(guild.id);
    assert.equal(after.lieng.seq, 2);
    assert.equal(after.users[1].balance, 800);
    assert.equal(after.lieng.history.length, 1);
    await service.perform(guild, '99', person(1), {type:'leave'}, after.lieng.revision, '1');
    await service.perform(guild, '99', person('b0'), {type:'fold'}, after.lieng.revision, '1');
    assert.equal(g.deadline((await db.read(guild.id)).lieng), 0);
  }
});
