const { SlashCommandBuilder } = require('discord.js');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { requireSameVoice } = require('../../music/helpers');
const { getGuildSettings, saveGuildSettings } = require('../../utils/guildSettings');

module.exports = {
  group: 'nhạc',
  data: new SlashCommandBuilder()
    .setName('autoplay')
    .setDescription('Tự phát bài liên quan khi hết hàng chờ')
    .addStringOption(o => o.setName('mode').setDescription('Bật / tắt / xem trạng thái').setRequired(true)
      .addChoices(
        { name: 'Bật', value: 'on' },
        { name: 'Tắt', value: 'off' },
        { name: 'Trạng thái', value: 'status' },
      )),
  async execute(interaction) {
    if (!(await requireSameVoice(interaction))) return;
    const mode = interaction.options.getString('mode', true);
    try {
      if (mode === 'status') {
        const st = await getGuildSettings(interaction.guildId);
        return interaction.reply({ embeds: [successEmbed(`🔁 Tự phát nối tiếp đang **${st?.musicAutoplay ? 'BẬT' : 'TẮT'}**`)] });
      }
      const on = mode === 'on';
      await saveGuildSettings(interaction.guildId, { musicAutoplay: on });
      // Đọc lại để chắc chắn đã lưu thật (field chưa khai báo trong db.js sẽ bị
      // Mongo strict mode nuốt lặng — bài học cũ, phải kiểm chứng sau khi lưu)
      const check = await getGuildSettings(interaction.guildId);
      if (!!check?.musicAutoplay !== on) {
        return interaction.reply({ embeds: [errorEmbed('Lưu cài đặt không thành công, thử lại sau nhé.')], ephemeral: true });
      }
      return interaction.reply({
        embeds: [successEmbed(on
          ? '🔁 Đã **BẬT** tự phát nối tiếp — hết hàng chờ, bot sẽ tự phát bài liên quan (miễn còn người trong kênh voice).'
          : '🔁 Đã **TẮT** tự phát nối tiếp.')],
      });
    } catch (e) {
      return interaction.reply({ embeds: [errorEmbed(e.message)], ephemeral: true });
    }
  },
};
