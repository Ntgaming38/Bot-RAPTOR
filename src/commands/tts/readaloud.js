// Menu chuột phải "Đọc to" — đọc một tin nhắn bất kỳ (tối đa 40 từ) bằng
// giọng riêng của người gửi. Chỉ đọc khi mọi người trong phòng đều xem
// được kênh chứa tin đó (như Voxy).
const { ContextMenuCommandBuilder, ApplicationCommandType, MessageFlags } = require('discord.js');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { players, enqueueSpeech, everyoneCanSee } = require('../../tts/service');
const { getGuildSettings, getUserSettings, dictionaryMap } = require('../../tts/settings');
const { formatMessage } = require('../../tts/format');

module.exports = {
  group: 'tts',
  data: new ContextMenuCommandBuilder()
    .setName('Đọc to')
    .setType(ApplicationCommandType.Message),
  async execute(interaction) {
    if (!interaction.guildId) {
      return interaction.reply({ embeds: [errorEmbed('Đọc to chỉ dùng trong server Discord.')], flags: MessageFlags.Ephemeral });
    }
    const player = players.get(interaction.guildId);
    if (!player || !player.connected) {
      return interaction.reply({ embeds: [errorEmbed('Bot chưa vào kênh thoại nào. Gõ `/join` trước đã.')], flags: MessageFlags.Ephemeral });
    }
    const voiceChannel = interaction.guild.channels.cache.get(player.voiceChannelId);
    const target = interaction.targetMessage;
    if (!voiceChannel || !target) {
      return interaction.reply({ embeds: [errorEmbed('Không đọc được tin nhắn này.')], flags: MessageFlags.Ephemeral });
    }
    if (!everyoneCanSee(voiceChannel, target.channel)) {
      return interaction.reply({ embeds: [errorEmbed('Không đọc được: có người trong phòng không xem được kênh chứa tin này.')], flags: MessageFlags.Ephemeral });
    }
    const settings = await getGuildSettings(interaction.guildId);
    const senderSettings = await getUserSettings(target.author.id);
    if (senderSettings.privacyStop) {
      return interaction.reply({ embeds: [errorEmbed('Người gửi tin này đã tắt đọc tin của họ (riêng tư).')], flags: MessageFlags.Ephemeral });
    }
    const text = formatMessage(target, dictionaryMap(settings), { maxWords: 40, anonymous: !settings.names });
    if (!text) {
      return interaction.reply({ embeds: [errorEmbed('Tin này không đọc được (trống, là lệnh, hoặc dài quá 40 từ).')], flags: MessageFlags.Ephemeral });
    }
    const name = settings.names ? `${target.author.username} nói: ` : '';
    await enqueueSpeech(interaction.client, interaction.guild, {
      text: name + text,
      userId: target.author.id,
      userName: target.author.username,
      kind: 'readaloud',
    });
    await interaction.reply({ embeds: [successEmbed(`🔊 Đang đọc tin của **${target.author.username}**.`)], flags: MessageFlags.Ephemeral });
  },
};
