const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const room = require('../../music/room');
module.exports = {
  group: 'music', menuGroup: 'library',
  data: new SlashCommandBuilder().setName('sleep').setDescription('Hẹn giờ dừng nhạc và rời voice')
    .addIntegerOption(o => o.setName('minutes').setDescription('1–720 phút, 0 để hủy, bỏ trống để xem').setMinValue(0).setMaxValue(720)),
  async execute(i, client) {
    if (!await require('../../music/helpers').requireSameVoice(i)) return;
    const q = client.player.nodes.get(i.guildId);
    const flags = MessageFlags.Ephemeral;
    if (!q) return i.reply({ flags, content: 'Bot chưa vào voice.' });
    const mins = i.options.getInteger('minutes');
    if (mins != null) {
      room.sleep(client, q, mins ? Date.now() + mins * 60000 : 0);
      client.saveMusicQueue?.(q);
    }
    const at = room.deadline(q);
    await i.reply({ flags, content: at ? '🌙 Dừng và rời voice <t:' + Math.floor(at / 1000) + ':R>.' : 'Không có hẹn giờ.' });
  },
};
