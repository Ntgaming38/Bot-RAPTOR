const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ChannelType } = require('discord.js');
const board = require('../../music/board');
module.exports = {
  group: 'music', menuGroup: 'library',
  data: new SlashCommandBuilder().setName('musicboard').setDescription('Quản lý bảng nhạc và kênh yêu cầu bài hát')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s.setName('setup').setDescription('Dùng kênh này làm kênh yêu cầu nhạc và đặt bảng chung'))
    .addSubcommand(s => s.setName('remove').setDescription('Gỡ bảng và tắt nhận bài từ tin nhắn'))
    .addSubcommand(s => s.setName('status').setDescription('Xem vị trí bảng nhạc')),
  async execute(i, client) {
    const mode = i.options.getSubcommand();
    const flags = MessageFlags.Ephemeral;
    if (!i.memberPermissions.has(PermissionFlagsBits.ManageGuild)) return i.reply({ flags, content: 'Cần quyền Quản lý máy chủ.' });
    if (mode === 'setup' && i.channel.type !== ChannelType.GuildText) return i.reply({ flags, content: 'Hãy dùng trong kênh văn bản riêng cho nhạc.' });
    await i.deferReply({ flags });
    const content = await board.configure(client, i.guild, i.channel, mode)
      .catch(() => 'Chưa cập nhật được bảng. Kiểm tra quyền xem, gửi, nhúng liên kết, đọc lịch sử và cấu hình lưu trữ.');
    await i.editReply({ content });
  },
};
