const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const library = require('./collection');
const { requireSameVoice, requireVoice, friendlyPlayError } = require('./helpers');
const { allowed, readPolicy } = require('../utils/commandPolicy');
const { privileged } = require('./room');
const flags = MessageFlags.Ephemeral;
function command(name) {
  const pin = name === 'pin';
  const label = pin ? '📌 Bài ghim của server' : '🎶 Playlist chung của server';
  const data = new SlashCommandBuilder().setName(name).setDescription(label)
    .addSubcommand(s => s.setName('add').setDescription(pin ? 'Ghim bài hiện tại' : 'Thêm bài hiện tại vào playlist chung'))
    .addSubcommand(s => s.setName('list').setDescription('Xem và chọn một bài để phát'))
    .addSubcommand(s => s.setName('remove').setDescription('Gỡ bài bạn đã thêm hoặc quản lý bằng quyền DJ'));
  if (!pin) data.addSubcommand(s => s.setName('play').setDescription('Phát playlist chung theo thứ tự'));
  return {
    group: 'music', menuGroup: 'library', data,
    async execute(i, client) {
      const action = i.options.getSubcommand();
      if (action === 'add') {
        if (!await requireSameVoice(i)) return;
        const q = client.player.nodes.get(i.guildId);
        const track = q?.currentTrack;
        if (!track?.url || !/^https?:\/\//i.test(track.url) || q.channel?.id !== i.member.voice.channel.id) {
          return i.reply({ flags, content: 'Hãy vào phòng đang phát bài có thể lưu.' });
        }
        const st = await readPolicy(i.guildId);
        if (!st || (pin && st.musicDjRoleId && !privileged(i, st))) return i.reply({ flags, content: 'Cần quyền DJ để ghim bài.' });
        await i.deferReply({ flags });
        return i.editReply({ content: await library.saveSong(i.guildId, name, i.user.id, track) });
      }
      if (action === 'play' && !pin) return play(i, client, name);
      await i.deferReply({ flags });
      const songs = await library.shelf(i.guildId, name);
      if (!songs.length) return i.editReply({ content: label + ' đang trống. Dùng /' + name + ' add khi có nhạc.' });
      const menu = require('../utils/helpMenu').menu(i.user.id, 'shelf:' + name + ':' + action,
        action === 'remove' ? 'Chọn bài để gỡ' : 'Chọn bài để phát', songs.map((s, n) => ({
          label: (n + 1) + '. ' + s.title, value: s.id, description: s.author || 'RAPTOR',
        })));
      return i.editReply({ content: label + ' · ' + songs.length + '/25', components: [menu] });
    },
  };
}
async function play(i, client, name, id) {
  if (!await allowed(i, client, 'play')) return;
  const voiceChannel = await requireVoice(i);
  if (!voiceChannel) return;
  await i.deferReply({ flags });
  const all = await library.shelf(i.guildId, name);
  const songs = id ? all.filter(s => s.id === id) : all;
  if (!songs.length) return i.editReply({ content: 'Không còn bài trong danh sách.' });
  let added = 0, error = '', queue = client.player.nodes.get(i.guildId);
  for (const song of songs) {
    if (queue?.deleted || i.member.voice.channelId !== voiceChannel.id || (i.guild.members.me.voice.channelId &&
        i.guild.members.me.voice.channelId !== voiceChannel.id)) break;
    try {
      const result = await require('./suggest').playUrl(client.player, { voiceChannel, url: song.url, knownTrack: song,
        requestedBy: i.user, textChannel: i.channel, guildId: i.guildId });
      queue = result.queue;
      added++;
    } catch (err) {
      error ||= friendlyPlayError(err);
      if (err.code === 'QUEUE_DELETED') break;
    }
  }
  return i.editReply({ content: 'Đã thêm ' + added + '/' + songs.length + ' bài. ' + error, allowedMentions: { parse: [] } });
}
async function select(i, client, name, action) {
  if (!['shared','pin'].includes(name) || !['list','remove'].includes(action) || !i.values?.[0]) return;
  if (!await allowed(i, client, name)) return;
  if (action === 'list') return play(i, client, name, i.values[0]);
  const st = await readPolicy(i.guildId);
  await i.deferUpdate();
  const ok = st && await library.removeSong(i.guildId, name, i.values[0], i.user.id, privileged(i, st));
  return i.editReply({ content: ok ? 'Đã gỡ bài.' : 'Bài không còn trong danh sách hoặc bạn không có quyền gỡ.', components: [] });
}
module.exports = { command, select };
