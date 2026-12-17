const { randomInt } = require('node:crypto');
const { check, startingBalance, wallet, periods } = require('../casino/game');
const { deal, face, score, split, bots, decide } = require('./cards');

const defaults = {
  enabled: false,
  channelId: '',
  placement: 'sticky',
  ante: 100,
  mode: 'wallet',
  difficulty: 'normal',
};
const fresh = () => ({
  config: { ...defaults },
  revision: 0,
  seq: 0,
  bank: 0,
  history: [],
  seats: [],
  queue: [],
  hand: null,
});
const positive = (n) => Number.isSafeInteger(n) && n > 0;
const sum = (players) => players.reduce((n, p) => n + p.bet, 0);
const owner = (t) => t.seats[0]?.id;
const current = (t) => t.hand?.players[t.hand.turn];
const practice = (t) => t.training || t.config.mode === 'practice';
const label = (s) => (practice(s.lieng) ? 'điểm tập' : s.config.currency);
const stake = (t) => t.ante ?? t.config.ante;
const balance = (s, id) => s.users[id]?.balance ?? startingBalance;
const chips = (s, p) => (p.bot || practice(s.lieng) ? p.stack : balance(s, p.id));
const due = (h) => Math.max(...h.players.map((p) => p.bet)) - h.players[h.turn].bet;
const live = (p) => !p.fold && !p.all;
const canRaise = (h) => h.players.filter(live).length > 1;

function config(input) {
  const { enabled, channelId, placement, ante, mode, difficulty } = input;
  check(
    typeof enabled === 'boolean' &&
      typeof channelId === 'string' &&
      (/^\d{1,20}$/.test(channelId) || (!enabled && channelId === '')),
    'Chọn kênh riêng cho Liêng.',
  );
  check(['sticky', 'normal', 'pin'].includes(placement), 'Vị trí bảng không hợp lệ.');
  check(
    ['wallet', 'practice'].includes(mode) && ['easy', 'normal', 'hard'].includes(difficulty),
    'Chọn chế độ và độ khó BOT.',
  );
  check(positive(ante), 'Cược đầu ván phải là số nguyên dương.');
  return { enabled, channelId, placement, ante, mode, difficulty };
}

// Quỹ BOT chỉ nhận từ ví quản trị viên. Phiên bản quỹ ngăn gửi lặp.
function fund(s, id, amount, version, now) {
  const t = (s.lieng ??= fresh());
  check((t.fundingVersion ?? 0) === version, 'Quỹ đã thay đổi, hãy tải lại trang.');
  check(!t.hand && positive(amount) && positive(t.bank + amount), 'Kiểm tra số tiền hoặc chờ kết thúc ván.');
  const user = wallet(s, id, periods(now).day);
  check(user.balance >= amount, 'Ví của bạn không đủ tiền nạp quỹ.');
  user.balance -= amount;
  t.bank += amount;
  t.fundingVersion = version + 1;
}

function clear(t, now) {
  t.seats = t.queue;
  t.queue = [];
  t.hand = null;
  delete t.ante;
  delete t.training;
  t.expires = t.seats.length ? now + 120000 : 0;
  t.revision++;
}

function lobby(s, user, action, now) {
  const t = s.lieng,
    id = user.id;
  check(t.config.enabled, 'Liêng đang tắt.');
  const list = t.hand ? t.queue : t.seats;
  const joined = list.some((p) => p.id === id);
  if (action.type === 'train') {
    check(!t.hand && (!t.seats.length || (t.seats.length === 1 && owner(t) === id)), 'Bàn đã có người chơi.');
    t.training = true;
    t.ante = 100;
    t.seats = [
      { id, name: user.name, avatar: user.avatar },
      ...bots.slice(0, 3).map((name, i) => ({ id: 'b' + i, name, bot: true })),
    ];
    return start(s, now);
  }
  if (action.type === 'join') {
    check(!joined && !t.seats.some((p) => p.id === id), 'Bạn đã có ghế.');
    const humans = t.seats.filter((p) => !p.bot).length + t.queue.length;
    check(humans < 6, 'Bàn đã đủ 6 người.');
    check(
      (t.hand ? t.config.mode === 'practice' : practice(t)) ||
        balance(s, id) >= (t.hand ? t.config.ante : stake(t)),
      'Ví không đủ tiền cược đầu ván.',
    );
    if (!t.hand && t.seats.length === 6) t.seats.pop();
    const i = list.findIndex((p) => p.bot);
    list.splice(i < 0 ? list.length : i, 0, { id, name: user.name, avatar: user.avatar });
  } else if (action.type === 'leave') {
    check(joined, 'Bạn không ở hàng chờ. Trong ván hãy chọn Bỏ bài khi đến lượt.');
    list.splice(
      list.findIndex((p) => p.id === id),
      1,
    );
    if (!t.hand && !t.seats.some((p) => !p.bot)) return clear(t, now);
  } else {
    check(!t.hand && owner(t) === id, 'Chỉ chủ bàn đang chờ mới có thể thao tác. Nhấn Tham gia trước.');
    if (action.type === 'ante') {
      check(t.seats.filter((p) => !p.bot).length === 1, 'Chỉ đổi mức cược trước khi người khác tham gia.');
      check(
        positive(action.amount) &&
          action.amount >= t.config.ante &&
          (practice(t) || action.amount <= balance(s, id)),
        'Nhập mức cược từ mức tối thiểu đến số dư của bạn.',
      );
      t.ante = action.amount;
      t.seats = t.seats.filter((p) => !p.bot);
    } else if (action.type === 'bot') {
      const count = t.seats.filter((p) => p.bot).length;
      check(t.seats.length < 6, 'Bàn đã đủ 6 ghế.');
      const available = practice(t) ? 5 : Math.floor(t.bank / stake(t));
      check(available > count, 'Quỹ BOT chưa đủ. Nhờ admin nạp quỹ hoặc chọn Đấu tập trên Dashboard.');
      t.seats.push({ id: 'b' + count, name: bots[count], bot: true });
    } else if (action.type === 'start') return start(s, now);
    else check(false, 'Thao tác không hợp lệ.');
  }
  if (!t.hand) {
    t.revision++;
    t.expires = now + 120000;
  }
}

function pay(s, p, amount, now) {
  const left = chips(s, p);
  check(positive(amount) && amount <= left, 'Số tiền vượt quá số dư hiện tại.');
  if (p.bot || practice(s.lieng)) p.stack -= amount;
  else wallet(s, p.id, periods(now).day).balance -= amount;
  p.bet += amount;
  p.all = left === amount;
}

function start(s, now) {
  const t = s.lieng,
    n = t.seats.length,
    ante = stake(t);
  check(n >= 2, 'Thêm BOT hoặc chờ ít nhất một người khác.');
  const count = t.seats.filter((p) => p.bot).length;
  const botStack = count ? Math.floor(t.bank / count) : 0;
  const hands = deal(n);
  const players = t.seats.map((seat, i) => {
    const stack = practice(t) ? Math.max(100000, ante) : seat.bot ? botStack : 0;
    const p = { ...seat, stack, cards: hands[i], bet: 0, action: 'Cược', acted: false };
    check(chips(s, p) >= ante, seat.name + ' không đủ tiền. Hãy rời bàn hoặc bổ sung số dư.');
    if (seat.bot && !practice(t)) t.bank -= stack;
    pay(s, p, ante, now);
    return p;
  });
  t.hand = { players, turn: (t.seq % n) - 1, raises: 0, started: now };
  t.seq++;
  next(s, now);
}

function next(s, now) {
  const t = s.lieng,
    h = t.hand,
    players = h.players;
  t.revision++;
  check(positive(sum(players)), 'Tổng cược vượt độ chính xác lưu trữ.');
  checkFunds(s);
  const high = Math.max(...players.map((p) => p.bet));
  const many = canRaise(h);
  if (players.filter((p) => !p.fold).length > 1) {
    for (let j = 1; j <= players.length; j++) {
      const i = (h.turn + j) % players.length,
        p = players[i];
      if (!live(p) || (p.bet === high && (p.acted || !many))) continue;
      h.turn = i;
      h.until = now + (p.bot ? randomInt(1000, 3001) : 20000);
      return;
    }
  }
  finish(s, now, false);
}

function act(s, id, action, now) {
  const t = s.lieng,
    h = t.hand,
    p = current(t);
  check(p && p.id === id, 'Chưa đến lượt bạn.');
  const need = due(h),
    left = chips(s, p);
  if (action.expected != null) check(left === action.expected, 'Số dư đã thay đổi. Nhấn Xem bài để xác nhận lại.');
  const type = action.type;
  if (type === 'fold') {
    p.fold = true;
    p.action = 'Bỏ bài';
  } else {
    check(['call', 'raise', 'all'].includes(type), 'Lựa chọn không hợp lệ.');
    if (action.percent) action = { ...action, amount: Number((BigInt(left) * BigInt(action.percent)) / 100n) };
    const amount = type === 'all' ? left : type === 'call' ? Math.min(left, need) : action.amount;
    if (type === 'raise') check(positive(amount) && amount > need, 'Số bỏ thêm phải lớn hơn số cần theo.');
    if (amount > need) {
      check(canRaise(h), 'Những người còn lại đã tất tay. Chỉ cần theo.');
      h.raises++;
    }
    if (amount) pay(s, p, amount, now);
    else if (need) {
      p.fold = true;
      p.action = 'Bỏ bài';
    }
    if (!p.fold) p.action = p.all ? 'Tất tay' : amount > need ? 'Tố' : need ? 'Theo' : 'Nhường';
  }
  p.acted = true;
  next(s, now);
}

function tick(s, now) {
  const t = s.lieng;
  if (!t.hand) {
    if (!t.expires || now < t.expires) return false;
    clear(t, now);
    return;
  }
  const h = t.hand,
    p = current(t);
  if (now < h.until) return false;
  if (now - h.until > 60000) return finish(s, now, true);
  const need = due(h);
  const action = p.bot
    ? decide({
        id: p.id,
        cards: p.cards,
        left: p.stack,
        due: need,
        ante: stake(t),
        raises: h.raises,
        canRaise: canRaise(h),
        difficulty: t.config.difficulty,
      })
    : { type: need ? 'fold' : 'call' };
  act(s, p.id, action, now);
}

function finish(s, now, cancel) {
  const t = s.lieng,
    players = t.hand.players;
  const { pots, awards } = cancel ? { pots: [], awards: players.map((p) => p.bet) } : split(players);
  const reveal = !cancel && players.filter((p) => !p.fold).length > 1;
  const rows = players.map((p, i) => {
    if (!practice(t)) {
      if (p.bot) t.bank += p.stack + awards[i];
      else wallet(s, p.id, periods(now).day).balance += awards[i];
    }
    const show = reveal && !p.fold;
    return {
      name: p.name,
      bot: !!p.bot,
      bet: p.bet,
      award: awards[i],
      fold: !!p.fold,
      hand: show ? score(p.cards).name : '',
      cards: show ? p.cards.map(face) : [],
    };
  });
  t.history.unshift({ number: t.seq, at: now, label: label(s), total: sum(players), rows, pots, cancel });
  t.history.length = Math.min(15, t.history.length);
  clear(t, now);
}

// Bảo đảm luôn có thể trả cả quỹ và khoản Tài Xỉu chờ quyết toán.
// Áp dụng cả khi có chuyển tiền, tặng quà hoặc điểm danh giữa ván.
function checkFunds(s) {
  const t = s.lieng;
  if (!t?.hand || practice(t)) return;
  const players = t.hand.players,
    total = sum(players);
  let maxBank = t.bank;
  for (const p of players) {
    if (p.bot) maxBank += p.stack;
    else {
      const pending = s.round?.phase === 'result' ? 0 : (s.round?.bets?.[p.id]?.amount ?? 0);
      check(
        Number.isSafeInteger(balance(s, p.id) + total + 2 * pending),
        'Ví không còn đủ độ chính xác để nhận toàn bộ quỹ Liêng.',
      );
    }
  }
  check(
    !players.some((p) => p.bot) || Number.isSafeInteger(maxBank + total),
    'Quỹ BOT vượt độ chính xác lưu trữ.',
  );
}

module.exports = {
  config,
  defaults,
  fresh,
  fund,
  lobby,
  act,
  tick,
  finish,
  checkFunds,
  current,
  owner,
  stake,
  practice,
  label,
  chips,
  due,
  canRaise,
  sum,
};
