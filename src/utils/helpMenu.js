const { EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder, StringSelectMenuBuilder,
  ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, TextDisplayBuilder,
  MessageFlags, PermissionFlagsBits, escapeMarkdown } = require('discord.js');
const { version } = require('../../package.json');
const { groupOf, reason, allowed } = require('./commandPolicy');
const settings = require('./guildSettings');
const game = require('../casino/game');
const currency = require('./currency');
const { store } = require('../casino/store');
const radio = require('../music/radio');

const categories = [
  ['music', '🎧', 'Nhạc', 'Phát nhạc, hàng chờ, hiệu ứng và radio', 0x24d9bf],
  ['tts', '🔊', 'Đọc tin nhắn (TTS)', 'Bot đọc tin nhắn trong kênh thoại, kiểu Voxy', 0x2fd4a8],
  ['library', '🎶', 'Thư viện nhạc', 'Bài ghim, nhạc chung, giao diện và cài đặt', 0xff92b6],
  ['fun', '🎲', 'Trò chơi & cộng đồng', 'Liêng, Tài Xỉu, gacha, nhiệm vụ và tương tác', 0xffb454],
  ['wallet', '💰', 'Ví của tôi', 'Số dư, chuyển tiền, điểm danh và cửa hàng', 0xffca64],
  ['level', '🏆', 'Cấp độ', 'Hồ sơ và bảng xếp hạng', 0xffca64],
  ['utility', '🧰', 'Tiện ích', 'Kênh, thành viên, thông báo và nhắc việc', 0x70adff],
  ['ticket', '🎫', 'Hỗ trợ', 'Tạo và quản lý ticket', 0x64dec3],
  ['giveaway', '🎁', 'Giveaway', 'Tổ chức và bốc thăm', 0xf48dab],
  ['moderation', '🛡️', 'Quản trị', 'Kiểm duyệt, cảnh cáo và nhật ký', 0xff867d],
  ['ai', '✨', 'AI và tự động hóa', 'Cấu hình trò chuyện, kênh và bộ nhớ', 0xb28aff],
  ['system', '📡', 'Hệ thống', 'Trạng thái, bản cập nhật và bảo trì', 0x9474ff],
].map(([key, emoji, label, description, color]) => ({ key, emoji, label, description, color }));
// Đây là nhóm hiển thị. Quyền và bảo trì vẫn dùng nhóm gốc của lệnh.
const entertainment = new Set(['music', 'tts', 'library', 'fun']);
const walletCommands = new Set(['coin', 'chuyencoin', 'diemdanh', 'shop', 'tangcoin']);
function helpGroup(group, name) {
  // Các bảng cũ đặt lệnh ví trong nhóm fun.
  return group === 'fun' && walletCommands.has(name) ? 'wallet' : group;
}
const live = new Map();
const row = (...items) => new ActionRowBuilder().addComponents(items);
const button = (owner, action, label, emoji, style = ButtonStyle.Secondary, disabled = false) =>
  new ButtonBuilder().setCustomId('rp:' + owner + ':' + action).setStyle(style).setLabel(label).setEmoji(emoji).setDisabled(disabled);
const menu = (owner, action, hint, options) => row(new StringSelectMenuBuilder()
  .setCustomId('rp:' + owner + ':' + action).setPlaceholder(hint).addOptions(options));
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
    .filter(c => helpGroup(c.menuGroup || groupOf(c), c.data.name) === key && visible(i, c))
    .sort((a, b) => a.data.name.localeCompare(b.data.name));
}

async function profileFor(i, client) {
  const can = key => visible(i, client.commands.get(key));
  const uid = i.user.id;
  const profile = { balance: can('coin') ? 'Ví chưa tải được' : 'Ví đang tắt' };
  const [wallet, tasks] = await Promise.allSettled([
    can('coin') || can('diemdanh') ? store.read(i.guildId) : null,
    can('quests') ? require('./quests').listFor(i.guildId, uid) : null,
  ]);
  if (tasks.value) profile.quests = 'Nhiệm vụ ' + tasks.value.filter(q => q.done).length + '/' + tasks.value.length;
  if (wallet.value) {
    const { config, users } = wallet.value;
    const u = users?.[uid] || {};
    profile.currency = currency.currencyOf(wallet.value);
    const now = Date.now();
    if (can('coin')) {
      profile.amount = u.balance ?? game.startingBalance;
      profile.balance = currency.format(profile.amount, profile.currency);
    }
    if (can('diemdanh')) {
      const next = game.nextClaimAt(config, u);
      if (next > now) {
        profile.checkin = 'Điểm danh tiếp <t:' + Math.ceil(next / 1000) + ':R>';
      } else {
        const { reward } = game.checkInQuote(config, u, game.periods(now).day);
        profile.checkin = 'Điểm danh +' + currency.format(reward, profile.currency);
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

function musicView(i, client) {
  const card = new EmbedBuilder().setColor(0x24d9bf);
  musicCard(i, client, card);
  return { embeds: [card], allowedMentions: { parse: [] } };
}

// Chỉ tạo hướng dẫn từ định nghĩa slash. Không chạy execute khi chọn một lệnh.
function subcommands(i, data) {
  const manager = i.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
  const choices = [];
  for (const sub of data.options || []) {
    if (!manager && ((data.name === 'custom' && sub.name !== 'list') ||
      (data.name === 'points' && sub.name !== 'view') || (data.name === 'leaderboard' && sub.name !== 'show'))) continue;
    if (data.name === 'ticket') {
      if (['setup','channel'].includes(sub.name) && !i.memberPermissions?.has(PermissionFlagsBits.Administrator)) continue;
      if (sub.name === 'blacklist' && !manager) continue;
    }
    if (data.name === 'giveaway' && sub.name === 'coin' &&
        !require('../casino/prizes').canGrant(i.guild, i.user.id, i.memberPermissions)) continue;
    if (sub.type === 1) choices.push(sub);
    if (sub.type === 2) for (const child of sub.options) choices.push({ ...child, name: sub.name + ' ' + child.name });
  }
  return choices;
}

const examples = new Map([
  ['play', '/play song:Nơi này có anh'],
  ['chuyencoin', '/chuyencoin nguoi_nhan:@Minh so_coin:500'],
  ['volume', '/volume volume:50'],
  ['seek', '/seek time:01:25'],
]);
function instructions(path, entry) {
  const fields = (entry.options || []).filter(o => o.type > 2);
  const isMenu = entry.type === 3; // menu chuột phải (vd: Đọc to) không có mô tả kiểu lệnh slash
  const lines = [isMenu ? '**/' + path + '** · menu chuột phải (không phải lệnh slash)' : '**/' + path + '** · ' + (entry.description || '')];
  for (const opt of fields) lines.push('• `' + opt.name + '`' + (opt.required ? '' : ' (tùy chọn)') + ' — ' + opt.description);
  if (examples.has(path)) lines.push('Ví dụ  `' + examples.get(path) + '`');
  else if (!fields.length) lines.push(isMenu ? 'Chuột phải vào một tin nhắn rồi chọn “' + path + '”.' : 'Gõ `/' + path + '` trong Discord.');
  return lines.join('\n');
}

function heading(container, files, image, name, description, fallback) {
  if (!image) return container.addTextDisplayComponents(new TextDisplayBuilder().setContent(fallback));
  files.push({ attachment: image, name, description });
  const item = new MediaGalleryItemBuilder().setURL('attachment://' + name).setDescription(description);
  return container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(item));
}

function sectionFor(key) {
  if (key === 'wallet') return 'wallet';
  return entertainment.has(key) ? 'entertainment' : 'commands';
}

function addDirectory(container, i, client, section, group, selected, sub, unit) {
  // Chỉ đổi nhãn hiển thị, giữ nguyên /coin, /chuyencoin và so_coin.
  const localize = text => text.replace(/\bCoin\b/g, unit || 'tiền');
  const owner = i.user.id;
  const groups = categories.filter(c => sectionFor(c.key) === section)
    .map(c => ({ ...c, commands: commandsFor(client, c.key, i) }))
    .filter(c => c.commands.length);
  const active = groups.find(c => c.key === group);
  const display = content => container.addTextDisplayComponents(new TextDisplayBuilder().setContent(content));
  if (!groups.length) {
    display('Chưa có lệnh khả dụng trong bảng này.');
    return [];
  }
  const wallet = section === 'wallet';
  if (!wallet) {
    const options = groups.map(c => ({
      label: c.label + ' (' + c.commands.length + ')', value: c.key, emoji: c.emoji,
      description: c.description, default: c === active,
    }));
    if (active) options.unshift({ label: 'Thu gọn hướng dẫn', value: 'home', emoji: '⬆️' });
    else display(groups.map(c => c.label).join(' · '));
    container.addActionRowComponents(menu(owner, 'nav:' + section,
      section === 'entertainment' ? 'Xem lệnh giải trí' : 'Chọn nhóm lệnh', options));
    if (!active) return [];
  }
  const { key, commands: cmds } = active || groups[0];
  const cmd = active && cmds.find(c => c.data.name === selected);
  if (active && !cmd) display(cmds.map(c => '`/' + c.data.name + '`').join(' '));
  const path = active ? [key] : [];
  const items = cmds.map(({ data }) => {
    const desc = localize(data.description || '').slice(0, 100);
    const item = { label: '/' + data.name, value: data.name, default: cmd?.data.name === data.name };
    if (desc) item.description = desc; // mô tả rỗng không hợp lệ trong select menu
    return item;
  });
  if (wallet) {
    items.unshift({ label: 'Làm mới số dư', value: 'home', emoji: '🔄' });
  }
  container.addActionRowComponents(menu(owner, 'guide:' + key,
    wallet ? 'Xem lệnh ví hoặc làm mới số dư' : 'Chọn lệnh để xem cách dùng', items));
  if (cmd) {
    const data = cmd.data.toJSON();
    path.push(data.name);
    const options = subcommands(i, data);
    const option = options.find(o => o.name === sub);
    if (options.length) {
      container.addActionRowComponents(menu(owner, 'detail:' + group + ':' + data.name, 'Chọn thao tác cần hướng dẫn',
        options.map(o => ({ label: '/' + data.name + ' ' + o.name, description: localize(o.description).slice(0, 100),
          value: o.name, default: o === option }))));
      if (option) path.push(option.name);
    }
    const help = option ? instructions(data.name + ' ' + option.name, option)
      : options.length ? '**/' + data.name + '** · ' + data.description : instructions(data.name, data);
    display(localize(help));
  }
  return path;
}

function render(i, client, group = 'home', profile = {}, images, notice = '', selected = '', sub = '') {
  const owner = i.user.id;
  const files = [];
  const guide = new ContainerBuilder().setAccentColor(0x56d8fa);
  const panel = new ContainerBuilder().setAccentColor(0xff86b8);
  heading(guide, files, images?.guide, 'huong-dan.png', 'Hướng dẫn lệnh · Xem cách dùng và ví dụ',
    '## 📖 Hướng dẫn lệnh');
  group = helpGroup(group, selected);
  const wallet = new ContainerBuilder().setAccentColor(0xffbf58);
  heading(panel, files, images?.entertainment, 'giai-tri.png', 'Giải trí · Chọn hoạt động để bắt đầu', '## 🎮 Giải trí');
  const balance = profile.balance || 'Ví chưa tải được';
  heading(wallet, files, images?.wallet, 'vi.png', 'Ví của tôi · ' + balance, '## 👛 Ví của tôi\n🪙 **' + balance + '**');
  const path = [];
  for (const [container, section] of [[guide, 'commands'], [panel, 'entertainment'], [wallet, 'wallet']]) {
    path.push(...addDirectory(container, i, client, section, group, selected, sub, profile.currency));
  }
  const quick = (name, label, emoji) => visible(i, client.commands.get(name)) &&
    button(owner, 'do:' + name, label, emoji);
  const daily = visible(i, client.commands.get('diemdanh')) &&
    button(owner, ['daily', 'home', ...path].join(':'), 'Điểm danh', '✅', ButtonStyle.Success);
  const play = [quick('play', 'Phát nhạc', '🎧'), quick('join', 'Đọc tin nhắn', '🔊'), quick('taixiu', 'Tài Xỉu', '🎲'), quick('lieng', 'Liêng', '🃏'), quick('quests', 'Nhiệm vụ', '🎯')].filter(Boolean);
  const money = [daily, quick('chuyencoin', 'Chuyển ' + (profile.currency || 'tiền'), '💸'), quick('coin', 'Mở ví', '👛')].filter(Boolean);
  if (play.length) panel.addActionRowComponents(row(...play));
  if (money.length) wallet.addActionRowComponents(row(...money));
  if (profile.quests) panel.addTextDisplayComponents(new TextDisplayBuilder().setContent('-# ' + profile.quests));
  const info = [notice, !notice.includes('<t:') && profile.checkin && '-# ' + profile.checkin].filter(Boolean).join('\n');
  if (info) wallet.addTextDisplayComponents(new TextDisplayBuilder().setContent(info));
  const payload = { flags: MessageFlags.IsComponentsV2, components: [guide, panel, wallet], allowedMentions: { parse: [] } };
  if (files.length) payload.files = files;
  return payload;
}

function stopLive(id) {
  const old = live.get(id);
  if (old) {
    clearInterval(old.timer);
    clearTimeout(old.refresh);
    old.unsubscribe?.();
  }
  live.delete(id);
}

// Dồn các lần ghi liên tiếp (điểm danh và thưởng nhiệm vụ) thành một lần sửa bảng.
function watchBalance(id, i, profile, repaint) {
  const view = {};
  const schedule = () => {
    if (view.pending) { view.dirty = true; return; }
    if (view.refresh) return;
    view.refresh = setTimeout(async () => {
      view.refresh = null;
      if (live.get(id) !== view) return;
      view.pending = true;
      try {
        await repaint(() => live.get(id) === view);
      } catch {
        if (live.get(id) === view) stopLive(id);
      } finally {
        view.pending = false;
        if (view.dirty && live.get(id) === view) {
          view.dirty = false;
          schedule();
        }
      }
    }, 1200);
    view.refresh.unref?.();
  };
  view.unsubscribe = store.watchWallet(i.guildId, i.user.id, profile.amount, profile.currency, schedule);
  view.timer = setTimeout(() => { if (live.get(id) === view) stopLive(id); }, 600_000);
  view.timer.unref?.();
  live.set(id, view);
}

async function sendHelp(i, client, group, profile, selected, sub, notice, update, current) {
  let images;
  if (i.appPermissions?.has(PermissionFlagsBits.AttachFiles)) {
    try { images = await require('./panelBanner').banners(profile.balance); }
    catch (error) { console.warn('[help] Không vẽ được bảng:', error.message); }
  }
  if (!current()) return;
  const payload = render(i, client, group, profile, images, notice, selected, sub);
  if (update) payload.attachments = [];
  if (update && i.message && !i.message.flags.has(MessageFlags.IsComponentsV2)) {
    payload.content = null;
    payload.embeds = [];
  }
  try { return await i.editReply(payload); }
  catch (error) {
    // Chỉ gửi lại phần hiển thị khi Discord từ chối ảnh. Không chạy lại giao dịch ví.
    if (!images || (![50013, 50035, 40005].includes(error.code) && error.status !== 413)) throw error;
    if (!current()) return;
    const text = render(i, client, group, profile, null, notice, selected, sub);
    delete payload.files;
    return i.editReply({ ...payload, ...text, attachments: [] });
  }
}

async function open(i, client, key = 'home', update = false, notice = '', selected = '', sub = '') {
  const id = i.guildId + ':' + i.user.id;
  stopLive(id);
  // Không bao giờ thay thế nội dung bảng chung bằng số dư cá nhân.
  if (update && !i.message?.flags?.has(privateFlag)) update = false;
  if (key !== 'music') {
    if (!i.deferred) {
      if (update) await i.deferUpdate();
      else await i.deferReply({ flags: privateFlag });
    }
    const group = key === 'songs' ? 'music' : key;
    const profile = await profileFor(i, client);
    const reply = await sendHelp(i, client, group, profile, selected, sub, notice, update, () => true);
    if (reply?.flags?.has(privateFlag) && profile.amount != null) {
      stopLive(id);
      watchBalance(id, i, profile, async current => {
        const next = await profileFor(i, client);
        if (next.amount == null && current()) return stopLive(id);
        await sendHelp(i, client, group, next, selected, sub, '', true, current);
      });
    }
    return reply;
  }
  if (i.commandName !== 'nowplaying' && !await allowed(i, client, 'nowplaying')) return;
  const payload = await require('../music/board').musicView(i, client);
  if (update && !i.message.flags.has(MessageFlags.IsComponentsV2)) await i.update({ ...payload, attachments: [], content: null });
  else await i.reply({ ...payload, flags: privateFlag });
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
  if (await allowed(i, i.client, 'help')) return open(i, i.client, i.values[0] === 'music' ? 'songs' : i.values[0]);
}
module.exports = { categories, sectionFor, helpGroup, commandsFor, subcommands, musicView, row, button, menu, render, open, progress, handleSelect, stopLive };
