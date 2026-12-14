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
const { spawn } = require('node:child_process');
const ytdl = require('youtube-dl-exec');
const { buildYtdlpArgs, resolveYtdlpBinaryPath, YTDLP_EXTRACTOR_ARGS } = require('./ytdlpBin');
const diag = require('./diag');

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

// Tên xuất ra ngoài của ensureCookieFile (dùng chung cho resolveDirectUrl
// và đường ống phát trực tiếp bên dưới).
function cookiesFilePath() {
  return ensureCookieFile();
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
      // 1.0.12: cùng client tv_embedded,web như ống phát (xem ytdlpBin.js) —
      // android (1.0.11) chỉ trả storyboard, không có audio.
      extractorArgs: YTDLP_EXTRACTOR_ARGS,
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

// ── Đường ống yt-dlp (bản vá 1.0.8) ─────────────────────────────────────────
// Link audio trực tiếp của googlevideo chết ngay trong tầng HTTP của
// discord-player trên host này (nghi vấn undici HeadersOverflow với endpoint
// Google) trong khi link SoundCloud phát bình thường. Cách né: để yt-dlp
// (tiến trình riêng, tầng mạng riêng) tải audio và ĐỔ VÀO ỐNG — discord-player
// chỉ nhận Readable qua hook onBeforeCreateStream (xem src/index.js), không
// còn tự đi lấy dữ liệu từ googlevideo nữa.
//
// Trả Readable (stdout của yt-dlp) hoặc null nếu không spawn được — bên gọi
// thấy null thì rơi xuống đường cũ (extractor / link trực tiếp).
function createYtdlpStream(youtubeUrl) {
  const url = String(youtubeUrl || '').trim();
  try {
    if (!url) return null;
    const bin = resolveYtdlpBinaryPath();
    if (!bin) {
      diag.logMusicEvent({ type: 'stream-dead', url, source: 'ytdlp-pipe', detail: 'Không tìm thấy binary yt-dlp trong gói youtube-dl-exec' });
      return null;
    }
    const args = buildYtdlpArgs(url, cookiesFilePath());
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const stream = child.stdout;
    let killed = false;
    const kill = () => {
      if (killed) return;
      killed = true;
      try { child.kill('SIGKILL'); } catch {}
    };
    // Stream bị hủy/đóng (skip bài, dừng phát, hết bài...) -> giết yt-dlp ngay
    // để không còn tiến trình tải mồ côi.
    if (stream) {
      stream.once('close', kill);
      stream.once('error', kill);
    }
    // Nuốt stderr (giữ ~200 ký tự cuối cho chẩn đoán) để ống stderr không tắc.
    let tail = '';
    child.stderr?.on('data', (d) => { tail = (tail + String(d)).slice(-200); });
    child.on('error', (e) => {
      diag.logMusicEvent({ type: 'stream-dead', url, source: 'ytdlp-pipe', detail: `spawn yt-dlp lỗi: ${e?.message || e}` });
      try { stream.destroy(e instanceof Error ? e : new Error(String(e))); } catch {}
    });
    child.on('exit', (code) => {
      if (code && code !== 0) {
        diag.logMusicEvent({ type: 'stream-dead', url, source: 'ytdlp-pipe', detail: `yt-dlp thoát mã ${code}${tail ? `: ${tail.trim()}` : ''}` });
      }
    });
    return stream;
  } catch (e) {
    diag.logMusicEvent({ type: 'stream-dead', url, source: 'ytdlp-pipe', detail: e?.message || String(e) });
    return null;
  }
}

// Dựng 1 Track discord-player từ metadata yt-dlp (resolveDirectUrl) — url của
// track giữ NGUYÊN link YouTube gốc: lúc track bắt đầu phát, hook
// onBeforeCreateStream nhận diện link YouTube và cấp ống yt-dlp cho nó.
// Trả null nếu dựng không được (bên gọi rơi xuống phát link trực tiếp như cũ).
function makeYtdlpTrack(player, youtubeUrl, meta, requestedBy) {
  try {
    if (!player || !meta) return null;
    const { Track } = require('discord-player');
    return new Track(player, {
      title: meta.title || 'Bài hát YouTube',
      author: meta.author || '?',
      url: String(youtubeUrl),
      thumbnail: meta.thumbnail || '',
      duration: meta.duration || '0:00',
      views: 0,
      requestedBy: requestedBy || null,
      source: 'youtube',
    });
  } catch {
    return null;
  }
}

module.exports = { resolveDirectUrl, cookiesFilePath, createYtdlpStream, makeYtdlpTrack, buildYtdlpArgs, resolveYtdlpBinaryPath };
