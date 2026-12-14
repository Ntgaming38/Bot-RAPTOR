const { SlashCommandBuilder } = require('discord.js');
const { requireSameVoice } = require('../../music/helpers');
module.exports = {
  group: 'music', menuGroup: 'library',
  data: new SlashCommandBuilder().setName('voteskip').setDescription('Bỏ qua khi hơn một nửa số người trong phòng đồng ý'),
  async execute(i, client) {
    if (!await requireSameVoice(i)) return;
    const st = await require('../../utils/commandPolicy').readPolicy(i.guildId);
    if (!st || st.disabledCommands?.includes('skip')) return i.reply({ content: 'Chưa thể bỏ qua bài.' });
    const content = await require('../../music/room').vote(client.player.nodes.get(i.guildId), i.user.id);
    return i.reply({ content });
  },
};
