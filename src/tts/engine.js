// Client Edge TTS (Microsoft Edge Read Aloud) dùng WebSocket có sẵn của Node,
// không thêm dependency. Đã kiểm chứng: tổng hợp được MP3 24kHz/48kbps thật
// (giọng Hoài My, Nam Minh) và ffprobe đọc đúng định dạng.
// Lưu ý: client này cần internet trực tiếp tới speech.platform.bing.com
// (máy chủ VPS có; nếu chạy sau proxy thì WebSocket có sẵn của Node không
// đi qua proxy được — khi đó cần dùng `ws` + https-proxy-agent).
const crypto = require('node:crypto');
const { generateSecMsGecV2, TRUSTED_CLIENT_TOKEN } = require('./drm');

const SEC_MS_GEC_VERSION = '2-143.0.3650.75';
const WSS_BASE = 'wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dateToString() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  // getUTCDay: 0=Chủ nhật; _DAYS: 0=Mon -> dịch (day+6)%7.
  return `${DAYS[(now.getUTCDay() + 6) % 7]} ${MONTHS[now.getUTCMonth()]} ${pad(now.getUTCDate())} ${now.getUTCFullYear()} ${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}:${pad(now.getUTCSeconds())} GMT+0000 (Coordinated Universal Time)`;
}

function escapeXml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

// rate: hệ số tốc độ 0.5–2.0 -> chuỗi SSML "+30%", "-10%"...
function rateToSsml(rate) {
  const pct = Math.round((rate - 1) * 100);
  return (pct >= 0 ? '+' : '') + pct + '%';
}

/**
 * Tổng hợp một câu thành MP3 (Buffer).
 * @param {string} text - câu cần đọc (đã qua từ điển/format, tối đa ~1000 ký tự)
 * @param {object} opts - { voice, rate=1.0, pitch='+0Hz', volume='+0%' }
 * @returns {Promise<Buffer>} MP3 24kHz mono 48kbps
 */
function synthesize(text, opts = {}) {
  const voice = opts.voice || 'vi-VN-HoaiMyNeural';
  const rate = opts.rate || 1.0;
  const pitch = opts.pitch || '+0Hz';
  const volume = opts.volume || '+0%';
  return new Promise((resolve, reject) => {
    const requestId = crypto.randomUUID().replace(/-/g, '');
    const connId = crypto.randomUUID().replace(/-/g, '');
    const url = `${WSS_BASE}?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&ConnectionId=${connId}&Sec-MS-GEC=${generateSecMsGecV2()}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`;
    let ws;
    try {
      ws = new WebSocket(url, {
        headers: {
          'User-Agent': USER_AGENT,
          'Pragma': 'no-cache',
          'Cache-Control': 'no-cache',
          'Origin': 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
          'Cookie': `muid=${crypto.randomBytes(16).toString('hex').toUpperCase()};`,
        },
      });
    } catch (e) {
      return reject(new Error('Không tạo được WebSocket Edge TTS: ' + e.message));
    }
    ws.binaryType = 'arraybuffer';
    const chunks = [];
    let settled = false;
    const done = (err, buf) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws.close(); } catch {}
      if (err) reject(err);
      else resolve(buf);
    };
    const timer = setTimeout(() => done(new Error('Edge TTS quá hạn 25 giây')), 25000);
    ws.onopen = () => {
      const configMsg =
        `X-Timestamp:${dateToString()}\r\n` +
        'Content-Type:application/json; charset=utf-8\r\n' +
        'Path:speech.config\r\n\r\n' +
        '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n';
      const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><voice name='${voice}'><prosody pitch='${pitch}' rate='${rateToSsml(rate)}' volume='${volume}'>${escapeXml(text)}</prosody></voice></speak>`;
      const ssmlMsg =
        `X-RequestId:${requestId}\r\n` +
        'Content-Type:application/ssml+xml\r\n' +
        `X-Timestamp:${dateToString()}Z\r\n` +
        'Path:ssml\r\n\r\n' +
        ssml;
      ws.send(configMsg);
      ws.send(ssmlMsg);
    };
    ws.onmessage = (ev) => {
      const data = ev.data;
      if (typeof data === 'string') {
        if (data.includes('Path:turn.end')) done(null, Buffer.concat(chunks));
        return;
      }
      // Tin nhị phân: 2 byte đầu là độ dài header (big-endian), rồi header, rồi audio.
      const buf = Buffer.from(data);
      if (buf.length < 2) return;
      const headerLen = buf.readUInt16BE(0);
      if (headerLen + 2 > buf.length) return;
      const header = buf.subarray(2, 2 + headerLen).toString('utf8');
      if (header.includes('Path:audio')) chunks.push(buf.subarray(2 + headerLen));
    };
    ws.onerror = () => done(new Error('Lỗi kết nối Edge TTS'));
    ws.onclose = () => { if (chunks.length === 0) done(new Error('Edge TTS ngắt kết nối trước khi có audio')); };
  });
}

module.exports = { synthesize, rateToSsml, dateToString };
