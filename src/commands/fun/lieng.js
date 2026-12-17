const { SlashCommandBuilder } = require('discord.js');
module.exports = {
  group: 'fun',
  data: new SlashCommandBuilder()
    .setName('lieng')
    .setDescription('Mở bàn Liêng RAPTOR VIP, chơi với bạn bè hoặc BOT')
    .setDMPermission(false),
  execute(i) {
    return require('../../lieng/interactions').handle(i, true);
  },
};
