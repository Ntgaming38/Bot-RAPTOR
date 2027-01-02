// /join — cho bot vào kênh thoại của bạn và gắn kênh chat hiện tại để đọc tin nhắn.
const { SlashCommandBuilder, MessageFlags, ChannelType } = require('discord.js');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { requireVoiceChannel, requireGuild } = require('./_helpers');
const { getPlayer, botVoicePerms } = require('../../tts/service');
const { getGuildSettings, saveGuildSettings } = require('../../tts/settings');

module.exports = {
  group: 'tts',
  data: new SlashCommandBuilder()
    .setName('join')
    .setDescription('Cho bot vào kênh thoại của bạn và đọc tin nhắn ở kênh chat này'),
  async execute(interaction, client) {
    if (!(await requireGuild(interaction))) return;
    const voiceChannel = await requireVoiceChannel(interaction);
    if (!voiceChannel) return;
    if (voiceChannel.type !== ChannelType.GuildVoice) {
      return interaction.reply({ embeds: [errorEmbed('Bot chỉ vào được kênh thoại thường (không vào được kênh sân khấu).')], flags: MessageFlags.Ephemeral });
    }
    if (!botVoicePerms(interaction.guild, voiceChannel)) {
      return interaction.reply({ embeds: [errorEmbed('Bot cần quyền Xem kênh, Kết nối và Nói ở kênh thoại này.')], flags: MessageFlags.Ephemeral });
    }
    const player = getPlayer(client, interaction.guild);
    try {
      await player.join(voiceChannel, interaction.channelId);
    } catch (e) {
      return interaction.reply({ embeds: [errorEmbed(e.message)], flags: MessageFlags.Ephemeral });
    }
    // Gắn kênh chat hiện tại + đặt lại tốc độ về 1.0x mỗi lần vào phòng.
    player.rate = 1.0;
    await saveGuildSettings(interaction.guildId, { channelId: interaction.channelId });
    const settings = await getGuildSettings(interaction.guildId);
    await interaction.reply({
      embeds: [successEmbed(`🔊 Bot đã vào **${voiceChannel.name}** và sẽ đọc tin nhắn ở kênh <#${interaction.channelId}>.\nGiọng: **${settings.voice}** · Tốc độ: 1.0x\nGõ \`/tts\` để đọc ngay một câu, \`/leave\` để bot rời phòng.`)],
    });
  },
};
