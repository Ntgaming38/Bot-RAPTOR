const { SlashCommandBuilder, MessageFlags, EmbedBuilder, escapeMarkdown } = require('discord.js');
const library = require('./collection');
function badge(ms) {
  return ms >= 100 * 3600000 ? '💎 Huyền thoại' : ms >= 10 * 3600000 ? '🥇 Fan cứng' :
    ms >= 3600000 ? '🎧 Đam mê' : '🌱 Mới nghe';
}
function duration(ms) {
  return Math.floor(ms / 3600000) + 'g ' + Math.floor(ms / 60000) % 60 + 'p ' + Math.floor(ms / 1000) % 60 + 's';
}
function command(monthly) {
  const data = new SlashCommandBuilder().setName(monthly ? 'wrapped' : 'musicrank')
    .setDescription(monthly ? 'Tổng kết nhạc tháng của server và thời lượng của bạn' : 'Hạng nghe nhạc và huy hiệu tích lũy');
  if (monthly) data.addStringOption(o => o.setName('month').setDescription('Tháng dạng YYYY-MM, để trống xem tháng này').setMaxLength(7));
  return {
    group: 'music', menuGroup: 'library', data,
    async execute(i) {
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      const all = await library.stats(i.guildId);
      const month = monthly && (i.options.getString('month') || library.monthOf(i.guildId));
      const s = monthly ? (/^\d{4}-(0[1-9]|1[0-2])$/.test(month) && all.months?.[month]) : all;
      if (!s?.ms) return i.editReply({ content: 'Chưa có dữ liệu. Tổng kết giữ ba tháng có hoạt động gần nhất từ bản 1.0.19.' });
      const users = Object.entries(s.listeners || {}).filter(([, ms]) => ms > 0).sort((a,b) => b[1] - a[1]);
      const pos = users.findIndex(([id]) => id === i.user.id);
      const self = pos < 0 ? 'Bạn chưa có hạng.' : 'Bạn đứng **#' + (pos + 1) + '** · ' + duration(users[pos][1]) + ' · ' + badge(users[pos][1]);
      const card = new EmbedBuilder().setColor(0xb599ff).setTitle(monthly ? '🌸 RAPTOR Wrapped · ' + month : '🏆 Music Rank')
        .setDescription(self + '\nServer · ' + s.plays + ' lượt phát · ' + duration(s.ms))
        .setFooter({ text: 'Ước tính theo mẫu 10 giây · Mốc huy hiệu 1 giờ, 10 giờ và 100 giờ' });
      const top = users.slice(0,10).map(([id,ms], n) => (n+1) + '. <@' + id + '> · ' + duration(ms) + ' · ' + badge(ms));
      card.addFields({ name: 'Người nghe', value: top.join('\n') || 'Chưa có dữ liệu' });
      if (monthly) {
        const songs = Object.values(s.songs).sort((a,b) => b.plays - a.plays).slice(0,5);
        card.addFields({ name: 'Bài nổi bật của tháng', value: songs.map(t => escapeMarkdown(t.title) + ' · ' + t.plays + ' lượt').join('\n') || '—' });
      }
      return i.editReply({ embeds: [card], allowedMentions: { parse: [] } });
    },
  };
}
module.exports = { command, badge, duration };
