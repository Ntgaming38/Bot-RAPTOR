const { SlashCommandBuilder, PermissionFlagsBits: P, MessageFlags } = require('discord.js');
const settings = require('../../utils/guildSettings');
module.exports = {
  group: 'music', menuGroup: 'library',
  data: new SlashCommandBuilder().setName('musicsettings').setDescription('Cấu hình phòng nhạc hoặc bỏ trống để xem')
    .setDefaultMemberPermissions(P.ManageGuild)
    .addRoleOption(o => o.setName('dj').setDescription('Vai trò điều khiển nhạc, chọn @everyone để bỏ giới hạn'))
    .addBooleanOption(o => o.setName('stay').setDescription('Ở lại voice 24/7 khi hết bài hoặc vắng người'))
    .addBooleanOption(o => o.setName('vote').setDescription('Yêu cầu bỏ phiếu khi thành viên thường dùng /skip'))
    .addBooleanOption(o => o.setName('duplicates').setDescription('Chặn bài trùng'))
    .addIntegerOption(o => o.setName('limit').setDescription('Số bài chờ mỗi người, 0 để tắt').setMinValue(0).setMaxValue(50)),
  async execute(i, client) {
    const flags = MessageFlags.Ephemeral;
    if (!i.memberPermissions?.has(P.ManageGuild)) return i.reply({ flags, content: 'Cần quyền Quản lý máy chủ.' });
    await i.deferReply({ flags });
    const role = i.options.getRole('dj');
    const patch = {
      musicDjRoleId: role ? (role.id === i.guildId ? null : role.id) : undefined,
      musicStay: i.options.getBoolean('stay') ?? undefined,
      musicVote: i.options.getBoolean('vote') ?? undefined,
      musicPreventDuplicates: i.options.getBoolean('duplicates') ?? undefined,
      musicMemberLimit: i.options.getInteger('limit') ?? undefined,
    };
    const st = Object.values(patch).some(v => v !== undefined)
      ? await settings.saveGuildSettings(i.guildId, patch) : await settings.getGuildSettings(i.guildId);
    if (patch.musicStay === false) require('../../music/voiceGuard').resumeTimers(client, i.guild);
    const toggle = value => value ? 'bật' : 'tắt';
    await i.editReply({ allowedMentions: { parse: [] }, content: [
      'DJ · ' + (st.musicDjRoleId ? '<@&' + st.musicDjRoleId + '>' : 'mọi người'),
      'Voice 24/7 · ' + toggle(st.musicStay), 'Vote Skip · ' + toggle(st.musicVote || st.musicDjRoleId),
      'Chặn trùng · ' + toggle(st.musicPreventDuplicates !== false), 'Giới hạn bài chờ · ' + ((st.musicMemberLimit ?? 5) || 'tắt'),
    ].join('\n') });
  },
};
