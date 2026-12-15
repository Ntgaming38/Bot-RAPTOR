const { SlashCommandBuilder }=require('discord.js');
module.exports={
  group:'fun',
  data:new SlashCommandBuilder().setName('casino').setDescription('Mở bảng Tài Xỉu chung hoặc tìm lại bảng trong kênh').setDMPermission(false),
  execute(i) { return require('../../casino/interactions').handle(i,'casino'); },
};
