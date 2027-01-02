// /voices — xem giọng hiện tại của server, hoặc đổi giọng của bot.
const { SlashCommandBuilder, MessageFlags, PermissionFlagsBits } = require('discord.js');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { voiceChoices, requireGuild } = require('./_helpers');
const { getGuildSettings, saveGuildSettings } = require('../../tts/settings');
const { VOICES, voiceLabel } = require('../../tts/voices');

module.exports = {
  group: 'tts',
  data: new SlashCommandBuilder()
    .setName('voices')
    .setDescription('Xem hoặc đổi giọng đọc của bot trong server này')
    .addStringOption((o) => o.setName('voice').setDescription('Giọng mới cho bot').addChoices(...voiceChoices())),
  async execute(interaction) {
    if (!(await requireGuild(interaction))) return;
    const settings = await getGuildSettings(interaction.guildId);
    const choice = interaction.options.getString('voice');
    if (!choice) {
      const lines = VOICES.map((v) => `${v.id === settings.voice ? '▶️' : '·'} **${v.label}** — \`${v.id}\` (${v.langLabel}, ${v.gender})`);
      return interaction.reply({
        embeds: [successEmbed(`🎙️ **Giọng hiện tại của bot:** ${voiceLabel(settings.voice)}\n\n${lines.join('\n')}\n\nĐổi giọng: \`/voices voice:<giọng>\` (cần quyền Quản lý server). Giọng riêng của bạn đặt bằng \`/myvoice\`.` )],
        flags: MessageFlags.Ephemeral,
      });
    }
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      return interaction.reply({ embeds: [errorEmbed('Đổi giọng của bot cần quyền Quản lý server.')], flags: MessageFlags.Ephemeral });
    }
    await saveGuildSettings(interaction.guildId, { voice: choice });
    await interaction.reply({ embeds: [successEmbed(`🎙️ Đã đổi giọng của bot thành **${voiceLabel(choice)}**.`)] });
  },
};
