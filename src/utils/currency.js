// Tiền tệ duy nhất của bot: Coin.
// Ví Coin sống trong bản ghi casino của server (collection casino_tables /
// data/casino/<gid>.json) — cùng ví với Tài Xỉu, /diemdanh, /coin, gacha,
// shop, nhiệm vụ và tặng quà. Mọi nơi cộng/trừ tiền đều qua module này,
// không còn hệ credits riêng nữa (xem docs/notes 1.0.47).
// - Số dư khởi điểm của người chưa từng mở ví là startingBalance (5.000),
//   đúng như game.wallet() vẫn cấp khi mở /coin lần đầu.
// - Ghi qua store.update() nên các lần cộng/trừ trong cùng server xếp hàng,
//   không ghi đè nhau.
const { store } = require('../casino/store');
const game = require('../casino/game');
const { CURRENCIES, DEFAULT_CURRENCY, startingBalance } = game;

function currencyOf(state) {
  const c = state?.config?.currency;
  return CURRENCIES.includes(c) ? c : DEFAULT_CURRENCY;
}

// Nhãn tiền tệ của server (Coin/Xu/¥/VND), mặc định Coin.
async function getCurrency(guildId) {
  const s = await store.read(guildId);
  return currencyOf(s);
}

function format(amount, currency = DEFAULT_CURRENCY) {
  return game.coins(amount, currency);
}

// Số dư Coin. Người chưa có ví được tính bằng số dư khởi điểm (5.000),
// giống như khi họ mở /coin lần đầu — chỉ đọc, không tạo ví.
async function getBalance(guildId, userId) {
  const s = await store.read(guildId);
  return s.users?.[userId]?.balance ?? startingBalance;
}

// Cộng/trừ Coin, kẹp sàn 0. Tạo ví (5.000 khởi điểm) nếu chưa có.
// Trả về số dư mới.
async function addCoins(guildId, userId, amount) {
  const day = game.periods(Date.now()).day;
  const s = await store.update(guildId, (state) => {
    const u = game.wallet(state, userId, day);
    game.check(Number.isSafeInteger(amount),'Số Coin phải là số nguyên.');
    const pending=state.round?.phase==='result'?0:(state.round?.bets?.[userId]?.amount??0);
    game.check(Number.isSafeInteger(u.balance+amount+2*pending),'Số dư vượt giới hạn lưu trữ.');
    u.balance = Math.max(0, u.balance + amount);
  });
  return s.users[userId].balance;
}

// Chốt cả kiểm tra và trừ tiền trong cùng lần ghi, kể cả khi Mongo phải thử lại.
async function spendCoins(guildId,userId,cost) {
  game.check(Number.isSafeInteger(cost) && cost>0,'Giá không hợp lệ.');
  let paid=false;
  const state=await store.update(guildId,s=>{
    const u=game.wallet(s,userId,game.periods(Date.now()).day);
    paid=u.balance>=cost;
    if(!paid) return false;
    u.balance-=cost;
  });
  return {paid,balance:state.users[userId].balance};
}

// Biên nhận theo nhiệm vụ nằm cùng ví. Nếu cập nhật tiến độ bị ngắt, thử lại không cộng trùng.
async function rewardQuest(guildId,userId,day,def) {
  let paid=false;
  const s=await store.update(guildId,state=>{
    const u=game.wallet(state,userId,game.periods(Date.now()).day);
    const receipts=u.questPaid??={};
    paid=!(receipts[def.id]>=day);
    if(!paid) return false;
    const pending=state.round?.phase==='result'?0:(state.round?.bets?.[userId]?.amount??0);
    game.check(Number.isSafeInteger(u.balance+def.reward+2*pending),'Số dư vượt giới hạn lưu trữ.');
    u.balance+=def.reward;
    receipts[def.id]=day;
  });
  return {paid,balance:s.users[userId].balance};
}

// Hai ví cùng thuộc một bản ghi server. Kiểm tra lại cả hai mỗi khi Mongo thử ghi lại.
function checkTransfer(state, sender, recipient, amount) {
  const valid = id => typeof id === 'string' && /^[1-9]\d{0,19}$/.test(id);
  game.check(valid(sender) && valid(recipient), 'ID Discord không hợp lệ.');
  game.check(sender !== recipient, 'Bạn không thể chuyển cho chính mình.');
  const label = currencyOf(state);
  game.check(Number.isSafeInteger(amount) && amount > 0, 'Nhập số ' + label + ' nguyên dương.');
  const balance = state.users[sender]?.balance ?? startingBalance;
  game.check(Number.isSafeInteger(balance) && balance >= amount,
    'Không đủ số dư. Bạn có thể chuyển tối đa ' + format(balance, label) + '.');
  const receiving = state.users[recipient]?.balance ?? startingBalance;
  const stake = state.round?.phase === 'result' ? 0 : (state.round?.bets?.[recipient]?.amount ?? 0);
  game.check(Number.isSafeInteger(receiving) && Number.isSafeInteger(receiving + amount + 2 * stake),
    'Ví người nhận không thể nhận thêm số tiền này.');
  return { balance, label };
}

async function transferCoins(guildId, { id, sender, recipient, amount, label }) {
  const saved = await store.update(guildId, state => {
    const now = Date.now(), day = game.periods(now).day;
    const current = checkTransfer(state, sender, recipient, amount);
    game.check(label === current.label, 'Server đã đổi đơn vị tiền. Hãy tạo yêu cầu mới.');
    const from = game.wallet(state, sender, day), to = game.wallet(state, recipient, day);
    game.check(id && !from.transfers?.some(entry => entry.id === id), 'Giao dịch đã được xử lý.');
    function apply(user, peer, delta) {
      user.balance += delta;
      user.transfers = [{ id, peer, delta, at: now }, ...(user.transfers || [])].slice(0, 3);
    }
    apply(from, recipient, -amount);
    apply(to, sender, amount);
  });
  return saved;
}

// BXH Coin giàu nhất server (cho AI Chat). Đọc từ ví Coin, không dùng credits.
async function getTopCoins(guildId, limit = 10) {
  const s = await store.read(guildId);
  return Object.entries(s.users || {})
    .map(([userId, u]) => ({ userId, coins: u.balance || 0 }))
    .filter((x) => x.coins > 0)
    .sort((a, b) => b.coins - a.coins)
    .slice(0, limit)
    .map((x, i) => ({ rank: i + 1, ...x }));
}

module.exports = { CURRENCIES, DEFAULT_CURRENCY, startingBalance, currencyOf, getCurrency, format, getBalance, addCoins, spendCoins, checkTransfer, transferCoins, rewardQuest, getTopCoins };
