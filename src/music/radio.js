const { QueryType, QueueRepeatMode } = require('discord-player');
const { musicAvailable } = require('../utils/commandPolicy');
const sessions = new Map();
const genres = {
  lofi: 'Lo-fi', vpop: 'V-Pop', edm: 'EDM', chill: 'Chill', acoustic: 'Acoustic',
  remix: 'Việt Remix', jazz: 'Jazz', kpop: 'K-Pop',
};
const genreTerms = {
  lofi: ['lofi study beats', 'lofi night', 'lofi piano'],
  remix: ['viet remix', 'vinahouse remix', 'nhạc trẻ remix'],
  vpop: ['Vpop', 'nhạc trẻ', 'nhạc Việt'],
};
function stop(gid, queue) {
  const session = sessions.get(gid);
  if (!queue || session?.queue === queue) sessions.delete(gid);
}
function current(gid) { return genres[sessions.get(gid)?.genre]; }

async function next(client, session) {
  const { gid, voice, user, text, genre } = session;
  const q = session.queue;
  const valid = () => sessions.get(gid) === session && (!q || (!q.deleted && q.channel?.id === voice.id &&
    client.player.nodes.get(gid) === q && !q.isPlaying() && !q.tracks.size)) &&
    [...voice.members.values()].some(m => !m.user.bot && (session.started || m.id === user.id));
  if (session.busy || !valid()) return false;
  session.busy = true;
  try {
    if (!(await musicAvailable(gid))) return false;
    const terms = genreTerms[genre] || [genres[genre], genres[genre] + ' mix', genres[genre] + ' music'];
    const result = await client.player.search(terms[session.turn++ % terms.length],
      { requestedBy: user, searchEngine: QueryType.SOUNDCLOUD_SEARCH });
    const pool = (result?.tracks || []).filter(t => t.url && t.source === 'soundcloud' && t.url !== session.last);
    const fresh = pool.filter(t => !session.recent.includes(t.url));
    const choices = fresh.length ? fresh : pool;
    const pick = choices[Math.floor(Math.random() * choices.length)];
    if (!pick || !valid() || (!q && client.player.nodes.get(gid))) return false;
    // Dùng Track đã tìm được để không tìm lại URL sau khi người nghe rời phòng.
    const res = await client.player.play(voice, pick, {
      requestedBy: user, nodeOptions: { metadata: { channel: text } },
    });
    if (res.track?.raw?.playbackError) return false;
    if (sessions.get(gid) !== session || !res.queue || res.queue.deleted) return false;
    session.queue = res.queue;
    session.started = true;
    session.last = pick.url;
    session.recent = [...session.recent.slice(-9), pick.url];
    return true;
  } finally { session.busy = false; }
}

async function start(client, i, voice, genre) {
  const gid = i.guildId;
  const queue = client.player.nodes.get(gid);
  const session = { gid, voice, genre, queue, user: i.user, text: i.channel, turn: 0, recent: [] };
  sessions.set(gid, session);
  let ok = false;
  try {
    if (queue?.isPlaying() || queue?.tracks.size) {
      queue.setRepeatMode(QueueRepeatMode.OFF);
      session.started = true;
      ok = true;
      return true;
    }
    queue?.setRepeatMode(QueueRepeatMode.OFF);
    ok = await next(client, session);
    return ok;
  } finally {
    if (!ok && sessions.get(gid) === session) stop(gid);
  }
}

async function resume(client, q) {
  const gid = q.guild.id;
  const session = sessions.get(gid);
  if (!session || session.queue !== q) return false;
  const ok = await next(client, session).catch(() => false);
  if (!ok && sessions.get(gid) === session) {
    stop(gid);
    q.metadata?.channel?.send('📻 Radio đã dừng. Kiểm tra người nghe và nguồn SoundCloud.').catch(() => {});
  }
  return ok;
}
module.exports = { genres, start, stop, current, resume, selected: gid => sessions.get(gid)?.genre || 'off' };
