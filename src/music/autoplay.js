// Tự phát nối tiếp (/autoplay): khi hàng chờ cạn (EmptyQueue trong voiceGuard.js)
// mà server đang BẬT chế độ này, bot tự tìm bài liên quan tới bài vừa nghe
// (cùng máy tìm với gợi ý liên quan trong suggest.js) và phát tiếp — miễn là
// vẫn còn người thật trong kênh voice. Trạng thái bật/tắt lưu theo server ở
// guildSettings.musicAutoplay (mặc định TẮT).

const { embed } = require('../utils/embeds');
const { playerOf } = require('./helpers');
const { findRelatedTracks, playUrl } = require('./suggest');
const history = require('./history');

const MAX_FAILS = 3; // 3 lần phát lỗi liên tiếp thì ngừng thử cho tới khi có bài phát thành công
const inFlight = new Set(); // guildId đang xử lý 1 lượt Empty — chống sự kiện chồng nhau phát 2 bài
const failCounts = new Map(); // guildId -> số lần phát lỗi liên tiếp

// ── Quyết định thuần (có test: raptor-harness/test-music-autoplay.js) ──────
function decideAutoplay({ enabled, humans, hasLast, inFlight: flying, fails } = {}) {
  if (!enabled) return { action: 'skip', reason: 'off' };
  if (flying) return { action: 'skip', reason: 'in-flight' };
  if ((fails || 0) >= MAX_FAILS) return { action: 'skip', reason: 'fail-cap' };
  if (!humans) return { action: 'skip', reason: 'no-humans' };
  if (!hasLast) return { action: 'skip', reason: 'no-last-track' };
  return { action: 'play' };
}

// Đếm người thật (không tính bot) đang ở kênh voice của bot
function countHumans(queue) {
  try {
    const members = queue?.channel?.members;
    if (!members) return 0;
    const arr = typeof members.values === 'function' ? [...members.values()] : [];
    return arr.filter((m) => m && !m.user?.bot).length;
  } catch { return 0; }
}

// Thử tự phát 1 bài khi hàng chờ cạn. Trả true nếu đã bắt đầu phát được bài mới
// (index.js dùng để huỷ hẹn giờ rời kênh + không báo "hết nhạc").
async function tryAutoplay(client, queue) {
  const guildId = queue?.guild?.id;
  if (!guildId) return false;
  if (inFlight.has(guildId)) return false;
  inFlight.add(guildId); // giữ cờ TRƯỚC mọi await để lượt Empty chồng nhau bị chặn ngay
  try {
    const player = queue?.player || playerOf(client);
    if (!player?.search) return false;
    const st = await require('../utils/guildSettings').getGuildSettings(guildId, { strict: true });
    if (st.maintenanceGroups?.includes('music') || st.disabledCommands?.includes('play')) return false;
    const radio = require('./radio');
    if (radio.current(guildId)) {
      if (st.disabledCommands?.includes('radio')) { radio.stop(guildId); return false; }
      return await radio.resume(client, queue);
    }
    if (st.disabledCommands?.includes('autoplay')) return false;
    const entries = await history.list(guildId).catch(() => []);
    const last = entries[0] || null;
    const decision = decideAutoplay({
      enabled: st.musicAutoplay === true,
      humans: countHumans(queue) > 0,
      hasLast: !!last?.url,
      inFlight: false, // cờ đang do chính lượt này giữ — lượt chồng đã bị chặn ở trên
      fails: failCounts.get(guildId) || 0,
    });
    if (decision.action !== 'play') return false;
    const related = await findRelatedTracks(player, last, 3);
    const recent = history.recentUrls(entries, 10);
    const pick = related.find((t) => t?.url && !recent.has(t.url));
    if (!pick) return false; // không có bài liên quan mới — dừng, không tính là lỗi
    // Khi tìm xong có thể đã có người gọi bài mới hoặc dùng /disconnect.
    if (queue.deleted || queue.isPlaying() || queue.tracks.size || !countHumans(queue)) return false;
    const textChannel = queue.metadata?.channel || null;
    await playUrl(player, {
      voiceChannel: queue.channel,
      url: pick.url,
      knownTrack: pick,
      requestedBy: client?.user || undefined,
      textChannel,
      guildId,
    });
    failCounts.set(guildId, 0);
    if (textChannel?.send) {
      await textChannel.send({
        embeds: [embed({ description: `🔁 Tự phát nối tiếp: **${pick.title}** — ${pick.author} • ${pick.duration}` })],
      }).catch(() => {});
    }
    return true;
  } catch (e) {
    failCounts.set(guildId, (failCounts.get(guildId) || 0) + 1);
    console.error('[autoplay]', guildId, e?.message);
    return false;
  } finally {
    inFlight.delete(guildId);
  }
}

module.exports = {
  tryAutoplay,
  decideAutoplay,
  countHumans,
  MAX_FAILS,
  // Cho test
  _inFlight: inFlight,
  _failCounts: failCounts,
};
