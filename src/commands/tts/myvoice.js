// /myvoice — xem/đổi giọng đọc riêng của bạn (dùng cho tin bạn gửi và /tts).
// Chọn "Theo giọng của bot" để quay về giọng chung của server.
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { voiceChoices, requireGuild } = require('./_helpers');
const { getUserSettings, saveUserSettings, getGuildSettings } = require('../../tts/settings');
const { voiceLabel } = require('../../tts/voices');

module.exports = {
  group: 'tts',
  data: new SlashCommandBuilder()
    .setName('myvoice')
    .setDescription('Xem hoặc đổi giọng đọc riêng của bạn')
    .addStringOption((o) => o.setName('voice').setDescription('Giọng riêng của bạn').addChoices(
      { name: 'Theo giọng của bot', value: '__default__' },
      ...voiceChoices(),
    )),
  async execute(interaction) {
    if (!(await requireGuild(interaction))) return;
    const settings = await getGuildSettings(interaction.guildId);
    const userSettings = await getUserSettings(interaction.user.id);
    const choice = interaction.options.getString('voice');
    if (!choice) {
      const mine = userSettings.voice ? voiceLabel(userSettings.voice) : `Theo giọng của bot (${voiceLabel(settings.voice)})`;
      return interaction.reply({
        embeds: [successEmbed(`🎙️ **Giọng riêng của bạn:** ${mine}\n\nĐổi bằng \`/myvoice voice:<giọng>\`. Chọn "Theo giọng của bot" để quay về giọng chung của server.`)],
        flags: MessageFlags.Ephemeral,
      });
    }
    if (!settings.myvoiceAllowed) {
      return interaction.reply({ embeds: [errorEmbed('Server này đã tắt cho chọn giọng riêng (xem /tts-settings config).')], flags: MessageFlags.Ephemeral });
    }
    if (choice === '__default__') {
      await saveUserSettings(interaction.user.id, { voice: null });
      return interaction.reply({ embeds: [successEmbed(`🎙️ Giọng của bạn đã về **theo giọng của bot** (${voiceLabel(settings.voice)}).`)], flags: MessageFlags.Ephemeral });
    }
    await saveUserSettings(interaction.user.id, { voice: choice });
    await interaction.reply({ embeds: [successEmbed(`🎙️ Giọng riêng của bạn đã đổi thành **${voiceLabel(choice)}**. Tin bạn gửi và lệnh /tts của bạn sẽ đọc bằng giọng này.`)], flags: MessageFlags.Ephemeral });
  },
};
