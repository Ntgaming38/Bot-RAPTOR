const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { groups } = require('../../utils/commandPolicy');
const settings = require('../../utils/guildSettings');

module.exports = {
  group: 'system',
  data: new SlashCommandBuilder().setName('maintenance').setDescription('Tạm khóa hoặc mở nhóm lệnh trên server')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o => o.setName('group').setDescription('Nhóm cần bảo trì').addChoices(
      ...Object.entries(groups).map(([value, name]) => ({ name, value }))))
    .addStringOption(o => o.setName('mode').setDescription('Để trống để xem trạng thái').addChoices(
      { name: 'Bảo trì', value: 'on' }, { name: 'Mở lại', value: 'off' })),
  async execute(i) {
    const flags = MessageFlags.Ephemeral;
    if (!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return i.reply({ content: 'Cần quyền Quản lý máy chủ.', flags });
    const group = i.options.getString('group');
    const mode = i.options.getString('mode');
    if (mode && !Object.hasOwn(groups, group)) return i.reply({ content: 'Hãy chọn nhóm lệnh.', flags });
    await i.deferReply({ flags });
    const st = await settings.getGuildSettings(i.guildId, { strict: true });
    const active = new Set(st.maintenanceGroups);
    if (mode) {
      if (mode === 'on') active.add(group);
      else active.delete(group);
      await settings.saveGuildSettings(i.guildId, { maintenanceGroups: [...active] });
    }
    return i.editReply({ content: '🚧 **Đang bảo trì** · ' + ([...active].map(g => groups[g]).join(', ') || 'Không có nhóm nào') +
      '\nCác tác vụ đang chạy được giữ nguyên. Vẫn dùng được /disconnect và /musiccheck nếu Dashboard cho phép.' });
  },
};
