const fs = require('node:fs');
const path = require('node:path');
const { writeJsonAtomic, readJson } = require('./jsonStore');

const FILE = path.join(__dirname, '..', '..', 'data', 'guild-settings.json');

// Cache nhẹ 30s để không spam Mongo mỗi tin nhắn
const cache = new Map();
const TTL = 30_000;

// Đọc cache đồng bộ (dùng cho hàm sync như format giờ). Trả null nếu chưa có.
function getCached(guildId) {
  const hit = cache.get(guildId);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  return null;
}

function loadAll() {
  try {
    if (!fs.existsSync(FILE)) return {};
    return readJson(FILE, {});
  } catch { return {}; }
}
function saveAll(db) {
  writeJsonAtomic(FILE, db);
}
function useMongo() {
  try {
    return require('../db').isMongo();
  } catch { return false; }
}

function baseFromEnv() {
  const config = require('../config');
  return {
    xpMin: config.xpMin,
    xpMax: config.xpMax,
    xpCooldownSec: config.xpCooldownSec,
    levelUpMessage: config.levelUpMessage,
    bannedWords: [...config.bannedWords],
    logChannelId: config.logChannelId,
    ticketCategoryId: config.ticketCategoryId,
    ticketStaffRoleId: config.ticketStaffRoleId,
    ticketPanelImageUrl: config.ticketPanelImageUrl,
    ticketTypes: null,
    panelTitle: null,
    panelDescription: null,
    showClaim: true,
    showTranscript: true,
    showRating: true,
    closeDelaySec: 5,
    archiveCategoryId: null,
    closeMode: 'delete',
    autoCloseHours: 0,
    defaultPriority: 'medium',
    musicDefaultVolume: null,
    musicAutoplay: false,
    musicTheme: 'galaxy',
    musicMemberLimit: 5,
    musicPreventDuplicates: true,
    musicStay: false,
    musicVote: false,
    giveawayChannelId: null,
    language: 'vi',
    timezone: 'Asia/Ho_Chi_Minh',
    prefix: '!',
    levelEnabled: false,
    levelUpChannelId: null,
    voiceXpEnabled: true,
    voiceXpPerMin: 10,
    levelRoles: [],
    automod: null,
    warnEscalation: null,
    customCmdCfg: null,
    antiraid: null,
    starboard: null,
    disabledCommands: null,
    giveawayWinners: 1,
    giveawayDuration: '10m',
  };
}

// Cấu hình đã merge (.env làm mặc định, setting trong dashboard đè lên)
async function getGuildSettings(guildId, { strict = false } = {}) {
  const hit = cache.get(guildId);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const base = baseFromEnv();
  let over = {};
  if (useMongo()) {
    const { GuildSettings } = require('../db');
    // Không ghi cấu hình mặc định đè cache lúc Atlas chập chờn. Giữ các
    // quy tắc tắt lệnh và bảo trì gần nhất tới khi đọc được bản mới.
    let doc;
    try { doc = await GuildSettings.findOne({ guildId }).lean(); }
    catch (err) {
      if (hit) return hit.data;
      if (strict) throw err;
      return base;
    }
    if (doc) over = doc;
  } else {
    over = loadAll()[guildId] || {};
  }
  const merged = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (v !== undefined && v !== null && v !== '' && k !== '_id' && k !== '__v' && k !== 'guildId') merged[k] = v;
  }
  // Giữ cài đặt tắt lệnh trên các server đã dùng tên cũ, cả JSON và Mongo.
  if (Array.isArray(merged.disabledCommands) && merged.disabledCommands.includes('casino')) {
    merged.disabledCommands = [...new Set(merged.disabledCommands.map(name => name === 'casino' ? 'taixiu' : name))];
  }
  cache.set(guildId, { at: Date.now(), data: merged });
  return merged;
}

async function saveGuildSettings(guildId, patch) {
  const clean = {};
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined) clean[k] = v;
  }
  if (useMongo()) {
    const { GuildSettings } = require('../db');
    await GuildSettings.updateOne({ guildId }, { $set: clean }, { upsert: true });
  } else {
    const all = loadAll();
    all[guildId] = { ...(all[guildId] || {}), ...clean };
    saveAll(all);
  }
  cache.delete(guildId);
  return getGuildSettings(guildId);
}

function lastKnown(guildId) { return cache.get(guildId)?.data; }
module.exports = { getGuildSettings, saveGuildSettings, getCached, lastKnown };
