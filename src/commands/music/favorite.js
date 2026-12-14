const { SlashCommandBuilder, MessageFlags, ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const library = require('../../music/collection');
const { requireVoice, requireSameVoice, getQueue, friendlyPlayError } = require('../../music/helpers');
const { playUrl } = require('../../music/suggest');
const { allowed } = require('../../utils/commandPolicy');
const flags = MessageFlags.Ephemeral;

module.exports = {
  group: 'music',
  data: new SlashCommandBuilder().setName('favorite').setDescription('Tủ nhạc cá nhân của bạn')
    .addSubcommand(o => o.setName('add').setDescription('Lưu bài đang phát'))
    .addSubcommand(o => o.setName('list').setDescription('Xem và phát bài yêu thích'))
    .addSubcommand(o => o.setName('remove').setDescription('Chọn bài muốn bỏ khỏi mục yêu thích')),
  async execute(i, client) {
    const mode = i.options.getSubcommand();
    if (mode === 'add') {
      if (!(await requireSameVoice(i))) return;
      const track = getQueue(i, client)?.currentTrack;
      if (!track?.url) return i.reply({ content: 'Chưa có bài để lưu.', flags });
      await i.deferReply({ flags });
      return i.editReply({ content: '💜 ' + await library.add(i.guildId, i.user.id, track) });
    }
    await i.deferReply({ flags });
    const songs = await library.favorites(i.guildId, i.user.id);
    if (!songs.length) return i.editReply({ content: 'Tủ nhạc trống. Dùng /favorite add khi đang nghe để lưu bài.' });
    const remove = mode === 'remove';
    const menu = new StringSelectMenuBuilder().setCustomId('fav:' + i.user.id + ':' + mode)
      .setPlaceholder(remove ? 'Chọn một bài để bỏ' : 'Chọn một bài để phát')
      .addOptions(songs.map(s => ({ label: s.title, value: s.id, description: s.author || 'Nhạc yêu thích' })));
    return i.editReply({ content: (remove ? '🗑️ **Bỏ khỏi yêu thích**' : '💜 **Nhạc yêu thích**') + '  ·  ' + songs.length + '/25',
      components: [new ActionRowBuilder().addComponents(menu)] });
  },
  async select(i, client) {
    const [, owner, mode] = i.customId.split(':');
    if (owner !== i.user.id) return i.reply({ content: 'Mở /favorite list để xem tủ nhạc riêng.', flags });
    if (!(await allowed(i, client, 'favorite'))) return;
    const id = i.values[0];
    if (mode === 'remove') {
      await i.deferUpdate();
      const ok = await library.remove(i.guildId, owner, id);
      return i.editReply({ content: ok ? 'Đã bỏ bài khỏi tủ nhạc.' : 'Bài này đã bị xóa.', components: [] });
    }
    if (!(await allowed(i, client, 'play')) || !(await requireSameVoice(i))) return;
    const voiceChannel = await requireVoice(i);
    if (!voiceChannel) return;
    await i.deferReply({ flags });
    const song = (await library.favorites(i.guildId, owner)).find(s => s.id === id);
    if (!song) return i.editReply({ content: 'Bài này không còn trong tủ nhạc.' });
    try {
      await playUrl(client.player, { voiceChannel, url: song.url, knownTrack: song, requestedBy: i.user,
        textChannel: i.channel, guildId: i.guildId });
      return i.editReply({ content: '🎶 Đã thêm ' + song.title, allowedMentions: { parse: [] } });
    } catch (err) { return i.editReply({ content: friendlyPlayError(err) }); }
  },
};
