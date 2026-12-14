const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getQueue, requireSameVoice } = require('../../music/helpers');
const { changeStream } = require('../../music/monitor');
const names = { off: 'Âm gốc', bassboost: 'Bass Boost', nightcore: 'Nightcore', vaporwave: 'Slowed', karaoke: 'Karaoke' };
module.exports = {
  group: 'music',
  data: new SlashCommandBuilder().setName('equalizer').setDescription('Đổi hiệu ứng âm thanh cho hàng chờ')
    .addStringOption(o => o.setName('preset').setDescription('Chọn hiệu ứng').setRequired(true)
      .addChoices(...Object.entries(names).map(([value, name]) => ({ name, value })))),
  async execute(i, client) {
    if (!(await requireSameVoice(i))) return;
    const q = getQueue(i, client);
    const key = i.options.getString('preset', true);
    const flags = MessageFlags.Ephemeral;
    if (!Object.hasOwn(names, key) || !q?.currentTrack || q.node.isPaused()) return i.reply({ content: 'Hãy phát nhạc trước khi đổi hiệu ứng.', flags });
    const ff = q.filters.ffmpeg;
    const filters = key === 'off' ? [] : [key];
    if (ff.getFiltersEnabled().join() === filters.join()) return i.reply({ content: 'Đang dùng ' + names[key] + '.', flags });
    await i.deferReply({ flags });
    const ok = await changeStream(q, () => ff.setFilters(filters)).catch(() => false);
    return i.editReply({ content: ok ? '🎛️ Hiệu ứng · **' + names[key] + '**' : 'Chưa áp dụng được hiệu ứng. Kiểm tra /musiccheck.' });
  },
};
