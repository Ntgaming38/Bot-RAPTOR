// Cài đặt TTS: MongoDB khi có, cache bộ nhớ + mặc định khi chưa có.
// Theo kiểu utils/guildSettings: cache nhẹ để không spam Mongo mỗi tin nhắn.
const { BUILTIN_TEENCODE } = require('./format');
const { DEFAULT_VOICE } = require('./voices');

const cache = new Map(); // guildId -> { data, at }
const userCache = new Map(); // userId -> { data, at }
const TTL = 30_000;

function useMongo() {
  try { return require('../db').isMongo(); } catch { return false; }
}

function defaultGuild(guildId) {
  return {
    guildId,
    channelId: null,
    voice: DEFAULT_VOICE,
    names: true,
    joins: true,
    screenshare: true,
    myvoiceAllowed: true,
    allowedRoleId: null,
    dictRoleId: null,
    // Từ điển: teencode có sẵn + từ server thêm (say rỗng = bỏ qua từ).
    dictionary: Object.entries(BUILTIN_TEENCODE).map(([term, say]) => ({ term, say, builtin: true })),
  };
}

function toPlain(doc) {
  if (!doc) return null;
  const o = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete o._id; delete o.__v;
  return o;
}

async function getGuildSettings(guildId) {
  const hit = cache.get(guildId);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  let data = defaultGuild(guildId);
  if (useMongo()) {
    try {
      const { TtsGuild } = require('../db');
      const doc = await TtsGuild.findOne({ guildId }).lean();
      if (doc) data = { ...data, ...toPlain(doc) };
    } catch (e) { console.warn('[tts] đọc cài đặt server lỗi:', e?.message); }
  }
  // Từ điển trong DB không có cờ builtin -> gắn lại cờ cho teencode có sẵn.
  const builtinSet = new Set(Object.keys(BUILTIN_TEENCODE));
  data.dictionary = (data.dictionary || []).map((e) => ({ ...e, builtin: builtinSet.has((e.term || '').toLowerCase()) }));
  cache.set(guildId, { data, at: Date.now() });
  return data;
}

async function saveGuildSettings(guildId, patch) {
  const cur = await getGuildSettings(guildId);
  const data = { ...cur, ...patch, guildId };
  cache.set(guildId, { data, at: Date.now() });
  if (useMongo()) {
    try {
      const { TtsGuild } = require('../db');
      const { dictionary, ...rest } = data;
      const doc = { ...rest, dictionary: (dictionary || []).map(({ term, say }) => ({ term, say })) };
      await TtsGuild.updateOne({ guildId }, { $set: doc }, { upsert: true });
    } catch (e) { console.warn('[tts] lưu cài đặt server lỗi:', e?.message); }
  }
  return data;
}

// Từ điển dạng map term(lower) -> say, gồm teencode có sẵn + từ server.
function dictionaryMap(settings) {
  const map = {};
  for (const e of settings.dictionary || []) {
    if (e.term) map[e.term.toLowerCase()] = e.say ?? '';
  }
  return map;
}

function defaultUser(userId) {
  return { userId, voice: null, privacyStop: false, feedbackDay: null, feedbackCount: 0 };
}

async function getUserSettings(userId) {
  const hit = userCache.get(userId);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  let data = defaultUser(userId);
  if (useMongo()) {
    try {
      const { TtsUser } = require('../db');
      const doc = await TtsUser.findOne({ userId }).lean();
      if (doc) data = { ...data, ...toPlain(doc) };
    } catch (e) { console.warn('[tts] đọc cài đặt người dùng lỗi:', e?.message); }
  }
  userCache.set(userId, { data, at: Date.now() });
  return data;
}

async function saveUserSettings(userId, patch) {
  const cur = await getUserSettings(userId);
  const data = { ...cur, ...patch, userId };
  userCache.set(userId, { data, at: Date.now() });
  if (useMongo()) {
    try {
      const { TtsUser } = require('../db');
      await TtsUser.updateOne({ userId }, { $set: data }, { upsert: true });
    } catch (e) { console.warn('[tts] lưu cài đặt người dùng lỗi:', e?.message); }
  }
  return data;
}

// Ghi thống kê ký tự đã đọc (dùng cho /usage, /dashboard). Lỗi thì bỏ qua.
async function recordUsage(guildId, userId, voice, chars) {
  if (!chars || !useMongo()) return;
  try {
    const { TtsUsage } = require('../db');
    const date = new Date().toISOString().slice(0, 10);
    await TtsUsage.updateOne(
      { guildId, userId, voice, date },
      { $inc: { chars } },
      { upsert: true },
    );
  } catch {}
}

function dayStr(d = new Date()) { return d.toISOString().slice(0, 10); }
function monthPrefix(d = new Date()) { return d.toISOString().slice(0, 7); }

module.exports = {
  getGuildSettings, saveGuildSettings, dictionaryMap,
  getUserSettings, saveUserSettings, recordUsage,
  defaultGuild, defaultUser, dayStr, monthPrefix,
};
