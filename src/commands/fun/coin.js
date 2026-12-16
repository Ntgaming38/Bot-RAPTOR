const { SlashCommandBuilder }=require('discord.js');
module.exports={
  group:'fun',
  data:new SlashCommandBuilder().setName('coin').setDescription('Xem ví Coin, nhận Coin từ nhiệm vụ chat và voice').setDMPermission(false),
  execute(i) { return require('../../casino/interactions').handle(i,'coin'); },
};
