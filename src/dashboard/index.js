const path = require('node:path');
const fs = require('node:fs');
const { Routes } = require('discord.js');
const session = require('express-session');
const config = require('../config');
const views = require('./views');
const {preview: assetPreview} = require('./thumbnails');
const renameGrants = require('../utils/renameGrants');
const messageStyle = require('../utils/messageStyle');
const musicDiag = require('../music/diag');
const {levelChannel} = require('../utils/levelNotifications');

const API = 'https://discord.com/api/v10';
const MANAGE_GUILD = 0x20n;

let client = null;
function setClient(c) { client = c; }

function redirectUri(req) {
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0];
  return `${proto}://${req.get('host')}/dashboard/callback`;
}

async function tokenExchange(code, req) {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri(req),
  });
  const r = await fetch(`${API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!r.ok) throw new Error('OAuth token failed: ' + r.status);
  return r.json();
}

async function apiGet(token, path) {
  const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (r.status === 401) throw new Error('unauthorized');
  if (!r.ok) throw new Error('Discord API ' + r.status);
  return r.json();
}

function canManage(g) {
  try {
    return (BigInt(g.permissions) & MANAGE_GUILD) === MANAGE_GUILD;
  } catch { return false; }
}

// Tên/ảnh của bot là TOÀN CỤC (đổi 1 lần, áp dụng mọi server) nên quyền đổi
// thuộc về CHỦ BOT (chủ sở hữu ứng dụng Discord) — quyết định 2026-11-18:
// chủ bot nắm quyền cấp phép; admin các server chỉ đổi được BIỆT DANH
// của bot khi chính tài khoản của họ được chủ bot cấp quyền theo ID
// Discord (xem utils/renameGrants — quyền theo người, không theo server).
// BOT_OWNER_ID trong env (nếu có) thắng; không thì lấy chủ ứng dụng qua API.
// Chưa xác định được chủ bot (API lỗi) -> tạm dùng luật cũ (admin server
// chính GUILD_ID) để chủ bot không bao giờ bị khóa ngoài dashboard.
let cachedOwnerIds = null;
let ownerLogged = false;

// Gom moi ID "co tham quyen chu bot" tu cac nguon: env BOT_OWNER_ID, chu
// ung dung Discord (User thi lay id, Team thi lay ownerId), chu server
// chinh (guild.ownerId). Nguoi dung khop BAT KY id nao trong danh sach
// nay deu la chu bot — vi chu bot co the tao ung dung bang 1 tai khoan
// Discord nhung dang nhap dashboard bang tai khoan khac (vu 2026-11-18:
// chi dua vao chu ung dung thi dashboard khong nhan chu bot).
function collectOwnerIds({ envId, appOwner, guildOwnerId } = {}) {
  const out = [];
  const push = (v) => { if (v && !out.includes(String(v))) out.push(String(v)); };
  push(envId);
  push(appOwner?.ownerId || appOwner?.id || null);
  push(guildOwnerId);
  return out;
}

async function botOwnerId() {
  const ids = await botOwnerIds();
  return ids[0] || null;
}

async function botOwnerIds() {
  const envId = String(process.env.BOT_OWNER_ID || '').trim();
  if (envId) return [envId];
  if (cachedOwnerIds) return cachedOwnerIds;
  let appOwner = null;
  try {
    if (client?.application) {
      if (!client.application.owner) await client.application.fetch().catch(() => null);
      appOwner = client.application.owner || null;
    }
  } catch {}
  let guildOwnerId = null;
  try {
    if (config.guildId && client?.guilds) {
      const g = client.guilds.cache.get(config.guildId)
        || (await client.guilds.fetch(config.guildId).catch(() => null));
      guildOwnerId = g?.ownerId || null;
    }
  } catch {}
  const ids = collectOwnerIds({ appOwner, guildOwnerId });
  if (ids.length) {
    cachedOwnerIds = ids;
    if (!ownerLogged) {
      ownerLogged = true;
      console.log(`[dashboard] Chu bot (ID hop le): ${ids.join(', ')}.`);
    }
  }
  return ids;
}

async function isBotOwner(u) {
  if (!u?.id) return false;
  const ids = await botOwnerIds();
  return ids.includes(String(u.id));
}

// Danh sách toàn bot không dùng quyền của chủ một server hay quyền sửa hồ sơ.
async function canListBotGuilds(user) {
  const configured = String(process.env.BOT_OWNER_ID || '').trim();
  if (configured) return user.id === configured;
  const app = client?.application;
  if (!app?.owner && app?.fetch) await app.fetch().catch(()=>null);
  const owner = app?.owner;
  return !!user.id && user.id === (owner?.ownerId || owner?.id);
}

function canEditBotProfile(u, ownerId) {
  if (!u) return false;
  const ids = Array.isArray(ownerId) ? ownerId.map(String) : (ownerId ? [String(ownerId)] : []);
  if (ids.length) return ids.includes(String(u.id));
  if (!Array.isArray(u.guilds) || !u.guilds.length) return false;
  if (config.guildId) return u.guilds.some((g) => g.id === config.guildId);
  return true;
}

function validateBotUsername(raw) {
  const name = String(raw || '').trim();
  if (name.length < 2 || name.length > 32) return null;
  return name;
}

async function fetchImageBuffer(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'follow' });
  if (!res.ok) throw new Error(`Không tải được ảnh (HTTP ${res.status}).`);
  const type = String(res.headers.get('content-type') || '');
  if (!type.startsWith('image/')) throw new Error('Link không phải file ảnh.');
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length || buf.length > 8 * 1024 * 1024) throw new Error('Ảnh phải nhỏ hơn 8MB.');
  return buf;
}

// Nhận diện ảnh qua chữ ký đầu file (không tin content-type người gửi)
function sniffImage(buf) {
  if (!buf || buf.length < 12) return false;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true; // PNG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true; // JPEG
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return true; // GIF
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return true; // WebP
  return false;
}

// Nhận diện MIME ảnh qua chữ ký đầu file (dùng cho data URI avatar theo server)
function sniffImageMime(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return 'image/gif';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

// Buffer ảnh → data URI để gửi lên Discord (avatar riêng từng server)
function imageBufferToDataUri(buf) {
  if (!Buffer.isBuffer(buf)) throw new Error('File không phải ảnh PNG/JPG/GIF/WebP.');
  const mime = sniffImageMime(buf);
  if (!mime) throw new Error('File không phải ảnh PNG/JPG/GIF/WebP.');
  return `data:${mime};base64,${buf.toString('base64')}`;
}

// Đặt hoặc gỡ ảnh đại diện của bot riêng trong một server (Discord 2025-09-10:
// PATCH /guilds/{id}/members/@me — avatar riêng chỉ thay trong server đó,
// gửi avatar: null thì về lại ảnh chung của bot).
async function setGuildAvatar(gid, buf) {
  const body = buf ? { avatar: imageBufferToDataUri(buf) } : { avatar: null };
  await client.rest.patch(Routes.guildMember(gid, '@me'), { body });
}

function friendlyDiscordError(e) {
  const msg = String(e?.message || e || '');
  if (e?.status === 429 || /rate limit/i.test(msg)) {
    return 'Discord đang giới hạn đổi tên/ảnh (chỉ vài lần mỗi giờ). Chờ ít phút rồi thử lại.';
  }
  return 'Discord từ chối thay đổi: ' + msg.slice(0, 200);
}

function overviewToggles(st) {
  return {
    leveling: st.levelEnabled === true,
    voicexp: st.voiceXpEnabled !== false,
    starboard: !!st.starboard?.enabled,
    antiraid: !!st.antiraid?.enabled,
  };
}

// Danh sách lấy từ phiên OAuth. Quyền truy cập từng server vẫn do guard kiểm tra.
function chooserGuilds(user) {
  const ready = client?.isReady?.();
  return (user.guilds || []).filter(canManage).map(({id, name, icon}) => {
    const bot = ready ? client.guilds.cache.has(id) : null;
    return {id, name: name || id, icon, bot, inviteUrl: bot === false ? views.inviteUrl(id) : null};
  });
}

async function botInGuild(gid) {
  if (!client) return false;
  if (client.guilds.cache.has(gid)) return true;
  return !!(await client.guilds.fetch(gid).catch(() => null));
}

// Chặn: đã login + là admin server + bot đang trong server đó
async function guard(req, res, next) {
  const u = req.session?.user;
  if (!u) return res.status(401).json({ error: 'login' });
  const g = (u.guilds || []).find((x) => x.id === req.params.gid);
  if (!g || !canManage(g)) return res.status(403).json({ error: 'forbidden' });
  if (!(await botInGuild(req.params.gid))) return res.status(404).json({ error: 'bot-not-in-guild' });
  req.guildMeta = g;
  next();
}

// Session store ghi xuống file: phiên đăng nhập dashboard sống qua các lần restart bot
// (store mặc định của express-session giữ trong RAM — restart là mất hết phiên).
class FileSessionStore extends session.Store {
  constructor(file) {
    super();
    this.file = file;
    this.data = {};
    this._lastFlush = 0;
    this.data = require('../utils/jsonStore').readJson(file, {}) || {};
  }
  _flush(force) {
    const now = Date.now();
    if (!force && now - this._lastFlush < 1000) return;
    this._lastFlush = now;
    try {
      // Ghi nguyên tử như mọi store khác: crash giữa lúc ghi không làm hỏng sessions.json.
      require('../utils/jsonStore').writeJsonAtomic(this.file, this.data);
    } catch {}
  }
  get(sid, cb) {
    const s = this.data[sid];
    if (!s) return cb(null, null);
    if (s.cookie && s.cookie.expires && new Date(s.cookie.expires).getTime() < Date.now()) {
      delete this.data[sid];
      this._flush(true);
      return cb(null, null);
    }
    cb(null, s);
  }
  set(sid, sess, cb) {
    this.data[sid] = sess;
    this._flush(false);
    if (cb) cb(null);
  }
  destroy(sid, cb) {
    delete this.data[sid];
    this._flush(true);
    if (cb) cb(null);
  }
  touch(sid, sess, cb) {
    if (this.data[sid]) { this.data[sid] = sess; this._flush(false); }
    if (cb) cb(null);
  }
}

function mount(app) {
  if (!process.env.SESSION_SECRET) {
    console.warn('[dashboard] chưa có SESSION_SECRET — login sẽ mất khi restart. Thêm SESSION_SECRET vào env.');
  }
  app.set('trust proxy', 1);
  app.use(session({
    store: new FileSessionStore(path.join(__dirname, '..', '..', 'data', 'sessions.json')),
    secret: process.env.SESSION_SECRET || ('dev-' + Math.random().toString(36).slice(2)),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: { httpOnly: true, sameSite: 'lax', secure: 'auto', maxAge: 30 * 24 * 3600 * 1000 },
  }));
  app.use(require('express').json({ limit: '256kb' }));
  // Trang HTML của dashboard không cache — tránh điện thoại dùng lại trang cũ sau khi bot cập nhật.
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/dashboard/api') && !/\.(jpg|jpeg|png|gif|css|js|ico|svg)$/i.test(req.path)) {
      res.set('Cache-Control', 'no-store');
    }
    next();
  });

  require('../ark/routes').mountArk(app, () => client);

  // --- Auth ---
  app.get('/dashboard/login', (req, res) => {
    if (!config.clientSecret) {
      return res.status(500).send('Thiếu DISCORD_CLIENT_SECRET trong env. Lấy ở Discord Developer Portal → General Information → Client Secret.');
    }
    const table = typeof req.query.table === 'string' && /^\d{1,20}$/.test(req.query.table) ? req.query.table : null;
    const state = require('node:crypto').randomBytes(24).toString('hex');
    req.session.oauth = { state, table, lieng: req.query.game === 'lieng', expires: Date.now() + 10 * 60_000 };
    const url = 'https://discord.com/oauth2/authorize?client_id=' + config.clientId
      + '&state=' + state
      + '&response_type=code&redirect_uri=' + encodeURIComponent(redirectUri(req))
      + '&scope=' + encodeURIComponent('identify guilds');
    res.redirect(url);
  });

  app.get('/dashboard/callback', async (req, res) => {
    try {
      if (!req.query.code) return res.redirect('/dashboard');
      const pending = req.session.oauth;
      if (!pending || req.query.state !== pending.state || pending.expires < Date.now()) {
        return res.status(400).send('Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Hãy mở lại liên kết từ Discord.');
      }
      delete req.session.oauth;
      const tok = await tokenExchange(req.query.code, req);
      const [me, guilds] = await Promise.all([
        apiGet(tok.access_token, '/users/@me'),
        apiGet(tok.access_token, '/users/@me/guilds'),
      ]);
      await new Promise((resolve,reject)=>req.session.regenerate(err=>err?reject(err):resolve()));
      req.session.user = {
        id: me.id,
        username: me.username,
        avatar: me.avatar,
        guilds: guilds.filter(canManage).map((g) => ({ id: g.id, name: g.name, icon: g.icon, permissions: String(g.permissions) })),
      };
      res.redirect(pending.table ? (pending.lieng ? '/lieng/' : '/taixiu/') + pending.table : '/dashboard');
    } catch (e) {
      console.error('[dashboard] login lỗi:', e?.message);
      res.status(500).send('Đăng nhập thất bại. Kiểm tra CLIENT_SECRET và Redirect URL đã thêm trong Discord Portal chưa.');
    }
  });

  app.get('/dashboard/logout', (req, res) => {
    req.session.destroy(() => res.redirect('/dashboard'));
  });

  // --- API ---
  app.get('/dashboard/api/owner/guilds', async (req,res)=>{
    res.set('Cache-Control','private, no-store');
    const user=req.session?.user;
    if (!user) return res.status(401).json({error:'login'});
    if (!await canListBotGuilds(user)) return res.status(403).json({error:'forbidden'});
    if (!client?.isReady?.()) return res.status(503).json({error:'bot-offline'});
    // Không đưa danh sách này vào session.guilds. Quyền quản lý vẫn xét theo Discord.
    const guilds=Array.from(client.guilds.cache.values(), g=>({id:g.id,name:g.name || 'Chưa tải được tên'}));
    guilds.sort((a,b)=>a.name.localeCompare(b.name,'vi') || a.id.localeCompare(b.id));
    res.json({guilds});
  });

  app.get('/dashboard/api/me', async (req, res) => {
    res.set('Cache-Control','private, no-store');
    const u = req.session?.user;
    if (!u) return res.status(401).json({ error: 'login' });
    const guilds = chooserGuilds(u);
    const owners = client?.user ? await botOwnerIds() : [];
    res.json({
      user: { id: u.id, username: u.username, avatar: u.avatar },
      guilds,
      bot: client?.user ? {
        username: client.user.username,
        tag: client.user.tag,
        avatarUrl: client.user.displayAvatarURL({ size: 128 }),
        canEdit: canEditBotProfile(u, owners),
        isOwner: !!u.id && owners.includes(String(u.id)),
        canListGuilds: await canListBotGuilds(u),
      } : null,
    });
  });

  // --- Hồ sơ bot (tên + ảnh đại diện trên Discord) — chỉ CHỦ BOT ---
  app.get('/dashboard/api/bot/profile', async (req, res) => {
    const u = req.session?.user;
    if (!u) return res.status(401).json({ error: 'login' });
    if (!client?.user) return res.status(503).json({ error: 'bot-offline' });
    res.json({
      username: client.user.username,
      tag: client.user.tag,
      avatarUrl: client.user.displayAvatarURL({ size: 128 }),
      canEdit: canEditBotProfile(u, await botOwnerIds()),
    });
  });

  app.put('/dashboard/api/bot/profile', async (req, res) => {
    const u = req.session?.user;
    if (!u) return res.status(401).json({ error: 'login' });
    if (!canEditBotProfile(u, await botOwnerIds())) return res.status(403).json({ error: 'forbidden' });
    if (!client?.user) return res.status(503).json({ error: 'bot-offline' });
    const b = req.body || {};
    const changed = [];
    try {
      if (typeof b.username === 'string') {
        const name = validateBotUsername(b.username);
        if (!name) return res.status(400).json({ error: 'Tên bot phải từ 2–32 ký tự.' });
        if (name !== client.user.username) {
          await client.user.setUsername(name);
          changed.push('tên');
        }
      }
      if (typeof b.avatarUrl === 'string' && b.avatarUrl.trim()) {
        const url = b.avatarUrl.trim();
        if (!/^https:\/\//i.test(url) || url.length > 2000) {
          return res.status(400).json({ error: 'Link ảnh phải bắt đầu bằng https://' });
        }
        let buf;
        try {
          buf = await fetchImageBuffer(url);
        } catch (e) {
          return res.status(400).json({ error: e?.message || 'Không tải được ảnh.' });
        }
        await client.user.setAvatar(buf);
        changed.push('ảnh đại diện');
      }
    } catch (e) {
      return res.status(400).json({ error: friendlyDiscordError(e) });
    }
    if (changed.length) {
      console.log(`[dashboard] ${u.username} (${u.id}) đã đổi ${changed.join(' + ')} của bot qua dashboard.`);
    }
    res.json({
      ok: true,
      changed,
      username: client.user.username,
      tag: client.user.tag,
      avatarUrl: client.user.displayAvatarURL({ size: 128 }),
    });
  });

  // Tải ảnh đại diện từ máy: body là file ảnh thô (không qua JSON base64)
  app.put(
    '/dashboard/api/bot/avatar',
    require('express').raw({ type: () => true, limit: '8mb' }),
    async (req, res) => {
      const u = req.session?.user;
      if (!u) return res.status(401).json({ error: 'login' });
      if (!canEditBotProfile(u, await botOwnerIds())) return res.status(403).json({ error: 'forbidden' });
      if (!client?.user) return res.status(503).json({ error: 'bot-offline' });
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || !buf.length) {
        return res.status(400).json({ error: 'Chưa có dữ liệu ảnh.' });
      }
      if (!sniffImage(buf)) {
        return res.status(400).json({ error: 'File không phải ảnh PNG/JPG/GIF/WebP.' });
      }
      try {
        await client.user.setAvatar(buf);
      } catch (e) {
        return res.status(400).json({ error: friendlyDiscordError(e) });
      }
      console.log(`[dashboard] ${u.username} (${u.id}) đã tải ảnh đại diện mới cho bot qua dashboard.`);
      res.json({ ok: true, avatarUrl: client.user.displayAvatarURL({ size: 128 }) });
    },
    (err, req, res, next) => {
      if (err) return res.status(400).json({ error: 'Ảnh quá lớn (tối đa 8MB) hoặc dữ liệu hỏng.' });
      return next();
    }
  );

  // --- Biệt danh bot theo server + quyền đổi tên theo NGƯỜI DÙNG ---
  // Chủ bot cấp quyền cho một ID Discord cụ thể (utils/renameGrants):
  // chỉ đúng tài khoản đó mới đặt được biệt danh bot — trong mọi server
  // mà họ mở được trang này. Admin khác cùng server không có quyền.
  app.get('/dashboard/api/guilds/:gid/botnick', guard, async (req, res) => {
    const gid = req.params.gid;
    if (!client?.user) return res.status(503).json({ error: 'bot-offline' });
    const guild = await client.guilds.fetch(gid).catch(() => null);
    if (!guild) return res.status(404).json({ error: 'bot-not-in-guild' });
    const owner = await isBotOwner(req.session.user);
    const granted = owner ? false : await renameGrants.hasGrant(req.session.user.id);
    res.json({
      username: client.user.username,
      nickname: guild.members.me?.nickname || null,
      isOwner: owner,
      granted,
      canEdit: owner || granted,
      myId: req.session.user.id,
    });
  });

  app.put('/dashboard/api/guilds/:gid/botnick', guard, async (req, res) => {
    const gid = req.params.gid;
    const u = req.session.user;
    const owner = await isBotOwner(u);
    if (!owner && !(await renameGrants.hasGrant(u.id))) {
      return res.status(403).json({ error: 'Tài khoản của bạn chưa được chủ bot cấp quyền đổi biệt danh.' });
    }
    if (!client?.user) return res.status(503).json({ error: 'bot-offline' });
    const guild = await client.guilds.fetch(gid).catch(() => null);
    if (!guild?.members?.me) return res.status(404).json({ error: 'bot-not-in-guild' });
    const raw = (req.body || {}).nickname;
    let name = null;
    if (raw !== null && raw !== undefined && String(raw).trim() !== '') {
      name = renameGrants.validateNickname(raw);
      if (name === undefined) return res.status(400).json({ error: 'Biệt danh phải từ 1–32 ký tự.' });
    }
    try {
      await guild.members.me.setNickname(name);
    } catch (e) {
      if (e?.code === 50013 || /missing permissions/i.test(String(e?.message || ''))) {
        return res.status(400).json({ error: 'Bot thiếu quyền "Change Nickname" trong server này — cấp quyền đó cho role của bot rồi thử lại.' });
      }
      return res.status(400).json({ error: friendlyDiscordError(e) });
    }
    console.log(`[dashboard] ${u.username} (${u.id}) đã ${name ? `đặt biệt danh "${name}"` : 'gỡ biệt danh'} cho bot trong server ${gid}${owner ? ' (chủ bot)' : ' (được cấp quyền)'}.`);
    return res.json({ ok: true, nickname: name });
  });

  // --- Ảnh đại diện bot riêng từng server (Discord 2025-09-10) ---
  // Ảnh riêng chỉ thay trong server này, các server khác vẫn dùng ảnh chung.
  // Quyền giống biệt danh: chủ bot hoặc người được cấp quyền đổi tên.
  app.get('/dashboard/api/guilds/:gid/botavatar', guard, async (req, res) => {
    const gid = req.params.gid;
    if (!client?.user) return res.status(503).json({ error: 'bot-offline' });
    const guild = await client.guilds.fetch(gid).catch(() => null);
    if (!guild) return res.status(404).json({ error: 'bot-not-in-guild' });
    const owner = await isBotOwner(req.session.user);
    const granted = owner ? false : await renameGrants.hasGrant(req.session.user.id);
    const me = guild.members.me;
    res.json({
      avatarUrl: me?.avatar ? me.displayAvatarURL({ size: 128 }) : null,
      globalAvatarUrl: client.user.displayAvatarURL({ size: 128 }),
      canEdit: owner || granted,
      isOwner: owner,
      granted,
    });
  });

  app.put('/dashboard/api/guilds/:gid/botavatar', guard, async (req, res) => {
    const gid = req.params.gid;
    const u = req.session.user;
    const owner = await isBotOwner(u);
    if (!owner && !(await renameGrants.hasGrant(u.id))) {
      return res.status(403).json({ error: 'Tài khoản của bạn chưa được chủ bot cấp quyền đổi ảnh đại diện.' });
    }
    if (!client?.user) return res.status(503).json({ error: 'bot-offline' });
    const guild = await client.guilds.fetch(gid).catch(() => null);
    if (!guild?.members?.me) return res.status(404).json({ error: 'bot-not-in-guild' });
    const raw = (req.body || {}).avatarUrl;
    const clearing = !(typeof raw === 'string' && raw.trim());
    try {
      if (!clearing) {
        const url = raw.trim();
        if (!/^https:\/\//i.test(url) || url.length > 2000) {
          return res.status(400).json({ error: 'Link ảnh phải bắt đầu bằng https://' });
        }
        let buf;
        try {
          buf = await fetchImageBuffer(url);
        } catch (e) {
          return res.status(400).json({ error: e?.message || 'Không tải được ảnh.' });
        }
        if (!sniffImage(buf)) return res.status(400).json({ error: 'File không phải ảnh PNG/JPG/GIF/WebP.' });
        await setGuildAvatar(gid, buf);
      } else {
        await setGuildAvatar(gid, null);
      }
    } catch (e) {
      return res.status(400).json({ error: friendlyDiscordError(e) });
    }
    console.log(`[dashboard] ${u.username} (${u.id}) đã ${clearing ? 'gỡ ảnh đại diện riêng' : 'đặt ảnh đại diện riêng'} cho bot trong server ${gid}${owner ? ' (chủ bot)' : ' (được cấp quyền)'}.`);
    const fresh = await guild.members.fetch(client.user.id).catch(() => null);
    const me = fresh || guild.members.me;
    return res.json({ ok: true, avatarUrl: me?.avatar ? me.displayAvatarURL({ size: 128 }) : null });
  });

  // Tải ảnh đại diện riêng từ máy: body là file ảnh thô (không qua JSON base64)
  app.put(
    '/dashboard/api/guilds/:gid/botavatar/upload',
    guard,
    require('express').raw({ type: () => true, limit: '8mb' }),
    async (req, res) => {
      const gid = req.params.gid;
      const u = req.session?.user;
      const owner = await isBotOwner(u);
      if (!owner && !(await renameGrants.hasGrant(u.id))) {
        return res.status(403).json({ error: 'Tài khoản của bạn chưa được chủ bot cấp quyền đổi ảnh đại diện.' });
      }
      if (!client?.user) return res.status(503).json({ error: 'bot-offline' });
      const guild = await client.guilds.fetch(gid).catch(() => null);
      if (!guild?.members?.me) return res.status(404).json({ error: 'bot-not-in-guild' });
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || !buf.length) {
        return res.status(400).json({ error: 'Chưa có dữ liệu ảnh.' });
      }
      if (!sniffImage(buf)) {
        return res.status(400).json({ error: 'File không phải ảnh PNG/JPG/GIF/WebP.' });
      }
      try {
        await setGuildAvatar(gid, buf);
      } catch (e) {
        return res.status(400).json({ error: friendlyDiscordError(e) });
      }
      console.log(`[dashboard] ${u.username} (${u.id}) đã tải ảnh đại diện riêng mới cho bot trong server ${gid} qua dashboard.`);
      const fresh = await guild.members.fetch(client.user.id).catch(() => null);
      const me = fresh || guild.members.me;
      res.json({ ok: true, avatarUrl: me?.avatar ? me.displayAvatarURL({ size: 128 }) : null });
    },
    (err, req, res, next) => {
      if (err) return res.status(400).json({ error: 'Ảnh quá lớn (tối đa 8MB) hoặc dữ liệu hỏng.' });
      return next();
    }
  );

  // --- Cấp quyền đổi tên theo người dùng — chỉ chủ bot ---
  async function requireOwner(req, res) {
    const u = req.session?.user;
    if (!u) { res.status(401).json({ error: 'login' }); return null; }
    if (!(await isBotOwner(u))) { res.status(403).json({ error: 'forbidden' }); return null; }
    return u;
  }

  app.get('/dashboard/api/owner/grants', async (req, res) => {
    if (!(await requireOwner(req, res))) return;
    const list = await renameGrants.listGrants();
    res.json(list);
  });

  app.post('/dashboard/api/owner/grants', async (req, res) => {
    const u = await requireOwner(req, res);
    if (!u) return;
    const body = req.body || {};
    const r = await renameGrants.grantUser(body.userId, { note: body.note || '', grantedBy: u.id });
    if (!r.ok) return res.status(400).json({ error: 'ID Discord không hợp lệ — ID là dãy 17–20 chữ số (bật Developer Mode trong Discord, chuột phải vào người dùng → Sao chép ID người dùng).' });
    console.log(`[dashboard] Chủ bot ${u.username} (${u.id}) đã cấp quyền đổi biệt danh cho user ${r.userId}${body.note ? ` (ghi chú: ${body.note})` : ''}.`);
    res.json({ ok: true, userId: r.userId });
  });

  app.delete('/dashboard/api/owner/grants/:uid', async (req, res) => {
    const u = await requireOwner(req, res);
    if (!u) return;
    const removed = await renameGrants.revokeUser(req.params.uid);
    if (removed) console.log(`[dashboard] Chủ bot ${u.username} (${u.id}) đã thu hồi quyền đổi biệt danh của user ${req.params.uid}.`);
    res.json({ ok: true, removed });
  });

  // --- Chẩn đoán nhạc gần đây — chỉ chủ bot (data/music-diag.json) ---
  app.get('/dashboard/api/owner/music-diag', async (req, res) => {
    if (!(await requireOwner(req, res))) return;
    const errors = musicDiag.recentMusicEvents(100)
      .filter((e) => e && ['playerError', 'error', 'stream-dead', 'disconnect', 'fallback'].includes(e.type))
      .slice(-5)
      .reverse();
    res.json(errors);
  });

  app.get('/dashboard/api/guilds/:gid/meta', guard, async (req, res) => {
    const guild = await client.guilds.fetch(req.params.gid).catch(() => null);
    if (!guild) return res.status(404).json({ error: 'bot-not-in-guild' });
    const channels = await guild.channels.fetch().catch(() => guild.channels.cache);
    const me = guild.members.me;
    const canWrite = (ch) => {
      try {
        const p = ch.permissionsFor(me);
        return !!(p?.has('ViewChannel') && p?.has('SendMessages'));
      } catch { return false; }
    };
    const list = [];
    const cats = [];
    const voice = [];
    const KIND = { 0: 'text', 2: 'voice', 4: 'category', 5: 'thông báo', 10: 'thread', 11: 'thread', 12: 'thread', 13: 'stage', 15: 'forum' };
    for (const ch of channels.values()) {
      if (!ch) continue;
      // Hiện mọi loại kênh để không bao giờ thiếu (ghi rõ loại, chọn sai sẽ báo)
      // Kênh bot thiếu quyền Xem/Gửi thì gắn cờ 🔒 để admin biết mà cấp
      if (ch.type === 0 || ch.type === 5) list.push({ id: ch.id, name: ch.name, type: ch.type, lock: !canWrite(ch) });
      else if (ch.type === 4) cats.push({ id: ch.id, name: ch.name });
      else if (ch.type === 2) { voice.push({ id: ch.id, name: ch.name }); list.push({ id: ch.id, name: `${ch.name} (voice)`, type: ch.type, lock: !canWrite(ch) }); }
      else if (ch.type === 13 || ch.type === 15) list.push({ id: ch.id, name: `${ch.name} (${KIND[ch.type]})`, type: ch.type, lock: !canWrite(ch) });
    }
    list.sort((a, b) => a.name.localeCompare(b.name));
    cats.sort((a, b) => a.name.localeCompare(b.name));
    voice.sort((a, b) => a.name.localeCompare(b.name));
    const roles = (await guild.roles.fetch().catch(() => null)) || guild.roles.cache;
    const roleList = [];
    for (const r of roles.values()) {
      if (!r || r.id === guild.id) continue; // bỏ @everyone
      roleList.push({ id: r.id, name: r.name, managed:!!r.managed, color:r.hexColor });
    }
    const status = guild.members.cache.size === guild.memberCount
      ? require('../utils/statusBoard').summarize(guild,guild.members.cache) : null;
    res.json({ guild: { id:guild.id,name:guild.name,memberCount:guild.memberCount,icon:guild.iconURL?.({size:128}) },
      viewer:req.session.user.username,
      avatar:req.session.user.avatar ? `https://cdn.discordapp.com/avatars/${req.session.user.id}/${req.session.user.avatar}.png?size=128` : null,
      status, channels:list, categories:cats, voice, roles:roleList });
  });

  // Cài đặt chung theo server: Level/XP, kiểm duyệt, log, ticket
  app.get('/dashboard/api/guilds/:gid/settings', guard, async (req, res) => {
    const s = await require('../utils/guildSettings').getGuildSettings(req.params.gid);
    res.json({ ...s, bannedWords: (s.bannedWords || []).join(', ') });
  });

  app.put('/dashboard/api/guilds/:gid/settings', guard, messageStyle.validate, async (req, res) => {
    const b = req.body || {};
    const patch = {};
    for (const key of ['levelLook','ticketLook','automodLook','giveawayLook','starboardLook']) {
      if (b[key] !== undefined) patch[key]=b[key];
    }
    const num = (v, min, max) => {
      const n = parseInt(v, 10);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : undefined;
    };
    const idOrNull = (v) => (v === undefined ? undefined : (String(v || '') || null));
    const xmin = num(b.xpMin, 1, 100);
    const xmax = num(b.xpMax, 1, 100);
    if (xmin !== undefined) patch.xpMin = xmin;
    if (xmax !== undefined) patch.xpMax = xmax;
    if (patch.xpMin !== undefined && patch.xpMax !== undefined && patch.xpMin > patch.xpMax) {
      return res.status(400).json({ error: 'xp-min-max' });
    }
    const cd = num(b.xpCooldownSec, 0, 3600);
    if (cd !== undefined) patch.xpCooldownSec = cd;
    for (const key of ['levelEnabled','levelUpMessage']) {
      if (b[key] === undefined) continue;
      if (typeof b[key] !== 'boolean') return res.status(400).json({error:'Chọn bật hoặc tắt cấp độ.'});
      patch[key]=b[key];
    }
    if (b.levelUpChannelId !== undefined) {
      const id=b.levelUpChannelId;
      if (id !== null && id !== '' && !levelChannel(client?.guilds.cache.get(req.params.gid),id))
        return res.status(400).json({error:'Hãy chọn kênh văn bản trong server mà RAPTOR có quyền xem và gửi tin.'});
      patch.levelUpChannelId=id || null;
    }
    if (b.bannedWords !== undefined) {
      patch.bannedWords = String(b.bannedWords || '').split(/[,\n]/).map((w) => w.trim().toLowerCase()).filter(Boolean);
    }
    for (const k of ['logChannelId', 'ticketCategoryId', 'ticketStaffRoleId']) patch[k] = idOrNull(b[k]);
    if (b.ticketPanelImageUrl !== undefined) patch.ticketPanelImageUrl = String(b.ticketPanelImageUrl || '') || null;
    if (b.panelTitle !== undefined) patch.panelTitle = String(b.panelTitle || '').slice(0, 100) || null;
    if (b.panelDescription !== undefined) patch.panelDescription = String(b.panelDescription || '').slice(0, 2000) || null;
    for (const k of ['showClaim', 'showTranscript', 'showRating']) {
      if (b[k] !== undefined) patch[k] = !!b[k];
    }
    if (b.closeDelaySec !== undefined) {
      const n = parseInt(b.closeDelaySec, 10);
      if (Number.isFinite(n)) patch.closeDelaySec = Math.min(600, Math.max(0, n));
    }
    if (b.archiveCategoryId !== undefined) patch.archiveCategoryId = String(b.archiveCategoryId || '') || null;
    if (b.closeMode !== undefined) patch.closeMode = b.closeMode === 'archive' ? 'archive' : 'delete';
    if (b.autoCloseHours !== undefined) {
      const n = parseInt(b.autoCloseHours, 10);
      if (Number.isFinite(n)) patch.autoCloseHours = Math.min(720, Math.max(0, n));
    }
    if (b.defaultPriority !== undefined) {
      patch.defaultPriority = ['low', 'medium', 'high', 'urgent'].includes(b.defaultPriority) ? b.defaultPriority : 'medium';
    }
    if (b.ticketTypes !== undefined && Array.isArray(b.ticketTypes)) {
      patch.ticketTypes = b.ticketTypes.slice(0, 10)
        .filter((t) => t && t.label)
        .map((t) => ({
          id: String(t.id || t.label).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '').slice(0, 20) || 'loai',
          label: String(t.label).slice(0, 25),
          description: String(t.description || '').slice(0, 100),
          emoji: String(t.emoji || '') || '🎫',
        }));
      if (!patch.ticketTypes.length) patch.ticketTypes = null;
    }
    if (b.musicDefaultVolume !== undefined) {
      if (b.musicDefaultVolume === null || b.musicDefaultVolume === '') patch.musicDefaultVolume = null;
      else {
        const n = parseInt(b.musicDefaultVolume, 10);
        if (Number.isFinite(n)) patch.musicDefaultVolume = Math.min(100, Math.max(0, n));
      }
    }
    if (b.giveawayChannelId !== undefined) patch.giveawayChannelId = String(b.giveawayChannelId || '') || null;
    if (b.giveawayWinners !== undefined) {
      const n = parseInt(b.giveawayWinners, 10);
      if (Number.isFinite(n)) patch.giveawayWinners = Math.min(20, Math.max(1, n));
    }
    if (b.giveawayDuration !== undefined) patch.giveawayDuration = String(b.giveawayDuration || '').slice(0, 20) || null;
    if (b.language !== undefined) patch.language = b.language === 'en' ? 'en' : 'vi';
    if (b.prefix !== undefined) patch.prefix = String(b.prefix || '').slice(0, 5) || '!';
    if (b.voiceXpEnabled !== undefined) patch.voiceXpEnabled = !!b.voiceXpEnabled;
    if (b.voiceXpPerMin !== undefined) {
      const n = parseInt(b.voiceXpPerMin, 10);
      if (Number.isFinite(n)) patch.voiceXpPerMin = Math.min(1000, Math.max(0, n));
    }
    if (b.levelRoles !== undefined && Array.isArray(b.levelRoles)) {
      patch.levelRoles = b.levelRoles.slice(0, 25)
        .filter((r) => r && r.roleId && Number.isFinite(parseInt(r.level, 10)))
        .map((r) => ({ level: Math.min(999, Math.max(1, parseInt(r.level, 10))), roleId: String(r.roleId) }))
        .sort((a, b2) => a.level - b2.level);
    }
    if (b.timezone !== undefined) {
      try {
        Intl.DateTimeFormat('vi-VN', { timeZone: String(b.timezone) });
        patch.timezone = String(b.timezone);
      } catch {
        return res.status(400).json({ error: 'timezone' });
      }
    }
    if (b.automod !== undefined && b.automod && typeof b.automod === 'object') {
      const a = b.automod;
      const num = (v, min, max, fb) => {
        const n = parseInt(v, 10);
        return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb;
      };
      const strList = (v, max, len) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').map((x) => x.slice(0, len || 200)).slice(0, max) : []);
      const perRule = {};
      for (const r of ['words', 'invites', 'links', 'spam', 'caps', 'mentions']) {
        const v = a.actions?.[r];
        perRule[r] = ['delete', 'warn', 'timeout', 'kick', 'ban'].includes(v) ? v : (['delete', 'warn', 'timeout', 'kick', 'ban'].includes(a.action) ? a.action : 'delete');
      }
      patch.automod = {
        words: a.words !== false,
        wholeWord: !!a.wholeWord,
        invites: !!a.invites,
        links: !!a.links,
        spam: !!a.spam,
        spamCount: num(a.spamCount, 2, 20, 5),
        spamSecs: num(a.spamSecs, 2, 60, 5),
        caps: !!a.caps,
        capsPercent: num(a.capsPercent, 30, 100, 70),
        capsMinLen: num(a.capsMinLen, 4, 200, 10),
        mentions: !!a.mentions,
        mentionCount: num(a.mentionCount, 2, 50, 5),
        action: ['delete', 'warn', 'timeout', 'kick', 'ban'].includes(a.action) ? a.action : 'delete',
        actions: perRule,
        timeoutMin: num(a.timeoutMin, 1, 40320, 10),
        urlWhitelist: strList(a.urlWhitelist, 50),
        urlBlacklist: strList(a.urlBlacklist, 50),
        onlyImageChannels: strList(a.onlyImageChannels, 25, 30),
        onlyYoutubeChannels: strList(a.onlyYoutubeChannels, 25, 30),
        exemptChannels: strList(a.exemptChannels, 25, 30),
        exemptRoles: strList(a.exemptRoles, 25, 30),
      };
    }
    if (b.antiraid !== undefined && b.antiraid && typeof b.antiraid === 'object') {
      const r = b.antiraid;
      const n2 = (v, min, max, fb) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb; };
      patch.antiraid = {
        enabled: !!r.enabled,
        ageDays: [0, 7, 30, 90].includes(parseInt(r.ageDays, 10)) ? parseInt(r.ageDays, 10) : 7,
        count: n2(r.count, 3, 100, 5),
        windowSecs: n2(r.windowSecs, 5, 600, 30),
        action: ['timeout', 'kick', 'ban'].includes(r.action) ? r.action : 'timeout',
        timeoutMin: n2(r.timeoutMin, 1, 40320, 60),
      };
    }
    if (b.starboard !== undefined && b.starboard && typeof b.starboard === 'object') {
      const sb = b.starboard;
      const n3 = parseInt(sb.threshold, 10);
      patch.starboard = {
        enabled: !!sb.enabled,
        channelId: String(sb.channelId || '') || null,
        emoji: String(sb.emoji || '⭐').slice(0, 10),
        threshold: Number.isFinite(n3) ? Math.min(50, Math.max(1, n3)) : 3,
      };
    }
    // Bỏ key undefined (giữ giá trị cũ)
    for (const k of Object.keys(patch)) if (patch[k] === undefined) delete patch[k];
    const s = await require('../utils/guildSettings').saveGuildSettings(req.params.gid, patch);
    res.json({ ok: true, settings: s });
  });

  app.get('/dashboard/api/guilds/:gid/welcome', guard, async (req, res) => {
    const s = await require('../utils/welcomeSettings').getWelcomeSettings(req.params.gid);
    res.json(s);
  });

  app.put('/dashboard/api/guilds/:gid/welcome', guard, messageStyle.validate, async (req, res) => {
    const b = req.body || {};
    const patch = {};
    if (b.look !== undefined) patch.look=b.look;
    for (const k of ['channelId', 'title', 'roleChannelId', 'rulesChannelId', 'announceChannelId', 'chatChannelId', 'imageUrl', 'color', 'autoRoleId']) {
      if (b[k] !== undefined) patch[k] = String(b[k] || '') || null;
    }
    if (b.bannerUrl !== undefined) patch.bannerUrl = String(b.bannerUrl || '') || null;
    if (b.bannerRainbow !== undefined) patch.bannerRainbow = !!b.bannerRainbow;
    if (b.welcomeText !== undefined) patch.welcomeText = String(b.welcomeText || '').slice(0, 2000) || null;
    if (patch.channelId) {
      const err = await checkTextChannel(req.params.gid, patch.channelId);
      if (err) return res.status(400).json({ error: err });
    }
    if (b.cardEnabled !== undefined) patch.cardEnabled = !!b.cardEnabled;
    if (b.dmEnabled !== undefined) patch.dmEnabled = !!b.dmEnabled;
    if (b.acceptRoleId !== undefined) patch.acceptRoleId = String(b.acceptRoleId || '') || null;
    if (b.welcomeButtons !== undefined && Array.isArray(b.welcomeButtons)) {
      patch.welcomeButtons = b.welcomeButtons.slice(0, 4)
        .filter((x) => x && x.label && /^https?:\/\//i.test(x.url || ''))
        .map((x) => ({ label: String(x.label).slice(0, 80), url: x.url }));
      if (!patch.welcomeButtons.length) patch.welcomeButtons = null;
    }
    if (b.color !== undefined) {
      patch.color = /^#[0-9a-fA-F]{6}$/.test(String(b.color || '')) ? b.color : null;
    }
    if (b.reactions !== undefined) {
      patch.reactions = String(b.reactions || '').split(',').map((e) => e.trim()).filter(Boolean).slice(0, 5);
    }
    const s = await require('../utils/welcomeSettings').saveWelcomeSettings(req.params.gid, patch);
    res.json({ ok: true, settings: s });
  });

  app.post('/dashboard/api/guilds/:gid/welcome/test', guard, async (req, res) => {
    const s = await require('../utils/welcomeSettings').getWelcomeSettings(req.params.gid);
    if (!s.channelId) return res.status(400).json({ error: 'no-channel' });
    const guild = await client.guilds.fetch(req.params.gid).catch(() => null);
    const ch = guild && (await guild.channels.fetch(s.channelId).catch(() => null));
    if (!ch?.isTextBased()) return res.status(400).json({ error: 'no-channel' });
    const member = await guild.members.fetch(req.session.user.id).catch(() => null);
    if (!member) return res.status(400).json({ error: 'not-member' });
    const { buildWelcome } = require('../utils/welcome');
    const { embed: em, files, components } = await buildWelcome(member, s);
    const msg = await ch.send({ embeds: [em], files, components }).catch((e) => ({ error: e?.message }));
    if (msg?.error) return res.status(500).json({ error: msg.error });
    for (const e of (s.reactions || []).slice(0, 5)) await msg.react(e).catch(() => {});
    res.json({ ok: true, url: `https://discord.com/channels/${guild.id}/${ch.id}/${msg.id}` });
  });

  app.get('/dashboard/api/guilds/:gid/leaderboard', guard, async (req, res) => {
    const s = await require('../utils/leaderboardSettings').getLeaderboardSettings(req.params.gid);
    res.json(s);
  });

  app.put('/dashboard/api/guilds/:gid/leaderboard', guard, messageStyle.validate, async (req, res) => {
    const b = req.body || {};
    const patch = {};
    if (b.look !== undefined) patch.look=b.look;
    if (b.channelId !== undefined) patch.channelId = String(b.channelId || '') || null;
    if (b.limit !== undefined) {
      const n = parseInt(b.limit, 10);
      if (Number.isFinite(n)) patch.limit = Math.min(25, Math.max(3, n));
    }
    const s = await require('../utils/leaderboardSettings').saveLeaderboardSettings(req.params.gid, patch);
    // Áp dụng ngay, khỏi đợi lịch 10 phút
    const msg = s.channelId ? await require('../utils/leaderboardSettings')
      .updateLeaderboardChannel(client, req.params.gid).catch(() => null) : null;
    res.json({ ok: true, settings:s, posted:!!msg });
  });

  app.post('/dashboard/api/guilds/:gid/leaderboard/refresh', guard, async (req, res) => {
    const { updateLeaderboardChannel } = require('../utils/leaderboardSettings');
    const msg = await updateLeaderboardChannel(client, req.params.gid);
    if (!msg) return res.status(400).json({ error: 'no-channel' });
    res.json({ ok: true });
  });

  // Kiểm tra kênh text dùng chung: tồn tại + gửi được, báo rõ nếu không
  async function checkTextChannel(gid, id) {
    if (!id) return null;
    const guild = await client.guilds.fetch(gid).catch(() => null);
    if (!guild) return 'Bot không còn trong server.';
    const ch = await guild.channels.fetch(id).catch(() => null);
    if (!ch?.isTextBased()) return 'Kênh này không phải kênh text/thông báo (voice/forum/stage không gửi tin được).';
    const me = guild.members.me;
    if (!ch.permissionsFor(me)?.has('ViewChannel') || !ch.permissionsFor(me)?.has('SendMessages')) {
      return 'Bot thiếu quyền Xem/Gửi trong kênh này.';
    }
    return null;
  }

  // Bảng thông báo (ticker)
  app.get('/dashboard/api/guilds/:gid/announce', guard, async (req, res) => {
    res.json(await require('../utils/announceSettings').getAnnounce(req.params.gid));
  });

  app.put('/dashboard/api/guilds/:gid/announce', guard, messageStyle.validate, async (req, res) => {
    const b = req.body || {};
    const patch = {
      look:b.look,
      channelId: b.channelId !== undefined ? (String(b.channelId || '') || null) : undefined,
      title: b.title !== undefined ? (String(b.title || '') || null) : undefined,
      text: b.text !== undefined ? String(b.text || '').slice(0, 2000) : undefined,
      color: b.color !== undefined ? (/^#[0-9a-fA-F]{6}$/.test(String(b.color || '')) ? b.color : null) : undefined,
    };
    if (b.intervalMin !== undefined) {
      const n = parseInt(b.intervalMin, 10);
      patch.intervalMin = Number.isFinite(n) ? Math.min(1440, Math.max(0, n)) : 0;
    }
    if (patch.channelId) {
      const err = await checkTextChannel(req.params.gid, patch.channelId);
      if (err) return res.status(400).json({ error: err });
    }
    for (const k of Object.keys(patch)) if (patch[k] === undefined) delete patch[k];
    if (patch.text !== undefined) {
      const lines = require('../utils/announceSettings').parseLines(patch.text);
      patch.idx = Math.max(0,Math.min(lines.length-1,parseInt(b.idx,10)||0));
    }
    patch.lastRotated = Date.now();
    const s = await require('../utils/announceSettings').saveAnnounce(req.params.gid, patch);
    const msg = s.channelId && s.text ? await require('../utils/announceSettings')
      .updateBoard(client, req.params.gid).catch(() => null) : null;
    res.json({ ok:true, settings:s, posted:!!msg });
  });

  app.post('/dashboard/api/guilds/:gid/announce/test', guard, async (req, res) => {
    const { updateBoard } = require('../utils/announceSettings');
    const msg = await updateBoard(client, req.params.gid, 0);
    if (!msg) return res.status(400).json({ error: 'no-channel' });
    res.json({ ok: true, url: `https://discord.com/channels/${req.params.gid}/${msg.channelId}/${msg.id}` });
  });

  // Kênh trạng thái server
  app.get('/dashboard/api/guilds/:gid/stats', guard, async (req, res) => {
    res.json(await require('../utils/statsSettings').getStats(req.params.gid));
  });

  app.put('/dashboard/api/guilds/:gid/stats', guard, messageStyle.validate, async (req, res) => {
    const b = req.body || {};
    const patch = {};
    if (b.look !== undefined) patch.look=b.look;
    if (b.voiceChannelId !== undefined) patch.voiceChannelId = String(b.voiceChannelId || '') || null;
    if (b.template !== undefined) patch.template = String(b.template || '').slice(0, 100) || null;
    if (b.multiNames !== undefined && b.multiNames && typeof b.multiNames === 'object') {
      const mn = {};
      for (const k of ['all', 'members', 'bots', 'channels', 'roles']) {
        if (b.multiNames[k] !== undefined) mn[k] = String(b.multiNames[k] || '').slice(0, 100) || null;
      }
      patch.multiNames = mn;
    }
    if (b.boardChannelId !== undefined) {
      patch.boardChannelId = String(b.boardChannelId || '') || null;
      const current = await require('../utils/statsSettings').getStats(req.params.gid);
      if (current.boardChannelId !== patch.boardChannelId) patch.boardMessageId = null;
    }
    if (b.boardIntervalSec !== undefined) patch.boardIntervalSec = require('../utils/statusBoard').clampInterval(b.boardIntervalSec);
    const s = await require('../utils/statsSettings').saveStats(req.params.gid, patch);
    require('../utils/statsSettings').updateStatsChannel(client, req.params.gid).catch(() => {});
    res.json({ ok: true, settings: s });
  });

  app.post('/dashboard/api/guilds/:gid/stats/refresh', guard, async (req, res) => {
    const { updateStatsChannel } = require('../utils/statsSettings');
    const name = await updateStatsChannel(client, req.params.gid);
    if (!name) return res.status(400).json({ error: 'no-channel' });
    res.json({ ok: true, name });
  });

  app.post('/dashboard/api/guilds/:gid/stats/setup-multi', guard, async (req, res) => {
    try {
      const { setupMultiChannels } = require('../utils/statsSettings');
      const line = await setupMultiChannels(client, req.params.gid, (req.body || {}).categoryName);
      res.json({ ok: true, line });
    } catch (e) {
      res.status(400).json({ error: e?.message === 'no-perm' ? 'Bot cần quyền Manage Channels.' : (e?.message || 'failed') });
    }
  });

  // Bảng trạng thái embed tự sửa tin (utils/statusBoard.js): đăng/cập nhật ngay
  app.post('/dashboard/api/guilds/:gid/stats/board/post', guard, async (req, res) => {
    try {
      const s = await require('../utils/statsSettings').getStats(req.params.gid);
      if (!s.boardChannelId) return res.status(400).json({ error: 'no-channel' });
      const { startBoard } = require('../utils/statusBoard');
      const r = await startBoard(client, req.params.gid, s.boardChannelId, s.boardIntervalSec);
      res.json({ ok: true, url: `https://discord.com/channels/${req.params.gid}/${s.boardChannelId}/${r.messageId}` });
    } catch (e) {
      res.status(400).json({ error: e?.message || 'failed' });
    }
  });

  app.post('/dashboard/api/guilds/:gid/stats/board/off', guard, async (req, res) => {
    try {
      await require('../utils/statusBoard').stopBoard(client, req.params.gid);
      res.json({ ok: true });
    } catch (e) {
      res.status(400).json({ error: e?.message || 'failed' });
    }
  });

  // Bảng chọn role (button role)
  app.get('/dashboard/api/guilds/:gid/roles', guard, async (req, res) => {
    res.json(await require('../utils/rolePanels').getPanel(req.params.gid));
  });

  app.put('/dashboard/api/guilds/:gid/roles', guard, async (req, res) => {
    const b = req.body || {};
    const patch = {};
    if (b.channelId !== undefined) patch.channelId = String(b.channelId || '') || null;
    if (b.title !== undefined) patch.title = String(b.title || '').slice(0, 100) || null;
    if (b.description !== undefined) patch.description = String(b.description || '').slice(0, 1000) || null;
    if (b.items !== undefined) {
      if (!Array.isArray(b.items) || b.items.length > 25) return res.status(400).json({ error: 'items' });
      patch.items = b.items
        .filter((i) => i && i.roleId)
        .slice(0, 25)
        .map((i) => ({ roleId: String(i.roleId), label: String(i.label || '').slice(0, 80) || 'Role', emoji: String(i.emoji || '') || null }));
    }
    const s = await require('../utils/rolePanels').savePanel(req.params.gid, patch);
    res.json({ ok: true, settings: s });
  });

  app.post('/dashboard/api/guilds/:gid/roles/refresh', guard, async (req, res) => {
    const { renderPanel } = require('../utils/rolePanels');
    const msg = await renderPanel(client, req.params.gid);
    if (!msg) return res.status(400).json({ error: 'no-items' });
    res.json({ ok: true, url: `https://discord.com/channels/${req.params.gid}/${msg.channelId}/${msg.id}` });
  });

  // Tin nhắn tạm biệt
  app.get('/dashboard/api/guilds/:gid/goodbye', guard, async (req, res) => {
    res.json(await require('../utils/goodbyeSettings').getGoodbye(req.params.gid));
  });
  app.put('/dashboard/api/guilds/:gid/goodbye', guard, messageStyle.validate, async (req, res) => {
    const b = req.body || {};
    const patch = {};
    if (b.look !== undefined) patch.look=b.look;
    if (b.channelId !== undefined) patch.channelId = String(b.channelId || '') || null;
    if (b.title !== undefined) patch.title = String(b.title || '').slice(0, 100) || null;
    if (b.text !== undefined) patch.text = String(b.text || '').slice(0, 2000) || null;
    if (b.imageUrl !== undefined) patch.imageUrl = String(b.imageUrl || '') || null;
    if (b.color !== undefined) patch.color = /^#[0-9a-fA-F]{6}$/.test(String(b.color || '')) ? b.color : null;
    if (patch.channelId) {
      const err = await checkTextChannel(req.params.gid, patch.channelId);
      if (err) return res.status(400).json({ error: err });
    }
    const s = await require('../utils/goodbyeSettings').saveGoodbye(req.params.gid, patch);
    res.json({ ok: true, settings: s });
  });

  app.post('/dashboard/api/guilds/:gid/goodbye/test', guard, async (req, res) => {
    const { getGoodbye, buildGoodbye } = require('../utils/goodbyeSettings');
    const s = await getGoodbye(req.params.gid);
    if (!s.channelId) return res.status(400).json({ error: 'no-channel' });
    const guild = await client.guilds.fetch(req.params.gid).catch(() => null);
    const ch = guild && (await guild.channels.fetch(s.channelId).catch(() => null));
    if (!ch?.isTextBased()) return res.status(400).json({ error: 'no-channel' });
    const member = await guild.members.fetch(req.session.user.id).catch(() => null);
    if (!member) return res.status(400).json({ error: 'not-member' });
    const msg = await ch.send({ embeds: [buildGoodbye(member, s)] }).catch((e) => ({ error: e?.message }));
    if (msg?.error) return res.status(500).json({ error: msg.error });
    res.json({ ok: true, url: `https://discord.com/channels/${guild.id}/${ch.id}/${msg.id}` });
  });

  // Log kiểu ProBot: kênh + bật/tắt từng loại
  const { LOG_TYPES } = require('../utils/logSettings');
  app.get('/dashboard/api/guilds/:gid/logs', guard, async (req, res) => {
    res.json({ types: LOG_TYPES, ...(await require('../utils/logSettings').getLogSettings(req.params.gid)) });
  });

  app.put('/dashboard/api/guilds/:gid/logs', guard, messageStyle.validate, async (req, res) => {
    const b = req.body || {};
    const patch = {};
    if (b.look !== undefined) patch.look=b.look;
    if (b.channelId !== undefined) {
      const id = String(b.channelId || '') || null;
      if (id) {
        // Kiểm tra luôn: kênh tồn tại + gửi được, báo rõ nếu không
        const guild = await client.guilds.fetch(req.params.gid).catch(() => null);
        const ch = guild && await guild.channels.fetch(id).catch(() => null);
        if (!ch?.isTextBased()) return res.status(400).json({ error: 'Kênh không tồn tại hoặc không phải kênh text.' });
        const me = guild.members.me;
        if (!ch.permissionsFor(me)?.has('SendMessages') || !ch.permissionsFor(me)?.has('ViewChannel')) {
          return res.status(400).json({ error: 'Bot không có quyền Xem/Gửi trong kênh này. Vào setting kênh cấp quyền cho role bot.' });
        }
      }
      patch.channelId = id;
    }
    if (b.toggles && typeof b.toggles === 'object') {
      patch.toggles = {};
      for (const [k] of LOG_TYPES) {
        if (b.toggles[k] !== undefined) patch.toggles[k] = !!b.toggles[k];
      }
    }
    const s = await require('../utils/logSettings').saveLogSettings(req.params.gid, patch);
    res.json({ ok: true, settings: s });
  });

  // Nhiều bảng chọn role kiểu ProBot
  const roleBoards = require('../utils/roleBoards');
  app.get('/dashboard/api/guilds/:gid/roleboards', guard, async (req, res) => {
    res.json(await roleBoards.listBoards(req.params.gid));
  });
  app.post('/dashboard/api/guilds/:gid/roleboards', guard, async (req, res) => {
    try {
      const b = req.body || {};
      const board = await roleBoards.createBoard(req.params.gid, {
        name: b.name, channelId: b.channelId || null, title: b.title || null, description: b.description || null,
      });
      res.json({ ok: true, board: { id: String(board._id || board.id), name: board.name } });
    } catch (e) {
      const msg = e?.message === 'exists' ? 'Tên này đã có rồi.' : e?.message === 'limit' ? 'Tối đa 10 bảng.' : (e?.message === 'no-name' ? 'Nhập tên bảng.' : 'failed');
      res.status(400).json({ error: msg });
    }
  });
  // Nhập bảng đơn cũ (/roles) thành board mới
  app.post('/dashboard/api/guilds/:gid/roleboards/import', guard, async (req, res) => {
    const legacy = await require('../utils/rolePanels').getPanel(req.params.gid);
    if (!legacy.items?.length) return res.status(400).json({ error: 'empty' });
    try {
      const board = await roleBoards.createBoard(req.params.gid, {
        name: 'Bảng chính', theme:'classic', channelId: legacy.channelId, title: legacy.title, description: legacy.description,
      });
      const { saveBoard } = roleBoards;
      const bid = String(board._id || board.id);
      await saveBoard(req.params.gid, bid, { items: legacy.items });
      res.json({ ok: true, id: bid });
    } catch (e) {
      res.status(400).json({ error: e?.message || 'failed' });
    }
  });
  app.get('/dashboard/api/guilds/:gid/roleboards/:bid', guard, async (req, res) => {
    const b = await roleBoards.getBoard(req.params.gid, req.params.bid);
    if (!b) return res.status(404).json({ error: 'not-found' });
    res.json({ id: String(b._id || b.id), name: b.name, theme:b.theme || 'classic', look:b.look, channelId: b.channelId, title: b.title, description: b.description, items: b.items || [], display: b.display || 'buttons', exclusive: !!b.exclusive, maxPicks: b.maxPicks || 0, requiredRoleId: b.requiredRoleId || null, footer: b.footer || null, thumbnailUrl: b.thumbnailUrl || null, placeholder: b.placeholder || null, rainbowBar: b.rainbowBar !== false });
  });
  app.put('/dashboard/api/guilds/:gid/roleboards/:bid', guard, messageStyle.validate, async (req, res) => {
    const { gid,bid } = req.params;
    const current = await roleBoards.getBoard(gid,bid);
    if (!current) return res.status(404).json({error:'Không tìm thấy bảng role.'});
    const b = req.body || {};
    const patch = {};
    if (b.look !== undefined) patch.look=b.look;
    if (b.theme !== undefined) {
      if (!require('../utils/roleView').themes.some(t => t.value === b.theme)) {
        return res.status(400).json({error:'Giao diện không hợp lệ.'});
      }
      patch.theme = b.theme;
    }
    if (b.channelId !== undefined) patch.channelId = String(b.channelId || '') || null;
    if (b.title !== undefined) patch.title = String(b.title || '').slice(0, 100) || null;
    if (b.description !== undefined) patch.description = String(b.description || '').slice(0, 1000) || null;
    if (b.display !== undefined) patch.display = ['buttons', 'select', 'reactions'].includes(b.display) ? b.display : 'buttons';
    if (b.exclusive !== undefined) patch.exclusive = !!b.exclusive;
    if (b.maxPicks !== undefined) {
      const n = parseInt(b.maxPicks, 10);
      if (Number.isFinite(n)) patch.maxPicks = Math.min(25, Math.max(0, n));
    }
    if (b.requiredRoleId !== undefined) patch.requiredRoleId = String(b.requiredRoleId || '') || null;
    if (b.footer !== undefined) patch.footer = String(b.footer || '').slice(0, 100) || null;
    if (b.thumbnailUrl !== undefined) {
      const u = String(b.thumbnailUrl || '').trim();
      patch.thumbnailUrl = u || null;
    }
    if (b.placeholder !== undefined) patch.placeholder = String(b.placeholder || '').slice(0, 150) || null;
    if (b.rainbowBar !== undefined) patch.rainbowBar = !!b.rainbowBar;
    if (b.items !== undefined) {
      if (!Array.isArray(b.items) || b.items.length > 25) return res.status(400).json({ error: 'items' });
      patch.items = b.items.filter((i) => i && i.roleId).slice(0, 25)
        .map((i) => ({ roleId: String(i.roleId), label: String(i.label || '').slice(0, 80) || 'Role', emoji: String(i.emoji || '').trim().slice(0,50) || null,
          note: String(i.note || '').trim().slice(0,100) || null }));
      if (new Set(patch.items.map(it => it.roleId)).size !== patch.items.length) {
        return res.status(400).json({error:'Mỗi role chỉ xuất hiện một lần.'});
      }
    }
    const next = { ...current, ...patch };
    const reactionError = require('../utils/roleView').reactionError(next);
    if (reactionError) return res.status(400).json({error:reactionError});
    if (next.channelId !== current.channelId) patch.messageId = null;
    let saved;
    try {
      saved = await roleBoards.saveBoard(gid, bid, patch);
      if (!saved) return res.status(404).json({ error:'Bảng đã bị xóa.' });
      if (!saved.channelId || !saved.items?.length) return res.json({ok:true,posted:false});
      const msg = await roleBoards.renderBoard(client,gid,saved);
      if (!msg) throw Error('missing channel');
      res.json({ok:true,posted:true,url:`https://discord.com/channels/${gid}/${msg.channelId}/${msg.id}`});
    } catch {
      res.status(500).json({error:saved ? 'Đã lưu nhưng chưa đăng được. Kiểm tra kênh, emoji và quyền của bot.' : 'Không lưu được bảng role.'});
    }
  });
  app.delete('/dashboard/api/guilds/:gid/roleboards/:bid', guard, async (req, res) => {
    const board = await roleBoards.deleteBoard(req.params.gid, req.params.bid);
    try {
      if (board?.channelId && board?.messageId) {
        const guild = await client.guilds.fetch(req.params.gid).catch(() => null);
        const ch = guild && await guild.channels.fetch(board.channelId).catch(() => null);
        const msg = ch && await ch.messages.fetch(board.messageId).catch(() => null);
        if (msg) await msg.delete().catch(() => {});
      }
    } catch {}
    res.json({ ok: true });
  });
  app.post('/dashboard/api/guilds/:gid/roleboards/:bid/refresh', guard, async (req, res) => {
    const msg = await roleBoards.renderBoard(client, req.params.gid, req.params.bid);
    if (!msg) return res.status(400).json({ error: 'no-items' });
    res.json({ ok: true, url: `https://discord.com/channels/${req.params.gid}/${msg.channelId}/${msg.id}` });
  });

  // Music: xem trạng thái + điều khiển (không lưu setting)
  require('./table').mount(app, () => client);
  require('./liengTable').mount(app, () => client);
  require('./casino').mount(app, guard, () => client);
  require('./music').mount(app, guard, () => client);

  // Ticket blacklist + thống kê
  app.get('/dashboard/api/guilds/:gid/tickets/blacklist', guard, async (req, res) => {
    res.json(await require('../utils/ticketsPro').blacklistList(req.params.gid));
  });
  app.post('/dashboard/api/guilds/:gid/tickets/blacklist', guard, async (req, res) => {
    const b = req.body || {};
    if (!b.userId) return res.status(400).json({ error: 'user' });
    await require('../utils/ticketsPro').blacklistAdd(req.params.gid, String(b.userId), String(b.reason || ''), req.session.user.username);
    res.json({ ok: true });
  });
  app.delete('/dashboard/api/guilds/:gid/tickets/blacklist/:uid', guard, async (req, res) => {
    await require('../utils/ticketsPro').blacklistRemove(req.params.gid, req.params.uid);
    res.json({ ok: true });
  });
  app.get('/dashboard/api/guilds/:gid/tickets/stats', guard, async (req, res) => {
    res.json(await require('../utils/ticketsPro').computeTicketStats(req.params.gid));
  });

  // Role tạm thời
  app.get('/dashboard/api/guilds/:gid/temproles', guard, async (req, res) => {
    res.json(await require('../utils/tempRoles').listTempRoles(req.params.gid));
  });
  app.post('/dashboard/api/guilds/:gid/temproles', guard, async (req, res) => {
    const b = req.body || {};
    const { parseDuration } = require('../utils/giveaways');
    const ms = parseDuration(String(b.duration || ''));
    if (!b.userId || !b.roleId || !ms) return res.status(400).json({ error: 'input' });
    try {
      const guild = await client.guilds.fetch(req.params.gid).catch(() => null);
      const member = guild && await guild.members.fetch(String(b.userId)).catch(() => null);
      const role = guild && await guild.roles.fetch(String(b.roleId)).catch(() => null);
      if (!member || !role) return res.status(400).json({ error: 'not-found' });
      const me = guild.members.me;
      if (!me?.permissions.has('ManageRoles') || role.position >= me.roles.highest.position) {
        return res.status(400).json({ error: 'perm' });
      }
      await member.roles.add(role).catch(() => null);
      await require('../utils/tempRoles').grantTempRole(req.params.gid, member.id, role.id, ms, req.session.user.username);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e?.message || 'failed' });
    }
  });
  app.delete('/dashboard/api/guilds/:gid/temproles', guard, async (req, res) => {
    const { userId, roleId } = req.query || {};
    if (!userId || !roleId) return res.status(400).json({ error: 'input' });
    try {
      const guild = await client.guilds.fetch(req.params.gid).catch(() => null);
      const member = guild && await guild.members.fetch(String(userId)).catch(() => null);
      if (member) await member.roles.remove(String(roleId)).catch(() => {});
    } catch {}
    await require('../utils/tempRoles').revokeTempRole(req.params.gid, String(userId), String(roleId));
    res.json({ ok: true });
  });

  // Overview + thao tác moderation từ web
  app.get('/dashboard/api/guilds/:gid/overview', guard, async (req, res) => {
    const guild = await client.guilds.fetch(req.params.gid).catch(() => null);
    if (!guild) return res.status(404).json({ error: 'bot-not-in-guild' });
    const channels = await guild.channels.fetch().catch(() => guild.channels.cache);
    const roles = await guild.roles.fetch().catch(() => guild.roles.cache);
    let openTickets = 0;
    try {
      openTickets = Object.values(await require('../utils/tickets').listTickets())
        .filter((t) => t.guildId === req.params.gid && !t.closed).length;
    } catch {}
    let boards = 0;
    try {
      boards = (await require('../utils/roleBoards').listBoards(req.params.gid)).length;
    } catch {}
    let top = [];
    try {
      const levels = require('../utils/levels');
      const lb = await levels.getLeaderboard(req.params.gid, 5);
      top = await Promise.all(lb.map(async (e) => {
        let name = e.userId, avatar = null;
        try { const u = await client.users.fetch(e.userId); name = u.username; avatar = u.displayAvatarURL({ size: 64 }); } catch {}
        let pct = 0;
        try { const need = levels.xpNeeded(e.level); pct = need > 0 ? Math.min(100, Math.round((e.xp / need) * 100)) : 0; } catch {}
        return { userId: e.userId, name, avatar, level: e.level, xp: e.xp, pct };
      }));
    } catch {}
    let toggles = null, activity = [];
    try {
      const st = await require('../utils/guildSettings').getGuildSettings(req.params.gid, { strict: true });
      toggles = overviewToggles(st);
    } catch {}
    try { activity = await require('../utils/activity').list(req.params.gid, 7); } catch {}
    res.json({
      guild: { id: guild.id, name: guild.name, icon: guild.icon, created: guild.createdTimestamp, premiumTier: guild.premiumTier },
      members: guild.memberCount,
      channels: channels?.size ?? 0,
      roles: roles?.size ?? 0,
      openTickets, boards, top, toggles, activity,
      bot: { ready: !!client.isReady?.(), tag: client.user?.tag || null, uptime: client.uptime || 0, ping: Math.round(client.ws?.ping ?? -1), memMB: Math.round(process.memoryUsage().rss / 1048576), guilds: client.guilds.cache.size },
      botPerms: (() => {
        try {
          const p = guild.members.me?.permissions;
          if (!p) return null;
          const want = ['Administrator', 'ManageGuild', 'ManageRoles', 'ManageChannels', 'ViewChannel', 'SendMessages', 'ManageMessages', 'KickMembers', 'BanMembers', 'ModerateMembers', 'ViewAuditLog', 'Connect', 'Speak'];
          const has = {};
          for (const k of want) { try { has[k] = p.has(k); } catch { has[k] = false; } }
          return has;
        } catch { return null; }
      })(),
    });
  });

  // Bật/tắt nhanh trên Overview — nối thẳng vào cài đặt thật của từng module
  app.post('/dashboard/api/guilds/:gid/overview/toggles', guard, async (req, res) => {
    const { key, value } = req.body || {};
    if (typeof value !== 'boolean' || !['leveling','voicexp','starboard','antiraid'].includes(key)) {
      return res.status(400).json({ error: 'Công tắc không hợp lệ.' });
    }
    const gs = require('../utils/guildSettings');
    try {
      const st = await gs.getGuildSettings(req.params.gid, { strict: true });
      const patch = {};
      if (key === 'leveling') patch.levelEnabled = value;
      else if (key === 'voicexp') patch.voiceXpEnabled = value;
      else patch[key] = { ...st[key], enabled: value };
      await gs.saveGuildSettings(req.params.gid, patch);
      res.json({ ok: true, toggles: overviewToggles({ ...st, ...patch }) });
    } catch {
      res.status(503).json({ error: 'Không lưu được cài đặt. Vui lòng thử lại.' });
    }
  });

  // Trình tạo Embed: gửi vào kênh + lưu mẫu dùng lại
  const checkEmbed = (req, res, next) => {
    const b = req.body?.embed || req.body?.data || {};
    if (!messageStyle.validImage(b.image) || !messageStyle.validImage(b.thumbnail)) {
      return res.status(400).json({error:'Logo hoặc ảnh lớn không hợp lệ.'});
    }
    next();
  };
  const cleanEmbed = (b) => ({
    title: String(b?.title || '').slice(0, 256),
    description: String(b?.description || '').slice(0, 4000),
    color: /^#[0-9a-fA-F]{6}$/.test(b?.color || '') ? b.color : '#e0322d',
    image: messageStyle.validImage(b?.image) ? b?.image || '' : '',
    thumbnail: messageStyle.validImage(b?.thumbnail) ? b?.thumbnail || '' : '',
    footer: String(b?.footer || '').slice(0, 200),
    btnLabel: String(b?.btnLabel || '').slice(0, 80),
    btnUrl: /^https?:\/\//.test(b?.btnUrl || '') ? String(b.btnUrl).slice(0, 500) : '',
  });
  app.post('/dashboard/api/guilds/:gid/embed/send', guard, checkEmbed, async (req, res) => {
    try {
      const guild = await client.guilds.fetch(req.params.gid).catch(() => null);
      if (!guild) return res.status(404).json({ error: 'bot-not-in-guild' });
      const ch = await guild.channels.fetch(String(req.body?.channelId || '')).catch(() => null);
      if (!ch?.isTextBased()) return res.status(400).json({ error: 'bad-channel' });
      const d = cleanEmbed(req.body?.embed || {});
      if (!d.title && !d.description && !d.image) return res.status(400).json({ error: 'empty-embed' });
      const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
      const em = new EmbedBuilder().setColor(d.color).setTimestamp();
      if (d.title) em.setTitle(d.title);
      if (d.description) em.setDescription(d.description);
      if (d.image) em.setImage(d.image);
      if (d.thumbnail) em.setThumbnail(d.thumbnail);
      if (d.footer) em.setFooter({ text: d.footer });
      const payload = { embeds: [em] };
      if (d.btnLabel && d.btnUrl) {
        payload.components = [new ActionRowBuilder().addComponents(new ButtonBuilder().setLabel(d.btnLabel).setStyle(ButtonStyle.Link).setURL(d.btnUrl))];
      }
      await ch.send(payload);
      require('../utils/activity').record(req.params.gid, 'embed', `Gửi embed “${(d.title || 'không tiêu đề').slice(0, 60)}” vào #${ch.name}`).catch(() => {});
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e?.message || 'send-failed' }); }
  });
  app.get('/dashboard/api/guilds/:gid/embed/templates', guard, async (req, res) => {
    const st = await require('../utils/guildSettings').getGuildSettings(req.params.gid);
    res.json({ templates: Array.isArray(st.embedTemplates) ? st.embedTemplates : [] });
  });
  app.post('/dashboard/api/guilds/:gid/embed/templates', guard, checkEmbed, async (req, res) => {
    const gs = require('../utils/guildSettings');
    const st = await gs.getGuildSettings(req.params.gid);
    const name = String(req.body?.name || '').slice(0, 60).trim();
    if (!name) return res.status(400).json({ error: 'no-name' });
    let templates = Array.isArray(st.embedTemplates) ? [...st.embedTemplates] : [];
    const item = { name, data: cleanEmbed(req.body?.data || {}) };
    const idx = templates.findIndex((t) => t.name === name);
    if (idx >= 0) templates[idx] = item; else templates.push(item);
    templates = templates.slice(-30);
    await gs.saveGuildSettings(req.params.gid, { embedTemplates: templates });
    res.json({ ok: true, templates });
  });
  app.post('/dashboard/api/guilds/:gid/embed/templates/delete', guard, async (req, res) => {
    const gs = require('../utils/guildSettings');
    const st = await gs.getGuildSettings(req.params.gid);
    const templates = (Array.isArray(st.embedTemplates) ? st.embedTemplates : []).filter((t) => t.name !== String(req.body?.name || ''));
    await gs.saveGuildSettings(req.params.gid, { embedTemplates: templates });
    res.json({ ok: true, templates });
  });

  // Role theo link mời: cấu hình + thống kê người mời
  app.get('/dashboard/api/guilds/:gid/invites', guard, async (req, res) => {
    const guild = await client.guilds.fetch(req.params.gid).catch(() => null);
    if (!guild) return res.status(404).json({ error: 'bot-not-in-guild' });
    const st = await require('../utils/guildSettings').getGuildSettings(req.params.gid);
    const cfg = st.inviteCfg || { enabled: false, rules: [] };
    let invites = [];
    try {
      const inv = await guild.invites.fetch();
      invites = [...inv.values()].map((i) => ({ code: i.code, uses: i.uses || 0, inviter: i.inviter?.username || null }));
    } catch {}
    const stats = await require('../utils/inviteRoles').getStats(req.params.gid);
    const enriched = await Promise.all([...stats].sort((a, b) => b.total - a.total).slice(0, 10).map(async (s) => {
      let name = s.userId;
      try { name = (await client.users.fetch(s.userId)).username; } catch {}
      return { ...s, name };
    }));
    res.json({ cfg, invites, stats: enriched });
  });
  app.put('/dashboard/api/guilds/:gid/invites', guard, async (req, res) => {
    const b = req.body || {};
    const rules = (Array.isArray(b.rules) ? b.rules : []).slice(0, 20)
      .map((r) => ({ code: String(r.code || '').trim(), roleId: String(r.roleId || '') || null }))
      .filter((r) => r.code && r.roleId);
    await require('../utils/guildSettings').saveGuildSettings(req.params.gid, { inviteCfg: { enabled: !!b.enabled, rules } });
    res.json({ ok: true, count: rules.length });
  });

  // Shop bằng Coin (hiển thị bằng /shop, mua bằng /shop buy)
  const cleanShop = (list) => (Array.isArray(list) ? list : []).slice(0, 30).map((it, i) => ({
    id: String(it.id || `item${i + 1}`).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || `item${i + 1}`,
    name: String(it.name || 'Mặt hàng').slice(0, 60),
    price: Math.min(1000000, Math.max(1, parseInt(it.price, 10) || 1)),
    roleId: String(it.roleId || '') || null,
    desc: String(it.desc || '').slice(0, 200),
  })).filter((it) => it.name);
  app.get('/dashboard/api/guilds/:gid/shop', guard, async (req, res) => {
    const st = await require('../utils/guildSettings').getGuildSettings(req.params.gid);
    res.json({ items: Array.isArray(st.shopItems) ? st.shopItems : [] });
  });
  app.put('/dashboard/api/guilds/:gid/shop', guard, async (req, res) => {
    const items = cleanShop(req.body?.items);
    await require('../utils/guildSettings').saveGuildSettings(req.params.gid, { shopItems: items });
    res.json({ ok: true, count: items.length });
  });

  // Xuất / nhập cấu hình server (sao lưu & khôi phục)
  app.get('/dashboard/api/guilds/:gid/config/export', guard, async (req, res) => {
    const gid = req.params.gid;
    const data = { app: 'Bot-RAPTOR', version: 1, guildId: gid, exportedAt: new Date().toISOString() };
    try { data.settings = await require('../utils/guildSettings').getGuildSettings(gid); } catch {}
    try { data.welcome = await require('../utils/welcomeSettings').getWelcomeSettings(gid); } catch {}
    try { data.goodbye = await require('../utils/goodbyeSettings').getGoodbye(gid); } catch {}
    try { data.leaderboard = await require('../utils/leaderboardSettings').getLeaderboardSettings(gid); } catch {}
    try { data.logs = await require('../utils/logSettings').getLogSettings(gid); } catch {}
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="raptor-config-${gid}.json"`);
    res.send(JSON.stringify(data, null, 2));
  });
  app.post('/dashboard/api/guilds/:gid/config/import', guard, async (req, res) => {
    const gid = req.params.gid;
    const d = req.body?.data;
    if (!d || d.app !== 'Bot-RAPTOR') return res.status(400).json({ error: 'bad-file' });
    const done = [];
    const pick = (obj, keys) => {
      const out = {};
      if (obj) for (const k of keys) if (obj[k] !== undefined) out[k] = obj[k];
      return out;
    };
    try {
      if (d.settings) {
        const keys = ['levelLook','ticketLook','automodLook','giveawayLook','starboardLook','musicLook','xpMin', 'xpMax', 'xpCooldownSec', 'levelUpMessage', 'bannedWords', 'logChannelId', 'ticketCategoryId', 'ticketStaffRoleId', 'ticketPanelImageUrl', 'ticketTypes', 'panelTitle', 'panelDescription', 'showClaim', 'showTranscript', 'showRating', 'closeDelaySec', 'archiveCategoryId', 'closeMode', 'autoCloseHours', 'defaultPriority', 'musicDefaultVolume', 'giveawayChannelId', 'giveawayWinners', 'giveawayDuration', 'language', 'timezone', 'prefix', 'levelEnabled', 'voiceXpEnabled', 'voiceXpPerMin', 'levelRoles', 'automod', 'antiraid', 'starboard', 'disabledCommands', 'shopItems', 'inviteCfg', 'embedTemplates'];
        const patch=pick(d.settings, keys);
        for (const key of ['levelEnabled','levelUpMessage']) if (typeof patch[key]!=='boolean') delete patch[key];
        const id=d.settings.levelUpChannelId;
        if (id !== undefined) patch.levelUpChannelId=levelChannel(client?.guilds.cache.get(gid),id)?.id || null;
        await require('../utils/guildSettings').saveGuildSettings(gid, patch);
        done.push('cài đặt chung');
      }
    } catch {}
    try {
      if (d.welcome) {
        const keys = ['look','title','welcomeText','bannerUrl','bannerRainbow','roleChannelId','rulesChannelId','chatChannelId','announceChannelId','acceptRoleId','welcomeButtons','channelId', 'message', 'subheading', 'cardEnabled', 'autoRoleId', 'reactions', 'dmEnabled', 'imageUrl', 'color'];
        await require('../utils/welcomeSettings').saveWelcomeSettings(gid, pick(d.welcome, keys));
        done.push('chào mừng');
      }
    } catch {}
    try {
      if (d.goodbye) {
        const keys = ['look','title','text','imageUrl','color','channelId','message'];
        await require('../utils/goodbyeSettings').saveGoodbye(gid, pick(d.goodbye, keys));
        done.push('tạm biệt');
      }
    } catch {}
    try {
      const lb = require('../utils/leaderboardSettings');
      if (d.leaderboard && typeof lb.saveLeaderboardSettings === 'function') {
        await lb.saveLeaderboardSettings(gid, d.leaderboard);
        done.push('bảng xếp hạng');
      }
    } catch {}
    try {
      if (d.logs) {
        const keys = ['channelId','look','toggles'];
        await require('../utils/logSettings').saveLogSettings(gid, pick(d.logs, keys));
        done.push('nhật ký');
      }
    } catch {}
    if (!done.length) return res.status(400).json({ error: 'nothing-imported' });
    require('../utils/activity').record(gid, 'config', `Nhập cấu hình từ bản sao lưu (${done.join(', ')})`).catch(() => {});
    res.json({ ok: true, done });
  });

  // ===== Kênh voice tạm (kiểu VoiceMaster) =====
  app.get('/dashboard/api/guilds/:gid/tempvoice', guard, async (req, res) => {
    const st = await require('../utils/guildSettings').getGuildSettings(req.params.gid);
    const cfg = st.tempVoiceCfg || {};
    res.json({
      look:cfg.look,
      enabled: !!cfg.enabled,
      generatorId: cfg.generatorId || null,
      categoryId: cfg.categoryId || null,
      nameTpl: cfg.nameTpl || '🎧 Phòng của {user}',
      defaultLimit: Math.max(0, Math.min(99, parseInt(cfg.defaultLimit, 10) || 0)),
      maxPerUser: Math.max(1, Math.min(10, parseInt(cfg.maxPerUser, 10) || 1)),
    });
  });

  app.put('/dashboard/api/guilds/:gid/tempvoice', guard, messageStyle.validate, async (req, res) => {
    const g = req.params.gid;
    const cfg = {
      look:req.body?.look,
      enabled: !!req.body?.enabled,
      generatorId: req.body?.generatorId ? String(req.body.generatorId) : null,
      categoryId: req.body?.categoryId ? String(req.body.categoryId) : null,
      nameTpl: String(req.body?.nameTpl || '🎧 Phòng của {user}').trim().slice(0, 60) || '🎧 Phòng của {user}',
      defaultLimit: Math.max(0, Math.min(99, parseInt(req.body?.defaultLimit, 10) || 0)),
      maxPerUser: Math.max(1, Math.min(10, parseInt(req.body?.maxPerUser, 10) || 1)),
    };
    await require('../utils/guildSettings').saveGuildSettings(g, { tempVoiceCfg: cfg });
    res.json({ ok: true, ...cfg });
  });

  // ===== Hộp gacha =====
  app.get('/dashboard/api/guilds/:gid/gacha', guard, async (req, res) => {
    const st = await require('../utils/guildSettings').getGuildSettings(req.params.gid);
    const cfg = st.gachaCfg || {};
    res.json({ cost: Math.max(1, parseInt(cfg.cost, 10) || 100), prizes: Array.isArray(cfg.prizes) ? cfg.prizes : [] });
  });

  app.put('/dashboard/api/guilds/:gid/gacha', guard, async (req, res) => {
    const g = req.params.gid;
    const cost = Math.max(1, Math.min(1e6, parseInt(req.body?.cost, 10) || 100));
    const prizes = (Array.isArray(req.body?.prizes) ? req.body.prizes : []).slice(0, 20)
      .map((p) => ({ name: String(p?.name ?? '').trim().slice(0, 60), roleId: p?.roleId ? String(p.roleId) : null, weight: Math.max(1, Math.min(1000, parseInt(p?.weight, 10) || 10)) }))
      .filter((p) => p.name);
    await require('../utils/guildSettings').saveGuildSettings(g, { gachaCfg: { cost, prizes } });
    res.json({ ok: true, cost, prizes });
  });

  // ===== Thông báo video TikTok mới qua RSS =====
  app.get('/dashboard/api/guilds/:gid/socialfeed', guard, async (req, res) => {
    const st = await require('../utils/guildSettings').getGuildSettings(req.params.gid);
    const cfg = st.socialFeedCfg || {};
    res.json({ look:cfg.look, enabled: !!cfg.enabled, feedUrl: cfg.feedUrl || 'https://rsshub.app/tiktok/user/phimhayplus38', channelId: cfg.channelId || null });
  });

  app.put('/dashboard/api/guilds/:gid/socialfeed', guard, messageStyle.validate, async (req, res) => {
    const g = req.params.gid;
    const feedUrl = String(req.body?.feedUrl || '').trim().slice(0, 400);
    const cfg = {
      look:req.body?.look,
      enabled: !!req.body?.enabled,
      feedUrl: /^https?:\/\//i.test(feedUrl) ? feedUrl : 'https://rsshub.app/tiktok/user/phimhayplus38',
      channelId: req.body?.channelId ? String(req.body.channelId) : null,
    };
    await require('../utils/guildSettings').saveGuildSettings(g, { socialFeedCfg: cfg });
    res.json({ ok: true, ...cfg });
  });

  // ===== Lọc link lừa đảo =====
  app.get('/dashboard/api/guilds/:gid/scamfilter', guard, async (req, res) => {
    const st = await require('../utils/guildSettings').getGuildSettings(req.params.gid);
    const cfg = st.scamCfg || {};
    res.json({ look:cfg.look, enabled: cfg.enabled !== false, extraDomains: Array.isArray(cfg.extraDomains) ? cfg.extraDomains : [] });
  });

  app.put('/dashboard/api/guilds/:gid/scamfilter', guard, messageStyle.validate, async (req, res) => {
    const g = req.params.gid;
    const extraDomains = (Array.isArray(req.body?.extraDomains) ? req.body.extraDomains : [])
      .map((d) => String(d).toLowerCase().trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter(Boolean).slice(0, 100);
    const cfg = { look:req.body?.look, enabled: req.body?.enabled !== false, extraDomains };
    await require('../utils/guildSettings').saveGuildSettings(g, { scamCfg: cfg });
    res.json({ ok: true, ...cfg });
  });

  app.get('/dashboard/api/owner/operations', async (req,res)=>{
    res.set('Cache-Control','private, no-store');
    const user=req.session?.user;
    if(!user)return res.status(401).json({error:'login'});
    if(!await canListBotGuilds(user))return res.status(403).json({error:'forbidden'});
    try{res.json(await require('../utils/botOperations').snapshot());}
    catch{res.status(503).json({error:'Chưa đọc được trạng thái VPS.'});}
  });

  // Cấu hình máy AI nằm trên VPS chạy bot, không nhận URL hay khóa từ Dashboard.
  app.get('/dashboard/api/guilds/:gid/aichat', guard, async (req, res) => {
    const st = await require('../utils/guildSettings').getGuildSettings(req.params.gid);
    const cfg = require('../utils/aiChat').cfgOf(st);
    res.json({ ...cfg, canMonitor:await canListBotGuilds(req.session.user) });
  });

  app.put('/dashboard/api/guilds/:gid/aichat', guard, messageStyle.validate, async (req, res) => {
    const b = req.body || {};
    const ai=require('../utils/aiChat'), gs=require('../utils/guildSettings');
    const gid=req.params.gid;
    const old=(await gs.getGuildSettings(gid,{strict:true})).aiChatCfg || {};
    const current=ai.cfgOf({aiChatCfg:old});
    if((b.provider !== undefined && b.provider !== 'vps') ||
       ['url','baseUrl','key','apiKey','model'].some(k=>Object.hasOwn(b,k)))
      return res.status(400).json({error:'Nguồn AI do chủ bot cấu hình trên VPS.'});
    if(b.enabled===true && !current.configured)
      return res.status(409).json({error:'Chủ bot chưa cấu hình VPS AI riêng.'});
    const channelId=b.channelId===undefined?old.channelId||null:b.channelId||null;
    if(channelId && channelId!==old.channelId && !levelChannel(client?.guilds.cache.get(gid),channelId))
      return res.status(400).json({error:'Chọn kênh văn bản mà bot có quyền xem và gửi tin.'});
    for(const key of ['memory','actions','enabled']) if(b[key]!==undefined && typeof b[key]!=='boolean')
      return res.status(400).json({error:'Hãy chọn bật hoặc tắt.'});
    const cfg={
      look:b.look===undefined?old.look:b.look,
      enabled:b.enabled??current.enabled,channelId,provider:'vps',
      memory:b.memory??(old.memory!==false),actions:b.actions??(old.actions!==false),
      tone:Object.hasOwn(require('../utils/aiConversation').styles,b.tone)?b.tone:old.tone||'friendly',
      persona:String(b.persona===undefined?old.persona||'':b.persona||'').trim().slice(0,1000)||null,
    };
    await gs.saveGuildSettings(gid,{aiChatCfg:cfg});
    if(!cfg.enabled || !cfg.memory || old.channelId!==channelId || old.provider!==cfg.provider)ai.clearGuild(gid);
    res.json({ ok: true, ...cfg });
  });

  // ===== Khởi động lại bot (từ dashboard) =====
  app.post('/dashboard/api/guilds/:gid/bot/restart', guard, async (req, res) => {
    require('../utils/restartSignal').request();
    console.log(`[ dashboard ] ${req.session.user?.username || '?'} yêu cầu khởi động lại bot từ dashboard.`);
    res.json({ ok: true });
  });

  app.post('/dashboard/api/guilds/:gid/mod', guard, async (req, res) => {
    const b = req.body || {};
    const action = b.action;
    if (!['ban', 'kick', 'timeout', 'unban', 'warn'].includes(action)) return res.status(400).json({ error: 'action' });
    if (!b.userId) return res.status(400).json({ error: 'user' });
    try {
      const guild = await client.guilds.fetch(req.params.gid).catch(() => null);
      if (!guild) return res.status(404).json({ error: 'bot-not-in-guild' });
      const reason = `${String(b.reason || 'Không có lý do').slice(0, 400)} (web: ${req.session.user.username})`;
      if (action === 'unban') {
        await guild.bans.remove(String(b.userId), reason);
        return res.json({ ok: true });
      }
      const member = await guild.members.fetch(String(b.userId)).catch(() => null);
      if (!member) return res.status(400).json({ error: 'not-member' });
      // Thứ bậc: người thao tác trên web cũng không phạt được người có role >= mình / chủ server
      const actor = await guild.members.fetch(req.session.user.id).catch(() => null);
      const hierErr = require('../utils/moderation').checkHierarchy(actor, member, guild, { blockBotTarget: action === 'warn' || action === 'timeout' });
      if (hierErr) return res.status(403).json({ error: 'hierarchy', message: hierErr });
      if (action === 'ban') {
        if (!member.bannable) return res.status(400).json({ error: 'perm' });
        await member.ban({ reason });
      } else if (action === 'kick') {
        if (!member.kickable) return res.status(400).json({ error: 'perm' });
        await member.kick(reason);
      } else if (action === 'timeout') {
        const mins = Math.min(40320, Math.max(1, parseInt(b.minutes, 10) || 10));
        if (!member.moderatable) return res.status(400).json({ error: 'perm' });
        await member.timeout(mins * 60 * 1000, reason);
      } else if (action === 'warn') {
        const { addWarn } = require('../utils/warns');
        const n = await addWarn(req.params.gid, member.id, req.session.user.id, req.session.user.username + ' (web)', String(b.reason || 'Không có lý do'));
        await require('../utils/logger').log(guild, 'warn', {
          title: '⚠️ Warn',
          description: `**User:** ${member.user.tag} (<@${member.id}>)\n**Lần thứ:** ${n}\n**Lý do:** ${String(b.reason || 'Không có lý do')}`,
          color: 0xFEE75C,
          user: member.user,
          moderator: { tag: req.session.user.username + ' (web)', toString: () => req.session.user.username },
        });
      }
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e?.message || 'failed' });
    }
  });

  app.get('/dashboard/api/guilds/:gid/warns', guard, async (req, res) => {
    if (!req.query.userId) return res.status(400).json({ error: 'user' });
    res.json(await require('../utils/warns').listWarns(req.params.gid, String(req.query.userId)));
  });

  // Bật/tắt lệnh theo server (trang Commands)
  app.get('/dashboard/api/guilds/:gid/commands', guard, async (req, res) => {
    const st = await require('../utils/guildSettings').getGuildSettings(req.params.gid, { strict: true }).catch(() => null);
    if (!st) return res.status(503).json({ error: 'Không đọc được cài đặt lệnh.' });
    const off = new Set(Array.isArray(st?.disabledCommands) ? st.disabledCommands : []);
    const list = [...client.commands.values()]
      .map((c) => ({ name: c.data.name, description: c.data.description, group: c.group === 'music' ? 'nhạc' : c.group || 'khác', enabled: !off.has(c.data.name) }))
      .sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
    res.json(list);
  });

  app.put('/dashboard/api/guilds/:gid/commands', guard, async (req, res) => {
    const valid = new Set([...client.commands.values()].map((c) => c.data.name));
    if (!Array.isArray(req.body?.disabled)) return res.status(400).json({ error: 'Thiếu danh sách lệnh.' });
    const disabled = [...new Set(req.body.disabled.filter((n) => valid.has(n)))];
    try {
      await require('../utils/guildSettings').saveGuildSettings(req.params.gid, { disabledCommands: disabled });
      res.json({ ok: true });
    } catch {
      res.status(503).json({ error: 'Không lưu được danh sách lệnh.' });
    }
  });

  // Các phông chữ đã dùng để vẽ thẻ nhạc, phục vụ trực tiếp từ bot.
  app.get('/dashboard/fonts/:name', (req,res) => {
    if (!['Inter.ttf','InterBold.ttf','Barlow.ttf','Lora.ttf'].includes(req.params.name)) return res.sendStatus(404);
    res.sendFile(path.join(__dirname,'../../assets/music',req.params.name),{maxAge:'7d'});
  });

  // --- Pages ---
  app.get('/dashboard', async (req, res) => {
    if (!req.session?.user) {
      if (req.query.open === '1') return res.redirect('/dashboard/login');
      return res.send(views.landing());
    }
    res.set('Cache-Control','private, no-store');
    const ark = require('../ark/service').service;
    const role = await ark.webRole(client, req.session.user.id).catch(() => null)
      || ((await ark.choices(client,req.session.user.id).catch(()=>[])).length ? 'setup' : null);
    res.send(views.home(req.session.user, chooserGuilds(req.session.user), role));
  });
  app.get('/dashboard/logo.jpg', async (req, res) => {
    // Logo nhung trong code (utils/logoData.js, base64) — ban 2026-11-18.
    try {
      const buf = Buffer.from(require('../utils/logoData'), 'base64');
      res.set('Content-Type', 'image/jpeg');
      res.set('Cache-Control', 'public, max-age=3600');
      const small = req.query.size === 'icon' && await assetPreview('logo', buf, 96, 'jpeg');
      return res.send(small || buf);
    } catch {
      return res.sendFile(path.join(__dirname, '..', '..', 'assets', 'raptor-logo.jpg'));
    }
  });
  app.get('/dashboard/:gid', async (req, res) => {
    const allowed = req.session?.user?.guilds?.some(g => g.id === req.params.gid && canManage(g));
    if (!allowed || !(await botInGuild(req.params.gid))) return res.redirect('/dashboard');
    res.send(views.guild(req.params.gid, req.session.user));
  });

  console.log('📊 Dashboard: /dashboard (cần DISCORD_CLIENT_SECRET để login Discord)');
}

module.exports = { mount, setClient, canEditBotProfile, validateBotUsername, sniffImage, imageBufferToDataUri, botOwnerId, botOwnerIds, isBotOwner, collectOwnerIds };
