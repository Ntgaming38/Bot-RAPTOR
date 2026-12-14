// Lịch sử nghe nhạc theo server: mỗi bài khi bắt đầu phát (PlayerStart ở
// index.js) được ghi vào đây — giữ 25 bài gần nhất, lưu bền qua restart
// (Mongo hoặc JSON, cùng khuôn với utils/musicPersist).
// Lệnh /history đọc từ kho này; nút `historyplay:<idx>` được
// events/interactionCreate.js chuyển về handlePlayButton ở đây.

const { MessageFlags } = require('discord.js');
const fs = require('node:fs');
const path = require('node:path');
const { writeJsonAtomic, readJson } = require('../utils/jsonStore');
const { errorEmbed } = require('../utils/embeds');
const { playerOf, friendlyPlayError, trackTitle } = require('./helpers');
const { playUrl, truncate } = require('./suggest');

const CAP = 25;
const DEFAULT_FILE = path.join(__dirname, '..', '..', 'data', 'music-history.json');
let filePath = DEFAULT_FILE; // test đổi được qua __setFileForTest

const cache = new Map(); // guildId -> mảng mục lịch sử (mới nhất trước)

// ── Hàm thuần (có test: raptor-harness/test-music-autoplay.js) ──────────────

// Chuẩn hoá 1 track của discord-player thành mục lịch sử; thiếu URL -> null.
function makeEntry(track, now = Date.now()) {
  if (!track?.url) return null;
  return {
    title: trackTitle(track),
    author: track.author || '?',
    url: track.url,
    duration: track.duration || '?',
    requestedById: track.requestedBy?.id || null,
    playedAt: now,
  };
}

// Thêm mục lên đầu danh sách, chặn tối đa `cap` mục (bản sao mới, không sửa bản cũ)
function addToList(list, entry, cap = CAP) {
  const base = Array.isArray(list) ? list : [];
  if (!entry) return base.slice(0, cap);
  return [entry, ...base].slice(0, cap);
}

// Lấy mục theo chỉ số, kiểm tra biên chặt (chỉ số âm/quá cỡ/không nguyên -> null)
function entryAt(list, idx) {
  if (!Array.isArray(list) || !Number.isInteger(idx) || idx < 0 || idx >= list.length) return null;
  return list[idx];
}

// Tập URL của n mục gần nhất — autoplay dùng để tránh phát lại bài vừa nghe
function recentUrls(list, n = 10) {
  return new Set((Array.isArray(list) ? list : []).slice(0, n).map((e) => e?.url).filter(Boolean));
}

// Mô tả nút phát lại cho /history: tối đa n bài gần nhất, customId giữ nguyên
// chỉ số của mục trong danh sách đầy đủ để lúc bấm tra lại đúng vị trí.
function buttonSpecs(entries, n = 5) {
  return (Array.isArray(entries) ? entries : []).slice(0, n)
    .map((e, i) => (e?.url ? { customId: `historyplay:${i}`, label: truncate(e.title || 'Bài hát', 80) } : null))
    .filter(Boolean);
}

// ── Lưu trữ (Mongo hoặc JSON) ───────────────────────────────────────────────

function useMongo() {
  try { return require('../db').isMongo(); } catch { return false; }
}
function loadAllJson() {
  try {
    if (!fs.existsSync(filePath)) return {};
    return readJson(filePath, {});
  } catch { return {}; }
}

async function loadGuild(guildId) {
  const gid = String(guildId);
  if (cache.has(gid)) return cache.get(gid);
  let entries = [];
  try {
    if (useMongo()) {
      const { MusicHistory } = require('../db');
      const doc = await MusicHistory.findOne({ guildId: gid }).lean().catch(() => null);
      if (Array.isArray(doc?.entries)) entries = doc.entries;
    } else {
      const row = loadAllJson()[gid];
      if (Array.isArray(row?.entries)) entries = row.entries;
    }
  } catch {}
  entries = entries.slice(0, CAP);
  cache.set(gid, entries);
  return entries;
}

async function persist(guildId, entries) {
  const gid = String(guildId);
  try {
    if (useMongo()) {
      const { MusicHistory } = require('../db');
      await MusicHistory.updateOne({ guildId: gid }, { $set: { guildId: gid, entries } }, { upsert: true });
    } else {
      const db = loadAllJson();
      db[gid] = { guildId: gid, entries };
      writeJsonAtomic(filePath, db);
    }
  } catch (e) { console.warn('[music-history] lưu lỗi:', e?.message); }
}

// Ghi 1 bài vừa bắt đầu phát; trả mục đã ghi (hoặc null nếu track không hợp lệ)
async function record(guildId, track) {
  try {
    if (!guildId) return null;
    const entry = makeEntry(track);
    if (!entry) return null;
    const next = addToList(await loadGuild(guildId), entry);
    cache.set(String(guildId), next);
    await persist(guildId, next);
    return entry;
  } catch { return null; }
}

// Danh sách lịch sử của server (mới nhất trước) — bản sao để bên ngoài không sửa kho
async function list(guildId) {
  try { return (await loadGuild(guildId)).slice(); } catch { return []; }
}

// Xử lý nút phát lại trong /history (interactionCreate chuyển về).
// Chỉ số trên nút tra lại vào danh sách HIỆN TẠI lúc bấm — lịch sử đã thay đổi
// quá vị trí đó thì báo hết hạn thay vì phát nhầm bài.
async function handlePlayButton(interaction, client) {
  const idx = parseInt(String(interaction.customId || '').split(':')[1], 10);
  const entry = entryAt(await list(interaction.guildId), idx);
  if (!entry?.url) {
    return interaction.reply({ content: 'Bài này không còn trong lịch sử nữa.', ephemeral: true }).catch(() => {});
  }
  const vc = interaction.member?.voice?.channel;
  if (!vc) {
    return interaction.reply({ content: 'Vào kênh voice rồi bấm phát lại nhé.', ephemeral: true }).catch(() => {});
  }
  const player = playerOf(client);
  if (!player) {
    return interaction.reply({ embeds: [errorEmbed('Player nhạc chưa khởi tạo.')], ephemeral: true }).catch(() => {});
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    await playUrl(player, {
      voiceChannel: vc,
      url: entry.url,
      knownTrack: entry,
      requestedBy: interaction.user,
      textChannel: interaction.channel,
      guildId: interaction.guildId,
    });
    await interaction.editReply({ content: `🎶 Đã thêm **${truncate(entry.title, 100)}** vào hàng chờ` }).catch(() => {});
  } catch (e) {
    console.error('[historyplay]', e?.message);
    await interaction.editReply({ embeds: [errorEmbed(friendlyPlayError(e))] }).catch(() => {});
  }
}

// ── Hook cho test ───────────────────────────────────────────────────────────
function __setFileForTest(file) { filePath = file; cache.clear(); }
function __clearCacheForTest() { cache.clear(); }

module.exports = {
  record,
  list,
  handlePlayButton,
  CAP,
  // Hàm thuần — cho test
  makeEntry,
  addToList,
  entryAt,
  recentUrls,
  buttonSpecs,
  __setFileForTest,
  __clearCacheForTest,
};
