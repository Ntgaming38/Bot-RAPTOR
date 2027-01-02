// /tts — đọc ngay một câu (tối đa 40 từ). Dùng giọng riêng của bạn nếu đã đặt /myvoice.
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { requireVoiceChannel, requireGuild } = require('./_helpers');
const { players, enqueueSpeech } = require('../../tts/service');
const { getGuildSettings, dictionaryMap } = require('../../tts/settings');
const { applyDictionary } = require('../../tts/format');

module.exports = {
  group: 'tts',
  data: new SlashCommandBuilder()
    .setName('tts')
    .setDescription('Đọc ngay một câu trong kênh thoại (tối đa 40 từ)')
    .addStringOption((o) => o.setName('message').setDescription('Câu cần đọc (tối đa 40 từ)').setRequired(true).setMaxLength(1000)),
  async execute(interaction, client) {
    if (!(await requireGuild(interaction))) return;
    const voiceChannel = await requireVoiceChannel(interaction);
    if (!voiceChannel) return;
    const player = players.get(interaction.guildId);
    if (!player || !player.connected || player.voiceChannelId !== voiceChannel.id) {
      return interaction.reply({ embeds: [errorEmbed('Bot chưa vào kênh thoại của bạn. Gõ `/join` trước đã.')], flags: MessageFlags.Ephemeral });
    }
    const raw = interaction.options.getString('message', true).trim();
    const words = raw.split(/\s+/).filter(Boolean);
    if (words.length > 40) {
      return interaction.reply({ embeds: [errorEmbed(`Câu này dài ${words.length} từ — tối đa 40 từ thôi. Hãy chia nhỏ câu ra.`)], flags: MessageFlags.Ephemeral });
    }
    const settings = await getGuildSettings(interaction.guildId);
    const text = applyDictionary(raw, dictionaryMap(settings));
    if (!text) {
      return interaction.reply({ embeds: [errorEmbed('Câu này sau khi áp từ điển thì trống — không đọc được gì.')], flags: MessageFlags.Ephemeral });
    }
    const name = settings.names ? `${interaction.user.username} nói: ` : '';
    await enqueueSpeech(client, interaction.guild, {
      text: name + text,
      userId: interaction.user.id,
      userName: interaction.user.username,
      kind: 'say',
    });
    await interaction.reply({ embeds: [successEmbed(`🔊 Đang đọc: “${raw}”`)], flags: MessageFlags.Ephemeral });
  },
};
