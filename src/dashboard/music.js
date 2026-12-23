const path = require('node:path');
const { hash } = require('node:crypto');
const ops = require('../utils/operations');
const settings = require('../utils/guildSettings');
const { choices } = require('../music/art');
const {preview: assetPreview} = require('./thumbnails');
const tools = require('./musicTools');
const { reason } = require('../utils/commandPolicy');
const advice = {
  player: 'Thử /musiccheck, kiểm tra nguồn và quyền nói.',
  stalled: 'Kiểm tra mạng và thử nguồn SoundCloud.',
  recovery: 'Thử lại với bài khác, rồi chạy /diagnose.',
  gateway: 'Kiểm tra kết nối tới Discord và độ trễ.',
  db: 'Kiểm tra Atlas và kết nối mạng.',
  storage: 'Kiểm tra kết nối dữ liệu và quyền ghi thư mục data.',
  ai: 'Kiểm tra nhà cung cấp và trạng thái bằng /ai status.',
  component: 'Mở lại /help và kiểm tra quyền gửi, sửa tin nhắn.',
  service: 'Xem tác vụ đang thử lại trong /diagnose.',
};
function history(gid) {
  const entries = ops.recent(gid).map(e => ({ at: e.at, text: e.text, advice: advice[e.code] || 'Dùng /diagnose và /errorlog để kiểm tra.' }));
  const diag = require('../music/diag').recentMusicEvents(100);
  const { explain } = require('../music/errors');
  for (const e of diag) {
    if (e?.guildId !== gid || !['error','playerError','stream-dead'].includes(e.type)) continue;
    entries.push({ at: e.ts, text: 'Nguồn nhạc gặp lỗi', advice: explain(String(e.detail || '')) });
  }
  return entries.sort((a,b) => b.at - a.at).slice(0,12);
}
let cpu = process.cpuUsage(), start = performance.now(), percent = 0;
function health(client, gid) {
  const now = performance.now();
  if (now - start > 1000) {
    const next = process.cpuUsage();
    percent = Math.round((next.user + next.system - cpu.user - cpu.system) / (now - start)) / 10;
    cpu = next;
    start = now;
  }
  const db = require('../db');
  return {
    cpu: percent, ram: Math.round(process.memoryUsage().rss / 1048576), ping: client.ws?.ping ?? -1,
    services: [
      client.isReady() ? 'Discord · 🟢 đã kết nối' : 'Discord · 🔴 mất kết nối',
      db.isMongo() ? ('MongoDB · ' + (db.mongoose.connection.readyState === 1 ? '🟢 đã kết nối' : '🔴 mất kết nối')) :
        'JSON · lưu trên máy chủ',
      ...ops.serviceStatus(),
    ],
    errors: history(gid),
  };
}
function revision(q) {
  return hash('sha256', JSON.stringify([q.currentTrack?.id, ...q.tracks.toArray().map(t => t.id)]));
}
function state(client, gid) {
  const q = client.player?.nodes.get(gid);
  const cur = q?.currentTrack?.bridgedTrack || q?.currentTrack;
  const ts = cur && q.node.getTimestamp();
  const info = t => ({ title: String(t.cleanTitle || t.title || 'Bài hát').slice(0,180), author: t.author, duration: t.duration });
  return {
    playing: Boolean(cur), current: cur ? info(cur) : null,
    channel: q?.channel?.name, voice: q?.channel?.name || null, volume: q?.node.volume, paused: q?.node.isPaused(),
    position: ts?.current?.label, progress: ts?.progress, version: q ? revision(q) : '',
    queue: q?.tracks.toArray().slice(0,100).map(info) || [], queueCount: q?.tracks.size || 0,
    health: health(client, gid),
  };
}
function options(body, guild) {
  if (!choices.some(c => c.value === body.musicTheme)) return null;
  if (body.musicDjRoleId !== null && (typeof body.musicDjRoleId !== 'string' || body.musicDjRoleId === guild.id ||
      !guild.roles.cache.has(body.musicDjRoleId))) return null;
  if (!Number.isInteger(body.musicMemberLimit) || body.musicMemberLimit < 0 || body.musicMemberLimit > 50) return null;
  if (body.musicDefaultVolume !== null && (!Number.isInteger(body.musicDefaultVolume) || body.musicDefaultVolume < 0 || body.musicDefaultVolume > 100)) return null;
  const bool = ['musicPreventDuplicates','musicStay','musicVote'];
  if (bool.some(k => typeof body[k] !== 'boolean')) return null;
  return Object.fromEntries(['musicTheme','musicDjRoleId','musicDefaultVolume','musicMemberLimit', ...bool].map(k => [k,body[k]]));
}
function move(q, { version, from, to }) {
  const size = Math.min(q.tracks.size, 100);
  if (!version || version !== revision(q) || ![from,to].every(x => Number.isInteger(x) && x >= 0 && x < size)) return false;
  if (from !== to) q.node.move(from, to);
  return true;
}
function sameSite(req, res, next) {
  if (!req.is('application/json') || req.get('X-Raptor-Action') !== 'music' ||
      (req.get('Sec-Fetch-Site') && req.get('Sec-Fetch-Site') !== 'same-origin')) {
    return res.status(403).json({ error: 'Yêu cầu không hợp lệ.' });
  }
  next();
}
function mount(app, guard, getClient) {
  const root = '/dashboard/api/guilds/:gid/music';
  app.get('/dashboard/music-art/:key', async (req,res) => {
    const key = req.params.key;
    if (!choices.some(c => c.value === key)) return res.sendStatus(404);
    res.set('Cache-Control','public, max-age=86400');
    const file = path.join(__dirname, '../../assets/music', key + '.webp');
    const width = req.query.size === 'thumb' ? 160 : req.query.size === 'mobile' ? 600 : 0;
    if (width) {
      const small = await assetPreview(key, file, width);
      if (small) return res.type('image/webp').send(small);
    }
    res.sendFile(file);
  });
  // Kết xuất đúng thẻ của bot. Không lưu giao diện hay sửa tin nhắn.
  app.get(root + '/preview/:theme', guard, async (req,res) => {
    const {gid,theme}=req.params;
    if (!choices.some(c=>c.value===theme)) return res.sendStatus(404);
    try {
      const q=getClient().player?.nodes.get(gid);
      const image=await require('../music/art').image(theme,q);
      res.set('Cache-Control','private, no-store').type('image/webp').send(image);
    } catch { res.sendStatus(503); }
  });
  tools.mount(app, root, guard, sameSite, getClient, revision);
  app.get(root, guard, async (req, res) => {
    const gid = req.params.gid, client = getClient();
    const st = await settings.getGuildSettings(gid, { strict:true });
    const q = client.player?.nodes.get(gid);
    res.set('Cache-Control','no-store').json({ musicTheme:st.musicTheme || 'galaxy', ...state(client,gid), ...tools.details(q,gid,req.session?.user?.id,st) });
  });
  app.put(root + '/settings', guard, sameSite, require('../utils/messageStyle').validate, async (req,res) => {
    const gid = req.params.gid, client = getClient(), guild = client.guilds.cache.get(gid);
    if (!guild) return res.status(404).json({ error: 'Không tìm thấy máy chủ.' });
    const patch = options(req.body || {}, guild);
    if (!patch) return res.status(400).json({ error: 'Kiểm tra vai trò, giao diện, giới hạn và âm lượng.' });
    const st = await settings.getGuildSettings(gid, { strict:true });
    const names = ['musicsettings'];
    if (req.body.musicLook !== undefined) patch.musicLook=req.body.musicLook;
    const changedLook=patch.musicLook !== undefined && JSON.stringify(patch.musicLook) !== JSON.stringify(st.musicLook || null);
    if (patch.musicTheme !== (st.musicTheme || 'galaxy') || changedLook) names.push('theme');
    for (const name of names) {
      const why = reason(st, { group:'music', data:{ name } });
      if (why) return res.status(403).json({ error:why });
    }
    await settings.saveGuildSettings(gid, patch);
    if (!patch.musicStay) require('../music/voiceGuard').resumeTimers(client, guild);
    if (require('../music/board').enabled(gid)) require('../music/board').refresh(client, guild);
    res.json({ ok: true });
  });
  app.post(root + '/:action', guard, sameSite, async (req, res) => {
    const { gid, action } = req.params, client = getClient();
    const names = { pause:'pause', resume:'resume', skip:'skip', volume:'volume', stop:'disconnect', move:'shuffle', previous:'previous' };
    if (!Object.hasOwn(names, action)) return res.status(400).json({ error: 'Thao tác không hợp lệ.' });
    const st = await settings.getGuildSettings(gid, { strict: true });
    const why = reason(st, { group:'music', data:{ name: names[action] } });
    if (why) return res.status(403).json({ error: why });
    const q = client.player?.nodes.get(gid), body = req.body || {};
    if (!q) return res.status(409).json({ error: 'Chưa có hàng chờ.' });
    if (body.version !== revision(q)) return res.status(409).json({ error: 'Danh sách đã thay đổi. Hãy thử lại.' });
    if (require('../music/monitor').inTransition(q) && action !== 'stop') return res.status(409).json({ error: 'Đang đổi luồng.' });
    try {
      if (action === 'move') {
        if (!move(q, body)) return res.status(400).json({ error: 'Vị trí không hợp lệ.' });
      } else if (action === 'stop') {
        require('../music/radio').stop(gid);
        require('../music/voiceGuard').leaveVoice(q, 'Quản trị viên ngắt trên Dashboard.');
        if (!await require('../utils/musicPersist').clear(gid)) throw Error('clear');
      } else if (action === 'volume') {
        if (!Number.isInteger(body.volume) || body.volume < 0 || body.volume > 100) return res.status(400).json({ error: 'Âm lượng từ 0 đến 100.' });
        if (q.node.setVolume(body.volume) === false) throw Error('volume');
      } else if (action === 'previous') await q.history.previous();
      else if (action === 'skip') {
        if (q.currentTrack?.raw) delete q.currentTrack.raw.interrupted;
        if (!q.node.skip()) throw Error('skip');
      } else if (!q.node.setPaused(action === 'pause')) throw Error('pause');
      if (!q.deleted && action !== 'stop') client.saveMusicQueue?.(q);
      res.json({ ok: true });
    } catch {
      ops.report(client,'player',gid,'dashboard');
      res.status(409).json({ error: 'Chưa hoàn tất thao tác. Kiểm tra trạng thái phát và lịch sử.' });
    }
  });
}
module.exports = { mount, move, revision, state, options, sameSite };
