const { SlashCommandBuilder }=require('discord.js');
module.exports={
  group:'fun',
  data:new SlashCommandBuilder().setName('diemdanh').setDescription('Điểm danh để nhận xu ảo theo cài đặt của máy chủ').setDMPermission(false),
  execute(i) { return require('../../casino/interactions').handle(i,'diemdanh'); },
};
