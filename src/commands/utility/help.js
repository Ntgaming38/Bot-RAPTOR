const { SlashCommandBuilder } = require('discord.js');
const { categories, open } = require('../../utils/helpMenu');
module.exports = {
  group: 'utility',
  data: new SlashCommandBuilder().setName('help').setDescription('Xem hướng dẫn lệnh, mở trò chơi và ví Coin').setDMPermission(false)
    .addStringOption(o => o.setName('group').setDescription('Xem hướng dẫn của một nhóm lệnh')
      .addChoices(...categories.map(c => ({ name: c.label, value: c.key })))),
  execute(i, client) {
    const group = i.options?.getString?.('group');
    return open(i, client, group === 'music' ? 'songs' : group || 'home');
  },
};
