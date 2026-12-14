const { SlashCommandBuilder } = require('discord.js');
const { show } = require('../../utils/systemPanel');

module.exports = {
  group: 'music',
  data: new SlashCommandBuilder().setName('musiccheck').setDescription('Kiểm tra nguồn nhạc, FFmpeg, yt-dlp và quyền voice'),
  execute: (i, client) => show(i, client, 'musiccheck'),
};
