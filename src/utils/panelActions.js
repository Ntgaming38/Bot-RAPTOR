const { MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle, ButtonStyle, PermissionFlagsBits } = require('discord.js');
const ui = require('./helpMenu');
const { allowed, groups } = require('./commandPolicy');
const config = require('../config');
const flags = MessageFlags.Ephemeral;

// Chỉ chuyển tiếp các thao tác đã khai báo. Lệnh quản trị có tham số đối
// tượng/kênh/role dùng liên kết slash để Discord tự kiểm tra và nhập liệu.
const direct = new Set(['taixiu', 'lieng', 'coin', 'diemdanh', 'musicrank', 'wrapped', 'voteskip', 'previous', 'pause', 'resume', 'queue', 'skip', 'shuffle', 'history', 'lyrics', 'nowplaying',
  'musiccheck', 'musicstats', 'botstatus', 'errorlog', 'diagnose', 'changelog', 'join',
  'rank', 'roll', 'quests', 'colors', 'uptime', 'ping', 'botinfo', 'serverinfo', 'userinfo', 'avatar']);
const confirm = new Set(['disconnect', 'clearqueue']);
const choices = new Set(['aidj', 'theme', 'radio', 'equalizer', 'autoplay', 'loop']);
const subcommands = new Map([
  ['pin', ['add', 'list', 'remove']], ['shared', ['add', 'list', 'remove', 'play']],
  ['musicboard', ['setup', 'remove', 'status']], ['favorite', ['add', 'list', 'remove']], ['playlist', ['list', 'save', 'play', 'delete']],
  ['ai', ['status', 'on', 'off', 'reset']], ['leaderboard', ['show']],
]);
const inputs = new Map([
  ['sleep', ['minutes', 'Hẹn giờ ngủ', 'Nhập 1–720 phút, 0 để hủy', 3]],
  ['play', ['song', 'Phát nhạc', 'Tên bài hoặc liên kết YouTube, SoundCloud', 500]],
  ['volume', ['volume', 'Âm lượng', 'Nhập số từ 0 đến ' + config.maxVolume, 4]],
  ['seek', ['time', 'Tua nhạc', 'Ví dụ 01:25 hoặc 85 giây (nhập 85)', 12]],
  ['remove', ['position', 'Bỏ bài trong hàng chờ', 'Số thứ tự bài trong /queue', 5]],
  ['playlist:save', ['name', 'Lưu playlist', 'Tên playlist', 40]],
  ['playlist:play', ['name', 'Phát playlist', 'Tên playlist', 40]],
  ['playlist:delete', ['name', 'Xóa playlist', 'Nhập đúng tên playlist để xóa', 40]],
]);

function form(i, action, [field, title, hint, max]) {
  const input = new TextInputBuilder().setCustomId(field).setLabel(title).setStyle(TextInputStyle.Short)
    .setRequired(true).setMaxLength(max).setPlaceholder(hint);
  return i.showModal(new ModalBuilder().setCustomId('rp:' + i.user.id + ':form:' + action)
    .setTitle(title).addComponents(ui.row(input)));
}

// Dùng chính execute() và kiểm tra voice của lệnh. Không sửa options của
// interaction Discord gốc. Phản hồi của bảng là riêng tư, picker dùng tin
// công khai như /play để bot còn sửa được khi tự chọn sau 60 giây.
async function run(i, client, name, sub, args = {}) {
  const cmd = client.commands.get(name);
  const get = key => args[key] ?? null;
  const options = { getString: get, getInteger: get, getUser: get, getSubcommand: () => sub };
  const asPrivate = data => {
    const { ephemeral, ...rest } = data || {};
    return { ...rest, flags: (rest.flags || 0) | flags };
  };
  const adapter = new Proxy(i, {
    get(target, key) {
      if (key === 'options') return options;
      if (key === 'commandName') return name;
      if (name !== 'play' && ['reply', 'deferReply', 'followUp'].includes(key)) return data => target[key](asPrivate(data));
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return cmd.execute(adapter, client);
}

async function usage(i, client, cmd) {
  await i.deferReply({ flags });
  const manager = config.guildId ? i.guild?.commands : client.application?.commands;
  const data = cmd.data.toJSON();
  let id = manager?.cache?.find(c => c.name === data.name)?.id;
  if (!id && manager) {
    const all = await manager.fetch().catch(() => null);
    id = all?.find(c => c.name === data.name)?.id;
  }
  const line = (path, desc) => (id ? '</' + path + ':' + id + '>' : '`/' + path + '`') + '  ·  ' + desc;
  const lines = ui.subcommands(i, data).map(sub => line(data.name + ' ' + sub.name, sub.description));
  if (!lines.length) lines.push(line(data.name, data.description));
  return i.editReply({ embeds: [{ color: 0x876aff, title: id ? 'Bấm lệnh để nhập thông tin trong Discord' : 'Gõ lệnh trong Discord',
    description: lines.join('\n').slice(0, 4000) }] });
}

function select(i, action, prompt, options) {
  return i.reply({ flags, content: prompt, components: [ui.menu(i.user.id, action, 'Chọn thao tác', options)] });
}

async function handle(i, client, id = i.customId) {
  const [, owner, event, target, param, selected, detail] = id.split(':');
  if (event === 'deck') return require('../music/board').handle(i, client);
  const deny = () => i.reply({ flags, content: 'Thao tác không hợp lệ. Hãy mở /help của bạn.' });
  if (owner !== i.user.id || !i.guildId) return deny();
  const value = i.values?.[0];
  if (event === 'ask') return require('./aiActions').open(i,client,target);
  if (event === 'shelf') return require('../music/shelf').select(i, client, target, param);
  if (event === 'mood') {
    if (!value || value.length > 95 || !await allowed(i, client, 'aidj') || !await allowed(i, client, 'play')) return;
    return run(i, client, 'play', null, { song: value });
  }
  if (event === 'daily') {
    if (!['home', 'entertainment'].includes(target) || !i.message?.flags?.has(flags)) return deny();
    if (!await allowed(i, client, 'diemdanh')) return;
    await i.deferUpdate();
    let notice;
    try { notice = await require('../casino/interactions').checkIn(i); }
    catch (error) {
      if (!(error instanceof require('../casino/game').GameError)) throw error;
      notice = error.message;
    }
    const group = ui.categories.some(c => c.key === param) ? param : 'home';
    return ui.open(i, client, group === 'music' ? 'songs' : group, true, notice, selected, detail);
  }
  if (event === 'guide' || event === 'detail') {
    if (!await allowed(i, client, 'help')) return;
    if (event === 'guide' && target === 'wallet' && value === 'home') return ui.open(i, client, 'home', true);
    const name = event === 'guide' ? value : param;
    const group = ui.helpGroup(target, name);
    const cmd = ui.commandsFor(client, group, i).find(c => c.data.name === name);
    if (!cmd || !ui.categories.some(c => c.key === group)) return deny();
    if (event === 'detail' && !ui.subcommands(i, cmd.data.toJSON()).some(o => o.name === value)) return deny();
    return ui.open(i, client, group === 'music' ? 'songs' : group, true, '', name, event === 'detail' ? value : '');
  }
  if (event === 'nav' || event === 'view') {
    const page = event === 'nav' ? value : target;
    if (event === 'nav' && target && page !== 'home' && ui.sectionFor(page) !== target) return deny();
    if (!['home', 'commands', 'entertainment'].includes(page) && !ui.categories.some(c => c.key === page)) return deny();
    if (!await allowed(i, client, 'help')) return;
    return ui.open(i, client, event === 'nav' && page === 'music' ? 'songs' : page, true);
  }
  const name = event === 'pick' ? value : target;
  // Kiểm tra đúng nhóm trước, rồi đọc lại quyền và cấu hình hiện tại bằng allowed().
  if (event === 'pick' && !ui.commandsFor(client, ui.helpGroup(target, name)).some(c => c.data.name === name)) return deny();
  const cmd = client.commands.get(name);
  if (!cmd) return deny();
  if (!(await allowed(i, client, name))) return;
  if (name === 'ai' && !i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return i.reply({ flags, content: 'Cần quyền Quản lý máy chủ.' });
  const json = cmd.data.toJSON();
  if (event === 'form') {
    const spec = inputs.get([name, param].filter(Boolean).join(':'));
    if (!spec || !i.isModalSubmit()) return deny();
    const [key, , , max] = spec;
    let raw = i.fields.getTextInputValue(key).trim();
    if (!raw || raw.length > max) return deny();
    if (key === 'minutes') {
      if (!/^\d+$/.test(raw) || Number(raw) > 720) return i.reply({ flags, content: spec[2] });
      raw = Number(raw);
    }
    if (['volume', 'position'].includes(key)) {
      if (!/^\d+$/.test(raw) || (key === 'volume' ? Number(raw) > config.maxVolume : Number(raw) < 1)) {
        return i.reply({ flags, content: spec[2] });
      }
      raw = Number(raw);
    }
    if (name === 'playlist' && param === 'play' && !(await allowed(i, client, 'play'))) return;
    return run(i, client, name, param, { [key]: raw });
  }
  if (event === 'choice') {
    if (!choices.has(name)) return deny();
    const opt = json.options[0];
    if (!opt.choices.some(c => c.value === value)) return deny();
    return run(i, client, name, null, { [opt.name]: value });
  }
  if (event === 'confirm') {
    if (!confirm.has(name)) return deny();
    return run(i, client, name);
  }
  if (name === 'maintenance') {
    if (event === 'group' && Object.hasOwn(groups, value)) {
      return select(i, 'mode:maintenance:' + value, '🚧 ' + groups[value], [
        { label: 'Bật bảo trì', value: 'on' }, { label: 'Mở lại', value: 'off' },
      ]);
    }
    if (event === 'mode' && Object.hasOwn(groups, param) && ['on', 'off'].includes(value)) {
      return run(i, client, name, null, { group: param, mode: value });
    }
    return select(i, 'group:maintenance', 'Chọn nhóm muốn bảo trì hoặc mở lại', Object.entries(groups).map(([value, label]) => ({ label, value })));
  }
  if (!['pick', 'do', 'sub'].includes(event)) return deny();
  if (name === 'chuyencoin') return cmd.showForm(i);
  if (choices.has(name)) return select(i, 'choice:' + name, json.description, json.options[0].choices.map(c => ({ value: c.value, label: c.name })));
  if (confirm.has(name)) return i.reply({ flags, content: name === 'disconnect' ? 'Xóa hàng chờ và rời phòng?' : 'Xóa toàn bộ bài đang chờ?',
    components: [ui.row(ui.button(owner, 'confirm:' + name, 'Xác nhận', '✅', ButtonStyle.Danger))] });
  if (inputs.has(name)) return form(i, name, inputs.get(name));
  if (subcommands.has(name)) {
    const sub = event === 'sub' ? value : param;
    if (!sub) {
      if (name === 'ai' || name === 'leaderboard') return usage(i, client, cmd);
      return select(i, 'sub:' + name, json.description, json.options.map(o => ({ value: o.name, label: o.description })));
    }
    if (!subcommands.get(name).includes(sub)) return deny();
    const action = name + ':' + sub;
    if (inputs.has(action)) return form(i, action, inputs.get(action));
    return run(i, client, name, sub);
  }
  if (direct.has(name)) return run(i, client, name);
  if (event === 'do' && name === 'shop' && param === 'list') return run(i, client, name, 'list');
  if (name === 'help') return ui.open(i, client, 'home', true);
  return usage(i, client, cmd);
}

module.exports = { handle, run };
