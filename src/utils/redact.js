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
  'AI_VPS_KEY',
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

// Bọc toàn bộ console.* qua bộ lọc bí mật (phòng thủ nhiều lớp, bản 1.0.9).
//
// Vì sao cần thêm lớp này: bản 1.0.5 mới lọc ở hai handler lỗi toàn cục của
// bot, nhưng THƯ VIỆN cũng tự in log — discord-player khi extractor kích
// hoạt lỗi sẽ tự console.error(...args) nguyên cả object context + extractor
// (kèm options chứa cookie) rồi mới tới handler của bot. Bọc console từ đầu
// thì bất kỳ dòng nào — của bot hay của thư viện — cũng qua redact trước.
// Chuỗi thường chỉ chạy redactText (không inspect lại, tránh đổi định dạng);
// object thì inspect bằng đúng tùy chọn của formatErr rồi mới lọc.
let consoleRedactionInstalled = false;
function installConsoleRedaction() {
  if (consoleRedactionInstalled) return false;
  consoleRedactionInstalled = true;
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    const original = console[level];
    if (typeof original !== 'function') continue;
    console[level] = function (...args) {
      const safe = args.map((a) => {
        if (typeof a === 'string') return redactText(a);
        try {
          return redactText(util.inspect(a, { depth: 4, maxArrayLength: 20 }));
        } catch {
          return redactText(String(a ?? ''));
        }
      });
      return original.apply(console, safe);
    };
  }
  return true;
}

module.exports = { redactText, formatErr, installConsoleRedaction };
