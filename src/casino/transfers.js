// Một yêu cầu chờ cho mỗi người gửi trong server. Chưa xác nhận thì không giữ tiền.
// Khởi động lại bot làm hết hạn yêu cầu, không phát lại giao dịch.
const { randomBytes } = require('node:crypto');
const { store } = require('./store');
const { check } = require('./game');
const { service } = require('./service');
const currency = require('../utils/currency');
const pending = new Map();
const ttl = 120_000;

async function member(guild, uid) {
  const m = await guild.members.fetch({ user: uid, force: true }).catch(() => null);
  check(m?.user?.id === uid && !m.user.bot && !m.user.system, 'Chọn người chơi đang ở trong server này.');
  return m.user;
}

async function preview(guild, sender, recipient, amount) {
  const state = await store.read(guild.id);
  const { balance, label } = currency.checkTransfer(state, sender, recipient, amount);
  const user = await member(guild, recipient);
  const key = guild.id + ':' + sender;
  const id = randomBytes(16).toString('hex');
  const expires = Date.now() + ttl;
  clearTimeout(pending.get(key)?.timer);
  const timer = setTimeout(() => pending.delete(key), ttl);
  timer.unref();
  pending.set(key, { id, sender, recipient, amount, expires, label, timer });
  return { id, recipient, username: user.username, amount, expires, label, remaining: balance - amount };
}

async function resolve(guild, sender, id, confirm) {
  const key = guild.id + ':' + sender;
  const request = pending.get(key);
  check(request && request.id === id && request.expires > Date.now(),
    'Yêu cầu đã hết hạn, đã xử lý hoặc được thay thế. Kiểm tra /coin trước khi chuyển lại.');
  // Lấy yêu cầu đúng một lần trước khi chờ Discord hoặc cơ sở dữ liệu.
  pending.delete(key);
  clearTimeout(request.timer);
  if (!confirm) return { cancelled: true };
  await member(guild, request.recipient);
  const saved = await currency.transferCoins(guild.id, request);
  // Cập nhật số dư trên bảng cá nhân ở nhịp tiếp theo, giữ nguyên đồng hồ chung.
  service.syncWallets(guild.id, saved);
  const balance = saved.users[sender].balance;
  return { recipient: request.recipient, amount: request.amount, label: request.label, balance };
}

module.exports = { preview, resolve };
