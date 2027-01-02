// /speed — tốc độ đọc của phiên hiện tại (0.5x–2.0x). Về 1.0x mỗi lần /join.
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { requireVoiceChannel, requireGuild } = require('./_helpers');
const { players } = require('../../tts/service');

module.exports = {
  group: 'tts',
  data: new SlashCommandBuilder()
    .setName('speed')
    .setDescription('Đổi tốc độ đọc của phiên hiện tại (0.5x–2.0x)')
    .addNumberOption((o) => o.setName('rate').setDescription('Tốc độ, ví dụ 1.5 = nhanh hơn 1.5 lần').setRequired(true).setMinValue(0.5).setMaxValue(2.0)),
  async execute(interaction) {
    if (!(await requireGuild(interaction))) return;
    const voiceChannel = await requireVoiceChannel(interaction);
    if (!voiceChannel) return;
    const player = players.get(interaction.guildId);
    if (!player || !player.connected || player.voiceChannelId !== voiceChannel.id) {
      return interaction.reply({ embeds: [errorEmbed('Bot chưa vào kênh thoại của bạn. Gõ `/join` trước đã.')], flags: MessageFlags.Ephemeral });
    }
    const rate = interaction.options.getNumber('rate', true);
    player.rate = rate;
    await interaction.reply({ embeds: [successEmbed(`⏩ Tốc độ đọc đã đổi thành **${rate}x**. (Hàng chờ dài sẽ tự đọc nhanh hơn một chút; về 1.0x khi bot vào phòng lại.)`)], flags: MessageFlags.Ephemeral });
  },
};
