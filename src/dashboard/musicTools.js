const { PermissionFlagsBits: P, ChannelType } = require('discord.js');
const { QueueRepeatMode } = require('discord-player');
const settings = require('../utils/guildSettings');
const ops = require('../utils/operations');
const board = require('../music/board');
const room = require('../music/room');
const radio = require('../music/radio');
const collection = require('../music/collection');
const { badge, duration } = require('../music/rank');
const { changeStream, inTransition } = require('../music/monitor');
const catalog = require('./musicCatalog');
const { UserError, check, input, voiceOf, textChannel } = catalog;
const dj = require('../commands/music/aidj');
const loops = { off:QueueRepeatMode.OFF, track:QueueRepeatMode.TRACK, queue:QueueRepeatMode.QUEUE, autoplay:QueueRepeatMode.AUTOPLAY };
const equalizers = require('../commands/music/equalizer').data.toJSON().options[0].choices;
const needVersion = new Set(['save','play','sleep','voteskip','seek','loop','equalizer','radio','shuffle','clearqueue','remove','lyrics']);
const needQueue = new Set(['sleep','voteskip','seek','loop','equalizer','shuffle','clearqueue','remove','lyrics']);
const supported = ['board','aidj','stats','lyrics','musiccheck','browse','save','drop','play','search',
  'sleep','voteskip','seek','loop','equalizer','radio','shuffle','clearqueue','remove','autoplay'];

function details(q, gid, uid, st) {
  const current = q?.currentTrack;
  const seconds = q?.node.getTimestamp?.()?.current?.value || 0;
  const name = current?.requestedBy?.username;
  return {
    trackId:current?.id || null, positionMs:seconds, requester:name || null,
    ballot:room.ballot(q,uid), deadline:room.deadline(q), station:radio.selected(gid),
    loop:Object.keys(loops).find(k => loops[k] === q?.repeatMode) || 'off',
    preset:q?.filters?.ffmpeg?.getFiltersEnabled?.()[0] || 'off',
    autoplay:!!st.musicAutoplay, boardChannel:st.musicBoardChannelId || null,
    boardMessage:st.musicBoardMessageId || null, boardActive:board.enabled(gid),
    boardLink:st.musicBoardChannelId && st.musicBoardMessageId ?
      'https://discord.com/channels/' + gid + '/' + st.musicBoardChannelId + '/' + st.musicBoardMessageId : null,
  };
}
async function stats(ctx, body) {
  const month = body.month ? input(body.month,7) : null;
  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new UserError('Tháng phải có dạng YYYY-MM.');
  if (month) check(ctx.st,'wrapped');
  const disabled = new Set(ctx.st.disabledCommands || []);
  const showUsers = month || !disabled.has('musicrank');
  const showSongs = month || !disabled.has('musicstats');
  if (!month) check(ctx.st,showUsers ? 'musicrank' : showSongs ? 'musicstats' : 'wrapped');
  const all = await collection.stats(ctx.gid);
  const s = month ? all.months?.[month] : showUsers || showSongs ? all : null;
  const users = Object.entries(showUsers && s?.listeners || {}).filter(([,ms]) => ms > 0).sort((a,b) => b[1]-a[1]);
  const rank = users.findIndex(([id]) => ctx.uid === id);
  const name = id => ctx.guild.members.cache.get(id)?.displayName || ctx.client.users?.cache.get(id)?.username || 'Thành viên …' + id.slice(-5);
  return {
    months:Object.keys(!disabled.has('wrapped') && all.months || {}).sort().reverse(), currentMonth:collection.monthOf(ctx.gid),
    plays:s?.plays || 0, time:duration(s?.ms || 0),
    self:rank < 0 ? 'Bạn chưa có hạng.' : '#' + (rank + 1) + ' · ' + duration(users[rank][1]) + ' · ' + badge(users[rank][1]),
    leaders:users.slice(0,10).map(([id,ms]) => ({ name:name(id), badge:badge(ms), time:duration(ms) })),
    songs:Object.values(showSongs && s?.songs || {}).sort((a,b) => b.plays-a.plays).slice(0,10).map(t => ({ title:t.title, plays:t.plays })),
  };
}
async function lyrics({ q, client }) {
  const track = q.currentTrack;
  const { cleanTitle, plainLyrics } = require('../commands/music/lyrics');
  const query = cleanTitle(track.cleanTitle || track.title);
  const lines = await require('../music/liveLyrics').synced(client.player,track,query);
  let plain = '';
  if (!lines.length) plain = (await plainLyrics(query).catch(() => null))?.lyrics?.slice(0,16000) || '';
  if (q.deleted || q.currentTrack !== track) throw new UserError('Bài đã đổi, hãy tải lại lời.',409);
  if (!lines.length && !plain) throw new UserError('Chưa tìm thấy lời cho bản nhạc này.',404);
  return { lines, plain, trackId:track.id, source:lines.length ? 'LRCLIB' : 'lyrics.ovh' };
}
async function configureBoard(ctx, body) {
  check(ctx.st,'musicboard');
  const { client, guild, st, member } = ctx;
  if (!['setup','remove'].includes(body.mode)) throw new UserError('Thao tác bảng nhạc không hợp lệ.');
  if (body.previous !== (st.musicBoardMessageId || null)) throw new UserError('Bảng đã thay đổi, hãy tải lại.',409);
  const channel = body.mode === 'setup' ? guild.channels.cache.get(input(body.channelId)) : null;
  if (body.mode === 'setup' && (channel?.type !== ChannelType.GuildText || channel.guild.id !== guild.id ||
      !channel.permissionsFor(member)?.has(P.ViewChannel))) throw new UserError('Chọn kênh văn bản mà bạn có thể xem trên server này.');
  try { return { message:await board.configure(client,guild,channel,body.mode) }; }
  catch { throw new UserError('Kiểm tra quyền xem kênh, gửi tin, nhúng liên kết và đọc lịch sử của bot.',409); }
}
async function audio(ctx, action, body) {
  const { client, gid, q, member, st } = ctx;
  check(st,action);
  switch (action) {
    case 'sleep': {
      check(st,'disconnect');
      const n = body.minutes;
      if (!Number.isInteger(n) || n < 0 || n > 720) throw new UserError('Chọn từ 1 đến 720 phút hoặc 0 để hủy.');
      room.sleep(client,q,n ? Date.now() + n * 60000 : 0);
      client.saveMusicQueue?.(q);
      return { message:n ? 'Bot sẽ rời voice sau ' + n + ' phút.' : 'Đã hủy hẹn giờ.' };
    }
    case 'voteskip':
      check(st,'skip');
      voiceOf(ctx);
      if (!room.ballot(q,ctx.uid).joined) throw new UserError('Bạn phải đang nghe trong phòng.',403);
      return { message:(await room.vote(q,ctx.uid)).replaceAll('**','') };
    case 'seek': {
      const ms = require('../commands/music/seek').parseTime(input(body.time,12));
      if (!Number.isFinite(ms) || !q.node.totalDuration || ms >= q.node.totalDuration || q.node.isPaused()) {
        throw new UserError('Hãy tiếp tục phát và chọn thời điểm trước khi hết bài.');
      }
      if (!await changeStream(q,() => q.node.seek(ms))) throw new UserError('Chưa tua được bài này.',409);
      return { message:'Đã tua tới ' + body.time + '.' };
    }
    case 'loop':
      if (typeof body.mode !== 'string' || !Object.hasOwn(loops,body.mode)) throw new UserError('Chọn chế độ lặp hợp lệ.');
      if (body.mode === 'autoplay') check(st,'play','autoplay');
      if (body.mode !== 'off') radio.stop(gid);
      await q.setRepeatMode(loops[body.mode]);
      return { message:'Đã cập nhật chế độ lặp.' };
    case 'equalizer': {
      if (!equalizers.some(x => x.value === body.preset)) throw new UserError('Hiệu ứng không hợp lệ.');
      if (q.node.isPaused()) throw new UserError('Hãy tiếp tục phát trước khi đổi hiệu ứng.');
      const ff = q.filters.ffmpeg;
      const filters = body.preset === 'off' ? [] : [body.preset];
      if (ff.getFiltersEnabled().join() !== filters.join() && !await changeStream(q,() => ff.setFilters(filters))) {
        throw new UserError('Chưa áp dụng được hiệu ứng.',409);
      }
      return { message:'Đã chọn hiệu ứng.' };
    }
    case 'radio': {
      if (body.genre === 'off') {
        radio.stop(gid);
        return { message:'Đã tắt radio, giữ bài hiện tại.' };
      }
      check(st,'play');
      if (typeof body.genre !== 'string' || !Object.hasOwn(radio.genres,body.genre)) throw new UserError('Thể loại không hợp lệ.');
      const ok = await radio.start(client,{guildId:gid,user:member.user,channel:textChannel(ctx)},voiceOf(ctx),body.genre);
      if (!ok) throw new UserError('Chưa mở được radio. Kiểm tra nguồn SoundCloud và phòng nghe.',409);
      return { message:'Đã bật radio ' + radio.genres[body.genre] + '.' };
    }
    case 'autoplay':
      if (typeof body.enabled !== 'boolean') throw new UserError('Trạng thái tự phát không hợp lệ.');
      if (body.enabled) check(st,'play');
      await settings.saveGuildSettings(gid,{ musicAutoplay:body.enabled });
      return { message:body.enabled ? 'Đã bật tự phát khi hết hàng chờ.' : 'Đã tắt tự phát.' };
    case 'shuffle':
      if (q.tracks.size < 2) throw new UserError('Cần ít nhất 2 bài chờ.');
      q.tracks.shuffle();
      break;
    case 'clearqueue':
      q.tracks.clear();
      break;
    case 'remove':
      if (!Number.isInteger(body.index) || body.index < 0 || body.index >= Math.min(100,q.tracks.size) ||
          !q.node.remove(body.index)) throw new UserError('Không còn bài ở vị trí này.',409);
      break;
    default: throw new UserError('Thao tác không hợp lệ.');
  }
  client.saveMusicQueue?.(q);
  return { message:'Đã cập nhật hàng chờ.' };
}
async function run(ctx, action, body) {
  switch (action) {
    case 'board': return configureBoard(ctx,body);
    case 'aidj':
      check(ctx.st,'aidj');
      if (typeof body.mood !== 'string' || !Object.hasOwn(dj.moods,body.mood)) throw new UserError('Chọn tâm trạng hợp lệ.');
      return dj.suggestions(ctx.st,body.mood,ctx.gid);
    case 'stats': return stats(ctx,body);
    case 'lyrics': check(ctx.st,'lyrics'); return lyrics(ctx);
    case 'musiccheck':
      check(ctx.st,'musiccheck');
      return { report:(await require('../music/check').musicCheck({ guildId:ctx.gid, guild:ctx.guild, member:ctx.member },ctx.client)).replaceAll('**','') };
    case 'browse': case 'play': case 'save': case 'drop': case 'search': return catalog[action](ctx,body);
    default: return audio(ctx,action,body);
  }
}
function mount(app, root, guard, sameSite, getClient, revision) {
  app.post(root + '/tools/:action', guard, sameSite, async (req,res) => {
    const { gid, action } = req.params, uid = req.session?.user?.id;
    const client = getClient(), guild = client?.guilds?.cache.get(gid), body = req.body || {};
    res.set('Cache-Control','no-store');
    try {
      if (!supported.includes(action)) throw new UserError('Chức năng không hợp lệ.');
      if (!uid || !guild) throw new UserError('Hãy đăng nhập lại Discord.',403);
      const member = guild.members.cache.get(uid) || await guild.members.fetch(uid).catch(() => null);
      if (!member || member.user.bot || !member.permissions.has(P.ManageGuild)) throw new UserError('Cần quyền Quản lý máy chủ.',403);
      if (!client.player) throw new UserError('Trình phát đang khởi động.',503);
      const st = await settings.getGuildSettings(gid,{ strict:true });
      const q = client.player.nodes.get(gid);
      if (needVersion.has(action) && body.version !== (q ? revision(q) : '')) throw new UserError('Hàng chờ đã thay đổi. Hãy thử lại.',409);
      if (needQueue.has(action) && !q?.currentTrack && !(action === 'sleep' && q)) throw new UserError('Chưa có bài đang phát.',409);
      if (q && needVersion.has(action) && inTransition(q)) throw new UserError('Đang chuyển bài. Hãy thử lại.',409);
      const result = await run({ client,guild,gid,uid,member,st,q },action,body);
      res.json(result);
    } catch (err) {
      if (err instanceof UserError) return res.status(err.status).json({ error:err.message });
      ops.report(client,'component',gid,'music-web');
      res.status(503).json({ error:'Chưa thực hiện được thao tác. Kiểm tra nguồn nhạc và kết nối dữ liệu.' });
    }
  });
}
module.exports = { mount, details };
