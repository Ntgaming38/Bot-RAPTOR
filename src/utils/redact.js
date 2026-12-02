// Lọc bí mật khỏi log lỗi.
//
// Vì sao có file này: hai handler lỗi toàn cục trong src/index.js in cả object
// lỗi (inspect sâu). Khi bộ phát YouTube khởi tạo thất bại, object lỗi kéo theo
// cả options của extractor — trong đó có cookie đăng nhập YouTube — và cookie
// bị in nguyên văn vào Console của Botkeep (phát hiện 2026-12-03, bản 1.0.5).
// Mọi giá trị bí mật lấy từ env đều bị thay bằng *** trước khi in.

const util = require('util');

const SECRET_KEYS = [
  'DISCORD_TOKEN',
  'MONGODB_URI',
  'AI_API_KEY',
  'AI_BRIDGE_SECRET',
  'TELEGRAM_BOT_TOKEN',
  'YOUTUBE_COOKIE',
];

function secretValues() {
  const vals = [];
  for (const k of SECRET_KEYS) {
    const v = process.env[k];
    if (v && v.length >= 8) vals.push(v);
  }
  // Cookie dạng cookies.txt: che thêm từng giá trị cookie riêng lẻ,
  // phòng khi log chỉ in một phần của file.
  const ck = process.env.YOUTUBE_COOKIE;
  if (ck && ck.includes('\t')) {
    for (const line of ck.split('\n')) {
      const parts = line.split('\t');
      const val = parts[6];
      if (val && val.length >= 8) vals.push(val);
    }
  }
  return vals;
}

function redactText(text) {
  let out = String(text ?? '');
  for (const v of secretValues()) {
    if (out.includes(v)) out = out.split(v).join('***');
  }
  return out;
}

function formatErr(err) {
  try {
    return redactText(util.inspect(err, { depth: 4, maxArrayLength: 20 }));
  } catch {
    return redactText(String(err?.message || err || 'unknown error'));
  }
}

module.exports = { redactText, formatErr };
