// Cầu nối AI (ai-bridge): chế độ trả lời AI thứ hai bên cạnh Gemini.
// Khi aiChatCfg.provider == 'bridge', tin nhắn AI Chat được ghi vào hàng đợi
// này để Muse nick 2 (tài khoản Muse thứ 2 của chủ bot) trả lời qua API;
// quá hạn thì Gemini trả lời thay (fallback cứng — kênh không bao giờ chết
// im lặng). Token Discord KHÔNG rời bot: nick 2 chỉ dùng AI_BRIDGE_SECRET
// (env, chủ bot tự đặt) và bot tự đăng câu trả lời vào kênh.
//
// Lưu trữ kép như socialFeed: Mongo (AiBridgeItem) khi db.isMongo(),
// không thì file JSON data/ai-bridge.json.
// Trạng thái: pending → leased → answered | fallback | expired.
//   - leased quá LEASE_MS chưa trả lời → quay lại pending.
//   - chờ quá MAX_WAIT_MS (tính từ createdAt) → fallback Gemini; fallback
//     cũng không được (thiếu key/API lỗi) → expired (đóng, không trả lời).
// Typing: aiChat gọi sendTyping một lần lúc enqueue (phủ ~10s đầu); vòng lặp
// typing riêng (TYPING_MS) trong module này làm mới cho mọi kênh còn item
// mở, để "RAPTOR đang nhập" hiện liền mạch tới khi câu trả lời được đăng.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { writeJsonAtomic, readJson } = require('./jsonStore');

const FILE = path.join(__dirname, '..', '..', 'data', 'ai-bridge.json');
const LEASE_MS = 120_000;
const MAX_WAIT_MS = 240_000;
const SWEEP_MS = 15_000;
const TYPING_MS = 8_000;
const PRUNE_MS = 7 * 24 * 3600_000;
const OPEN_STATES = ['pending', 'leased'];

function useMongo() {
  try { return require('../db').isMongo(); } catch { return false; }
}
function secretConfigured() {
  return require('./aiChat').externalAllowed() && !!(process.env.AI_BRIDGE_SECRET || '').trim();
}

// ── Lưu trữ JSON (fallback) ────────────────────────────────────────────────
function loadItems() {
  try {
    if (!fs.existsSync(FILE)) return [];
    const data = readJson(FILE, []);
    return Array.isArray(data) ? data : [];
  } catch { return []; }
}
function saveItems(items) {
  writeJsonAtomic(FILE, items);
}

let seq = 0;
function genId() {
  seq += 1;
  return `b${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function publicItem(item) {
  if (!item) return null;
  return {
    id: item.itemId,
    guildId: item.guildId,
    channelId: item.channelId,
    messageId: item.messageId || null,
    authorId: item.authorId,
    authorName: item.authorName || null,
    content: item.content,
    context: item.context || null,
    createdAt: item.createdAt,
  };
}

// ── Hàng đợi ───────────────────────────────────────────────────────────────
async function enqueue(data) {
  const item = {
    itemId: genId(),
    guildId: String(data.guildId),
    channelId: String(data.channelId),
    messageId: data.messageId ? String(data.messageId) : null,
    authorId: String(data.authorId),
    authorName: data.authorName ? String(data.authorName).slice(0, 80) : null,
    content: String(data.content || '').slice(0, 1000),
    context: data.context ? String(data.context).slice(0, 6000) : null,
    state: 'pending',
    via: null,
    replyText: null,
    createdAt: Number(data.createdAt) || Date.now(),
    leasedAt: null,
    answeredAt: null,
    closedAt: null,
  };
  if (useMongo()) {
    const { AiBridgeItem } = require('../db');
    await AiBridgeItem.create(item);
  } else {
    const items = loadItems();
    items.push(item);
    saveItems(items);
  }
  return item;
}

async function countPending(guildId) {
  const filter = { state: 'pending' };
  if (guildId) filter.guildId = String(guildId);
  if (useMongo()) {
    const { AiBridgeItem } = require('../db');
    return AiBridgeItem.countDocuments(filter);
  }
  return loadItems().filter((i) => i.state === 'pending' && (!guildId || i.guildId === String(guildId))).length;
}

async function countFallback24h(guildId) {
  const since = Date.now() - 24 * 3600_000;
  if (useMongo()) {
    const { AiBridgeItem } = require('../db');
    return AiBridgeItem.countDocuments({ guildId: String(guildId), via: 'gemini-fallback', answeredAt: { $gte: since } });
  }
  return loadItems().filter((i) => i.guildId === String(guildId) && i.via === 'gemini-fallback' && (i.answeredAt || 0) >= since).length;
}

async function getItem(id) {
  if (!id) return null;
  if (useMongo()) {
    const { AiBridgeItem } = require('../db');
    return AiBridgeItem.findOne({ itemId: String(id) }).lean().catch(() => null);
  }
  return loadItems().find((i) => i.itemId === String(id)) || null;
}

// Lấy tối đa `limit` item pending cũ nhất, chuyển sang leased (không trả
// trùng: item đang leased không bao giờ xuất hiện ở đây).
async function leasePending(limit = 5, now = Date.now()) {
  const n = Math.max(1, Math.min(20, parseInt(limit, 10) || 5));
  if (useMongo()) {
    const { AiBridgeItem } = require('../db');
    const candidates = await AiBridgeItem.find({ state: 'pending' }).sort({ createdAt: 1 }).limit(n).lean().catch(() => []);
    const out = [];
    for (const c of candidates) {
      const updated = await AiBridgeItem.findOneAndUpdate(
        { itemId: c.itemId, state: 'pending' },
        { $set: { state: 'leased', leasedAt: now } },
        { new: true },
      ).lean().catch(() => null);
      if (updated) out.push(updated);
    }
    return out;
  }
  const items = loadItems();
  const picked = items
    .filter((i) => i.state === 'pending')
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(0, n);
  for (const p of picked) { p.state = 'leased'; p.leasedAt = now; }
  if (picked.length) saveItems(items);
  return picked.map((p) => ({ ...p }));
}

// Mongo uses a conditional write. The JSON backend performs its entire
// read/modify/write synchronously in the single bot process.
async function transition(id, fromStates, patch) {
  if (useMongo()) {
    const { AiBridgeItem } = require('../db');
    return AiBridgeItem.findOneAndUpdate(
      { itemId: String(id), state: { $in: fromStates } },
      { $set: patch }, { new: true },
    ).lean();
  }
  const items = loadItems();
  const item = items.find(i => i.itemId === String(id) && fromStates.includes(i.state));
  if (!item) return null;
  Object.assign(item, patch);
  saveItems(items);
  return item;
}

function closeItem(id, { state, via = null, replyText = null }, fromStates = OPEN_STATES) {
  const now = Date.now();
  return transition(id, fromStates, {
    state, via, replyText: replyText && String(replyText).slice(0, 2000),
    answeredAt: now, closedAt: new Date(now),
  });
}

// Một lượt quét: trả item leased hết hạn về pending; gom item quá hạn tổng
// (MAX_WAIT_MS) để tick() đem đi fallback. Item quá hạn KHÔNG đổi trạng thái
// ở đây — processFallbacks luôn đóng chúng (fallback | expired) ngay trong
// cùng lượt, nên crash giữa chừng thì lượt sau gom lại, không kẹt.
async function sweepExpired(now = Date.now()) {
  const deadline = now - MAX_WAIT_MS;
  let requeued = 0;
  let expired = [];
  if (useMongo()) {
    const { AiBridgeItem } = require('../db');
    // A crashed sender may already have posted. Expire its claim without replay.
    await AiBridgeItem.updateMany({ state: 'sending', leasedAt: { $lte: now - MAX_WAIT_MS } },
      { $set: { state: 'expired', closedAt: new Date(now) } });
    expired = await AiBridgeItem.find({ state: { $in: OPEN_STATES }, createdAt: { $lte: deadline } }).sort({ createdAt: 1 }).lean().catch(() => []);
    const stale = await AiBridgeItem.find({ state: 'leased', leasedAt: { $lte: now - LEASE_MS }, createdAt: { $gt: deadline } }).lean().catch(() => []);
    for (const s of stale) {
      const r = await AiBridgeItem.updateOne({ itemId: s.itemId, state: 'leased' }, { $set: { state: 'pending', leasedAt: null } }).catch(() => null);
      if (r?.modifiedCount) requeued += 1;
    }
    return { requeued, expired };
  }
  const items = loadItems();
  expired = items.filter((i) => OPEN_STATES.includes(i.state) && i.createdAt <= deadline)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((i) => ({ ...i }));
  let staleSending = false;
  for (const it of items) {
    if (it.state === 'sending' && it.leasedAt <= now - MAX_WAIT_MS) {
      Object.assign(it, { state: 'expired', closedAt: new Date(now) });
      staleSending = true;
    }
    if (it.state === 'leased' && (it.leasedAt || 0) <= now - LEASE_MS && it.createdAt > deadline) {
      it.state = 'pending';
      it.leasedAt = null;
      requeued += 1;
    }
  }
  // Dọn item đã đóng quá 7 ngày (Mongo có TTL index làm việc này).
  const kept = items.filter((i) => !i.closedAt || new Date(i.closedAt).getTime() > now - PRUNE_MS);
  if (staleSending || requeued || kept.length !== items.length) saveItems(kept);
  return { requeued, expired };
}

// ── Đăng câu trả lời vào Discord ───────────────────────────────────────────
// Dùng cho cả reply của nick 2 lẫn fallback Gemini: sanitize qua aiChat,
// ưu tiên reply vào đúng tin gốc, không fetch được tin gốc thì send thường.
// Đồng thời ghi lịch sử kênh của aiChat để các lượt sau liền mạch.
async function deliverAnswer(client, item, rawText) {
  const aiChat = require('./aiChat');
  const answer = aiChat.sanitize(rawText);
  if (!answer) return { ok: false, answer: '' };
  if (!client) return { ok: false, answer };
  const guild = client.guilds?.cache?.get(item.guildId)
    || (client.guilds?.fetch ? await client.guilds.fetch(item.guildId).catch(() => null) : null);
  if (!guild) return { ok: false, answer };
  const ch = guild.channels?.cache?.get(item.channelId)
    || (guild.channels?.fetch ? await guild.channels.fetch(item.channelId).catch(() => null) : null);
  if (!ch || (typeof ch.isTextBased === 'function' && !ch.isTextBased())) return { ok: false, answer };
  const cfg=await aiChat.current(item.guildId,item.channelId,'bridge');
  if(!cfg) return {ok:false,obsolete:true};
  const message=require('./messageStyle').content(answer,cfg.look);
  let posted = false;
  if (item.messageId && typeof ch.messages?.fetch === 'function') {
    const orig = await ch.messages.fetch(item.messageId).catch(() => null);
    if (orig && typeof orig.reply === 'function') {
      await orig.reply({ ...message, allowedMentions: { parse: [], repliedUser: true } });
      posted = true;
    }
  }
  if (!posted) await ch.send({ ...message, allowedMentions: { parse: [] } });
  try {
    if(cfg.memory)aiChat.pushHistory(
      aiChat.conversationKey(item.guildId,item.channelId,item.authorId),
      { role: 'user', content: `${item.authorName || 'Bạn'}: ${item.content}` },
      answer,
    );
  } catch {}
  return { ok: true, answer };
}

async function sendOnce(client, item, text, via) {
  const claimed = await transition(item.itemId, OPEN_STATES, { state: 'sending', leasedAt: Date.now() });
  if (!claimed) return 'closed';
  const delivered = await deliverAnswer(client, claimed, text);
  if (delivered.obsolete) {
    await closeItem(item.itemId,{state:'expired'},['sending']);
    return 'closed';
  }
  if (!delivered.ok) {
    // No Discord send was attempted. A later worker can safely retry.
    await transition(item.itemId, ['sending'], { state: 'pending', leasedAt: null });
    return 'failed';
  }
  const state = via === 'nick2' ? 'answered' : 'fallback';
  await closeItem(item.itemId, { state, via, replyText: delivered.answer }, ['sending']);
  return 'sent';
}

// ── Fallback Gemini cho item quá hạn ───────────────────────────────────────
async function processFallbacks(client, items) {
  const aiChat = require('./aiChat');
  for (const item of items) {
    try {
      const cfg=await aiChat.current(item.guildId,item.channelId,'bridge');
      if (!cfg || !aiChat.keyConfigured()) {
        await closeItem(item.itemId, { state: 'expired' });
        continue;
      }
      const key=aiChat.conversationKey(item.guildId,item.channelId,item.authorId);
      const userTurn = { role: 'user', content: `${item.authorName || 'Bạn'}: ${item.content}` };
      const turns = [...(cfg.memory?aiChat.getHistory(key):[]), userTurn].slice(-10);
      const ctx = item.context || '';
      const raw = await aiChat.callModel(cfg, turns, ctx);
      const result = await sendOnce(client, item, raw, 'gemini-fallback');
      if (result === 'failed') await closeItem(item.itemId, { state: 'expired' });
    } catch (e) {
      console.warn('[aiBridge]', `fallback lỗi cho item ${item.itemId}:`, e?.message || e);
      await closeItem(item.itemId, { state: 'expired' }).catch(() => {});
    }
  }
}

async function tick(client) {
  const { expired } = await sweepExpired();
  if (expired.length) await processFallbacks(client, expired);
}

// ── Vòng lặp typing ────────────────────────────────────────────────────────
// Discord chỉ giữ chỉ báo "đang nhập" ~10s sau mỗi sendTyping(). Trong lúc
// item còn mở (pending | leased) — tức nick 2 chưa trả lời xong — mỗi lượt
// refreshTypingOnce làm mới typing cho mọi kênh còn item mở. Item cuối của
// kênh đóng (answered | fallback | expired) thì kênh tự biến mất khỏi danh
// sách mở ở lượt kế tiếp: typing dừng tự nhiên, không cần timer riêng theo
// từng item/kênh nên không rò rỉ.
async function openChannelPairs() {
  if (useMongo()) {
    const { AiBridgeItem } = require('../db');
    const rows = await AiBridgeItem.find({ state: { $in: OPEN_STATES } }).select('guildId channelId').lean().catch(() => []);
    return rows.map((r) => ({ guildId: String(r.guildId), channelId: String(r.channelId) }));
  }
  return loadItems()
    .filter((i) => OPEN_STATES.includes(i.state))
    .map((i) => ({ guildId: String(i.guildId), channelId: String(i.channelId) }));
}

async function resolveChannel(client, guildId, channelId) {
  const fromClient = client.channels?.cache?.get(channelId)
    || (client.channels?.fetch ? await client.channels.fetch(channelId).catch(() => null) : null);
  if (fromClient) return fromClient;
  const guild = client.guilds?.cache?.get(guildId)
    || (client.guilds?.fetch ? await client.guilds.fetch(guildId).catch(() => null) : null);
  if (!guild) return null;
  return guild.channels?.cache?.get(channelId)
    || (guild.channels?.fetch ? await guild.channels.fetch(channelId).catch(() => null) : null);
}

async function refreshTypingOnce(client) {
  if (!client || !secretConfigured()) return;
  const pairs = await openChannelPairs().catch(() => []);
  const seen = new Set();
  for (const { guildId, channelId } of pairs) {
    if (seen.has(channelId)) continue;
    seen.add(channelId);
    try {
      if(!await require('./aiChat').current(guildId,channelId,'bridge')) continue;
      const ch = await resolveChannel(client, guildId, channelId);
      if (ch && typeof ch.sendTyping === 'function') await ch.sendTyping();
    } catch {}
  }
}

let started = false;
function startLoop(client) {
  if (started || !secretConfigured()) return;
  started = true;
  const { supervise } = require('./operations');
  supervise(client, 'AI', () => tick(client), SWEEP_MS);
  supervise(client, 'Typing', () => refreshTypingOnce(client), TYPING_MS);
  console.log('🌉 Đã bật cầu nối AI (nick 2) — quét hàng đợi mỗi 15s, quá 4 phút thì Gemini dự phòng');
}

// ── Endpoint HTTP ──────────────────────────────────────────────────────────
// Gắn vào cùng express app của dashboard (keepAlive) nên tới được qua
// https://botraptor.bot-keep.xyz/ai-bridge/... Thiếu AI_BRIDGE_SECRET thì
// TOÀN BỘ /ai-bridge/* trả 404 (tắt hẳn, không lộ sự tồn tại); sai secret → 401.
function registerRoutes(app, { getClient } = {}) {
  const guardSecret = (req, res, next) => {
    if (!secretConfigured()) return res.status(404).json({ error: 'not-found' });
    const got = Buffer.from(String(req.get('x-bridge-secret') || ''));
    const want = Buffer.from(String(process.env.AI_BRIDGE_SECRET));
    if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) {
      return res.status(401).json({ error: 'unauthorized' });
    }
    next();
  };

  app.get('/ai-bridge/ping', async (req, res) => {
    if (!secretConfigured()) return res.status(404).json({ error: 'not-found' });
    try { res.json({ pending: await countPending() }); } catch { res.json({ pending: 0 }); }
  });

  app.get('/ai-bridge/pending', guardSecret, async (req, res) => {
    try {
      const items = await leasePending(5);
      const allowed=[];
      for(const item of items){
        if(await require('./aiChat').current(item.guildId,item.channelId,'bridge')) allowed.push(publicItem(item));
        else await closeItem(item.itemId,{state:'expired'});
      }
      res.json({items:allowed});
    } catch (e) {
      console.warn('[aiBridge] pending lỗi:', e?.message || e);
      res.status(500).json({ error: 'queue' });
    }
  });

  app.post('/ai-bridge/reply', guardSecret, async (req, res) => {
    const id = String(req.body?.id || '');
    const text = String(req.body?.text || '').trim();
    if (!id || !text) return res.status(400).json({ error: 'bad-request' });
    const item = await getItem(id).catch(() => null);
    if (!item) return res.status(404).json({ error: 'not-found' });
    if (!OPEN_STATES.includes(item.state)) return res.status(409).json({ error: 'closed', state: item.state });
    const client = typeof getClient === 'function' ? getClient() : null;
    const result = await sendOnce(client, item, text, 'nick2').catch(() => 'failed');
    if (result === 'closed') return res.status(409).json({ error: 'closed' });
    if (result === 'failed') return res.status(502).json({ error: 'deliver-failed' });
    res.json({ ok: true });
  });

  if(secretConfigured())console.log('🌉 Đã gắn endpoint cầu nối AI: /ai-bridge/*');
}

module.exports = {
  enqueue, countPending, countFallback24h, getItem, leasePending, closeItem,
  sweepExpired, processFallbacks, deliverAnswer, tick, startLoop,
  refreshTypingOnce, openChannelPairs,
  registerRoutes, secretConfigured, publicItem,
  LEASE_MS, MAX_WAIT_MS, SWEEP_MS, TYPING_MS,
};
