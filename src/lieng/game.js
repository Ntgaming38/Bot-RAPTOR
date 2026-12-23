const { randomInt } = require('node:crypto');
const { check, startingBalance, wallet, periods } = require('../casino/game');
const { deal, face, score, split, bots, decide, strategy } = require('./cards');
const TURN_MS = 30000;
const RESULT_MS = 6000;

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
// Chỉ hỏi lại khi đổi cược với khách đang ngồi, bàn cũ hoặc ván bị gián đoạn.
const readyPlayers = (t) => t.ready ?? t.firstReady;
const rematch = (t) => !!(t.nextAt || t.ready);
const solo = (t) => t.seats.filter(p => !p.bot).length === 1;
const botSeat = (i) => ({ id: 'b' + i, name: bots[i], bot: true });
const balance = (s, id) => s.users[id]?.balance ?? startingBalance;
// Chỉ tính vô hạn khi so mức cược. Không ghi Infinity vào dữ liệu bàn.
// Ghế BOT đang chơi từ 1.0.65 vẫn dùng hết ván với số tiền đã đặt trước.
const chips = (s, p) => (p.bot ? (p.stack ?? Infinity) : practice(s.lieng) ? p.stack : balance(s, p.id));
const hasBots = (t) => t.seats.some((p) => p.bot);
// Ván đã chia ở bản cũ giữ thuật toán cũ đến khi quyết toán.
const smart = (t) => t.hand ? t.hand.smart === true : t.smart !== false;
const deadline = (t) => t.hand?.until ?? t.nextAt ?? (hasBots(t) ? 0 : t.expires);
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

function resetTable(t) {
  t.seats = [];
  t.queue = [];
  t.hand = null;
  delete t.ante;
  delete t.training;
  delete t.ready;
  delete t.firstReady;
  delete t.nextAt;
  delete t.smart;
  t.expires = 0;
  t.revision++;
}

function promote(t) {
  const firstBot = t.seats.findIndex((p) => p.bot);
  t.seats.splice(firstBot < 0 ? t.seats.length : firstBot, 0, ...t.queue.splice(0, 6 - t.seats.length));
}

function pause(t) {
  delete t.nextAt;
  t.ready = [];
  t.expires = 0;
  t.revision++;
}

function afterHand(t, now, auto) {
  t.hand = null;
  t.seats = t.seats.filter((p) => !p.leaving);
  if (auto || hasBots(t)) {
    promote(t);
    if (!t.seats.some(p => !p.bot)) return resetTable(t);
    if (!auto) return pause(t);
    // Lưu mốc chia cùng kết quả, chưa thu tiền ván tiếp theo.
    t.nextAt = now + RESULT_MS;
    t.revision++;
  } else {
    const waiting = t.queue;
    resetTable(t);
    t.seats = waiting;
    if (waiting.length) t.expires = now + 120000;
  }
}

function lobby(s, user, action, now) {
  const t = s.lieng,
    id = user.id;
  check(t.config.enabled, 'Liêng đang tắt.');
  const seat = t.seats.find((p) => p.id === id);
  const queued = t.queue.some((p) => p.id === id);
  if (action.type === 'train') {
    check(!t.hand && (!t.seats.length || (t.seats.length === 1 && owner(t) === id)), 'Bàn đã có người chơi.');
    t.training = true;
    t.ante ??= 100;
    t.seats = [
      { id, name: user.name, avatar: user.avatar },
      ...[0, 1, 2].map(botSeat),
    ];
    return start(s, now);
  }
  if (action.type === 'join') {
    check(!queued && !seat, 'Bạn đã có ghế.');
    check(t.seats.length + t.queue.length < 6, 'Bàn đã đủ 6 ghế.');
    const newTable = t.hand && !t.hand.continuous && !hasBots(t);
    // Chủ bàn có thể chọn mức thấp hơn gợi ý của server trước khi chia.
    const first = !t.seats.length || (newTable && !t.queue.length);
    check(
      (newTable ? t.config.mode === 'practice' : practice(t)) ||
        balance(s, id) >= (first ? 1 : newTable ? t.config.ante : stake(t)),
      'Ví không đủ tiền cược đầu ván.',
    );
    t.queue.push({ id, name: user.name, avatar: user.avatar });
    if (!t.hand) promote(t);
  } else if (action.type === 'leave') {
    if (queued) {
      t.queue = t.queue.filter((p) => p.id !== id);
      return;
    }
    check(seat && !seat.bot, 'Bạn chưa tham gia bàn.');
    if (t.hand) {
      seat.leaving = true;
      return;
    }
    t.seats = t.seats.filter((p) => p.id !== id);
    if (!t.seats.some((p) => !p.bot)) return resetTable(t);
    promote(t);
  } else if (action.type === 'start' && readyPlayers(t)) {
    const ready = readyPlayers(t);
    check(!t.hand && seat && !seat.bot, 'Hãy tham gia bàn trước khi chia bài.');
    check(!ready.includes(id), 'Bạn đã xác nhận mức cược này.');
    check(practice(t) || balance(s, id) >= stake(t), 'Ví không đủ tiền cược đầu ván.');
    if (t.seats.every((p) => p.bot || p.id === id || ready.includes(p.id))) return start(s, now);
    // Giữ phiên bản nút cho những người xác nhận cùng lúc. Chia bài sẽ đổi phiên bản.
    ready.push(id);
    return;
  } else {
    check(!t.hand && owner(t) === id, 'Chỉ chủ bàn đang chờ mới có thể thao tác. Nhấn Tham gia trước.');
    if (action.type === 'ante') {
      check(positive(action.amount), 'Mức cược phải là số nguyên từ 1 trở lên.');
      check(practice(t) || action.amount <= balance(s, id), 'Mức cược vượt quá số dư của bạn.');
      check(positive(action.amount * Math.max(2, t.seats.length)), 'Tổng cược vượt độ chính xác lưu trữ.');
      if (action.amount === stake(t)) return;
      // Khách đang ngồi mới chỉ đồng ý với mức cũ. Không trừ ví khi đổi cược.
      if (t.nextAt) {
        if (solo(t)) t.nextAt = now + RESULT_MS;
        else pause(t);
      } else if (!t.ready && !solo(t)) t.firstReady = [];
      t.ante = action.amount;
    } else if (action.type === 'bot' || action.type === 'setup') {
      const count = t.seats.filter((p) => p.bot).length;
      const target = action.type === 'bot' ? count + 1 : action.count;
      check(Number.isInteger(target) && target >= count && target >= 1 && target <= 5 &&
        t.seats.length + target - count <= 6, 'Không thể thêm ghế. Bàn có tối đa 6 ghế.');
      if (action.type === 'setup') {
        check(typeof action.smart === 'boolean', 'Chọn kiểu đối thủ.');
        t.smart = action.smart;
      }
      for (let i = count; i < target; i++) t.seats.push(botSeat(i));
    } else if (action.type === 'start') {
      check(!t.nextAt || solo(t), 'Bàn sẽ tự chia sau khi hiển thị kết quả.');
      return start(s, now);
    } else check(false, 'Thao tác không hợp lệ.');
  }
  if (!t.hand) {
    t.revision++;
    if (t.ready) t.ready = [];
    if (t.firstReady) {
      if (t.seats.some(p => !p.bot && p.id !== owner(t))) t.firstReady = [];
      else delete t.firstReady;
    }
    t.expires = hasBots(t) || t.nextAt ? 0 : now + 120000;
  }
}

function pay(s, p, amount, now) {
  const left = chips(s, p);
  check(positive(amount) && amount <= left, 'Số tiền vượt quá số dư hiện tại.');
  if (p.stack != null && (p.bot || practice(s.lieng))) p.stack -= amount;
  else if (!p.bot) wallet(s, p.id, periods(now).day).balance -= amount;
  p.bet += amount;
  p.all = left === amount;
}

function start(s, now) {
  const t = s.lieng,
    n = t.seats.length,
    ante = stake(t);
  check(n >= 2, 'Thêm BOT hoặc chờ ít nhất một người khác.');
  check(t.seats.some((p) => !p.bot), 'Cần ít nhất một người chơi.');
  check(positive(ante * n), 'Tổng cược vượt độ chính xác lưu trữ.');
  const hands = deal(n);
  const players = t.seats.map((seat, i) => {
    const p = { ...seat, cards: hands[i], bet: 0, action: 'Cược', acted: false };
    if (!seat.bot && practice(t)) p.stack = Math.max(100000, ante);
    check(chips(s, p) >= ante, seat.name + ' không đủ tiền. Hãy rời bàn hoặc bổ sung số dư.');
    return p;
  });
  for (const p of players) pay(s, p, ante, now);
  delete t.ready;
  delete t.firstReady;
  delete t.nextAt;
  t.expires = 0;
  t.hand = { players, turn: (t.seq % n) - 1, raises: 0, started: now, smart: smart(t), continuous: true };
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
      h.until = now + (p.bot ? randomInt(1000, 3001) : TURN_MS);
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

function tick(s, now, excluded = new Set()) {
  const t = s.lieng;
  if (!t.hand) {
    if (!deadline(t) || now < deadline(t)) return false;
    if (t.nextAt) {
      if (now - t.nextAt > 60000) return pause(t);
      t.seats = t.seats.filter(p => p.bot ||
        (!excluded.has(p.id) && (practice(t) || balance(s, p.id) >= stake(t))));
      if (!t.seats.some(p => !p.bot)) return resetTable(t);
      if (t.seats.length === 1) t.seats.push(botSeat(0));
      return start(s, now);
    }
    resetTable(t);
    return;
  }
  const h = t.hand,
    p = current(t);
  if (now < h.until) return false;
  if (now - h.until > 60000) return finish(s, now, true);
  const need = due(h);
  const action = p.bot
    ? (smart(t) ? strategy : decide)({
        id: p.id,
        cards: p.cards,
        opponents: h.players.filter(seat => !seat.fold && seat !== p).length,
        pot: sum(h.players),
        left: chips(s, p),
        due: need,
        ante: stake(t),
        raises: h.raises,
        canRaise: canRaise(h) && h.players.some((seat) => !seat.bot && live(seat)),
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
      if (!p.bot) wallet(s, p.id, periods(now).day).balance += awards[i];
      else if (p.stack != null) t.bank += p.stack + awards[i]; // Ván đã trích quỹ ở 1.0.65.
    }
    const show = reveal && !p.fold;
    return {
      id: p.id,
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
  afterHand(t, now, !cancel && t.hand.continuous === true);
}

// Bảo đảm luôn có thể trả cả quỹ và khoản Tài Xỉu chờ quyết toán.
// Áp dụng cả khi có chuyển tiền, tặng quà hoặc điểm danh giữa ván.
function checkFunds(s) {
  const t = s.lieng;
  if (!t?.hand || practice(t)) return;
  const players = t.hand.players,
    total = sum(players);
  let legacy = 0;
  for (const p of players) {
    if (p.bot) legacy += p.stack ?? 0;
    else {
      const pending = s.round?.phase === 'result' ? 0 : (s.round?.bets?.[p.id]?.amount ?? 0);
      check(
        Number.isSafeInteger(balance(s, p.id) + total + 2 * pending),
        'Ví không còn đủ độ chính xác để nhận toàn bộ quỹ Liêng.',
      );
    }
  }
  check(
    !players.some((p) => p.bot && p.stack != null) || Number.isSafeInteger(t.bank + legacy + total),
    'Quỹ BOT vượt độ chính xác lưu trữ.',
  );
}

module.exports = {
  TURN_MS,
  RESULT_MS,
  rematch,
  pause,
  config,
  defaults,
  fresh,
  resetTable,
  deadline,
  hasBots,
  smart,
  balance,
  lobby,
  act,
  tick,
  finish,
  checkFunds,
  current,
  owner,
  stake,
  readyPlayers,
  practice,
  label,
  chips,
  due,
  canRaise,
  sum,
};
