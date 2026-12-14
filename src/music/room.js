const { PermissionFlagsBits: P } = require('discord.js');
const settings = require('../utils/guildSettings');
const ballots = new WeakMap(), timers = new WeakMap();
const controls = new Set(['previous','pause','resume','disconnect','seek','volume','clearqueue','shuffle','remove','radio','autoplay','loop','equalizer','sleep']);
function privileged(i, st) {
  return Boolean(i.memberPermissions?.has(P.ManageGuild) ||
    (st?.musicDjRoleId && i.member?.roles?.cache?.has(st.musicDjRoleId)));
}
function restriction(i, name, st) {
  if (!st?.musicDjRoleId || !controls.has(name) || privileged(i, st)) return null;
  return 'Chỉ DJ hoặc người có quyền Quản lý máy chủ được điều khiển nhạc. Bạn có thể dùng /voteskip.';
}
function reset(q) { ballots.delete(q); }
function voters(q) {
  return new Set([...(q?.channel?.members?.values() || [])].filter(m => !m.user.bot).map(m => m.id));
}
function ballot(q, userId) {
  const members = voters(q);
  const poll = ballots.get(q);
  const valid = poll && poll.track === q?.currentTrack ? [...poll.votes].filter(id => members.has(id)) : [];
  return { votes: valid.length, needed: Math.floor(members.size / 2) + 1, listeners: members.size,
    joined: members.has(userId), voted: valid.includes(userId) };
}
async function vote(q, userId) {
  const track = q?.currentTrack;
  const members = voters(q);
  if (!track || !members.has(userId)) return 'Bạn cần đang nghe bài này trong cùng phòng voice.';
  if (require('./monitor').inTransition(q)) return 'Đang đổi luồng, hãy thử lại sau.';
  let poll = ballots.get(q);
  if (poll?.track !== track) ballots.set(q, poll = { track, votes: new Set() });
  if (poll.busy) return 'Đang chuyển bài.';
  for (const id of poll.votes) if (!members.has(id)) poll.votes.delete(id);
  poll.votes.add(userId);
  const need = Math.floor(members.size / 2) + 1;
  const status = 'Bỏ qua bài · **' + poll.votes.size + '/' + need + '** phiếu.';
  if (poll.votes.size < need) return status;
  poll.busy = true;
  try {
    if (track.raw) delete track.raw.interrupted;
    if (await q.node.skip() === false) throw Error('skip');
    return status + ' Đã chuyển bài.';
  } catch { poll.busy = false; return 'Chưa thể bỏ qua bài, hãy thử lại.'; }
}
function identity(t) {
  try {
    const u = new URL(t.url);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    const id = host === 'youtu.be' ? u.pathname.slice(1) :
      host === 'youtube.com' ? u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|live|embed)\/([^/?]+)/)?.[1] : null;
    if (id) return 'yt:' + id;
    if (host === 'soundcloud.com') return 'sc:' + u.pathname.replace(/\/$/, '');
    u.hash = '';
    return u.href;
  } catch { return t.url || null; }
}
function guardTracks(q, input, st) {
  if (!st) return;
  const list = Array.isArray(input) ? input : Array.isArray(input?.tracks) ? input.tracks : [input];
  const waiting = q.tracks.toArray();
  const counts = new Map(), known = new Set();
  const limit = st.musicMemberLimit ?? 5;
  for (const t of waiting) {
    const id = t.requestedBy?.id;
    counts.set(id, (counts.get(id) || 0) + 1);
    known.add(identity(t));
  }
  if (q.currentTrack) known.add(identity(q.currentTrack));
  function refuse(message) { throw Object.assign(new Error(message), { code: 'MUSIC_LIMIT' }); }
  for (const t of list) {
    const user = t?.requestedBy;
    if (!user || user.bot) continue;
    const member = q.guild.members?.cache?.get(user.id);
    if (privileged({ member, memberPermissions: member?.permissions }, st)) continue;
    const key = identity(t);
    if (st.musicPreventDuplicates !== false && key && known.has(key)) refuse('Bài này đang phát hoặc đã có trong hàng chờ.');
    known.add(key);
    const n = (counts.get(user.id) || 0) + 1;
    if (limit && n > limit) refuse('Mỗi người tối đa ' + limit + ' bài chờ. Hãy đợi đến lượt.');
    counts.set(user.id, n);
  }
}
// discord-player 7.2 gọi addTrack bên trong khóa của queue. Kiểm tra cả
// playlist trước lúc thêm, để hai yêu cầu đồng thời không vượt giới hạn.
const guarded = new WeakSet();
function install(q) {
  if (guarded.has(q) || typeof q.addTrack !== 'function') return;
  guarded.add(q);
  const add = q.addTrack;
  q.addTrack = function(input) {
    guardTracks(this, input, settings.lastKnown(this.guild.id));
    return add.call(this, input);
  };
}
function cancelSleep(q) {
  clearTimeout(timers.get(q)?.timer);
  timers.delete(q);
}
function deadline(q) { return timers.get(q)?.at || 0; }
function sleep(client, q, at) {
  cancelSleep(q);
  if (!at) return;
  const gid = q.guild.id;
  const timer = setTimeout(async () => {
    if (deadline(q) !== at || client.player.nodes.get(gid) !== q || q.deleted) return;
    timers.delete(q);
    try {
      require('./radio').stop(gid);
      require('./voiceGuard').leaveVoice(q, 'Đến giờ hẹn tắt nhạc.');
      if (!await require('../utils/musicPersist').clear(gid)) throw Error('clear');
    } catch { require('../utils/operations').report(client, 'player', gid, 'sleep'); }
  }, Math.max(1, at - Date.now()));
  timer.unref?.();
  timers.set(q, { timer, at });
}
module.exports = { privileged, restriction, ballot, vote, reset, identity, guardTracks, install, cancelSleep, deadline, sleep };
