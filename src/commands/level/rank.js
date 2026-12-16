const { SlashCommandBuilder, AttachmentBuilder, MessageFlags } = require('discord.js');
const { embed } = require('../../utils/embeds');
const { levelEnabled, getRank } = require('../../utils/levels');
const { buildRankCard } = require('../../utils/rankCard');

module.exports = {
  group: 'level',
  data: new SlashCommandBuilder()
    .setName('rank')
    .setDescription('Xem cấp độ của bạn hoặc ai đó')
    .addUserOption(o => o.setName('user').setDescription('Người muốn xem')),
  async execute(interaction) {
    if (!await levelEnabled(interaction.guildId)) return interaction.reply({content:'Hệ thống cấp độ đang tắt trên server này.',flags:MessageFlags.Ephemeral});
    const user = interaction.options.getUser('user') || interaction.user;
    const r = await getRank(interaction.guildId, user.id);
    // Thẻ ảnh kiểu ProBot (nếu vẽ được)
    const png = await buildRankCard(user, r).catch(() => null);
    if (png) {
      await interaction.reply({ flags: MessageFlags.Ephemeral, files: [new AttachmentBuilder(png, { name: 'rank.png' })] });
      return;
    }
    const progress = Math.floor((r.xp / r.needed) * 20);
    const bar = '█'.repeat(progress) + '░'.repeat(20 - progress);
    await interaction.reply({
      flags: MessageFlags.Ephemeral,
      embeds: [embed({
        title: `🏆 Rank của ${user.username}`,
        thumbnail: user.displayAvatarURL(),
        description: `Level: **${r.level}**\nXP: **${r.xp}/${r.needed}**\n\`${bar}\`\nXếp hạng: **${r.rank ? `#${r.rank}/${r.total}` : 'chưa có hạng'}**`,
      })],
    });
  },
};
