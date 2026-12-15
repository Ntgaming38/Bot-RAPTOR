const { randomInt } = require('node:crypto');

const defaults = Object.freeze({
  enabled: true, channelId: '', placement: 'sticky', seconds: 30, base: 100, plays: 20,
});
const amounts = [50, 100, 200, 500, 1000];
const label = { tai: 'Tài', xiu: 'Xỉu', draw: 'Bộ ba' };
const coins = n => n.toLocaleString('vi-VN') + ' xu';
const initial = () => ({ version: 0, config: { ...defaults }, seq: 0, round: null, users: {}, history: [] });
class GameError extends Error {}
function check(value, message) { if (!value) throw new GameError(message); }

function config(input) {
  const { enabled, channelId, placement, seconds, base, plays } = input || {};
  check(typeof enabled === 'boolean' && typeof channelId === 'string' && /^(\d{1,20})?$/.test(channelId),
    'Chọn một kênh văn bản hợp lệ.');
  check(['normal','pin','sticky'].includes(placement), 'Chọn cách hiển thị bảng.');
  check([15,30,45,60].includes(seconds), 'Thời lượng không hợp lệ.');
  check([50,100,150].includes(base), 'Mức điểm danh không hợp lệ.');
  check(Number.isInteger(plays) && plays >= 1 && plays <= 20, 'Chọn từ 1 đến 20 lượt mỗi ngày.');
  return { enabled, channelId, placement, seconds, base, plays };
}

// Cùng mốc ngày Việt Nam với /quests. Tuần bắt đầu thứ Hai.
function periods(now) {
  const date = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh', year:'numeric', month:'2-digit', day:'2-digit',
  }).format(now);
  const monday = new Date(date + 'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  return { day:date, week:monday.toISOString().slice(0,10), month:date.slice(0,7) };
}
function wallet(s, uid, day) {
  check(/^\d{1,20}$/.test(uid), 'Tài khoản không hợp lệ.');
  const u = s.users[uid] ??= { balance:5000 };
  if (u.day !== day) { u.day = day; u.plays = 0; u.claims = 0; }
  return u;
}
const cooldown = 30 * 60_000;
function checkInValue(base, count) {
  return count < 4 ? base : count < 8 ? base / 2 : base / 10;
}
function claim(s, uid, now) {
  const day = periods(now).day;
  const u = wallet(s,uid,day);
  const nextAt = (u.lastClaim ?? -cooldown) + cooldown;
  check(now >= nextAt, 'Bạn có thể điểm danh lại <t:' + Math.ceil(nextAt/1000) + ':R>.');
  let bonus = 0;
  if (u.claim !== day) {
    const yesterday = new Date(Date.parse(day) - 86400000).toISOString().slice(0,10);
    u.streak = u.claim === yesterday ? u.streak + 1 : 1;
    u.claim = day;
    bonus = Math.min(6,u.streak-1)*10;
  }
  u.lastClaim = now;
  u.reward = checkInValue(s.config.base,u.claims++) + bonus;
  u.balance += u.reward;
  return u.reward;
}
const rewards = { chat:100, voice:150 };
function collect(s,uid,day,quests) {
  const u = wallet(s,uid,day);
  let total = 0;
  for (const {id,done} of quests) {
    if (done && Object.hasOwn(rewards,id) && u[id] !== day) {
      u[id] = day;
      total += rewards[id];
    }
  }
  check(total, 'Chưa có thưởng mới. Dùng /coin để kiểm tra tiến độ.');
  u.balance += total;
  return total;
}
function next(s, channelId, messageId) {
  check(s.config.enabled, 'Tài Xỉu đang tắt.');
  check(!s.round || s.round.phase === 'result', 'Đã có một phiên đang mở.');
  s.round = { id:++s.seq, channelId, messageId, phase:'waiting', bets:{}, endAt:0 };
  return s.round;
}
function verify(s, ref) {
  const r = s.round;
  check(s.config.enabled && r && r.id === ref.id && r.channelId === ref.channelId &&
    r.messageId === ref.messageId, 'Bảng đã chuyển hoặc phiên đã kết thúc. Dùng /casino để mở bảng mới.');
  return r;
}
function canChoose(s, ref, now) {
  const r = verify(s,ref);
  check(r.phase === 'waiting' || (r.phase === 'open' && now < r.endAt), 'Phiên đã khóa lựa chọn.');
  return r;
}
function choose(s, ref, uid, side, amount, now) {
  const r = canChoose(s,ref,now);
  check(side === 'tai' || side === 'xiu', 'Chọn Tài hoặc Xỉu.');
  check(Number.isSafeInteger(amount) && amount > 0, 'Nhập số xu nguyên dương.');
  check(!r.bets[uid], 'Bạn đã chọn trong phiên này.');
  const day = periods(now).day;
  const u = wallet(s,uid,day);
  check(u.plays < s.config.plays, 'Bạn đã dùng hết lượt hôm nay.');
  check(u.balance >= amount, 'Không đủ xu. Dùng /coin để xem số dư và điểm danh mỗi 30 phút.');
  check(Number.isSafeInteger(u.balance+amount),'Số dư vượt độ chính xác lưu trữ.');
  if (!r.endAt) {
    r.endAt = now + s.config.seconds * 1000;
    r.periods = periods(r.endAt);
    r.phase = 'open';
  }
  u.balance -= amount;
  u.plays++;
  r.bets[uid] = { amount, side, day };
  return u.balance;
}
function outcome(dice) {
  if (dice.every(v => v === dice[0])) return 'draw';
  return dice.reduce((a,b) => a+b,0) >= 11 ? 'tai' : 'xiu';
}
function tally(r) {
  const totals = { tai:{count:0,total:0}, xiu:{count:0,total:0} };
  for (const {side,amount} of Object.values(r.bets)) {
    totals[side].count++;
    totals[side].total += amount;
  }
  return totals;
}
function creditScore(u, key, period, net) {
  if (u[key]?.period !== period) u[key] = { period, net:0 };
  u[key].net += net;
}
function advance(s, now, die = () => randomInt(1,7)) {
  const r = s.round;
  if (r?.phase === 'open' && now >= r.endAt) {
    // Chốt đúng một kết quả trước khi gửi hoạt ảnh. Khởi động lại vẫn dùng bộ số này.
    r.dice = [die(), die(), die()];
    r.phase = 'rolling';
    r.revealAt = now + 4000;
    return true;
  }
  if (r?.phase !== 'rolling' || now < r.revealAt) return false;
  r.phase = 'result';
  r.result = outcome(r.dice);
  for (const [uid,{side,amount}] of Object.entries(r.bets)) {
    const u = s.users[uid];
    const net = r.result === 'draw' ? 0 : side === r.result ? amount : -amount;
    u.balance += amount + net;
    u.last = { id:r.id, net };
    for (const key of ['week','month']) creditScore(u,key,r.periods[key],net);
  }
  s.history.unshift({ id:r.id, result:r.result, dice:r.dice });
  s.history.length = Math.min(s.history.length,20);
  return true;
}
function ranking(s, key, period) {
  return Object.entries(s.users).filter(([,u]) => u[key]?.period === period)
    .map(([id,u]) => ({ id, net:u[key].net })).sort((a,b) => b.net-a.net).slice(0,5);
}
module.exports = { defaults, amounts, label, coins, initial, GameError, check, config, periods, wallet,
  cooldown, checkInValue, claim, collect, rewards, next, verify, canChoose, choose, outcome, tally, advance, ranking };
