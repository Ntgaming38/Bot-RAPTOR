const { EmbedBuilder, PermissionFlagsBits: P, MessageFlags, ButtonStyle, escapeMarkdown } = require('discord.js');
const { GuildQueueEvent } = require('discord-player');
const settings = require('../utils/guildSettings');
const policy = require('../utils/commandPolicy');
const ops = require('../utils/operations');
const art = require('./art');
const ui = require('../utils/helpMenu');
const { requireVoice, friendlyPlayError } = require('./helpers');
const { resolvePlayable, isSearchEngine } = require('./sources');
const { playUrl } = require('./suggest');

const active = new Map(), work = new Map(), pending = new Set();
const flags = MessageFlags.Ephemeral;
function serialize(gid, task) {
  const job = (work.get(gid) || Promise.resolve()).catch(() => {}).then(task);
  work.set(gid, job);
  return job.finally(() => { if (work.get(gid) === job) work.delete(gid); });
}
function controls(q, owner = 'board', theme) {
  const off = !q?.currentTrack, paused = q?.node.isPaused();
  const { row, menu, button } = ui;
  const btn = (name, label, icon, disabled = off, style) => button(owner, 'deck:' + name, label, icon, style, disabled);
  const notes = {
    panel: 'Mở các nhóm lệnh trong bảng riêng.', commands: 'Chọn lệnh phát nhạc, hàng chờ hoặc hiệu ứng.',
    library: 'Đổi giao diện, quản lý bảng, DJ và các tiện ích nhạc.', seek: 'Nhập vị trí muốn nghe trong bài đang phát.',
    volume: 'Chọn mức âm lượng theo phần trăm.', 'favorite:list': 'Chọn phát lại bài bạn đã lưu riêng.',
    history: 'Xem và phát lại bài đã nghe.', remove: 'Xóa một bài theo vị trí trong hàng chờ.',
    clearqueue: 'Giữ bài đang phát và xóa toàn bộ bài chờ.', aidj: 'Chọn tâm trạng để nhận gợi ý rồi chọn bài.',
    shared: 'Góp bài, phát cả danh sách hoặc gỡ bài của bạn.', pin: 'Ghim bài hiện tại hoặc nghe lại bài đã ghim.',
    musicrank: 'Xem hạng và huy hiệu theo tổng thời gian nghe.', wrapped: 'Xem bài nổi bật và thời gian nghe tháng này.',
    voteskip: 'Cần hơn nửa số người trong phòng đồng ý.', sleep: 'Đặt 1–720 phút để rời voice, nhập 0 để hủy.',
    autoplay: 'Bật hoặc tắt phát bài liên quan khi hết hàng chờ.', musicstats: 'Xem lượt phát và bài phổ biến.',
    musiccheck: 'Kiểm tra nguồn nhạc, công cụ âm thanh và quyền voice.',
  };
  const more = [
    ['panel','Trang chủ RAPTOR'], ['commands','Tất cả lệnh nhạc'], ['library','Thư viện và cài đặt'], ['seek','Tua nhạc'], ['volume','Chọn âm lượng'],
    ['favorite:list','Mở yêu thích'], ['history','Lịch sử'], ['remove','Bỏ bài chờ'], ['clearqueue','Xóa hàng chờ'],
    ['aidj','AI DJ theo tâm trạng'], ['shared','Playlist chung'], ['pin','Bài ghim'], ['musicrank','Huy hiệu và xếp hạng'], ['wrapped','Tổng kết tháng'],
    ['voteskip','Bỏ phiếu qua bài'], ['sleep','Hẹn giờ ngủ'], ['autoplay','Tự phát'], ['musicstats','Thống kê'], ['musiccheck','Kiểm tra nhạc'],
  ];
  const find = btn('play','Tìm bài','🔎',false,ButtonStyle.Success);
  const sources = [find, btn('radio','Radio','📻',false), btn('playlist','Playlist','🎵',false)];
  if (theme === 'arcade') {
    // Dùng lại mã deck để nút và menu đi qua cùng kiểm tra quyền và voice.
    const buttons = off ? sources : [
      btn(paused ? 'resume' : 'pause',paused ? 'Phát tiếp' : 'Tạm dừng',paused ? '▶️' : '⏸️',false,ButtonStyle.Primary),
      btn('skip','Tiếp','⏭️'), btn('play','Thêm bài','➕',false,ButtonStyle.Success),
    ];
    const options = off ? [] : [
      ['queue','Hàng chờ','Xem các bài sắp phát theo thứ tự.'],
      ['volume','Âm lượng',notes.volume],
      ['up','Tăng 10%','Tăng âm lượng của phòng thêm 10%.'],
      ['down','Giảm 10%','Giảm âm lượng của phòng đi 10%.'],
      ['loop','Lặp bài','Chọn lặp một bài, hàng chờ hoặc tắt lặp.'],
      ['shuffle','Trộn bài','Đảo thứ tự các bài đang chờ.'],
      ['previous','Bài trước','Phát lại bài vừa nghe trước bài này.'],
      ['seek','Tua nhạc',notes.seek],
      ['lyrics','Lời bài hát','Đọc lời đồng bộ theo bài đang nghe nếu có.'],
      ['equalizer','Hiệu ứng EQ','Đổi hiệu ứng âm thanh hoặc trở về âm gốc.'],
      ['favorite:add','Lưu vào yêu thích','Lưu bài đang phát vào tủ nhạc riêng.'],
      ['remove','Bỏ bài chờ',notes.remove],
      ['clearqueue','Xóa hàng chờ',notes.clearqueue],
      ['voteskip','Bỏ phiếu qua bài',notes.voteskip],
      ['sleep','Hẹn giờ ngủ',notes.sleep],
      ['radio','Radio','Chọn thể loại nhạc hoặc dừng radio.'],
      ['playlist','Playlist','Lưu hoặc phát playlist cá nhân của bạn.'],
    ];
    const common = ['favorite:list','history','autoplay','commands','library','panel'];
    const idle = ['aidj','shared','pin','musicrank','wrapped','musicstats','musiccheck'];
    const labels = new Map(more);
    for (const value of [...common, ...(off ? idle : [])]) options.push([value,labels.get(value),notes[value]]);
    if (q) options.push(['disconnect','Dừng và rời voice','Xác nhận để xóa hàng chờ và ngắt kết nối.']);
    return [row(...buttons),menu(owner,'deck:more',off ? 'Yêu thích, lịch sử và cài đặt…' : 'Hàng chờ, âm lượng và thêm…',
      options.map(([value,label,description]) => ({ value,label,description })))];
  }
  return [
    row(btn('previous','Trước','⏮️'), btn(paused ? 'resume' : 'pause',paused ? 'Tiếp tục' : 'Tạm dừng',paused ? '▶️' : '⏸️',off,ButtonStyle.Primary),
      btn('skip','Tiếp','⏭️'), btn('disconnect','Dừng','⏹️',!q,ButtonStyle.Danger)),
    row(btn('down','−10%','🔉',!q), btn('up','+10%','🔊',!q), btn('shuffle','Trộn','🔀'), btn('loop','Lặp','🔁')),
    row(btn('favorite:add','Yêu thích','💜'), btn('queue','Hàng chờ','📜',false), btn('lyrics','Lời bài','🎤'), btn('equalizer','EQ','🎛️')),
    row(...sources),
    menu(owner, 'deck:more', 'Chức năng nâng cao', more.map(([value, label]) => ({ value, label, description: notes[value] }))),
  ];
}
function details(q, showNext = true) {
  const tracks = q?.tracks?.toArray() || [];
  const unknown = tracks.some(t => !t.durationMS);
  const ms = tracks.reduce((total, t) => total + (Number(t.durationMS) || 0), 0);
  const people = [...(q?.channel?.members?.values() || [])].filter(m => !m.user.bot && !m.voice?.deaf).length;
  const user = q?.currentTrack?.requestedBy;
  const next = tracks[0];
  return people + ' người nghe   •   ' + (q?.node.volume ?? 0) + '%   •   ' + tracks.length + ' bài chờ   •   ' +
    (unknown ? '≥ ' : '') + Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2,'0') +
    (user ? '\nYêu cầu bởi <@' + user.id + '>' : '') +
    (showNext && next ? '\nTiếp theo · ' + escapeMarkdown(String(next.cleanTitle || next.title).slice(0, 90)) : '');
}
// Dùng chung cho /help, /nowplaying và bảng cố định của server.
async function musicView(i, client, shared = false, st) {
  st ??= await policy.readPolicy(i.guildId);
  const theme = st?.musicTheme;
  const q = client.player?.nodes.get(i.guildId);
  const owner = shared ? 'board' : i.user.id;
  const components = controls(q, owner, theme);
  if (theme === 'arcade') {
    const frame = require('./arcade').snapshot(q);
    const card = new EmbedBuilder().setColor(frame.active ? '#73f7fe' : '#fc78c7');
    const view = { embeds:[card], components, allowedMentions:{ parse:[] } };
    const room = q?.channel?.name;
    card.setTitle(room ? '🎧 ' + escapeMarkdown(room).slice(0,200) : '🎧 Phòng nhạc');
    if (shared) card.setFooter({ text:'Gửi tên bài hoặc link vào kênh này để thêm nhạc.' });
    await art.decorate(view, i, q, theme, frame);
    if (!view.files) card.setDescription(escapeMarkdown(frame.description));
    return view;
  }
  const view = ui.render(i, client, 'music');
  view.components = components;
  await art.decorate(view, i, q, theme);
  if (!shared) return view;
  const card = view.embeds[0];
  card.setFields([]).setFooter({ text: 'RAPTOR  /  v' + require('../../package.json').version + '   •   Gửi tên bài hoặc link vào kênh này' });
  if (view.files || !q?.currentTrack) {
    card.setDescription(details(q));
    card.setThumbnail(null);
    if (view.files) card.setTitle('🎧  RAPTOR Music');
  } else card.setDescription(card.data.description + '\n' + details(q));
  return view;
}
async function payload(client, channel, st) {
  const i = { guildId:channel.guild.id, guild:channel.guild, user:client.user, appPermissions:channel.permissionsFor(channel.guild.members.me) };
  const view = await musicView(i, client, true, st);
  const style = require('../utils/messageStyle');
  const look = style.clean(st?.musicLook);
  if (look) {
    const { banner,...rest } = look;
    style.apply(view.embeds[0],rest);
    if (banner) view.embeds.unshift(new EmbedBuilder().setImage(banner).setColor(look.color || '#73f7fe'));
  }
  return { ...view, attachments:[], allowedMentions:{ parse:[] } };
}
function canPost(channel) {
  return channel?.permissionsFor(channel.guild.members.me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks, P.ReadMessageHistory]);
}
async function publish(client, channel, st) {
  if (!canPost(channel)) throw Error('board permissions');
  const message = await channel.send(await payload(client, channel, st));
  const gid = channel.guild.id;
  try {
    await settings.saveGuildSettings(gid, { musicBoardChannelId: channel.id, musicBoardMessageId: message.id });
  } catch (err) {
    await message.delete().catch(() => {});
    throw err;
  }
  active.set(gid, { message });
  return message;
}
async function find(client, guild, st) {
  const channel = guild.channels.cache.get(st.musicBoardChannelId);
  if (!channel || !st.musicBoardMessageId) return null;
  const known = active.get(guild.id)?.message;
  if (known?.id === st.musicBoardMessageId && known.channelId === channel.id) return known;
  try {
    const msg = await channel.messages.fetch(st.musicBoardMessageId);
    return msg.author.id === client.user.id ? msg : null;
  } catch (e) { if (e.code !== 10008) throw e; return null; }
}
function configure(client, guild, channel, mode) {
  return serialize(guild.id, async () => {
    const st = await settings.getGuildSettings(guild.id, { strict: true });
    if (mode === 'status') return st.musicBoardChannelId ? 'Bảng nhạc ở <#' + st.musicBoardChannelId + '>.' : 'Chưa đặt bảng nhạc.';
    const old = await find(client, guild, st);
    if (mode === 'remove') {
      await settings.saveGuildSettings(guild.id, { musicBoardChannelId: null, musicBoardMessageId: null });
      active.delete(guild.id);
    } else if (mode === 'setup') {
      if (old?.channelId === channel.id) {
        await old.edit(await payload(client, channel, st));
        active.set(guild.id, { message: old });
        return 'Đã làm mới bảng hiện tại.';
      }
      await publish(client, channel, st);
    } else throw Error('board action');
    if (old) await old.delete().catch(() => {});
    return mode === 'remove' ? 'Đã tắt bảng và nhận bài qua tin nhắn.' : 'Đã bật bảng và nhận tên bài hoặc link trong kênh này.';
  });
}
function refresh(client, guild, force = true) {
  return serialize(guild.id, async () => {
    const st = await settings.getGuildSettings(guild.id, { strict: true });
    const channel = guild.channels.cache.get(st.musicBoardChannelId);
    if (!canPost(channel)) { active.delete(guild.id); return; }
    const q = client.player.nodes.get(guild.id);
    const key = [st.musicTheme, q?.currentTrack?.id, q?.node.isPaused(), q?.node.volume, q?.tracks.size, q?.tracks.at?.(0)?.id, q?.repeatMode, q?.channel?.members.size].join(':');
    if (!force && (!q?.currentTrack || q.node.isPaused()) && active.get(guild.id)?.key === key) return;
    const message = await find(client, guild, st);
    if (message) {
      try {
        await message.edit(await payload(client, channel, st));
        active.set(guild.id, { message, key });
        return;
      } catch (err) { if (err.code !== 10008) throw err; }
    }
    await publish(client, channel, st);
  }).catch(() => ops.report(client, 'component', guild.id, 'musicboard'));
}
function register(client) {
  for (const event of ['PlayerStart','VolumeChange','PlayerSeek','AudioTracksRemove','QueueDelete','EmptyQueue','AudioTrackAdd','AudioTracksAdd','AudioTrackRemove','PlayerPause','PlayerResume']) {
    client.player.events.on(GuildQueueEvent[event], q => {
      const gid = q.guild.id;
      if (!active.has(gid) || pending.has(gid)) return;
      pending.add(gid);
      setTimeout(() => { pending.delete(gid); refresh(client, q.guild); }, 1000).unref();
    });
  }
  client.on('messageDelete', msg => {
    if (msg.guild && msg.id === active.get(msg.guild.id)?.message.id) refresh(client, msg.guild);
  });
  client.on('guildDelete', g => active.delete(g.id));
  let last = 0;
  ops.supervise(client, 'MusicBoard', async () => {
    const scan = Date.now() - last > 300_000;
    if (scan) last = Date.now();
    for (const g of client.guilds.cache.values()) {
      if (scan || active.has(g.id)) await refresh(client, g, scan);
    }
  }, 15_000, 500);
}

async function handle(i, client) {
  const [, owner, , key] = i.customId.split(':');
  const reject = () => i.reply({ flags, content: 'Bảng không còn hiệu lực. Mở /help để tiếp tục.' });
  if (!i.guildId || (owner !== 'board' && owner !== i.user.id)) return reject();
  if (owner === 'board') {
    const st = await policy.readPolicy(i.guildId);
    if (!st?.musicBoardMessageId || st.musicBoardMessageId !== i.message?.id || st.musicBoardChannelId !== i.channelId) return reject();
  }
  const action = key === 'more' ? i.values?.[0] : i.customId.split(':').slice(3).join(':');
  if (action === 'commands') {
    const options = ui.commandsFor(client, 'music', i).map(({ data }) => ({ label: '/' + data.name, value: data.name, description: data.description }));
    if (!options.length) return i.reply({ flags, content: 'Hiện không có lệnh nhạc khả dụng.' });
    return i.reply({ flags, components: [ui.menu(i.user.id, 'pick:music', 'Lệnh nhạc', options)] });
  }
  if (['panel','library'].includes(action)) {
    if (!await policy.allowed(i, client, 'help')) return;
    return ui.open(i, client, action === 'panel' ? 'home' : 'library', owner !== 'board');
  }
  const actions = require('../utils/panelActions');
  if (['up','down'].includes(action)) {
    if (!await policy.allowed(i, client, 'volume')) return;
    const vol = client.player.nodes.get(i.guildId)?.node.volume ?? 100;
    const volume = Math.max(0, Math.min(require('../config').maxVolume, vol + (action === 'up' ? 10 : -10)));
    return actions.run(i, client, 'volume', null, { volume });
  }
  return actions.handle(i, client, 'rp:' + i.user.id + ':do:' + action);
}
const requests = new Set();
async function request(message, st) {
  const { author, guild, client, member, channel } = message;
  if (!guild || author.bot || message.webhookId || !st?.musicBoardChannelId || message.channelId !== st.musicBoardChannelId) return false;
  const raw = message.content.trim();
  if (!raw || raw.startsWith('/') || raw.startsWith(st.prefix || '!')) return false;
  return requestSong(message,raw,latest=>latest?.musicBoardChannelId===message.channelId);
}
async function requestSong(message,raw,stillAllowed) {
  const {author,guild,client,member,channel}=message;
  if(!guild || !raw || author.bot || message.webhookId) return false;
  const previous=client.player?.nodes?.get(guild.id);
  const key = guild.id + ':' + author.id;
  if (requests.has(key)) return true;
  const reply = async data => {
    const m = await channel.send({ ...data, flags: undefined, allowedMentions: { parse: [] } }).catch(() => null);
    if (m) setTimeout(() => m.delete().catch(() => {}), 12_000).unref();
  };
  const i = { guildId: guild.id, guild, member, memberPermissions: member?.permissions, user: author, reply };
  requests.add(key);
  try {
    if (!await policy.allowed(i, client, 'play')) return true;
    const voiceChannel = await requireVoice(i);
    if (!voiceChannel) return true;
    if (raw.length > 500 || /[\r\n]/.test(raw)) { await reply({ content: 'Mỗi lần gửi một bài, tối đa 500 ký tự.' }); return true; }
    const { query, searchEngine } = resolvePlayable(raw);
    const knownTrack = isSearchEngine(searchEngine) ? (await client.player.search(query, { searchEngine, requestedBy: author })).tracks[0] : null;
    if (isSearchEngine(searchEngine) && !knownTrack) throw Error('No results');
    const latest=await policy.readPolicy(guild.id);
    if (previous?.deleted || !latest || !stillAllowed(latest) || policy.reason(latest,client.commands.get('play'))) return true;
    if (member.voice.channelId !== voiceChannel.id || (guild.members.me.voice.channelId && guild.members.me.voice.channelId !== voiceChannel.id)) return true;
    await playUrl(client.player, { voiceChannel, url: knownTrack?.url || query, knownTrack, requestedBy: author, textChannel: channel, guildId: guild.id });
    await message.react('✅').catch(() => {});
  } catch (err) { await reply({ content: friendlyPlayError(err) }); }
  finally { requests.delete(key); }
  return true;
}
module.exports = { musicView, controls, details, configure, refresh, register, handle, request, requestSong, enabled: gid => active.has(gid) };
