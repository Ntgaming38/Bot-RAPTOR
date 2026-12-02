// Đường dự phòng khi extractor chính trả về 0 kết quả (VD: SoundCloud đổi API).
// Dùng yt-dlp (youtube-dl-exec, đã có sẵn, không cần node-gyp) lấy link audio trực tiếp
// rồi để discord-player phát như link mp3 thường.
//
// YouTube chặn IP host bằng "Sign in to confirm you're not a bot" → muốn qua được
// phải có cookie đăng nhập: biến môi trường YOUTUBE_COOKIE (admin tự dán vào panel,
// KHÔNG qua chat). Chấp nhận 2 dạng: chuỗi header "a=1; b=2" hoặc nguyên văn file
// cookies.txt. Code tự đổi sang file cookies.txt trong data/ để yt-dlp dùng.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ytdl = require('youtube-dl-exec');

const TIMEOUT_MS = 25000;

let cookieCache = { hash: null, file: null };
function ensureCookieFile() {
  const raw = (process.env.YOUTUBE_COOKIE || '').trim();
  if (!raw) return null;
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  if (cookieCache.hash === hash && cookieCache.file) return cookieCache.file;
  let content = null;
  if (raw.includes('\t') || raw.startsWith('#')) {
    content = raw; // đã là cookies.txt nguyên văn
  } else {
    const lines = ['# Netscape HTTP Cookie File'];
    for (const part of raw.split(';')) {
      const i = part.indexOf('=');
      if (i <= 0) continue;
      const name = part.slice(0, i).trim();
      const value = part.slice(i + 1).trim();
      if (name) lines.push(['.youtube.com', 'TRUE', '/', 'TRUE', '0', name, value].join('\t'));
    }
    if (lines.length >= 2) content = lines.join('\n') + '\n';
  }
  if (!content) return null;
  try {
    const dir = path.join(__dirname, '..', '..', 'data');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'yt-cookies.txt');
    fs.writeFileSync(file, content, { mode: 0o600 });
    cookieCache = { hash, file };
    return file;
  } catch {
    return null;
  }
}

function pickAudioUrl(info) {
  if (info?.url) return info.url;
  const fmts = info?.formats || info?.requested_formats || [];
  const audio = fmts.filter((f) => f?.url && f.acodec && f.acodec !== 'none');
  if (!audio.length) return null;
  // Ưu tiên progressive (mp3 thường) hơn HLS cho ổn định
  const prog = audio.find((f) => f.url && !/\.m3u8(\?|$)/i.test(f.url) && /\.(mp3|m4a|aac|ogg|opus|wav)(\?|$)/i.test(f.url));
  return (prog || audio[audio.length - 1]).url;
}

async function resolveDirectUrl(query) {
  const job = (async () => {
    const cookieFile = ensureCookieFile();
    const info = await ytdl(String(query).trim(), {
      dumpSingleJson: true,
      noWarnings: true,
      noPlaylist: true,
      ...(cookieFile ? { cookies: cookieFile } : {}),
    });
    const url = pickAudioUrl(info);
    if (!url) throw new Error('No results');
    return {
      url,
      title: info.title || null,
      author: info.artist || info.uploader || null,
      duration: info.duration_string || (info.duration ? `${Math.floor(info.duration / 60)}:${String(Math.floor(info.duration % 60)).padStart(2, '0')}` : null),
      thumbnail: info.thumbnail || null,
    };
  })();
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('fallback timeout')), TIMEOUT_MS));
  return Promise.race([job, timeout]);
}

module.exports = { resolveDirectUrl };
