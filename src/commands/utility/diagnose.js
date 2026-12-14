const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { show } = require('../../utils/systemPanel');

module.exports = {
  group: 'system',
  data: new SlashCommandBuilder().setName('diagnose').setDescription('Chẩn đoán hệ thống, AI, nhạc và các tác vụ nền')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  execute: (i, client) => show(i, client, 'diagnose'),
};
