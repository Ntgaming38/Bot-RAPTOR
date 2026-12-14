const { GuildQueueEvent } = require('discord-player');
const ops = require('../utils/operations');
const collection = require('./collection');

const STALL_MS = 30_000;
const busy = new WeakSet();
function inTransition(q) { return busy.has(q) || q.isTransitioning?.(); }
async function changeStream(q, fn) {
  if (inTransition(q)) return false;
  busy.add(q);
  const original = q.currentTrack;
  try {
    const ok = await fn();
    return !!ok && !q.deleted && original === q.currentTrack && !original?.raw?.playbackError;
  } finally { busy.delete(q); }
}

function listeners(q) {
  return [...(q.channel?.members?.values?.() || [])].filter(m => !m.user?.bot && !m.voice?.deaf).map(m => m.id);
}

function register(client, store = collection, now = Date.now) {
  const { events } = client.player;
  const active = new Map();
  const retried = new WeakSet();
  function record(q, state, count, elapsed) {
    const ids = listeners(q);
    store.log(q.guild.id, state.track, count, elapsed, ids)
      .catch(() => ops.report(client, 'storage', q.guild.id, 'musicstats'));
  }
  function begin(q, track) {
    const t = now();
    const replay = retried.delete(track);
    const state = { track, attempts: replay ? 1 : 0, at: t, lastMove: t, position: q.node.streamTime || 0 };
    active.set(q, state);
    if (!replay) record(q, state, 1, 0);
  }
  function sample(q, state) {
    const t = now();
    const position = q.node.streamTime || 0;
    // Dùng số ms thực sự đi qua đầu phát, không tính bước nhảy khi tua.
    const elapsed = Math.max(0, Math.min(position - state.position, t - state.at));
    if (elapsed > 0) record(q, state, 0, elapsed);
    if (position !== state.position || q.node.isPaused() || inTransition(q)) state.lastMove = t;
    state.position = position;
    state.at = t;
  }
  function finish(q, track) {
    const state = active.get(q);
    if (!state || (track && state.track !== track)) return;
    sample(q, state);
    // yt-dlp có thể chết giữa bài nhưng FFmpeg chỉ phát sự kiện kết thúc.
    // v7 chọn bài tiếp ngay sau PlayerFinish, vì vậy cần chèn đồng bộ ở đây.
    if (track?.raw?.interrupted && !state.attempts && !q.repeatMode && !inTransition(q) && valid(q, state)) {
      delete track.raw.interrupted;
      try {
        q.insertTrack(track, 0);
        retried.add(track);
        notify(q, '🔄 Nguồn nhạc ngắt giữa chừng. Bot sẽ thử phát lại bài một lần.');
      } catch { ops.report(client, 'recovery', q.guild.id); }
    }
    active.delete(q);
  }
  function notify(q, content) {
    q.metadata?.channel?.send?.({ content, allowedMentions: { parse: [] } })?.catch(() => {});
  }
  function valid(q, s) {
    return active.get(q) === s && !q.deleted && q.currentTrack === s.track &&
      client.player.nodes.get(q.guild.id) === q && !q.node.isPaused() && listeners(q).length > 0;
  }
  async function recover(q, track, stalled = false) {
    const s = active.get(q);
    if (!s || s.track !== track || !valid(q, s) || inTransition(q) || track?.raw?.playbackError) return false;
    if (stalled) ops.report(client, 'stalled', q.guild.id);
    // Chỉ thử một lần cho mỗi lượt phát. Không tạo lại hàng chờ đã bị xóa.
    if (s.attempts++ === 0) {
      const pos = Math.max(0, (q.node.playbackTime || 0) - 1000);
      notify(q, '🔄 Âm thanh bị gián đoạn. Đang thử nối lại…');
      const ok = await changeStream(q, () => q.filters.triggerReplay(pos)).catch(() => false);
      if (!valid(q, s)) return false;
      s.lastMove = now();
      s.position = q.node.streamTime || 0;
      s.at = s.lastMove;
      if (ok) return true;
      // v7 tự chuyển bài khi trình trích xuất đã báo lỗi.
      if (track.raw?.playbackError) return false;
    }
    ops.report(client, 'recovery', q.guild.id);
    notify(q, '⚠️ Không khôi phục được âm thanh. Bỏ qua bài này. Dùng /musiccheck để kiểm tra.');
    if (valid(q, s)) q.node.skip();
    return false;
  }
  function tick() {
    for (const [q, s] of active) {
      if (q.deleted || q.currentTrack !== s.track) { active.delete(q); continue; }
      sample(q, s);
      if (now() - s.lastMove >= STALL_MS && !q.node.isPaused() && !inTransition(q)) {
        recover(q, s.track, true).catch(() => ops.report(client, 'recovery', q.guild.id));
      }
    }
  }
  events.on(GuildQueueEvent.PlayerStart, begin);
  events.on(GuildQueueEvent.PlayerFinish, finish);
  events.on(GuildQueueEvent.QueueDelete, q => finish(q));
  events.on(GuildQueueEvent.PlayerPause, q => { const s = active.get(q); if (s) sample(q, s); });
  events.on(GuildQueueEvent.PlayerResume, q => { const s = active.get(q); if (s) s.lastMove = now(); });
  events.on(GuildQueueEvent.PlayerTrigger, (q, track, reason) => {
    const s = active.get(q);
    if (reason === 'filters' && s?.track === track) {
      s.at = s.lastMove = now();
      s.position = q.node.streamTime || 0;
    }
  });
  const job = ops.supervise(client, 'Audio', tick, 10_000);
  return { recover, tick, stop: job.stop };
}

module.exports = { register, changeStream, inTransition, STALL_MS };
