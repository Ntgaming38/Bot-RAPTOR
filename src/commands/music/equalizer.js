const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getQueue, requireSameVoice } = require('../../music/helpers');
const equalizer = require('../../music/equalizer');

module.exports = {
  group: 'music',
  data: new SlashCommandBuilder().setName('equalizer').setDescription('Đổi hiệu ứng âm thanh cho hàng chờ')
    .addStringOption(o => o.setName('preset').setDescription('Chọn hiệu ứng').setRequired(true)
      .addChoices(...Object.entries(equalizer.names).map(([value, name]) => ({ name, value })))),
  async execute(i, client) {
    if (!(await requireSameVoice(i))) return;
    const q = getQueue(i, client);
    const result = equalizer.apply(q, i.options.getString('preset', true));
    return i.reply({ flags: MessageFlags.Ephemeral, content: result.error || '🎛️ ' + result.message });
  },
};
