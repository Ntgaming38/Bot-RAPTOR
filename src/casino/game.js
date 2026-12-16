const { randomInt } = require('node:crypto');

const historyLimit = 50;
const startingBalance = 5000, maxStreakBonus = 60;
const durations = Object.freeze([15,30,45,59,60]);
// Tên hiển thị của tiền tệ duy nhất (Coin). Quản trị viên đổi ở Dashboard,
// mục Tài Xỉu — chỉ đổi nhãn hiển thị, giá trị trong ví không đổi.
const CURRENCIES = Object.freeze(['Coin', 'Xu', '¥', 'VND']);
const DEFAULT_CURRENCY = 'Coin';
const defaults = Object.freeze({
  enabled: true, channelId: '', placement: 'sticky', seconds: 59, timingVersion: 1, plays: 20,
  base: 100, checkInMinutes: 15, checkInMode: 'fixed', currency: DEFAULT_CURRENCY,
});
// Xác suất nối dài khi đã có 1, 2, 3, 4, 5 kết quả cùng cửa, tính cả khả năng ra Bộ ba.
// Tỷ lệ chuỗi kết thúc ở mỗi độ dài lần lượt là 50%, 30%, 15%, 4%, 1%.
const repeatPercent = [50, 40, 25, 20, 0];
const amounts = [50, 100, 200, 500, 1000];
const label = { tai: 'Tài', xiu: 'Xỉu', draw: 'Bộ ba' };
const coins = (n, currency = DEFAULT_CURRENCY) => n.toLocaleString('vi-VN') + ' ' + currency;
const initial = () => ({ version: 0, config: { ...defaults }, seq: 0, round: null, users: {}, history: [] });
class GameError extends Error {}
function check(value, message) { if (!value) throw new GameError(message); }

function checkInConfig(input) {
  const {base, checkInMinutes=defaults.checkInMinutes, checkInMode=defaults.checkInMode}=input || {};
  const currency = CURRENCIES.includes(input?.currency) ? input.currency : DEFAULT_CURRENCY;
  check(Number.isSafeInteger(base) && base>0 && Number.isSafeInteger(base+startingBalance+maxStreakBonus),
    'Nhập số '+currency+' điểm danh là số nguyên dương trong phạm vi lưu trữ.');
  check(Number.isSafeInteger(checkInMinutes) && checkInMinutes>0 && Number.isSafeInteger(Date.now()+checkInMinutes*60000),
    'Nhập thời gian chờ là số phút nguyên dương trong phạm vi lưu trữ.');
  check(['tiered','fixed'].includes(checkInMode),'Chọn cách tính '+currency+' điểm danh.');
  return {base,checkInMinutes,checkInMode};
}
function config(input) {
  const { enabled, channelId, placement, seconds, plays } = input || {};
  // Tiền tệ thiếu (bản ghi cũ, hoặc chỉ lưu riêng phần điểm danh) → Coin.
  const currency = CURRENCIES.includes(input?.currency) ? input.currency : DEFAULT_CURRENCY;
  check(typeof enabled === 'boolean' && typeof channelId === 'string' && /^(\d{1,20})?$/.test(channelId),
    'Chọn một kênh văn bản hợp lệ.');
  check(['normal','pin','sticky'].includes(placement), 'Chọn cách hiển thị bảng.');
  check(durations.includes(seconds), 'Thời lượng không hợp lệ.');
  check(Number.isInteger(plays) && plays >= 1 && plays <= 20, 'Chọn từ 1 đến 20 lượt mỗi ngày.');
  return { enabled, channelId, placement, seconds, timingVersion:defaults.timingVersion, plays, currency, ...checkInConfig(input) };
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
  const u = s.users[uid] ??= { balance:startingBalance };
  if (u.day !== day) { u.day = day; u.plays = 0; u.claims = 0; }
  return u;
}
function nextClaimAt(config, user) {
  return user.lastClaim == null ? 0 : user.lastClaim + (config.checkInMinutes ?? defaults.checkInMinutes)*60000;
}
function checkInValue(base, count) {
  return count < 4 ? base : Math.max(1,Math.floor(base/(count < 8 ? 2 : 10)));
}
// Dự báo trên /help dùng cùng quy tắc với giao dịch, không khởi tạo hay sửa ví.
function checkInQuote(config, u, day) {
  const claims = u.day === day ? u.claims : 0;
  let bonus = 0, streak = u.streak;
  if (u.claim !== day) {
    const yesterday = new Date(Date.parse(day) - 86400000).toISOString().slice(0,10);
    streak = u.claim === yesterday ? u.streak + 1 : 1;
    bonus = Math.min(maxStreakBonus,(streak-1)*10);
  }
  const reward = config.checkInMode==='fixed' ? config.base : checkInValue(config.base,claims) + bonus;
  return {reward, streak};
}
function claim(s, uid, now) {
  const day = periods(now).day;
  const u = wallet(s,uid,day);
  const nextAt = nextClaimAt(s.config,u);
  check(now >= nextAt, 'Bạn có thể điểm danh lại <t:' + Math.ceil(nextAt/1000) + ':R>.');
  const {reward, streak} = checkInQuote(s.config, u, day);
  // Chừa chỗ cho cả gốc và lãi nếu người chơi đang chờ kết quả.
  const pending = s.round?.phase==='result' ? 0 : (s.round?.bets[uid]?.amount ?? 0);
  check(Number.isSafeInteger(u.balance+reward+2*pending),'Số dư vượt độ chính xác lưu trữ.');
  u.claim = day;
  u.streak = streak;
  u.lastClaim = now;
  u.claims++;
  u.reward = reward;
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
function openRound(s,now) {
  // Chỉ đổi mốc 30 giây của bản cũ khi mở phiên, giữ hạn phiên đang chơi.
  // Cấu hình lưu từ Dashboard mới đã có timingVersion, kể cả khi chọn lại 30 giây.
  if (s.config.timingVersion == null) {
    if (s.config.seconds === 30) s.config.seconds = defaults.seconds;
    s.config.timingVersion = defaults.timingVersion;
  }
  const r=s.round;
  r.phase='open';
  r.endAt=now+s.config.seconds*1000;
  r.periods=periods(r.endAt);
  return r;
}
function next(s, channelId, messageId, now=Date.now()) {
  check(s.config.enabled, 'Tài Xỉu đang tắt.');
  check(!s.round || s.round.phase === 'result', 'Đã có một phiên đang mở.');
  s.round = { id:++s.seq, channelId, messageId, bets:{} };
  return openRound(s,now);
}
function verify(s, ref) {
  const r = s.round;
  check(s.config.enabled && r && r.id === ref.id && r.channelId === ref.channelId &&
    r.messageId === ref.messageId, 'Bảng đã chuyển hoặc phiên đã kết thúc. Dùng /taixiu để mở bảng mới.');
  return r;
}
function canChoose(s, ref, now) {
  const r = verify(s,ref);
  check(r.phase === 'open' && now < r.endAt, 'Phiên đã khóa lựa chọn.');
  return r;
}
function choose(s, ref, uid, side, amount, now) {
  const r = canChoose(s,ref,now);
  const currency = s.config?.currency || DEFAULT_CURRENCY;
  check(side === 'tai' || side === 'xiu', 'Chọn Tài hoặc Xỉu.');
  check(Number.isSafeInteger(amount) && amount > 0, 'Nhập số '+currency+' nguyên dương.');
  check(!r.bets[uid], 'Bạn đã chọn trong phiên này.');
  const day = periods(now).day;
  const u = wallet(s,uid,day);
  check(u.plays < s.config.plays, 'Bạn đã dùng hết lượt hôm nay.');
  check(u.balance >= amount, 'Không đủ '+currency+'. Dùng /coin để xem số dư và thời gian điểm danh tiếp theo.');
  check(Number.isSafeInteger(u.balance+amount),'Số dư vượt độ chính xác lưu trữ.');
  u.balance -= amount;
  u.plays++;
  r.bets[uid] = { amount, side, day };
  return u.balance;
}
// Discord và bàn web phải cùng kiểm tra lại ví tại thời điểm xác nhận.
function confirmChoice(s,ref,uid,side,amount,full,now) {
  const balance=wallet(s,uid,periods(now).day).balance;
  check(full===(balance===amount),'Số dư đã thay đổi. Hãy chọn lại số '+(s.config?.currency || DEFAULT_CURRENCY)+'.');
  return choose(s,ref,uid,side,amount,now);
}
function outcome(dice) {
  if (dice.every(v => v === dice[0])) return 'draw';
  return dice.reduce((a,b) => a+b,0) >= 11 ? 'tai' : 'xiu';
}
function rollDice(history, die, pick) {
  const dice = [die(), die(), die()];
  const side = outcome(dice);
  const last = history[0]?.result;
  // Bộ ba ngắt chuỗi. Lần đầu và sau Bộ ba dùng nguyên ba viên xúc xắc.
  if (side === 'draw' || (last !== 'tai' && last !== 'xiu')) return dice;

  let length = 1;
  while (length < repeatPercent.length && history[length]?.result === last) length++;
  const percent = repeatPercent[length-1];
  // Chỉ 35/36 lượt đi tới đây. Bù phần Bộ ba để xác suất lặp thực bằng percent/100.
  const repeat = percent > 0 && pick(35*100) < percent*36;
  if (repeat === (side === last)) return dice;
  // Tổng S trở thành 21-S. Mỗi bộ Tài ghép với đúng một bộ Xỉu và ngược lại.
  return dice.map(n => 7-n);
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
function advance(s, now, die = () => randomInt(1,7), pick = randomInt) {
  const r = s.round;
  if(!r || !s.config.enabled) return false;
  // Chuyển bảng cũ đang chờ thành phiên có đồng hồ. Không tạo phiên cho thời gian bot tắt.
  if(r.phase==='waiting') {openRound(s,now);return true;}
  if(r.phase==='result') {
    if(now<r.nextAt) return false;
    next(s,r.channelId,r.messageId,now);
    return true;
  }
  if (r.phase === 'open' && now >= r.endAt) {
    // Chốt đúng một kết quả trước khi gửi hoạt ảnh. Khởi động lại vẫn dùng bộ số này.
    r.dice = rollDice(s.history, die, pick);
    r.phase = 'rolling';
    r.revealAt = now + 4000;
    return true;
  }
  if (r?.phase !== 'rolling' || now < r.revealAt) return false;
  r.phase = 'result';
  r.nextAt = now+6000;
  r.result = outcome(r.dice);
  for (const [uid,{side,amount}] of Object.entries(r.bets)) {
    const u = s.users[uid];
    const net = r.result === 'draw' ? 0 : side === r.result ? amount : -amount;
    u.balance += amount + net;
    u.last = { id:r.id, net };
    const recent=u.recent??=[];
    recent.unshift({id:r.id,side,amount,net,dice:r.dice,balanceAfter:u.balance});
    if(recent.length>historyLimit) recent.length=historyLimit;
    for (const key of ['week','month']) creditScore(u,key,r.periods[key],net);
  }
  // Chỉ lưu tổng mỗi cửa trong lịch sử chung. Dữ liệu ví nằm trong lịch sử riêng.
  s.history.unshift({ id:r.id, result:r.result, dice:r.dice, settledAt:now, totals:tally(r) });
  s.history.length = Math.min(s.history.length,historyLimit);
  return true;
}
function statistics(history) {
  const counts={tai:0,xiu:0,draw:0};
  for(const h of history) counts[h.result]++;
  return Object.entries(counts).map(([side,count])=>({
    side,count,percent:history.length?Math.round(1000*count/history.length)/10:0,
  }));
}
function ranking(s, key, period) {
  return Object.entries(s.users).filter(([,u]) => u[key]?.period === period)
    .map(([id,u]) => ({ id, net:u[key].net })).sort((a,b) => b.net-a.net).slice(0,5);
}
module.exports = { defaults, durations, amounts, label, coins, initial, GameError, check, config, periods, wallet,
  confirmChoice, checkInConfig, nextClaimAt, checkInValue, checkInQuote, claim, collect, rewards, next, verify, canChoose, choose, outcome, tally, advance, statistics, ranking,
  CURRENCIES, DEFAULT_CURRENCY, startingBalance };
