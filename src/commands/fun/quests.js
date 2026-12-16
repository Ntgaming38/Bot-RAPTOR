const { MessageFlags, SlashCommandBuilder } = require('discord.js');
const { embed } = require('../../utils/embeds');
const quests = require('../../utils/quests');
const currency = require('../../utils/currency');

module.exports = {
  group: 'fun',
  data: new SlashCommandBuilder()
    .setName('quests')
    .setDescription('Xem nhiệm vụ hằng ngày và phần thưởng Coin'),
  async execute(interaction) {
    const list = await quests.listFor(interaction.guildId, interaction.user.id);
    const label = await currency.getCurrency(interaction.guildId);
    const bal = await currency.getBalance(interaction.guildId, interaction.user.id);
    const bar = (cur, target) => {
      const filled = Math.round((Math.min(cur, target) / target) * 10);
      return '▰'.repeat(filled) + '▱'.repeat(10 - filled);
    };
    const lines = list.map((q) => `${q.done ? '✅' : '🎯'} **${q.name}** — ${q.desc}\n${bar(q.cur, q.target)} ${q.cur}/${q.target}${q.done ? ' · đã nhận thưởng' : ` · thưởng **${currency.format(q.reward, label)}**`}`);
    const earned = list.filter((q) => q.done).reduce((a, q) => a + q.reward, 0);
    await interaction.reply({
      flags: MessageFlags.Ephemeral,
      embeds: [embed({
        title: '🗓️ Nhiệm vụ hôm nay',
        description: `${lines.join('\n\n')}\n\n🏆 Đã kiếm hôm nay: **${currency.format(earned, label)}** · 💰 Số dư: **${currency.format(bal, label)}**\nNhiệm vụ tự làm mới mỗi ngày (giờ Việt Nam).`,
      })],
    });
  },
};
