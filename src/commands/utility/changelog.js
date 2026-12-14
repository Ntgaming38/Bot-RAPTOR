const { SlashCommandBuilder } = require('discord.js');
const { show } = require('../../utils/systemPanel');

module.exports = {
  group: 'system',
  data: new SlashCommandBuilder().setName('changelog').setDescription('Đọc ghi chú cập nhật RAPTOR'),
  execute: (i, client) => show(i, client, 'changelog'),
};
