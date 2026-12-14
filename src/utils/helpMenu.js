const { EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder, StringSelectMenuBuilder,
  MessageFlags, PermissionFlagsBits, escapeMarkdown } = require('discord.js');
const { version } = require('../../package.json');
const { groupOf } = require('./commandPolicy');
const { banner } = require('./panelBanner');
const radio = require('../music/radio');

const categories = [
  ['library', '🎶', 'Thư viện và cài đặt nhạc', 'Giao diện và tiện ích âm nhạc', 0xff92b6],
  ['music', '🎧', 'Nhạc', 'Phát nhạc, thư viện, hiệu ứng và radio', 0x24d9bf],
  ['fun', '🎲', 'Giải trí và kinh tế', 'Nhiệm vụ, cửa hàng, điểm và trò chơi', 0xffb454],
  ['level', '🏆', 'Cấp độ', 'Hồ sơ và bảng xếp hạng', 0xffca64],
  ['utility', '🧰', 'Tiện ích', 'Kênh, thành viên, thông báo và nhắc việc', 0x70adff],
  ['ticket', '🎫', 'Hỗ trợ', 'Tạo và quản lý ticket', 0x64dec3],
  ['giveaway', '🎁', 'Giveaway', 'Tổ chức và bốc thăm', 0xf48dab],
  ['moderation', '🛡️', 'Quản trị', 'Kiểm duyệt, cảnh cáo và nhật ký', 0xff867d],
  ['ai', '✨', 'AI và tự động hóa', 'Cấu hình trò chuyện, kênh và bộ nhớ', 0xb28aff],
  ['system', '📡', 'Hệ thống', 'Trạng thái, bản cập nhật và bảo trì', 0x9474ff],
].map(([key, emoji, label, description, color]) => ({ key, emoji, label, description, color }));
const live = new Map();
const row = (...items) => new ActionRowBuilder().addComponents(items);
const button = (owner, action, label, emoji, style = ButtonStyle.Secondary, disabled = false) =>
  new ButtonBuilder().setCustomId('rp:' + owner + ':' + action).setStyle(style).setLabel(label).setEmoji(emoji).setDisabled(disabled);
const menu = (owner, action, hint, options) => row(new StringSelectMenuBuilder()
  .setCustomId('rp:' + owner + ':' + action).setPlaceholder(hint).addOptions(options));
const { Primary, Success, Danger } = ButtonStyle;
const footer = 'RAPTOR  /  v' + version;
const privateFlag = MessageFlags.Ephemeral;

function commandsFor(client, key) {
  return [...client.commands.values()].filter(c => (c.menuGroup || groupOf(c)) === key).sort((a, b) => a.data.name.localeCompare(b.data.name));
}
function categoryMenu(owner, page) {
  return menu(owner, 'nav', 'Chọn nhóm chức năng', [
    { label: 'Trang chủ', emoji: '🏠', value: 'home', default: page === 'home' },
    ...categories.map(c => ({ label: c.label, value: c.key, emoji: c.emoji, description: c.description, default: c.key === page })),
  ]);
}

function progress(node) {
  const ts = node.getTimestamp();
  if (!ts?.total.value) return '📡 Trực tiếp hoặc chưa có thời lượng';
  const index = Math.min(15, Math.max(0, Math.round((ts.progress || 0) * 0.15)));
  return '`' + ts.current.label + '`  ' + '━'.repeat(index) + '🔘' + '─'.repeat(15 - index) + '  `' + ts.total.label + '`';
}

function musicCard(i, client, card, rows) {
  const owner = i.user.id;
  const q = client.player?.nodes.get(i.guildId);
  const track = q?.currentTrack;
  const playing = track?.bridgedTrack || track;
  const paused = q?.node.isPaused();
  const active = Boolean(track);
  const channel = q?.channel;
  const station = radio.current(i.guildId);
  card.setTitle(paused ? '⏸  Tạm dừng' : active ? '🎧  Đang phát' : '🎧  Phòng nhạc');
  card.setDescription(active ?
    '**' + escapeMarkdown(String(playing.cleanTitle || playing.title).slice(0, 120)) + '**\n' +
    escapeMarkdown(String(playing.author || 'Chưa rõ nghệ sĩ').slice(0, 75)) + (channel ? '   ·   <#' + channel.id + '>' : '') +
    '\n\n' + progress(q.node) :
    'Vào kênh voice rồi bấm **Phát nhạc** để nhập tên bài hoặc dán liên kết.');
  if (/^https?:\/\//.test(playing?.thumbnail)) card.setThumbnail(playing.thumbnail);
  card.addFields(
    { name: '🔊 Âm lượng', value: q ? (q.node.volume ?? 100) + '%' : '—', inline: true },
    { name: '🎼 Hàng chờ', value: (q?.tracks.size || 0) + ' bài', inline: true },
    { name: '📻 Radio', value: station || 'Tắt', inline: true });
  const upcoming = q?.tracks?.toArray?.().slice(0, 3) || [];
  if (upcoming.length) card.addFields({ name: 'Phát tiếp', value: upcoming.map((t, n) =>
    '`0' + (n + 1) + '`  ' + escapeMarkdown(String(t.cleanTitle || t.title).slice(0, 66))).join('\n') });
  card.setFooter({ text: footer + '   •   Tự cập nhật 15 giây/lần trong 10 phút' });
  const b = (...args) => button(owner, ...args);
  rows.push(
    row(b('do:play', 'Phát nhạc', '🎵', Success), b(paused ? 'do:resume' : 'do:pause', paused ? 'Tiếp tục' : 'Tạm dừng', paused ? '▶️' : '⏸️', Primary, !active),
      b('do:skip', 'Bỏ qua', '⏭️', undefined, !active), b('do:favorite:add', 'Lưu bài', '💜', undefined, !active)),
    row(b('do:seek', 'Tua', '⏩', undefined, !active), b('do:volume', 'Âm lượng', '🔊', undefined, !q),
      b('do:equalizer', 'Hiệu ứng', '🎛️', undefined, !active), b('do:radio', 'Radio', '📻')),
    row(b('do:favorite:list', 'Yêu thích', '💜'), b('do:queue', 'Hàng chờ', '📃'), b('view:music', 'Làm mới', '🔄'),
      b('do:disconnect', 'Rời phòng', '⏏️', Danger, !q && !i.guild?.members.me?.voice?.channelId)));
}

function render(i, client, key) {
  const owner = i.user.id;
  const cat = categories.find(c => c.key === key);
  const card = new EmbedBuilder().setColor(cat?.color || 0x876aff).setFooter({ text: footer + '   •   Chỉ bạn điều khiển bảng này' });
  const rows = [categoryMenu(owner, cat?.key || 'home')];
  const b = (...args) => button(owner, ...args);
  if (!cat) {
    card.setTitle('Chọn chức năng').setDescription('Mở một nhóm trong menu hoặc dùng các nút nhanh bên dưới.')
      .addFields({ name: '🧭 Danh mục', value: client.commands.size + ' lệnh · ' + categories.length + ' nhóm', inline: true },
        { name: '📡 Discord', value: client.ws?.ping >= 0 ? client.ws.ping + ' ms' : 'Đang kết nối', inline: true });
    rows.push(row(b('view:music', 'Phòng nhạc', '🎧', Primary), b('do:play', 'Phát nhạc', '▶️', Success),
      b('do:favorite:list', 'Yêu thích', '💜')),
      row(b('do:rank', 'Hồ sơ', '🏆'), b('view:ai', 'AI', '✨'), b('view:system', 'Hệ thống', '📡')));
  } else {
    const cmds = commandsFor(client, key);
    card.setTitle(cat.emoji + '  ' + cat.label).setDescription(cat.description);
    if (cmds.length) rows.push(menu(owner, 'pick:' + key, 'Chọn lệnh · ' + cmds.length + ' lựa chọn', cmds.map(({ data }) => ({
      label: '/' + data.name, description: data.description.slice(0, 100), value: data.name,
    }))));
    if (key === 'music') musicCard(i, client, card, rows);
    else {
      const lines = cmds.map(({ data }) => '`/' + data.name + '`  ' + data.description);
      for (let n = 0; n < lines.length; n += 7) {
        card.addFields({ name: n ? 'Các lệnh khác' : 'Lệnh trong nhóm', value: lines.slice(n, n + 7).join('\n') });
      }
      const buttons = [];
      const admin = i.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
      if (key === 'system') {
        buttons.push(b('do:botstatus', 'Trạng thái', '📡', Primary), b('do:changelog', 'Bản vá', '📦'), b('do:musiccheck', 'Kiểm tra nhạc', '🎧'));
        if (admin) rows.push(row(b('do:diagnose', 'Chẩn đoán', '🩺'), b('do:errorlog', 'Nhật ký', '📋'), b('do:maintenance', 'Bảo trì', '🚧')));
      }
      if (key === 'ai' && admin) buttons.push(b('do:ai:status', 'Trạng thái', '📡'), b('do:ai:on', 'Bật AI', '✨', Success), b('do:ai:off', 'Tắt AI', '🔇', Danger));
      if (key === 'fun') buttons.push(b('do:roll', 'Xúc xắc', '🎲'), b('do:quests', 'Nhiệm vụ', '🎯'));
      if (key === 'level') buttons.push(b('do:rank', 'Hồ sơ', '🏆', Primary), b('do:leaderboard:show', 'Xếp hạng', '📊'));
      if (key === 'utility') buttons.push(b('do:serverinfo', 'Server', '🏠'), b('do:ping', 'Độ trễ', '📡'));
      rows.push(row(...buttons, b('view:home', 'Trang chủ', '🏠')));
    }
  }
  return { embeds: [card], components: rows };
}

function stopLive(id) {
  const old = live.get(id);
  if (old) clearInterval(old.timer);
  live.delete(id);
}

async function open(i, client, key = 'home', update = false) {
  const id = i.guildId + ':' + i.user.id;
  stopLive(id);
  const payload = render(i, client, key);
  if (key === 'music') {
    payload.components = require('../music/board').controls(client.player?.nodes.get(i.guildId), i.user.id);
    await require('../music/art').decorate(payload, i, client);
  }
  if (update) payload.attachments = [];
  if (key === 'home' && i.appPermissions?.has(PermissionFlagsBits.AttachFiles)) {
    const image = await banner();
    if (image) {
      payload.files = [{ attachment: image, name: 'raptor.png' }];
      payload.embeds[0].setImage('attachment://raptor.png');
    }
  }
  if (update) await i.update(payload);
  else await i.reply({ ...payload, flags: privateFlag });
  if (key !== 'music') return;
  const view = { until: Date.now() + 600_000 };
  view.timer = setInterval(async () => {
    if (live.get(id) !== view || view.pending) return;
    if (Date.now() >= view.until) return stopLive(id);
    view.pending = true;
    try {
      const next = render(i, client, 'music');
      next.components = require('../music/board').controls(client.player?.nodes.get(i.guildId), i.user.id);
      await require('../music/art').decorate(next, i, client);
      if (live.get(id) === view) await i.editReply({ ...next, attachments: [] });
    } catch { if (live.get(id) === view) stopLive(id); }
    finally { view.pending = false; }
  }, 15_000);
  view.timer.unref?.();
  stopLive(id);
  live.set(id, view);
}

// Các menu /help gửi trước khi nâng cấp chỉ được mở thành bảng riêng mới.
async function handleSelect(i) {
  if (i.customId.split(':')[2] !== i.user.id) return i.reply({ content: 'Mở /panel để dùng bảng riêng.', flags: privateFlag });
  return open(i, i.client, i.values[0]);
}
module.exports = { categories, commandsFor, row, button, menu, render, open, progress, handleSelect, stopLive };
