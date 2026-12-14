const { SlashCommandBuilder, MessageFlags, EmbedBuilder, escapeMarkdown } = require('discord.js');
const library = require('../../music/collection');

function duration(ms = 0) {
  const total = Math.floor(ms / 1000);
  return Math.floor(total / 3600) + 'g ' + Math.floor(total / 60) % 60 + 'p ' + total % 60 + 's';
}

module.exports = {
  group: 'music',
  data: new SlashCommandBuilder().setName('musicstats').setDescription('Xếp hạng bài hát và người nghe trong server'),
  async execute(i) {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const s = await library.stats(i.guildId);
    const songs = Object.values(s.songs || {}).sort((a, b) => b.plays - a.plays).slice(0, 5)
      .map((t, n) => (n + 1) + '. ' + escapeMarkdown(t.title) + ' · **' + t.plays + ' lượt**');
    const users = Object.entries(s.listeners || {}).filter(([, ms]) => ms > 0).sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(([id, ms], n) => (n + 1) + '. <@' + id + '> · ' + duration(ms));
    const card = new EmbedBuilder().setColor(0x20d8b1).setTitle('📈 Nhạc trong server')
      .setDescription('**' + (s.plays || 0) + '** lượt phát  ·  **' + duration(s.ms) + '** đã phát')
      .addFields({ name: '🎧 Bài nổi bật', value: songs.join('\n') || 'Chưa phát bài nào' },
        { name: '🏆 Người nghe nhiều nhất', value: users.join('\n') || 'Chưa có dữ liệu' })
      .setFooter({ text: 'Từ bản 1.0.15 · Ước tính theo mỗi 10 giây, bỏ qua bot và người tắt âm nhận.' });
    return i.editReply({ embeds: [card], allowedMentions: { parse: [] } });
  },
};
