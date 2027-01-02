// /leave — bot rời kênh thoại, dừng đọc. Nếu phòng trống thì ai cũng dùng được;
// nếu còn người khác, cần quyền Di chuyển thành viên (như Voxy).
const { SlashCommandBuilder, MessageFlags, PermissionFlagsBits } = require('discord.js');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { requireGuild } = require('./_helpers');
const { players, onBotDisconnected } = require('../../tts/service');

module.exports = {
  group: 'tts',
  data: new SlashCommandBuilder()
    .setName('leave')
    .setDescription('Bot rời kênh thoại và dừng đọc tin nhắn'),
  async execute(interaction, client) {
    if (!(await requireGuild(interaction))) return;
    const player = players.get(interaction.guildId);
    if (!player || !player.connected) {
      return interaction.reply({ embeds: [errorEmbed('Bot không ở trong kênh thoại nào.')], flags: MessageFlags.Ephemeral });
    }
    const voiceChannel = interaction.guild.channels.cache.get(player.voiceChannelId);
    const others = voiceChannel ? [...voiceChannel.members.values()].filter((m) => !m.user.bot && m.id !== interaction.user.id) : [];
    const myChannel = interaction.member?.voice?.channel;
    const inSameRoom = myChannel && myChannel.id === player.voiceChannelId;
    const canMove = interaction.memberPermissions?.has(PermissionFlagsBits.MoveMembers);
    if (others.length > 0 && !inSameRoom && !canMove) {
      return interaction.reply({ embeds: [errorEmbed('Phòng còn người khác — bạn cần vào cùng phòng với bot, hoặc có quyền Di chuyển thành viên, mới cho bot rời được.')], flags: MessageFlags.Ephemeral });
    }
    const name = voiceChannel?.name || 'kênh thoại';
    await onBotDisconnected(client, interaction.guild);
    await interaction.reply({ embeds: [successEmbed(`👋 Bot đã rời **${name}**.`)] });
  },
};
