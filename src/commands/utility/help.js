const { SlashCommandBuilder } = require('discord.js');
const { categories, open } = require('../../utils/helpMenu');
module.exports = {
  group: 'utility',
  data: new SlashCommandBuilder().setName('help').setDescription('Tra cứu lệnh và mở bảng giải trí RAPTOR').setDMPermission(false)
    .addStringOption(o => o.setName('group').setDescription('Mở thẳng một nhóm chức năng')
      .addChoices(...categories.map(c => ({ name: c.label, value: c.key })))),
  execute: (i, client) => open(i, client, i.options?.getString?.('group') || 'home'),
};
