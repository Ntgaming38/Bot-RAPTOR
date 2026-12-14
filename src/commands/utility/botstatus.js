const { SlashCommandBuilder } = require('discord.js');
const { show } = require('../../utils/systemPanel');

module.exports = {
  group: 'system',
  data: new SlashCommandBuilder().setName('botstatus').setDescription('Xem CPU, RAM, Discord, dữ liệu và thời gian hoạt động'),
  execute: (i, client) => show(i, client, 'botstatus'),
};
