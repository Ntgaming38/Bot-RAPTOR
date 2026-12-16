// Chuyển một lần số dư credits cũ → Coin (tỉ lệ 1:1), chạy tay:
//   node scripts/migrate-credits-to-coin.js [--dry-run] [--data-dir <thư mục data>]
// - Đọc credits từ SocialProfile (Mongo) hoặc data/social.json (JSON).
// - Cộng 1:1 vào ví Coin của cùng người, cùng server (qua store.update,
//   xếp hàng theo server nên không ghi đè nhau).
// - Sau khi cộng, đặt credits về 0.
// - Chạy lại an toàn: credits đã về 0 thì không còn gì để chuyển.
// - --dry-run: chỉ đọc + in đối chiếu, KHÔNG ghi gì.
// - --data-dir: dùng thư mục data khác (mặc định data/ của repo) — tiện cho
//   kiểm thử và chạy trên bản sao lưu. Khi dùng --data-dir, casino JSON cũng
//   đọc/ghi trong thư mục đó.
// - Người chưa từng mở ví Coin nhận thêm 5.000 khởi điểm của ví (giống như
//   khi họ mở /coin lần đầu) rồi mới cộng credits.
// - Dừng bot trước khi chạy để không ai nhận/thua Coin trong lúc chuyển.
require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');

const DRY = process.argv.includes('--dry-run');
const dataDirIdx = process.argv.indexOf('--data-dir');
const DATA = dataDirIdx >= 0 && process.argv[dataDirIdx + 1]
  ? path.resolve(process.argv[dataDirIdx + 1])
  : path.join(__dirname, '..', 'data');

async function main() {
  const db = require('../src/db');
  const game = require('../src/casino/game');
  const { createStore } = require('../src/casino/store');

  const useMongo = await db.connectDB();
  console.log(`Chế độ lưu trữ: ${useMongo ? 'Mongo' : 'JSON'}${DRY ? ' · DRY-RUN (không ghi gì)' : ''}`);
  // Ví Coin sống trong data/casino/<gid>.json (JSON) hoặc collection
  // casino_tables (Mongo). Dùng createStore với đúng thư mục DATA để
  // --data-dir cũng chuyển đúng ví (logic cộng giống currency.addCoins).
  const casinoStore = createStore(path.join(DATA, 'casino'), db);
  const addCoins = async (guildId, userId, amount) => {
    const day = game.periods(Date.now()).day;
    const s = await casinoStore.update(guildId, (state) => {
      const u = game.wallet(state, userId, day);
      u.balance = Math.max(0, u.balance + amount);
    });
    return s.users[userId].balance;
  };

  // --- Đọc credits từ nguồn hiện tại ---
  // Mỗi mục: { guildId, userId, credits }
  let entries = [];
  if (useMongo) {
    const docs = await db.SocialProfile.find({ credits: { $gt: 0 } }).lean();
    entries = docs.map((d) => ({ guildId: d.guildId, userId: d.userId, credits: d.credits || 0 }));
  } else {
    const file = path.join(DATA, 'social.json');
    const data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    for (const [guildId, users] of Object.entries(data || {})) {
      for (const [userId, p] of Object.entries(users || {})) {
        if ((p.credits || 0) > 0) entries.push({ guildId, userId, credits: p.credits });
      }
    }
  }
  if (!entries.length) {
    console.log('Không còn credits nào > 0 để chuyển. Xong.');
    process.exit(0);
  }
  const total = entries.reduce((a, e) => a + e.credits, 0);
  console.log(`Tìm thấy ${entries.length} người có credits, tổng ${total.toLocaleString('vi-VN')} credits.`);

  // --- Chuyển từng người ---
  let moved = 0, movedTotal = 0, skipped = 0;
  const byGuild = {};
  for (const { guildId, userId, credits } of entries) {
    // Đọc lại số dư Coin hiện tại để in đối chiếu (không tạo ví).
    const s = await casinoStore.read(guildId);
    const before = s.users?.[userId]?.balance ?? game.startingBalance;
    if (DRY) {
      console.log(`  [dry] ${guildId} ${userId}: ${before.toLocaleString('vi-VN')} Coin + ${credits.toLocaleString('vi-VN')} credits → ${(before + credits).toLocaleString('vi-VN')} Coin`);
    } else {
      const after = await addCoins(guildId, userId, credits);
      // Đặt credits về 0 — chỉ sau khi đã cộng Coin thành công.
      if (useMongo) {
        await db.SocialProfile.updateOne({ guildId, userId }, { $set: { credits: 0 } });
      } else {
        const file = path.join(DATA, 'social.json');
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (data[guildId]?.[userId]) data[guildId][userId].credits = 0;
        fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
      }
      console.log(`  ${guildId} ${userId}: ${before.toLocaleString('vi-VN')} → ${after.toLocaleString('vi-VN')} Coin (+${credits.toLocaleString('vi-VN')})`);
      moved++;
      movedTotal += credits;
    }
    byGuild[guildId] = (byGuild[guildId] || 0) + credits;
  }
  if (!DRY) skipped = entries.length - moved;

  console.log('---');
  for (const [gid, sum] of Object.entries(byGuild)) {
    console.log(`Server ${gid}: ${sum.toLocaleString('vi-VN')} credits${DRY ? ' (sẽ chuyển)' : ' đã chuyển'}`);
  }
  if (DRY) console.log(`DRY-RUN: ${entries.length} người, tổng ${total.toLocaleString('vi-VN')} credits sẽ được chuyển. Chạy lại không có --dry-run để ghi thật.`);
  else console.log(`Xong: đã chuyển ${movedTotal.toLocaleString('vi-VN')} Coin cho ${moved} người, bỏ qua ${skipped}. Chạy lại sẽ báo không còn credits để chuyển.`);
  process.exit(0);
}

main().catch((e) => { console.error('Lỗi migration:', e?.message || e); process.exit(1); });
