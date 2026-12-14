// Tự động rời voice khi không còn ai (kèm thời gian chờ để người ta quay lại).
const { GuildQueueEvent } = require('discord-player');
const { logMusicEvent } = require('./diag');

const ALONE_TIMEOUT_MS = 60_000;
const room = require('./room');
const stay = gid => require('../utils/guildSettings').lastKnown(gid)?.musicStay === true;
function resumeTimers(client, guild) {
  watchAlone(client, guild);
  const q = client.player?.nodes.get(guild.id);
  if (!q || q.currentTrack || q.tracks.size) return;
  setTimeout(() => {
    if (!stay(guild.id) && client.player.nodes.get(guild.id) === q && !q.currentTrack && !q.tracks.size && !q.isPlaying()) {
      leaveVoice(q, 'Đã tắt chế độ voice 24/7 và hàng chờ đang trống.');
    }
  }, ALONE_TIMEOUT_MS).unref();
}
const timers = new Map(); // guildId -> timeout
const leaveReasons = new WeakMap();

function leaveVoice(queue, reason) {
  leaveReasons.set(queue, reason);
  queue.delete();
  require('./suggest').cancelPending(queue.guild.id);
}

function registerVoiceGuard(client, musicPersist, autoplay) {
  const { player } = client;
  const idleTimers = new WeakMap();

  function cancelIdle(queue) {
    clearTimeout(idleTimers.get(queue));
    idleTimers.delete(queue);
  }

  // discord-player 7 mặc định ngắt kết nối ngay khi hết bài hoặc hết người.
  // Dùng chung chính sách này cho /play, playlist, lịch sử và khôi phục.
  player.events.on(GuildQueueEvent.QueueCreate, (queue) => {
    room.install(queue);
    queue.options.leaveOnEnd = false;
    queue.options.leaveOnEmpty = false;
    queue.options.leaveOnEndCooldown = ALONE_TIMEOUT_MS;
    queue.options.leaveOnEmptyCooldown = ALONE_TIMEOUT_MS;
  });
  player.events.on(GuildQueueEvent.AudioTrackAdd, cancelIdle);
  player.events.on(GuildQueueEvent.AudioTracksAdd, cancelIdle);
  player.events.on(GuildQueueEvent.PlayerStart, cancelIdle);
  player.events.on(GuildQueueEvent.PlayerStart, room.reset);
  player.events.on(GuildQueueEvent.QueueDelete, (queue) => {
    room.cancelSleep(queue);
    cancelIdle(queue);
    require('./radio').stop(queue.guild.id, queue);
    cancelAloneTimer(queue.guild.id);
    logMusicEvent({
      type: 'disconnect', guildId: queue.guild.id,
      detail: leaveReasons.get(queue) || 'Hàng chờ đã đóng hoặc bot mất kết nối voice.',
    });
    leaveReasons.delete(queue);
  });
  player.events.on(GuildQueueEvent.ConnectionDestroyed, (queue) => {
    logMusicEvent({ type: 'disconnect', guildId: queue.guild.id, detail: 'Kết nối voice bị hủy.' });
  });
  player.events.on(GuildQueueEvent.EmptyQueue, async (queue) => {
    const gid = queue.guild.id;
    if (queue.deleted || player.nodes.get(gid) !== queue || idleTimers.has(queue)) return;
    musicPersist.clear(gid);
    const timer = setTimeout(() => {
      if (idleTimers.get(queue) !== timer) return;
      idleTimers.delete(queue);
      if (stay(gid) || player.nodes.get(gid) !== queue || queue.isPlaying() || queue.tracks.size || queue.currentTrack) return;
      leaveVoice(queue, 'Hàng chờ đã trống 60 giây.');
    }, ALONE_TIMEOUT_MS);
    timer.unref?.();
    idleTimers.set(queue, timer);
    const started = await autoplay.tryAutoplay(client, queue).catch(() => false);
    if (idleTimers.get(queue) !== timer) return;
    if (started) return cancelIdle(queue);
    if (stay(gid) || require('./board').enabled(gid)) return;
    queue.metadata?.channel?.send('📭 Hết nhạc. Bot sẽ rời phòng sau 60 giây nếu chưa có bài mới.').catch(() => {});
  });
}

function aloneTimerKey(guildId) {
  return `alone:${guildId}`;
}

function cancelAloneTimer(guildId) {
  const t = timers.get(aloneTimerKey(guildId));
  if (t) {
    clearTimeout(t);
    timers.delete(aloneTimerKey(guildId));
  }
}

// Gọi mỗi khi voiceStateUpdate: còn người thật thì hủy hẹn, hết người thì hẹn rời.
function watchAlone(client, guild) {
  const gid = guild.id;
  const me = guild.members.me?.voice?.channel;
  if (!me || stay(gid)) {
    cancelAloneTimer(gid);
    return;
  }
  const humansLeft = me.members.filter((m) => !m.user.bot).size;
  if (humansLeft > 0) {
    cancelAloneTimer(gid);
    return;
  }
  if (timers.has(aloneTimerKey(gid))) return; // đã hẹn rồi
  console.log(`[voice] không còn ai ở ${me.name}, rời sau 60s nếu không ai vào...`);
  timers.set(
    aloneTimerKey(gid),
    setTimeout(() => {
      timers.delete(aloneTimerKey(gid));
      try {
        const queue = client?.player?.nodes?.get(gid);
        const stillAlone = (() => {
          const g = client?.guilds?.cache?.get(gid);
          const vc = g?.members?.me?.voice?.channel;
          return vc && vc.members.filter((m) => !m.user.bot).size === 0;
        })();
        if (stay(gid) || !stillAlone) return;
        const textCh = queue?.metadata?.channel;
        if (queue?.delete) leaveVoice(queue, 'Phòng voice không còn người nghe trong 60 giây.');
        textCh?.send?.('👋 Không còn ai trong voice nên bot out nhé!')?.catch?.(() => {});
      } catch {}
    }, ALONE_TIMEOUT_MS)
  );
  if (timers.get(aloneTimerKey(gid))?.unref) timers.get(aloneTimerKey(gid)).unref();
}

module.exports = { resumeTimers, registerVoiceGuard, leaveVoice, watchAlone, cancelAloneTimer, ALONE_TIMEOUT_MS };
