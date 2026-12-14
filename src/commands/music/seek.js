const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { requireSameVoice, getQueue } = require('../../music/helpers');
const { changeStream } = require('../../music/monitor');

function parseTime(value) {
  const str = String(value).trim();
  if (!/^\d{1,6}(?::[0-5]\d){0,2}$/.test(str)) return NaN;
  return str.split(':').reduce((sec, n) => sec * 60 + Number(n), 0) * 1000;
}

module.exports = {
  group: 'music', parseTime,
  data: new SlashCommandBuilder().setName('seek').setDescription('Tua đến vị trí trong bài hát')
    .addStringOption(o => o.setName('time').setDescription('Số giây, phút:giây hoặc giờ:phút:giây').setRequired(true)),
  async execute(i, client) {
    if (!(await requireSameVoice(i))) return;
    const q = getQueue(i, client);
    const time = i.options.getString('time', true);
    const ms = parseTime(time);
    const flags = MessageFlags.Ephemeral;
    if (!q?.currentTrack || !q.node.totalDuration) return i.reply({ content: 'Cần một bài có thời lượng xác định để tua.', flags });
    if (!Number.isFinite(ms) || ms >= q.node.totalDuration) return i.reply({ content: 'Chọn vị trí trước cuối bài, ví dụ 01:25.', flags });
    if (q.node.isPaused()) return i.reply({ content: 'Hãy tiếp tục phát trước khi tua.', flags });
    await i.deferReply({ flags });
    const ok = await changeStream(q, () => q.node.seek(ms)).catch(() => false);
    return i.editReply({ content: ok ? '⏩ Đã yêu cầu tua tới ' + ms / 1000 + ' giây.' : 'Chưa tua được. Hãy thử lại khi âm thanh đã ổn định.' });
  },
};
