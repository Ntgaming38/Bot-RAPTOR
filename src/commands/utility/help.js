const { SlashCommandBuilder } = require('discord.js');
module.exports = {
  group: 'utility',
  data: new SlashCommandBuilder().setName('help').setDescription('Mở bảng lệnh, chọn nhóm và thao tác nhanh'),
  execute: (i, client) => require('../../utils/helpMenu').open(i, client),
};
