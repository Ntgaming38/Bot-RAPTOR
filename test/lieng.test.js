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
test('a solo fold keeps the BOT and waits indefinitely for an explicit rematch, including after a reload', async () => {
  const s = fixture([1000]);
  sit(s, 1, 'bot');
  start(s);
  act(s, 1, 'fold');
  const saved = JSON.parse(JSON.stringify(s));
  assert.equal(g.tick(saved, 86400000), false);
  assert.equal(saved.users[1].balance, 900);
  assert.deepEqual(seats(saved), ['1', 'b0']);
  const pub = await view.board(saved);
  assert.doesNotMatch(pub.content, /Hết chờ/);
  assert.match(pub.content, /Chơi tiếp/);
  assert.ok(pub.components[0].toJSON().components.some((c) => c.label === 'Chơi tiếp' && !c.disabled));
  assert.throws(() => sit(saved, 2, 'start'), /tham gia/);
  start(saved);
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
test('queued players opt into the rematch, a new host keeps the BOT until the last human leaves', () => {
  const s = fixture([5000, 5000]);
  sit(s, 1, 'bot');
  assert.throws(() => sit(s, 1, 'ante', 1000), /người khác/);
  start(s);
  sit(s, 3, 'join');
  sit(s, 4, 'join');
  sit(s, 4, 'leave');
  sit(s, 1, 'leave');
  act(s, 1, 'fold');
  act(s, 2, 'fold');
  assert.deepEqual(seats(s), ['2', '3', 'b0']);
  assert.equal(g.owner(s.lieng), '2');
  sit(s, 2, 'start');
  assert.throws(() => sit(s, 2, 'start'), /đã xác nhận/);
  assert.equal(s.lieng.hand, null);
  assert.equal(s.users[2].balance, 4900);
  assert.equal(s.users[3], undefined);
  sit(s, 3, 'start');
  assert.ok(s.lieng.hand);
  assert.equal(s.users[2].balance, 4800);
  assert.equal(s.users[3].balance, 4900);
  g.finish(s, 8, true);
  sit(s, 2, 'leave');
  assert.deepEqual(seats(s), ['3', 'b0']);
  sit(s, 3, 'leave');
  assert.deepEqual(seats(s), []);
});
test('a rematch cannot spend more than the human balance or charge anyone who did not confirm', () => {
  const s = fixture([150, 5000]);
  sit(s, 1, 'bot');
  start(s);
  act(s, 1, 'fold');
  act(s, 2, 'fold');
  assert.throws(() => start(s), /không đủ/);
  sit(s, 2, 'start');
  assert.equal(s.users[2].balance, 4900);
  sit(s, 1, 'leave');
  assert.deepEqual(s.lieng.ready, []);
  assert.equal(s.lieng.hand, null);
  sit(s, 2, 'start');
  assert.equal(s.users[2].balance, 4800);
});
test('a legacy in-flight BOT settles exactly once and the following hand ignores the stored bank', () => {
  const s = fixture([1000]);
  sit(s, 1, 'bot');
  start(s);
  s.lieng.bank = 0;
  s.lieng.hand.players[1].stack = 400;
  g.tick(s, 90000);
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
test('human-only tables still advance the queue and expire like before', () => {
  const s = fixture([1000, 1000]);
  start(s);
  sit(s, 3, 'join');
  act(s, 1, 'fold');
  assert.deepEqual(seats(s), ['3']);
  g.tick(s, 120003);
  assert.deepEqual(seats(s), []);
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
  g.lobby(x, person(1), { type: 'bot' }, 0);
  start(x);
  g.tick(x, 90000);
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

test('two simultaneous rematch confirmations deal once, reject repeats, and preserve seats after restart', async (t) => {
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
  const [one, both] = await Promise.all([run(1, 'start', rev), run(2, 'start', rev)]);
  assert.equal(one.lieng.hand, null);
  assert.equal(one.users[1].balance, 4900);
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
