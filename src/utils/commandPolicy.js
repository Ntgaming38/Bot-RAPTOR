const { MessageFlags } = require('discord.js');
const settings = require('./guildSettings');

const groups = {
  music: 'Nhạc', ai: 'AI Chat', fun: 'Giải trí và kinh tế', level: 'Lệnh cấp độ',
  ticket: 'Lệnh ticket', giveaway: 'Lệnh giveaway', moderation: 'Lệnh quản trị',
  tts: 'Đọc tin nhắn (TTS)',
};
function groupOf(cmd) {
  if (cmd.data.name === 'ai') return 'ai';
  return cmd.group === 'nhạc' ? 'music' : cmd.group;
}
function reason(st, cmd) {
  const name = cmd.data.name;
  if (name === 'maintenance') return null;
  if (st?.disabledCommands?.includes(name)) return 'Lệnh /' + name + ' đang tắt trên Dashboard.';
  if (['disconnect', 'musiccheck'].includes(name)) return null;
  const group = groupOf(cmd);
  if (st?.maintenanceGroups?.includes(group)) return '🚧 ' + groups[group] + ' đang bảo trì trên server này.';
  return null;
}

async function readPolicy(guildId) {
  let timer;
  try {
    return await Promise.race([
      settings.getGuildSettings(guildId, { strict: true }),
      new Promise(resolve => { timer = setTimeout(() => resolve(null), 1300); }),
    ]) || settings.lastKnown(guildId);
  } catch { return settings.lastKnown(guildId); }
  finally { clearTimeout(timer); }
}

async function allowed(i, client, name) {
  const cmd = client.commands.get(name);
  if (!cmd) return false;
  const perms = cmd.data.default_member_permissions;
  let why;
  if (!i.guildId && (!i.isChatInputCommand?.() || ['system', 'music', 'ai'].includes(groupOf(cmd)) || name === 'help')) why = 'Hãy mở bảng trong server Discord.';
  else if (!i.isChatInputCommand?.() && perms != null && !i.memberPermissions?.has(BigInt(perms))) why = 'Bạn không có quyền dùng lệnh này.';
  else if (i.guildId && name !== 'maintenance') {
    const st = await readPolicy(i.guildId);
    if (!st && !['diagnose', 'botstatus', 'musiccheck', 'disconnect', 'errorlog'].includes(name)) {
      why = 'Chưa đọc được cấu hình server. Hãy thử lại sau vài giây.';
    } else why = reason(st, cmd) || require('../music/room').restriction(i, name, st);
    if (name === 'sleep' && st?.disabledCommands?.includes('disconnect')) why = 'Lệnh ngắt kết nối đang tắt.';
  }
  if (!why) return true;
  await i.reply({ content: why, flags: MessageFlags.Ephemeral });
  return false;
}

async function musicAvailable(guildId) {
  const st = await settings.getGuildSettings(guildId, { strict: true });
  return !reason(st, { group: 'music', data: { name: 'play' } });
}

module.exports = { readPolicy, groups, groupOf, reason, allowed, musicAvailable };
