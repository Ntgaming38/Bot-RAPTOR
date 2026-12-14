const { SlashCommandBuilder, MessageFlags } = require('discord.js');
module.exports = {
  group: 'music',
  data: new SlashCommandBuilder().setName('previous').setDescription('Quay lại bài trước và giữ bài hiện tại trong hàng chờ'),
  async execute(i, client) {
    if (!await require('../../music/helpers').requireSameVoice(i)) return;
    const q = client.player.nodes.get(i.guildId);
    const flags = MessageFlags.Ephemeral;
    if (!q?.history?.tracks?.size || require('../../music/monitor').inTransition(q)) {
      return i.reply({ flags, content: 'Chưa thể quay lại bài trước.' });
    }
    await i.deferReply({ flags });
    try {
      await q.history.previous();
      await i.editReply({ content: '⏮️ Đã quay lại bài trước.' });
    } catch { await i.editReply({ content: 'Không mở được bài trước.' }); }
  },
};
