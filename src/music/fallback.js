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
const childProcess = require('node:child_process');
const ytdl = require('youtube-dl-exec');
const { buildYtdlpArgs, resolveYtdlpBinaryPath, YTDLP_EXTRACTOR_ARGS } = require('./ytdlpBin');
const diag = require('./diag');
const { redactText } = require('../utils/redact');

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

async function resolveDirectUrl(query, { metadataOnly = false } = {}) {
  const cookieFile = ensureCookieFile();
  const info = await ytdl(String(query).trim(), {
    dumpSingleJson: true,
    noWarnings: true,
    noPlaylist: true,
    extractorArgs: YTDLP_EXTRACTOR_ARGS,
    // Vẫn lấy tên bài để tìm bản thay thế nếu YouTube không trả audio.
    ...(metadataOnly ? { ignoreNoFormatsError: true } : {}),
    ...(cookieFile ? { cookies: cookieFile } : {}),
  }, { timeout: TIMEOUT_MS, killSignal: 'SIGKILL' });
  const url = pickAudioUrl(info);
  if (metadataOnly ? !info?.title : !url) throw new Error('No results');
  return {
    url,
    title: info.title || null,
    author: info.artist || info.uploader || null,
    duration: info.duration_string || (info.duration ? `${Math.floor(info.duration / 60)}:${String(Math.floor(info.duration % 60)).padStart(2, '0')}` : null),
    thumbnail: info.thumbnail || null,
  };
}

// Chờ dữ liệu ở chế độ paused. Đưa phần đọc thử về đầu để FFmpeg nhận đủ
// header của tệp. Chỉ lấy stdout của tiến trình chưa qua bước xác minh này
// sẽ khiến một luồng 0 byte bị hiểu nhầm là đã phát hết bài.
function createYtdlpStream(url, { retry = false, signal, guildId, title, onInterrupted } = {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const bin = resolveYtdlpBinaryPath();
    if (!bin) throw new Error('Thiếu chương trình yt-dlp');
    const child = childProcess.spawn(bin, buildYtdlpArgs(url, cookiesFilePath(), retry), {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const stream = child.stdout;
    let tail = '';
    let ready = false;
    let stopped = false;
    const timer = setTimeout(() => fail('Quá thời gian chờ dữ liệu âm thanh'), TIMEOUT_MS);
    const abort = () => ready ? stop() : fail('Đã dừng phát');

    function stop() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (stopped) return;
      stopped = true;
      stream.destroy();
      if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
    }

    function fail(reason) {
      if (stopped) return;
      stop();
      const message = redactText(reason).replace(/https?:\/\/\S+/gi, '[link]');
      if (!ready) return reject(new Error(message));
      onInterrupted?.();
      diag.logMusicEvent({ type: 'stream-dead', guildId, title, url, source: 'ytdlp-pipe', detail: message });
    }

    function onReadable() {
      const head = stream.read(16 * 1024);
      if (!head) return;
      if (/^\s*(?:<!doctype|<html|ERROR:)/i.test(head.toString('utf8', 0, 64))) {
        return fail('Nguồn trả về trang lỗi thay cho âm thanh');
      }
      stream.removeListener('readable', onReadable);
      stream.unshift(head);
      clearTimeout(timer);
      ready = true;
      resolve(stream);
    }

    signal?.addEventListener('abort', abort, { once: true });
    child.stderr.on('data', data => { tail = (tail + data).slice(-800); });
    child.once('error', error => fail(error.message));
    stream.once('error', error => fail(error.message));
    stream.on('readable', onReadable);
    stream.once('close', () => {
      if (stream.readableEnded) return;
      if (ready) stop();
      else fail('Ống âm thanh bị đóng trước khi phát');
    });
    child.once('close', (code, exitSignal) => {
      if (stopped) return;
      if (code !== 0 || !ready) {
        const error = tail.split(/\r?\n/).find(line => line.includes('ERROR:'));
        fail(error || tail.trim() || `yt-dlp không có âm thanh (mã ${code ?? exitSignal})`);
      } else {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
      }
    });
  });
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
