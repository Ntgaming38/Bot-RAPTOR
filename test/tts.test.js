'use strict';
// TTS 1.0.75: đọc tin nhắn trong kênh thoại (kiểu Voxy) — client Edge TTS,
// biến tin nhắn thành câu đọc, hàng chờ, giọng, cài đặt mặc định, và số lệnh.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { formatMessage, shouldRead, applyDictionary, labelForUrl, stripMarkdown, BUILTIN_TEENCODE } = require('../src/tts/format');
const { TtsQueue } = require('../src/tts/queue');
const { VOICES, DEFAULT_VOICE, findVoice, isValidVoice, voiceLabel } = require('../src/tts/voices');
const { rateToSsml, dateToString } = require('../src/tts/engine');
const { generateSecMsGecV2 } = require('../src/tts/drm');
const { defaultGuild, dictionaryMap, defaultUser } = require('../src/tts/settings');
const { TtsPlayer } = require('../src/tts/player');
const { loadCommands } = require('../src/deploy-commands');
const myvoice = require('../src/commands/tts/myvoice');

function waitFor(fn, timeoutMs = 3000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      try {
        if (fn()) return resolve(true);
      } catch (e) { return reject(e); }
      if (Date.now() - start > timeoutMs) return reject(new Error('quá hạn chờ'));
      setTimeout(tick, 25);
    };
    tick();
  });
}

function msg(over = {}) {
  return {
    content: '',
    author: { username: 'Test' },
    attachments: [],
    stickers: [],
    ...over,
  };
}

// --- formatMessage ---

test('tts format: bỏ qua lệnh và lệnh nhạc, đọc tin thường', () => {
  assert.equal(formatMessage(msg({ content: '/play nhạc' })), null);
  assert.equal(formatMessage(msg({ content: '!help' })), null);
  assert.equal(formatMessage(msg({ content: 'm!play bài này' })), null);
  assert.equal(formatMessage(msg({ content: 'm!p bài này' })), null);
  assert.equal(formatMessage(msg({ content: 'm!s' })), null);
  assert.equal(formatMessage(msg({ content: 'Chào mọi người' })), 'Chào mọi người');
  assert.equal(shouldRead('hello'), true);
  assert.equal(shouldRead('/skip'), false);
  assert.equal(shouldRead('m!play x'), false);
});

test('tts format: đổi link thành lời, GIF thành ảnh động', () => {
  assert.equal(formatMessage(msg({ content: 'xem này https://www.youtube.com/watch?v=abc' })), 'xem này link YouTube');
  assert.equal(formatMessage(msg({ content: 'xem này https://tiktok.com/@a/video/1' })), 'xem này link TikTok');
  assert.equal(formatMessage(msg({ content: 'xem này https://example.com/a' })), 'xem này đường dẫn');
  assert.equal(labelForUrl('https://tenor.com/view/a.gif'), 'ảnh động');
  assert.equal(labelForUrl('https://open.spotify.com/track/1'), 'link Spotify');
  assert.equal(labelForUrl('https://soundcloud.com/a/b'), 'link SoundCloud');
  assert.equal(labelForUrl('https://www.instagram.com/p/1'), 'link Instagram');
  assert.equal(labelForUrl('https://www.facebook.com/x'), 'link Facebook');
});

test('tts format: tin chỉ có ảnh/video/GIF/nhãn dán thì báo ngắn', () => {
  assert.equal(formatMessage(msg({ attachments: [{ contentType: 'image/png', url: 'https://x/a.png' }] })), 'Test đã gửi một ảnh');
  assert.equal(formatMessage(msg({ attachments: [{ contentType: 'image/gif', url: 'https://x/a.gif' }] })), 'Test đã gửi một ảnh động');
  assert.equal(formatMessage(msg({ attachments: [{ contentType: 'video/mp4', url: 'https://x/a.mp4' }] })), 'Test đã gửi một video');
  assert.equal(formatMessage(msg({ stickers: [{ name: 'sticker' }] })), 'Test đã gửi một nhãn dán');
  assert.equal(formatMessage(msg({ content: 'đẹp quá', attachments: [{ contentType: 'image/png', url: 'https://x/a.png' }] })), 'đẹp quá (kèm một ảnh)');
});

test('tts format: ẩn danh (names:false) thì tin chỉ có ảnh/sticker không đọc tên', () => {
  const anon = { anonymous: true };
  assert.equal(formatMessage(msg({ attachments: [{ contentType: 'image/png', url: 'https://x/a.png' }] }), {}, anon), 'Ai đó đã gửi một ảnh');
  assert.equal(formatMessage(msg({ attachments: [{ contentType: 'image/gif', url: 'https://x/a.gif' }] }), {}, anon), 'Ai đó đã gửi một ảnh động');
  assert.equal(formatMessage(msg({ attachments: [{ contentType: 'video/mp4', url: 'https://x/a.mp4' }] }), {}, anon), 'Ai đó đã gửi một video');
  assert.equal(formatMessage(msg({ stickers: [{ name: 'sticker' }] }), {}, anon), 'Ai đó đã gửi một nhãn dán');
  // Tin có chữ thì formatMessage không tự thêm tên (tên do service.js thêm theo names).
  assert.equal(formatMessage(msg({ content: 'Chào mọi người' }), {}, anon), 'Chào mọi người');
});

test('tts format: bỏ markdown và custom emoji', () => {
  assert.equal(formatMessage(msg({ content: '**in đậm** và `code`' })), 'in đậm và code');
  assert.equal(formatMessage(msg({ content: 'hello <:pepe:123> bạn' })), 'hello bạn');
});

test('tts format: giới hạn 40 từ cho /tts và Đọc to', () => {
  const long = Array(41).fill('từ').join(' ');
  assert.equal(formatMessage(msg({ content: long }), {}, { maxWords: 40 }), null);
  const ok = Array(40).fill('từ').join(' ');
  assert.equal(formatMessage(msg({ content: ok }), {}, { maxWords: 40 }), ok);
  // Tin tự động (không giới hạn từ) vẫn đọc.
  assert.equal(formatMessage(msg({ content: long }), {}), long);
});

test('tts dictionary: khớp nguyên từ, không phân biệt hoa thường, say rỗng là bỏ từ', () => {
  const dict = { ko: 'không', dc: 'được', bot: '' };
  assert.equal(applyDictionary('ko dc đâu', dict), 'không được đâu');
  assert.equal(applyDictionary('KO DC đâu', dict), 'không được đâu');
  assert.equal(applyDictionary('không có bot ở đây', dict), 'không có ở đây');
  // Không thay trong từ dài hơn (koko không phải ko).
  assert.equal(applyDictionary('koko là gì', dict), 'koko là gì');
  assert.equal(applyDictionary('con bot này', dict), 'con này');
});

test('tts dictionary: teencode có sẵn trong cài đặt mặc định', () => {
  const g = defaultGuild('123');
  assert.equal(g.names, true);
  assert.equal(g.joins, true);
  assert.equal(g.screenshare, true);
  assert.equal(g.myvoiceAllowed, true);
  assert.equal(g.voice, DEFAULT_VOICE);
  const map = dictionaryMap(g);
  assert.equal(map.ko, 'không');
  assert.equal(map.dc, 'được');
  assert.equal(map.mn, 'mọi người');
  assert.equal(Object.keys(BUILTIN_TEENCODE).length > 0, true);
  const u = defaultUser('456');
  assert.equal(u.voice, null);
  assert.equal(u.privacyStop, false);
  assert.equal(u.feedbackCount, 0);
});

// --- Hàng chờ ---

test('tts queue: vào trước đọc trước, câu quá hạn thì bỏ, xóa hàng chờ', () => {
  const q = new TtsQueue();
  q.enqueue({ text: 'một' });
  q.enqueue({ text: 'hai' });
  assert.equal(q.size, 2);
  assert.equal(q.next().text, 'một');
  assert.equal(q.next().text, 'hai');
  assert.equal(q.next(), null);
  // Câu quá 60 giây thì bỏ khi tới lượt.
  const old = q.enqueue({ text: 'cũ' });
  old.enqueuedAt = Date.now() - 61_000;
  q.enqueue({ text: 'mới' });
  assert.equal(q.next().text, 'mới');
  q.enqueue({ text: 'a' });
  q.enqueue({ text: 'b' });
  assert.equal(q.clear(), 2);
  assert.equal(q.size, 0);
});

test('tts queue: hàng chờ dài thì đọc nhanh hơn, tối đa 2.0x', () => {
  const q = new TtsQueue();
  assert.equal(q.effectiveRate(1.0), 1.0);
  for (let i = 0; i < 5; i++) q.enqueue({ text: 'x' });
  const fast = q.effectiveRate(1.0);
  assert.ok(fast > 1.0 && fast <= 2.0);
  for (let i = 0; i < 30; i++) q.enqueue({ text: 'x' });
  assert.equal(q.effectiveRate(1.0), 2.0);
  assert.equal(q.effectiveRate(1.9), 2.0);
});

// --- Giọng ---

test('tts voices: danh sách giọng hợp lệ, giọng mặc định là Hoài My', () => {
  assert.equal(DEFAULT_VOICE, 'vi-VN-HoaiMyNeural');
  assert.ok(VOICES.length >= 6);
  assert.ok(isValidVoice('vi-VN-HoaiMyNeural'));
  assert.ok(isValidVoice('vi-VN-NamMinhNeural'));
  assert.ok(isValidVoice('en-US-AriaNeural'));
  assert.equal(isValidVoice('xx-YY-KhongCoNeural'), false);
  assert.equal(findVoice('vi-VN-NamMinhNeural').label, 'Nam Minh · Nam, điềm đạm');
  assert.equal(findVoice('xx'), null);
  assert.match(voiceLabel('vi-VN-HoaiMyNeural'), /Hoài My/);
});

// --- Engine / DRM (không gọi mạng) ---

test('tts engine: đổi tốc độ ra chuỗi SSML', () => {
  assert.equal(rateToSsml(1.0), '+0%');
  assert.equal(rateToSsml(1.5), '+50%');
  assert.equal(rateToSsml(0.5), '-50%');
  assert.equal(rateToSsml(1.3), '+30%');
  assert.equal(rateToSsml(2.0), '+100%');
});

test('tts engine: định dạng ngày kiểu JS cho header X-Timestamp', () => {
  const s = dateToString();
  assert.match(s, /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{2} \d{4} \d{2}:\d{2}:\d{2} GMT\+0000 \(Coordinated Universal Time\)$/);
});

test('tts drm: token v2 đúng định dạng và xác định theo thời gian', () => {
  const a = generateSecMsGecV2(1798871040);
  const b = generateSecMsGecV2(1798871040);
  assert.equal(a, b, 'cùng một mốc thời gian phải cho cùng một token');
  assert.match(a, /^[0-9A-F]{16}-[0-9A-F]{64}$/);
  const live = generateSecMsGecV2();
  assert.match(live, /^[0-9A-F]{16}-[0-9A-F]{64}$/);
});

// --- Lệnh đã nạp ---

test('tts player: câu mới vào trong lúc chờ 2 giây thì đánh thức vòng đọc (không kẹt)', async () => {
  const player = new TtsPlayer({}, { id: 'guild-test' });
  const spoken = [];
  // Giả lập phát (không gọi mạng): ghi lại câu đã "phát".
  player._speakItem = async (item) => { spoken.push(item.text); };
  try {
    player.enqueue({ text: 'câu một', voice: 'vi-VN-HoaiMyNeural', rate: 1 });
    await waitFor(() => spoken.includes('câu một'));
    // Vòng đọc đang chờ 2 giây (hàng chờ rỗng) thì có câu mới vào.
    player.enqueue({ text: 'câu hai', voice: 'vi-VN-HoaiMyNeural', rate: 1 });
    await waitFor(() => spoken.includes('câu hai'));
    assert.deepEqual(spoken, ['câu một', 'câu hai']);
    // Hết câu, chờ 2 giây rồi vòng đọc tự dừng.
    await waitFor(() => player.speaking === false, 4000);
  } finally {
    player.destroy();
  }
});

test('tts commands: đủ 7 lệnh slash + 1 menu, tổng đúng 100 (giới hạn Discord)', async () => {
  const cmds = await loadCommands();
  const byName = new Map(cmds.map((c) => [c.data.name, c]));
  for (const name of ['join', 'leave', 'tts', 'voices', 'myvoice', 'speed', 'tts-settings']) {
    assert.ok(byName.has(name), 'thiếu lệnh /' + name);
    assert.equal(byName.get(name).group, 'tts');
    assert.equal(byName.get(name).data.toJSON().type, 1, '/' + name + ' phải là lệnh chat');
  }
  assert.ok(byName.has('Đọc to'), 'thiếu menu Đọc to');
  assert.equal(byName.get('Đọc to').group, 'tts');
  assert.equal(byName.get('Đọc to').data.toJSON().type, 3, 'Đọc to phải là menu tin nhắn');
  // Tổng số lệnh: 97 sau khi bỏ /musicrank, /seek, /remind (giới hạn 100 của Discord, panel test bắt <= 100).
  assert.equal(cmds.length, 97);
  // Lệnh chat nào cũng có mô tả <= 100 ký tự (menu không có mô tả).
  for (const c of cmds) {
    const d = c.data.toJSON().description;
    if (d !== undefined) assert.ok(d.length <= 100, `/${c.data.name} mô tả dài ${d.length} ký tự`);
  }
});

test('tts commands: /tts-settings có đủ nhóm con', async () => {
  const cmds = await loadCommands();
  const settings = cmds.find((c) => c.data.name === 'tts-settings');
  const json = settings.data.toJSON();
  const names = (json.options || []).map((o) => o.name);
  for (const n of ['dictionary', 'config', 'set', 'channel', 'quota', 'usage', 'dashboard', 'feedback', 'privacy', 'clear']) {
    assert.ok(names.includes(n), 'thiếu subcommand ' + n);
  }
  const dict = json.options.find((o) => o.name === 'dictionary');
  assert.deepEqual(dict.options.map((o) => o.name).sort(), ['add', 'list', 'remove', 'role']);
  const privacy = json.options.find((o) => o.name === 'privacy');
  assert.deepEqual(privacy.options.map((o) => o.name).sort(), ['delete', 'resume', 'status', 'stop']);
  const set = json.options.find((o) => o.name === 'set');
  assert.deepEqual(set.options.map((o) => o.name).sort(), ['channel', 'roles']);
});

test('tts commands: /myvoice có tùy chọn user để quản lý đổi giọng người khác', async () => {
  const cmds = await loadCommands();
  const myvoice = cmds.find((c) => c.data.name === 'myvoice');
  const json = myvoice.data.toJSON();
  const userOpt = (json.options || []).find((o) => o.name === 'user');
  assert.ok(userOpt, '/myvoice thiếu tùy chọn user');
  assert.equal(userOpt.type, 6, 'tùy chọn user của /myvoice phải là kiểu User');
  assert.equal(userOpt.required, false, 'tùy chọn user của /myvoice phải không bắt buộc');
  // Vẫn đủ 7 lệnh slash + 1 menu, tổng 97 sau khi bỏ 3 lệnh (musicrank/seek/remind) — thêm tùy chọn không thêm lệnh.
  assert.equal(cmds.length, 97);
});

test('tts commands: /myvoice không kèm giọng thì hiện danh sách giọng có sẵn', async () => {
  const replies = [];
  const fake = {
    guildId: 'g-myvoice-list',
    user: { id: 'u-myvoice-list' },
    memberPermissions: { has: () => true },
    options: { getString: () => null, getUser: () => null },
    reply: async (data) => { replies.push(data); },
  };
  await myvoice.execute(fake, {});
  assert.equal(replies.length, 1);
  const desc = replies[0].embeds[0].toJSON().description;
  for (const label of ['Hoài My', 'Nam Minh', 'Aria', 'Guy', 'Jenny', 'Sonia']) {
    assert.ok(desc.includes(label), 'thiếu giọng ' + label);
  }
  assert.ok(desc.includes('▶️'), 'phải đánh dấu giọng đang dùng');
  assert.ok(desc.includes('/myvoice voice:'), 'phải hướng dẫn cách đổi giọng');
});
