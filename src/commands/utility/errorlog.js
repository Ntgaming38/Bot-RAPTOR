const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { show } = require('../../utils/systemPanel');

module.exports = {
  group: 'system',
  data: new SlashCommandBuilder().setName('errorlog').setDescription('Xem sự cố hệ thống và lỗi của server này')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  execute: (i, client) => show(i, client, 'errorlog'),
};
