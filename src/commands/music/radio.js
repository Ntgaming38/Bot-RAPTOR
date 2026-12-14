const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { requireSameVoice, requireVoice, friendlyPlayError } = require('../../music/helpers');
const radio = require('../../music/radio');
const { allowed } = require('../../utils/commandPolicy');
module.exports = {
  group: 'music',
  data: new SlashCommandBuilder().setName('radio').setDescription('Tự chọn nhạc SoundCloud theo thể loại khi hàng chờ hết')
    .addStringOption(o => o.setName('genre').setDescription('Thể loại hoặc dừng radio').setRequired(true)
      .addChoices(...Object.entries(radio.genres).map(([value, name]) => ({ name, value })), { name: 'Tắt radio', value: 'off' })),
  async execute(i, client) {
    if (!(await requireSameVoice(i))) return;
    const genre = i.options.getString('genre', true);
    const flags = MessageFlags.Ephemeral;
    if (genre === 'off') {
      radio.stop(i.guildId);
      return i.reply({ content: '📻 Đã tắt radio. Bài đang phát được giữ nguyên.', flags });
    }
    if (!Object.hasOwn(radio.genres, genre) || !(await allowed(i, client, 'play'))) return;
    const voice = await requireVoice(i);
    if (!voice) return;
    await i.deferReply({ flags });
    try {
      const ok = await radio.start(client, i, voice, genre);
      return i.editReply({ content: ok ? '📻 **' + radio.genres[genre] + '** · Radio sẽ tiếp tục sau các bài đang chờ. Chế độ lặp đang tắt.' :
        'Không mở được radio. Kiểm tra phòng voice và nguồn SoundCloud.' });
    } catch (e) { return i.editReply({ content: friendlyPlayError(e) }); }
  },
};
