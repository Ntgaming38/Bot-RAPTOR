'use strict';
const path = require('node:path');
const { PermissionFlagsBits: P } = require('discord.js');
const { store } = require('../casino/store');
const { check, GameError } = require('../casino/game');
const { service, url } = require('../lieng/service');
const game = require('../lieng/game');
const { face, score } = require('../lieng/cards');
const policy = require('../utils/commandPolicy');
const { protect } = require('./casino');
const tableEvents = require('./tableEvents');
const valid = id => typeof id === 'string' && /^\d{1,20}$/.test(id);

// Chỉ trả những trường hiển thị. Không gửi bài đối thủ, ID ghế hay số dư người khác.
function model(s, uid, now = Date.now()) {
  const t = s.lieng, h = t.hand, players = h?.players || t.seats;
  const me = players.find(p => p.id === uid);
  const seat = t.seats.find(p => p.id === uid);
  const mine = !!h && game.current(t)?.id === uid;
  const practice = game.practice(t);
  const ready = game.readyPlayers(t);
  const history = t.history.map(r => ({
    number: r.number, total: r.total, label: r.label, cancel: r.cancel,
    rows: r.rows.map(p => ({
      name: p.name, bot: p.bot, fold: p.fold, net: p.award - p.bet,
      cards: p.fold || r.cancel ? [] : p.cards, hand: p.fold || r.cancel ? '' : p.hand,
    })),
    pots: r.pots.map(p => ({ amount: p.amount, refund: p.refund, winners: p.winners })),
  }));
  const seats = players.map((p, i) => ({
    name: p.name, self: p.id === uid, bot: p.bot ? Number(p.id.slice(1)) : null,
    active: h?.turn === i, bet: p.bet || 0, fold: !!p.fold,
    action: h ? p.action : ready && !p.bot && !ready.includes(p.id) ? 'Chưa sẵn sàng' : i ? 'Sẵn sàng' : 'Chủ bàn',
    last: game.rematch(t) && t.history.length ? t.history[0].rows.findIndex(row => row.id === p.id) : -1,
  }));
  return {
    now, ref: { revision: t.revision, messageId: t.messageId },
    seq: t.seq, until: game.deadline(t) || 0, playing: !!h, smart: game.smart(t),
    currency: game.label(s), practice, ante: game.stake(t), minimum: 1,
    balance: practice ? (me?.stack ?? Math.max(100000, game.stake(t))) : game.balance(s, uid),
    pot: h ? game.sum(players) : 0, seats, history, rematch: game.rematch(t),
    auto: !!t.nextAt, timerMs: t.nextAt ? game.RESULT_MS : game.TURN_MS,
    ready: !!ready?.includes(uid), readyCount: ready?.length ?? null,
    owner: game.owner(t) === uid, leaving: !!seat?.leaving,
    queued: t.queue.some(p => p.id === uid), waiting: t.queue.length,
    turn: mine, due: mine ? game.due(h) : 0, canRaise: mine && game.canRaise(h),
    cards: h && me ? me.cards.map(face) : [], hand: h && me ? score(me.cards).name : '',
  };
}

// Chỉ nhận tham số hợp lệ của từng thao tác. Danh tính và ví lấy từ phiên Discord.
function actionFor(input, t) {
  const { ref, type, amount, count, smart, expected } = input || {};
  check(ref && ref.messageId === t.messageId && ref.revision === t.revision, 'Bàn đã thay đổi. Hãy kiểm tra lại.');
  if (type === 'setup') return { type, count, smart };
  if (type === 'ante') return { type, amount };
  if (['raise', 'call', 'all'].includes(type)) {
    check(Number.isSafeInteger(expected) && expected >= 0, 'Hãy xác nhận lại số dư.');
    return { type, expected, amount: type === 'raise' ? amount : undefined };
  }
  check(['join', 'leave', 'train', 'start', 'fold', 'bot'].includes(type), 'Thao tác không hợp lệ.');
  return { type };
}

function mount(app, getClient, db = store, tables = service) {
  const base = '/lieng/:gid';
  const dir = path.join(__dirname, 'lieng');
  for (const asset of ['table.css', 'app.js']) {
    app.get('/lieng/assets/' + asset, (_, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(dir, asset)));
  }
  for (const asset of ['l4.webp', 'bots.webp', 'hong-son.webp']) {
    const group = asset === 'hong-son.webp' ? 'casino' : 'lieng';
    app.get('/lieng/assets/' + asset, (_, res) =>
      res.sendFile(path.join(__dirname, '../../assets', group, asset), { maxAge: '7d' }));
  }
  app.get(base, (req, res) => {
    if (!valid(req.params.gid)) return res.sendStatus(404);
    if (!req.session?.user) return res.redirect('/dashboard/login?game=lieng&table=' + req.params.gid);
    res.set({
      'X-Frame-Options': 'DENY', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'",
    });
    res.sendFile(path.join(dir, 'index.html'));
  });

  async function handle(req, res) {
    res.set('Cache-Control', 'private, no-store');
    const gid = req.params.gid, uid = req.session?.user?.id;
    const fail = () => res.status(403).json({ error: 'Bạn cần là thành viên có quyền xem kênh Liêng.' });
    if (!valid(uid)) return res.status(401).json({ error: 'Phiên đã hết hạn. Hãy đăng nhập lại.' });
    const guild = getClient()?.guilds.cache.get(gid);
    if (!valid(gid) || !guild) return fail();
    const write = req.method === 'POST';
    try {
      const member = (!write && guild.members.cache.get(uid)) ||
        await guild.members.fetch({ user: uid, force: write }).catch(() => null);
      if (!member || member.id !== uid || member.user.bot) return fail();
      const [s, settings] = await Promise.all([db.read(gid), policy.readPolicy(gid)]);
      const t = s.lieng;
      if (!t?.config.enabled || !valid(t.messageId))
        return res.status(404).json({ error: 'Chưa có bàn. Nhờ quản trị viên bật Liêng và chọn kênh trên Dashboard.' });
      const ch = guild.channels.cache.get(t.config.channelId);
      if (!ch?.permissionsFor(member)?.has([P.ViewChannel, P.ReadMessageHistory])) return fail();
      if (!settings) return res.status(503).json({ error: 'Đang kết nối lại với server.' });
      const denied = policy.reason(settings, { data: { name: 'lieng' }, group: 'fun' });
      if (denied) return res.status(403).json({ error: denied });
      if (req.path.endsWith('/events')) return tableEvents(res, gid, db);
      let state = s;
      if (write) {
        const action = actionFor(req.body, t);
        const user = {
          id: uid, name: Array.from(member.displayName || member.user.username).slice(0, 16).join('').replace(/[\r\n@]/g, ' '),
          avatar: member.user.displayAvatarURL({ extension: 'png', size: 128 }),
        };
        state = await tables.perform(guild, ch.id, user, action, t.revision, t.messageId);
      }
      res.json({ ...model(state, uid), guild: guild.name, channel: ch.name, link: url(gid, state.lieng) });
    } catch (error) {
      if (error instanceof GameError) return res.status(409).json({ error: error.message });
      console.warn('[lieng web]', error.message);
      res.status(503).json({ error: 'Không đọc được bàn. Kiểm tra lại ván trước khi thao tác tiếp.' });
    }
  }
  app.get(base + '/state', handle);
  app.get(base + '/events', handle);
  app.post(base + '/action', protect, handle);
}
module.exports = { mount, model };
