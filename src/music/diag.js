// Nhật ký chẩn đoán nhạc BỀN (bản vá 1.0.8): Console của Botkeep không giữ
// log runtime (đã kiểm chứng nhiều lần — mở lại là mất), nên mọi lượt phát /
// lỗi phát được ghi xuống data/music-diag.json để đọc lại sau qua dashboard
// (card "🩺 Lỗi nhạc gần đây") hoặc mở file trực tiếp.
//
// Khuôn giống music/history.js: JSON ghi nguyên tử (utils/jsonStore),
// giữ tối đa CAP mục gần nhất. Mọi hàm ở đây KHÔNG BAO GIỜ ném lỗi — chẩn
// đoán không được phép làm hỏng đường phát nhạc.

const path = require('node:path');
const { writeJsonAtomic, readJson } = require('../utils/jsonStore');
const { redactText } = require('../utils/redact');

const CAP = 100;
const TYPES = new Set(['attempt', 'playerError', 'error', 'empty-leave', 'stream-dead', 'disconnect', 'fallback']);
const DEFAULT_FILE = path.join(__dirname, '..', '..', 'data', 'music-diag.json');
// MUSIC_DIAG_FILE: đổi đường file qua env (kiểm thử / môi trường lạ).
let filePath = process.env.MUSIC_DIAG_FILE || DEFAULT_FILE;

function cleanStr(v, max) {
  if (v == null) return null;
  const s = String(v).replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : null;
}

function cleanUrl(input) {
  const text = cleanStr(input, 500);
  if (!text || !/^https?:/i.test(text)) return text;
  try {
    const url = new URL(text);
    const id = url.searchParams.get('v');
    url.search = '';
    url.hash = '';
    url.username = '';
    url.password = '';
    if (id && /(^|\.)youtube\.com$/i.test(url.hostname)) url.searchParams.set('v', id);
    return url.href;
  } catch {
    return null;
  }
}

// Ghi 1 sự kiện. entry: { type, guildId, title, url, source, detail }.
// Thiếu type lạ -> ép về 'error' nếu có detail, không thì bỏ qua lặng lẽ.
function logMusicEvent(entry) {
  try {
    if (!entry || typeof entry !== 'object') return;
    const type = TYPES.has(entry.type) ? entry.type : null;
    if (!type) return;
    const item = {
      ts: Date.now(),
      type,
      guildId: entry.guildId != null ? String(entry.guildId) : null,
      title: cleanStr(entry.title, 200),
      url: cleanUrl(entry.url),
      source: cleanStr(entry.source, 60),
      detail: cleanStr(redactText(entry.detail).replace(/https?:\/\/\S+/gi, '[link]'), 300),
    };
    const cur = readJson(filePath, []);
    const list = Array.isArray(cur) ? cur : [];
    list.push(item);
    writeJsonAtomic(filePath, list.slice(-CAP));
  } catch {}
}

// n sự kiện gần nhất (cũ -> mới). File hỏng/thiếu -> [].
function recentMusicEvents(n = 20) {
  try {
    const cur = readJson(filePath, []);
    if (!Array.isArray(cur)) return [];
    const k = Number.isFinite(n) && n > 0 ? Math.floor(n) : 20;
    return cur.slice(-k);
  } catch {
    return [];
  }
}

// ── Hook cho test ───────────────────────────────────────────────────────────
function __setFileForTest(file) { filePath = file; }

module.exports = { logMusicEvent, recentMusicEvents, CAP, __setFileForTest };
