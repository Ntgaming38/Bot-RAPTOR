// Danh sách cá nhân luôn dùng ID từ phiên Discord. Trình duyệt nhận ID của bài,
// không nhận URL luồng, metadata của extractor hay ID dùng để giả mạo người yêu cầu.
const { randomUUID } = require('node:crypto');
const { PermissionFlagsBits: P } = require('discord.js');
const collection = require('../music/collection');
const history = require('../music/history');
const playlists = require('../utils/playlists');
const { resolvePlayable, isSearchEngine } = require('../music/sources');
const { reason } = require('../utils/commandPolicy');
const { getGuildSettings } = require('../utils/guildSettings');
const { explain } = require('../music/errors');
const results = new Map();
const kinds = ['favorite', 'shared', 'pin', 'history', 'playlist'];

class UserError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
function check(st, ...names) {
  for (const name of names) {
    const message = reason(st, { group:'music', data:{ name } });
    if (message) throw new UserError(message, 403);
  }
}
function input(value, length = 100) {
  if (typeof value !== 'string' || !value.trim() || value.length > length || /[\u0000-\u001f]/.test(value)) {
    throw new UserError('Nội dung trống, quá dài hoặc không hợp lệ.');
  }
  return value.trim();
}
function voiceOf({ guild, member, q }) {
  const voice = member.voice?.channel;
  const me = guild.members.me;
  if (!voice || (q?.channel && voice.id !== q.channel.id) || (me?.voice?.channelId && me.voice.channelId !== voice.id)) {
    throw new UserError('Hãy vào cùng kênh voice với bot bằng tài khoản Discord đang đăng nhập.', 403);
  }
  if (!voice.permissionsFor(me)?.has([P.ViewChannel, P.Connect, P.Speak])) {
    throw new UserError('Bot cần quyền xem, kết nối và nói trong kênh voice.', 403);
  }
  return voice;
}
function textChannel({ guild, st, q }) {
  const ch = guild.channels.cache.get(st.musicBoardChannelId) || q?.metadata?.channel;
  return ch?.permissionsFor(guild.members.me)?.has([P.ViewChannel,P.SendMessages]) ? ch : undefined;
}
function describe(song) {
  return { id:song.id || null, title:String(song.title || 'Bài hát').slice(0,180),
    author:String(song.author || '').slice(0,100), duration:song.duration, playedAt:song.playedAt };
}
async function list(ctx, kind) {
  if (!kinds.includes(kind)) throw new UserError('Danh sách không hợp lệ.');
  const { gid, uid } = ctx;
  check(ctx.st, kind);
  if (kind === 'favorite') return collection.favorites(gid,uid);
  if (kind === 'history') return history.list(gid);
  if (kind === 'playlist') return playlists.list(gid,uid);
  return collection.shelf(gid,kind);
}
async function browse(ctx, { kind }) {
  const rows = await list(ctx,kind);
  return { items: kind === 'playlist' ? rows.map(r => ({ id:r.name, title:r.name, count:r.count })) : rows.map(describe) };
}
async function save(ctx, { kind, name }) {
  if (!kinds.includes(kind) || kind === 'history') throw new UserError('Chọn nơi lưu.');
  const { gid, uid, q } = ctx;
  check(ctx.st, kind);
  const track = q?.currentTrack;
  if (!track?.url || !/^https?:\/\//i.test(track.url)) throw new UserError('Chưa có bài có thể lưu.');
  voiceOf(ctx);
  if (kind === 'playlist') {
    const title = input(name,40);
    const tracks = [track,...q.tracks.toArray()].filter(t => t.url);
    try {
      const n = await playlists.save(gid,uid,title,tracks);
      return { message:'Đã lưu ' + n + ' bài vào playlist cá nhân.' };
    } catch (err) {
      if (err.message.startsWith('Mỗi người tối đa')) throw new UserError(err.message);
      throw err;
    }
  }
  const message = kind === 'favorite' ? await collection.add(gid,uid,track) : await collection.saveSong(gid,kind,uid,track);
  return { message };
}
async function drop(ctx, { kind, id }) {
  const { gid, uid, member } = ctx;
  if (!kinds.includes(kind) || kind === 'history') throw new UserError('Không thể gỡ bài ở đây.');
  check(ctx.st,kind);
  const key = input(id,kind === 'playlist' ? 40 : 100);
  const ok = kind === 'playlist' ? await playlists.remove(gid,uid,key) :
    kind === 'favorite' ? await collection.remove(gid,uid,key) :
    await collection.removeSong(gid,kind,key,uid,member.permissions.has(P.ManageGuild));
  if (!ok) throw new UserError('Mục đã bị xóa hoặc bạn không có quyền gỡ.',409);
  return { message:kind === 'playlist' ? 'Đã xóa playlist cá nhân.' : 'Đã gỡ bài khỏi danh sách.' };
}

// Chỉ nhận đường dẫn trang bài hát công khai. Không chuyển URL tùy ý tới bộ tải.
function songUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (!['https:','http:'].includes(url.protocol) || url.username || url.password || url.port) return null;
  const host = url.hostname.replace(/^www\./,'');
  if (['soundcloud.com','m.soundcloud.com','on.soundcloud.com','snd.sc'].includes(host)) {
    if (url.pathname.length < 2) return null;
    return 'https://' + host + url.pathname;
  }
  const id = host === 'youtu.be' ? url.pathname.split('/')[1] :
    ['youtube.com','music.youtube.com','m.youtube.com'].includes(host)
      ? url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1] : null;
  return /^[\w-]{11}$/.test(id || '') ? 'https://www.youtube.com/watch?v=' + id : null;
}
async function search(ctx, body) {
  check(ctx.st,'play');
  const raw = input(body.query,500);
  const url = songUrl(raw);
  if (!url && /(?:https?:|:\/\/|^\/\/|^file:|^data:)/i.test(raw)) throw new UserError('Chỉ hỗ trợ tên bài hoặc link YouTube và SoundCloud.');
  let tracks;
  try {
    const resolved = resolvePlayable(url || raw);
    if (url) {
      tracks = [{ url, title: url, direct:true }];
    } else {
      if (!isSearchEngine(resolved.searchEngine)) throw new UserError('Hãy dán đầy đủ liên kết bài hát.');
      const found = await ctx.client.player.search(resolved.query, { searchEngine:resolved.searchEngine, requestedBy:ctx.member.user });
      tracks = (found.tracks || []).filter(t => songUrl(t.url)).slice(0,5);
    }
  } catch (err) { throw err instanceof UserError ? err : new UserError(explain(err)); }
  const now = Date.now();
  for (const [id, hit] of results) if (now >= hit.until) results.delete(id);
  const items = tracks.map(t => {
    const song = { ...describe(t), id:randomUUID(), url:songUrl(t.url), direct:t.direct };
    if (results.size >= 500) results.delete(results.keys().next().value);
    results.set(song.id,{ song, gid:ctx.gid, uid:ctx.uid, until:now + 300000 });
    return describe(song);
  });
  return { items, message:items.length ? 'Chọn bài để phát hoặc thêm vào hàng chờ.' : 'Không có kết quả. Thử tìm với “sc tên bài”.' };
}
async function selection(ctx, { kind, id }) {
  if (kind === 'search') {
    const hit = results.get(input(id));
    if (!hit || hit.gid !== ctx.gid || hit.uid !== ctx.uid || Date.now() >= hit.until) throw new UserError('Kết quả đã hết hạn. Hãy tìm lại.',409);
    return [hit.song];
  }
  if (kind === 'playlist') {
    check(ctx.st,'playlist');
    return (await playlists.get(ctx.gid,ctx.uid,input(id,40)))?.tracks || [];
  }
  const entries = await list(ctx,kind);
  if (kind === 'shared' && id === null) return entries;
  const key = input(id);
  return entries.filter(t => t.id === key);
}
async function play(ctx, body) {
  check(ctx.st,'play');
  const voiceChannel = voiceOf(ctx);
  const { gid, client, member } = ctx;
  const songs = await selection(ctx, body);
  if (!songs.length) throw new UserError('Không còn bài để phát. Hãy làm mới danh sách.',409);
  const player = client.player;
  let added = 0, firstError = '', queue = ctx.q;
  for (const song of songs.slice(0, playlists.MAX_TRACKS)) {
    const st = await getGuildSettings(gid,{strict:true});
    if (body.kind !== 'search') check(st,body.kind);
    check(st,'play');
    if (queue?.deleted || player.nodes.get(gid) !== queue || member.voice.channelId !== voiceChannel.id) {
      firstError ||= 'Phòng hoặc hàng chờ đã thay đổi.';
      break;
    }
    try {
      const url = songUrl(song.url);
      if (!url) { firstError ||= 'Web hỗ trợ YouTube và SoundCloud.'; continue; }
      resolvePlayable(url);
      const result = await require('../music/suggest').playUrl(player,{
        voiceChannel, url, requestedBy:member.user, textChannel:textChannel(ctx), guildId:gid,
        knownTrack:song.direct ? undefined : song,
      });
      queue = result.queue;
      added++;
    } catch (err) {
      firstError ||= explain(err);
      if (err.code === 'QUEUE_DELETED') break;
    }
  }
  if (!added) throw new UserError(firstError || 'Không phát được danh sách.',409);
  return { message:'Đã thêm ' + added + '/' + songs.length + ' bài.' + (firstError ? ' ' + firstError : '') };
}
module.exports = { UserError, input, check, voiceOf, textChannel, browse, save, drop, search, play, songUrl };
