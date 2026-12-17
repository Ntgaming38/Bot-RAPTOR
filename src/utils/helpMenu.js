const { EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder, StringSelectMenuBuilder,
  MessageFlags, PermissionFlagsBits, escapeMarkdown } = require('discord.js');
const { version } = require('../../package.json');
const { groupOf, reason, allowed } = require('./commandPolicy');
const settings = require('./guildSettings');
const game = require('../casino/game');
const radio = require('../music/radio');

const categories = [
  ['music', '🎧', 'Nhạc', 'Phát nhạc, thư viện, hiệu ứng và radio', 0x24d9bf],
  ['library', '🎶', 'Thư viện và cài đặt nhạc', 'Giao diện và tiện ích âm nhạc', 0xff92b6],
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

const managerOnly = new Set(['ai', 'announce', 'goodbye', 'rolepanel', 'logs']);
function visible(i, cmd) {
  if (!cmd) return false;
  if (!i) return true;
  const { name, default_member_permissions: perms } = cmd.data;
  if (perms != null && !i.memberPermissions?.has(BigInt(perms))) return false;
  if (managerOnly.has(name) && !i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return false;
  const st = settings.lastKnown(i.guildId);
  return !reason(st, cmd) && !require('../music/room').restriction(i, name, st);
}

function commandsFor(client, key, i) {
  return [...client.commands.values()]
    .filter(c => (c.menuGroup || groupOf(c)) === key && visible(i, c))
    .sort((a, b) => a.data.name.localeCompare(b.data.name));
}

function categoryMenu(i, client, page) {
  const options = categories.filter(c => commandsFor(client, c.key, i).length)
    .map(c => ({ label: c.label, value: c.key, emoji: c.emoji, description: c.description, default: c.key === page }));
  return options.length ? menu(i.user.id, 'nav', 'Chọn nhóm lệnh', options) : null;
}

async function profileFor(i, client) {
  const can = key => visible(i, client.commands.get(key));
  const uid = i.user.id;
  const name = String(i.member?.displayName || i.user.globalName || i.user.username || 'bạn')
    .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, '').trim() || 'bạn';
  const examples = [['play', 'Phát nhạc'], ['coin', 'Xem ví'], ['quests', 'Nhiệm vụ'],
    ['rank', 'Hồ sơ'], ['ping', 'Độ trễ'], ['help', 'Trợ giúp']].filter(([key]) => can(key)).slice(0, 3);
  const profile = { name, examples, balance: can('coin') ? 'Ví chưa tải được' : 'Ví đang tắt',
    checkin: can('diemdanh') ? 'Chưa rõ thưởng' : 'Điểm danh tắt',
    quests: can('quests') ? 'Nhiệm vụ —' : 'Nhiệm vụ tắt' };
  const [wallet, tasks] = await Promise.allSettled([
    can('coin') || can('diemdanh') ? require('../casino/store').store.read(i.guildId) : null,
    can('quests') ? require('./quests').listFor(i.guildId, uid) : null,
  ]);
  if (tasks.value) profile.quests = 'Nhiệm vụ ' + tasks.value.filter(q => q.done).length + '/' + tasks.value.length;
  if (wallet.value) {
    const { config, users } = wallet.value;
    const u = users[uid] || {};
    const now = Date.now();
    if (can('coin')) profile.balance = game.coins(u.balance ?? game.startingBalance, config.currency);
    if (can('diemdanh')) {
      const next = game.nextClaimAt(config, u);
      if (next > now) {
        profile.next = Math.ceil(next / 1000);
        // Discord cập nhật thời gian tương đối bên ngoài ảnh. Ghi giờ cố định để ảnh không đếm sai.
        const clock = new Date(next).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' });
        profile.checkin = 'Lúc ' + clock + ' (VN)';
      } else {
        const { reward } = game.checkInQuote(config, u, game.periods(now).day);
        profile.checkin = 'Nhận ' + game.coins(reward, config.currency);
      }
    }
  }
  return profile;
}

function progress(node) {
  const ts = node.getTimestamp();
  if (!ts?.total.value) return '📡 Trực tiếp hoặc chưa có thời lượng';
  const index = Math.min(15, Math.max(0, Math.round((ts.progress || 0) * 0.15)));
  return '`' + ts.current.label + '`  ' + '━'.repeat(index) + '🔘' + '─'.repeat(15 - index) + '  `' + ts.total.label + '`';
}

function musicCard(i, client, card) {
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
    'Vào kênh voice rồi bấm **Tìm bài** để nhập tên bài hoặc dán liên kết.');
  if (/^https?:\/\//.test(playing?.thumbnail)) card.setThumbnail(playing.thumbnail);
  if (track) card.addFields({ name: 'Phòng nghe', value: require('../music/board').details(q, false) });
  if (station || !track) card.addFields({ name: '📻 Radio', value: station || 'Tắt', inline: true });
  const upcoming = q?.tracks?.toArray?.().slice(0, 3) || [];
  if (upcoming.length) card.addFields({ name: 'Phát tiếp', value: upcoming.map((t, n) =>
    '`0' + (n + 1) + '`  ' + escapeMarkdown(String(t.cleanTitle || t.title).slice(0, 66))).join('\n') });
  card.setFooter({ text: footer + '   •   Tự cập nhật 15 giây/lần trong 10 phút' });
}

function render(i, client, key, profile, image) {
  const owner = i.user.id;
  const group = key === 'songs' ? 'music' : key;
  const cat = categories.find(c => c.key === group);
  const card = new EmbedBuilder().setColor(cat?.color || 0x876aff).setFooter({ text: footer });
  const rows = [];
  const b = (...args) => button(owner, ...args);
  const add = (...items) => {
    const buttons = items.filter(Boolean);
    if (buttons.length) rows.push(row(...buttons));
  };
  function action(name, label, emoji, style, event = 'do:' + name) {
    return visible(i, client.commands.get(name.split(':')[0])) && b(event, label, emoji, style);
  }
  const home = b('view:home', 'Trang chủ', '🏠');
  const lookup = b('view:commands', 'Tra cứu lệnh', '📖');
  const play = b('view:entertainment', 'Mở giải trí', '🎮');
  const daily = () => action('diemdanh', 'Điểm danh', '✅', Success, 'daily:' + key);
  if (key === 'home') {
    if (image) card.setImage('attachment://raptor.png');
    else {
      card.setTitle('RAPTOR · ' + (profile ? 'Chào, ' + escapeMarkdown(profile.name) + '!' : 'Trang chủ'));
      if (profile) card.addFields(
        { name: 'Lệnh của bot', value: profile.examples.map(([n, l]) => '`/' + n + '`  ' + l).join('\n') || '/help', inline: true },
        { name: 'Panel giải trí', value: [profile.balance, profile.quests, profile.checkin].join('\n'), inline: true });
    }
    add(lookup, play);
    add(action('play', 'Phát nhạc', '🎧'), daily(), action('taixiu', 'Tài Xỉu', '🎲'));
  } else if (key === 'entertainment') {
    card.setTitle('🎮  Panel giải trí').setDescription('Chọn hoạt động bạn muốn mở.');
    add(action('nowplaying', 'Phòng nhạc', '🎧', Primary, 'view:music'), action('favorite:list', 'Yêu thích', '💜'));
    add(action('coin', 'Xem ví', '🪙'), daily(), action('taixiu', 'Tài Xỉu', '🎲'));
    add(action('quests', 'Nhiệm vụ', '🎯'), action('shop:list', 'Cửa hàng', '🛒'), action('chuyencoin', 'Chuyển Coin', '💸'));
    add(action('rank', 'Hồ sơ', '🏅'), action('leaderboard:show', 'Xếp hạng', '🏆'));
    add(home, lookup);
  } else if (key === 'music') {
    musicCard(i, client, card);
  } else {
    const nav = categoryMenu(i, client, group);
    if (nav) rows.push(nav);
    const cmds = cat ? commandsFor(client, group, i) : [];
    if (!cat || !cmds.length) {
      card.setTitle('📖  Tra cứu lệnh').setDescription(cat ? 'Nhóm này hiện không có lệnh khả dụng.' :
        'Chọn một nhóm để xem mô tả và cách dùng từng lệnh.');
      add(home, play);
    } else {
      card.setTitle(cat.emoji + '  ' + cat.label).setDescription(cat.description);
      rows.push(menu(owner, 'pick:' + group, 'Chọn lệnh · ' + cmds.length + ' lựa chọn', cmds.map(({ data }) => ({
        label: '/' + data.name, description: data.description.slice(0, 100), value: data.name,
      }))));
      card.addFields({ name: 'Lệnh trong nhóm', value: cmds.map(({ data }) => '`/' + data.name + '`').join('  ') });
      if (group === 'music') add(action('nowplaying', 'Phòng nhạc', '🎧', Primary, 'view:music'), action('play', 'Phát nhạc', '▶️'));
      if (group === 'system') {
        add(action('botstatus', 'Trạng thái', '📡'), action('changelog', 'Bản vá', '📦'), action('musiccheck', 'Kiểm tra nhạc', '🎧'));
        add(action('diagnose', 'Chẩn đoán', '🩺'), action('errorlog', 'Nhật ký', '📋'), action('maintenance', 'Bảo trì', '🚧'));
      }
      if (group === 'ai') add(action('ai:status', 'Trạng thái', '📡'), action('ai:on', 'Bật AI', '✨', Success), action('ai:off', 'Tắt AI', '🔇', Danger));
      if (group === 'fun') add(action('roll', 'Xúc xắc', '🎲'), action('quests', 'Nhiệm vụ', '🎯'), action('chuyencoin', 'Chuyển Coin', '💸'));
      if (group === 'level') add(action('rank', 'Hồ sơ', '🏆'), action('leaderboard:show', 'Xếp hạng', '📊'));
      if (group === 'utility') add(action('serverinfo', 'Server', '🏠'), action('ping', 'Độ trễ', '📡'));
      add(home, play);
    }
  }
  return { embeds: [card], components: rows, allowedMentions: { parse: [] } };
}

function stopLive(id) {
  const old = live.get(id);
  if (old) clearInterval(old.timer);
  live.delete(id);
}

async function open(i, client, key = 'home', update = false, notice = '') {
  const id = i.guildId + ':' + i.user.id;
  stopLive(id);
  // Bảng cũ có thể công khai. Luôn mở hồ sơ cá nhân trong phản hồi riêng.
  if (update && !i.message?.flags?.has(privateFlag)) update = false;
  if (key === 'music' && i.commandName !== 'nowplaying' && !await allowed(i, client, 'nowplaying')) return;
  if (key === 'home' && !i.deferred) {
    if (update) await i.deferUpdate();
    else await i.deferReply({ flags: privateFlag });
  }
  const profile = key === 'home' ? await profileFor(i, client) : null;
  let image;
  if (profile && i.appPermissions?.has(PermissionFlagsBits.AttachFiles)) {
    try { image = await require('./panelBanner').banner(profile); }
    catch (error) { console.warn('[help] Không vẽ được bảng:', error.message); }
  }
  const payload = key === 'music' ? await require('../music/board').musicView(i, client) : render(i, client, key, profile, image);
  if (image) payload.files = [{ attachment: image, name: 'raptor.png',
    description: ['RAPTOR', profile.balance, profile.quests, profile.checkin].join(' · ') }];
  if (update) payload.attachments = [];
  if (profile?.next && !notice.includes('<t:')) notice += (notice ? '\n' : '') + 'Điểm danh tiếp <t:' + profile.next + ':R>.';
  if (update || notice) payload.content = notice || null;
  if (i.deferred || key === 'home') await i.editReply(payload);
  else if (update) await i.update(payload);
  else await i.reply({ ...payload, flags: privateFlag });
  if (key !== 'music') return;
  const view = { until: Date.now() + 600_000 };
  view.timer = setInterval(async () => {
    if (live.get(id) !== view || view.pending) return;
    if (Date.now() >= view.until) return stopLive(id);
    view.pending = true;
    try {
      const next = await require('../music/board').musicView(i, client);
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
  if (i.customId.split(':')[2] !== i.user.id) return i.reply({ content: 'Mở /help để dùng bảng riêng.', flags: privateFlag });
  if (await allowed(i, i.client, 'help')) return open(i, i.client, i.values[0]);
}
module.exports = { categories, commandsFor, row, button, menu, render, open, progress, handleSelect, stopLive };
