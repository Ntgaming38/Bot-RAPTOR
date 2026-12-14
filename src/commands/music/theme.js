const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { choices } = require('../../music/art');
module.exports = {
  group: 'music', menuGroup: 'library',
  data: new SlashCommandBuilder().setName('theme').setDescription('Đổi nền bảng nhạc của máy chủ')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o => o.setName('style').setDescription('Giao diện').setRequired(true).addChoices(...choices)),
  async execute(i) {
    const choice = choices.find(t => t.value === i.options.getString('style'));
    if (!choice || !i.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
      return i.reply({ content: 'Cần chọn giao diện hợp lệ và có quyền Quản lý máy chủ.', flags: MessageFlags.Ephemeral });
    }
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    await require('../../utils/guildSettings').saveGuildSettings(i.guildId, { musicTheme: choice.value });
    return i.editReply({ content: 'Đã chọn **' + choice.name + '**. Mở /nowplaying để xem.' });
  },
};
