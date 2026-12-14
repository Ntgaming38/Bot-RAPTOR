const { EmbedBuilder, MessageFlags, PermissionFlagsBits } = require('discord.js');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const ops = require('./operations');
const { version } = require('../../package.json');

async function status(client) {
  const db = require('../db');
  const start = process.cpuUsage();
  const time = performance.now();
  await delay(250);
  const cpu = process.cpuUsage(start);
  const pct = (cpu.user + cpu.system) / (10 * (performance.now() - time));
  const storage = db.isMongo()
    ? (db.mongoose.connection.readyState === 1 ? '🟢 MongoDB' : '🔴 MongoDB mất kết nối')
    : (require('../config').mongodbUri ? '🟠 JSON dự phòng' : '🟢 JSON');
  return [
    { name: 'Discord', value: client.isReady() ? '🟢 ' + client.ws.ping + ' ms' : '🔴 Mất kết nối', inline: true },
    { name: 'Bộ nhớ', value: Math.round(process.memoryUsage().rss / 1048576) + ' MB', inline: true },
    { name: 'CPU · theo một lõi', value: pct.toFixed(1) + '%', inline: true },
    { name: 'Dữ liệu', value: storage, inline: true },
    { name: 'Khởi động', value: '<t:' + Math.floor(Date.now() / 1000 - process.uptime()) + ':R>', inline: true },
    { name: 'Lệnh đã nạp', value: String(client.commands.size), inline: true },
  ];
}

function patchNotes() {
  const md = fs.readFileSync(path.join(__dirname, '../../CHANGELOG.md'), 'utf8');
  return md.split(/^## /m).slice(1, 4).map(section => {
    const [heading, ...body] = section.trim().split('\n');
    const text = body.join('\n').trim();
    return { name: heading.slice(0, 250), value: text.length > 990 ? text.slice(0, 985) + '…' : text || '—' };
  });
}

const titles = {
  botstatus: '📡 Trạng thái RAPTOR', diagnose: '🩺 Chẩn đoán hệ thống',
  errorlog: '📋 Sự cố gần đây', changelog: '📦 Các bản cập nhật', musiccheck: '🎧 Kiểm tra âm thanh',
};
async function show(i, client, name) {
  const flags = MessageFlags.Ephemeral;
  if (['diagnose', 'errorlog'].includes(name) && !i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    return i.reply({ content: 'Cần quyền Quản lý máy chủ.', flags });
  }
  await i.deferReply({ flags });
  const card = new EmbedBuilder().setColor(0x8072ff).setTitle(titles[name]).setFooter({ text: 'RAPTOR  /  v' + version }).setTimestamp();
  if (name === 'botstatus' || name === 'diagnose') card.addFields(await status(client));
  if (name === 'musiccheck' || name === 'diagnose') {
    card.addFields({ name: 'Nguồn nhạc · kết quả mẫu lưu 60 giây', value: await require('../music/check').musicCheck(i, client) });
  }
  if (name === 'diagnose') {
    const ai = require('./aiChat');
    const st = await require('./commandPolicy').readPolicy(i.guildId);
    const cfg = ai.cfgOf(st);
    card.addFields(
      { name: 'Tác vụ nền', value: ops.serviceStatus().join('\n') || 'Chưa khởi động' },
      { name: 'AI Chat', value: (!st ? 'Chưa đọc được cấu hình' : st.maintenanceGroups?.includes('ai') ? 'Bảo trì' : cfg.enabled ? 'Bật' : 'Tắt') +
        ' · ' + cfg.provider + ' · Gemini ' + (ai.keyConfigured() ? 'đã cấu hình' : 'chưa có khóa') +
        ' · Cầu nối ' + (require('./aiBridge').secretConfigured() ? 'đã cấu hình' : 'đang tắt') });
  }
  if (name === 'changelog') card.addFields(patchNotes()).setURL('https://github.com/Ntgaming38/Bot-RAPTOR/blob/main/CHANGELOG.md');
  if (name === 'errorlog') {
    const music = require('../music/diag').recentMusicEvents(100)
      .filter(e => e.guildId === i.guildId && ['error', 'stream-dead', 'playerError'].includes(e.type))
      .map(e => ({ at: e.ts, text: 'Nhạc · ' + require('../music/errors').explain(e.detail) }));
    const rows = [...ops.recent(i.guildId), ...music].sort((a, b) => b.at - a.at).slice(0, 12);
    card.setDescription(rows.map(e => '<t:' + Math.floor(e.at / 1000) + ':R>  ' + e.text).join('\n') || 'Chưa ghi nhận sự cố.');
  }
  return i.editReply({ embeds: [card], allowedMentions: { parse: [] } });
}
module.exports = { show, status, patchNotes };
