// Biến tin nhắn Discord thành câu đọc: lọc lệnh, đổi link/ảnh thành lời,
// áp từ điển phát âm. Các hàm thuần (không đụng Discord) để dễ kiểm thử.
const LINK_LABELS = [
  [/youtu\.?be/i, 'link YouTube'],
  [/tiktok\.com/i, 'link TikTok'],
  [/facebook\.com|fb\.watch/i, 'link Facebook'],
  [/spotify\.com/i, 'link Spotify'],
  [/soundcloud\.com/i, 'link SoundCloud'],
  [/instagram\.com/i, 'link Instagram'],
];

// Teencode tiếng Việt có sẵn (Voxy cũng có sẵn; sửa/xóa được như từ thường).
const BUILTIN_TEENCODE = {
  ko: 'không', k: 'không', dc: 'được', đc: 'được', mn: 'mọi người',
  mk: 'mình', bn: 'bạn', ae: 'anh em', j: 'gì', vs: 'với', nx: 'nhé',
  ok: 'ok', tks: 'cảm ơn', ths: 'cảm ơn', lol: 'haha', haha: 'haha',
  ad: 'admin', sv: 'server', ib: 'nhắn riêng', rep: 'trả lời',
};

const MUSIC_BOT_PREFIXES = ['m!play', 'm!p', 'm!s', 'm!skip', 'm!stop', 'm!queue'];

// Tin nhắn có nên đưa vào hàng chờ đọc không (chưa tính kênh/quyền).
function shouldRead(content) {
  if (!content || !content.trim()) return false;
  const t = content.trim();
  if (t.startsWith('/') || t.startsWith('!')) return false;
  const low = t.toLowerCase();
  if (MUSIC_BOT_PREFIXES.some((p) => low === p || low.startsWith(p + ' ') || low.startsWith(p + '\n'))) return false;
  return true;
}

function labelForUrl(url) {
  if (/\.gif(\?|$)/i.test(url) || /tenor\.com|giphy\.com/i.test(url)) return 'ảnh động';
  for (const [re, label] of LINK_LABELS) if (re.test(url)) return label;
  return 'đường dẫn';
}

// Tách câu thành các "từ" (chữ/số unicode) để thay từ điển theo nguyên từ.
function applyDictionary(text, dict) {
  if (!text || !dict || !Object.keys(dict).length) return text;
  const map = new Map();
  for (const [term, say] of Object.entries(dict)) {
    if (term) map.set(term.toLowerCase(), say ?? '');
  }
  if (!map.size) return text;
  // Giữ nguyên khoảng trắng/dấu câu, chỉ thay các token từ.
  return text.replace(/[\p{L}\p{N}]+/gu, (word) => {
    const hit = map.get(word.toLowerCase());
    return hit === undefined ? word : hit;
  }).replace(/ {2,}/g, ' ').trim();
}

function stripMarkdown(text) {
  return text
    .replace(/```[\s\S]*?```/g, ' đoạn code ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/<:[a-zA-Z0-9_]+:\d+>/g, '')
    .replace(/<(a)?:[a-zA-Z0-9_]+:\d+>/g, '')
    .replace(/<@!?(\d+)>/g, '')
    .replace(/<#(\d+)>/g, '')
    .replace(/<@&(\d+)>/g, '');
}

/**
 * Biến một tin nhắn Discord thành câu đọc (hoặc null nếu bỏ qua).
 * message: { content, author:{username}, attachments:[{contentType,url}], stickers:[{name}], embeds }
 * dict: từ điển server (term -> say; say rỗng = bỏ qua từ đó)
 * opts: { maxWords } (mặc định 40 cho /tts và Đọc to; tin tự động không giới hạn từ)
 */
function formatMessage(message, dict, opts = {}) {
  const content = (message.content || '').trim();
  const hasAttachments = (message.attachments?.length || 0) > 0;
  const stickers = message.stickers || [];
  // Ẩn danh (names:false): không đọc tên người gửi, kể cả khi tin chỉ có ảnh/sticker.
  const author = opts.anonymous ? 'Ai đó' : (message.author?.username || 'Ai đó');

  // Chỉ có ảnh/video/GIF/sticker, không có chữ -> báo ngắn.
  if (!content) {
    if (stickers.length) return `${author} đã gửi một nhãn dán`;
    const att = message.attachments?.[0];
    if (att) {
      const ct = (att.contentType || '').toLowerCase();
      if (ct.startsWith('image/gif') || /\.gif(\?|$)/i.test(att.url || '')) return `${author} đã gửi một ảnh động`;
      if (ct.startsWith('image/')) return `${author} đã gửi một ảnh`;
      if (ct.startsWith('video/')) return `${author} đã gửi một video`;
      return `${author} đã gửi một tệp đính kèm`;
    }
    return null;
  }
  if (!shouldRead(content)) return null;

  let text = stripMarkdown(content);
  // Đổi link thành lời ("link YouTube", "ảnh động", "đường dẫn").
  text = text.replace(/https?:\/\/\S+/gi, (url) => labelForUrl(url));
  // Nếu tin có ảnh kèm chữ thì báo thêm.
  if (hasAttachments) {
    const att = message.attachments[0];
    const ct = (att?.contentType || '').toLowerCase();
    const kind = ct.startsWith('image/gif') || /\.gif(\?|$)/i.test(att?.url || '') ? 'ảnh động'
      : ct.startsWith('image/') ? 'ảnh'
      : ct.startsWith('video/') ? 'video' : 'tệp đính kèm';
    text = `${text} (kèm một ${kind})`;
  }
  if (stickers.length) text = `${text} (kèm nhãn dán)`;
  text = applyDictionary(text, dict);
  text = text.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (opts.maxWords) {
    const words = text.split(' ');
    if (words.length > opts.maxWords) return null; // quá dài thì bỏ (Voxy: tối đa 40 từ/câu)
  }
  return text;
}

// Câu thông báo khi có người vào/rời/chia sẻ màn hình (dùng giọng của bot).
function joinText(name) { return `${name} đã vào phòng`; }
function leaveText(name) { return `${name} đã rời phòng`; }
function screenshareText(name) { return `${name} đang chia sẻ màn hình`; }

module.exports = {
  LINK_LABELS, BUILTIN_TEENCODE, MUSIC_BOT_PREFIXES,
  shouldRead, labelForUrl, applyDictionary, stripMarkdown, formatMessage,
  joinText, leaveText, screenshareText,
};
