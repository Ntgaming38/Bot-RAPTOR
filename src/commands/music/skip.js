const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { useQueue } = require('discord-player');
const { successEmbed, errorEmbed } = require('../../utils/embeds');

function getQueue(interaction, client) {
  try {
    const q = useQueue();
    if (q) return q;
  } catch {}
  return client?.player?.nodes?.get(interaction.guildId) || client?.player?.queues?.get?.(interaction.guildId) || null;
}

module.exports = {
  group: 'nhạc',
  data: new SlashCommandBuilder().setName('skip').setDescription('Bỏ qua bài đang phát'),
  async execute(interaction, client) {
    if (!(await require('../../music/helpers').requireSameVoice(interaction))) return;
    const st = await require('../../utils/commandPolicy').readPolicy(interaction.guildId);
    const room = require('../../music/room');
    if (!st) return interaction.reply({ content: 'Chưa đọc được cấu hình nhạc.', flags: MessageFlags.Ephemeral });
    if ((st.musicDjRoleId || st.musicVote) && !room.privileged(interaction, st)) {
      if (!await require('../../utils/commandPolicy').allowed(interaction, client, 'voteskip')) return;
      return require('./voteskip').execute(interaction, client);
    }
    // TTS đang đọc thì /skip bỏ qua câu TTS trước (rồi mới tới nhạc).
    const ttsPlayer = require('../../tts/service').players.get(interaction.guildId);
    if (ttsPlayer?.isSpeaking) {
      if (ttsPlayer.skipCurrent()) {
        return interaction.reply({ embeds: [successEmbed('⏭️ Đã bỏ qua câu TTS đang đọc.')] });
      }
    }
    const queue = getQueue(interaction, client);
    if (!queue || !(queue.currentTrack || queue.current)) {
      return interaction.reply({ embeds: [errorEmbed('Không có gì đang phát.')], flags: MessageFlags.Ephemeral });
    }
    if (require('../../music/monitor').inTransition(queue)) {
      return interaction.reply({ content: 'Đang đổi luồng. Hãy thử lại sau vài giây.', flags: MessageFlags.Ephemeral });
    }
    const cur = queue.currentTrack || queue.current;
    try {
      if (cur.raw) delete cur.raw.interrupted;
      if (queue.node?.skip) await queue.node.skip();
      else if (queue.skip) await queue.skip();
      await interaction.reply({ embeds: [successEmbed(`⏭️ Đã skip: **${cur.cleanTitle || cur.title}**`)] });
    } catch (e) {
      await interaction.reply({ embeds: [errorEmbed('Không skip được: ' + e.message)], flags: MessageFlags.Ephemeral });
    }
  },
};
