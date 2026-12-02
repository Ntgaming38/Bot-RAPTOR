const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { embed, errorEmbed } = require('../../utils/embeds');
const musicHistory = require('../../music/history');
const { truncate } = require('../../music/suggest');

module.exports = {
  group: 'nhạc',
  data: new SlashCommandBuilder()
    .setName('history')
    .setDescription('Lịch sử bài hát vừa nghe trong server'),
  async execute(interaction) {
    const entries = await musicHistory.list(interaction.guildId);
    if (!entries.length) {
      return interaction.reply({ embeds: [errorEmbed('Chưa có bài nào trong lịch sử nghe của server này.')], ephemeral: true });
    }
    const lines = entries.slice(0, 10).map((e, i) =>
      `${i + 1}. **${truncate(e.title, 70)}** — ${e.author} • ${e.duration}${e.requestedById ? ` • <@${e.requestedById}>` : ''}`);
    const specs = musicHistory.buttonSpecs(entries);
    const components = specs.length
      ? [new ActionRowBuilder().addComponents(specs.map((s) => new ButtonBuilder()
        .setCustomId(s.customId)
        .setLabel(s.label)
        .setStyle(ButtonStyle.Secondary)))]
      : [];
    return interaction.reply({
      embeds: [embed({
        title: '🕘 Lịch sử nghe gần đây',
        description: lines.join('\n'),
        footer: specs.length ? 'Bấm nút để phát lại một trong 5 bài gần nhất' : undefined,
      })],
      components,
    });
  },
};
