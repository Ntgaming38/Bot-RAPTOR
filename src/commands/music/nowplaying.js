const { SlashCommandBuilder } = require('discord.js');
module.exports = {
  group: 'music',
  data: new SlashCommandBuilder().setName('nowplaying').setDescription('Mở bảng nhạc với thanh tiến trình và nút điều khiển'),
  execute: (i, client) => require('../../utils/helpMenu').open(i, client, 'music'),
};
