const { MessageFlags, SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { embed } = require('../../utils/embeds');
const currency = require('../../utils/currency');
const { getGuildSettings } = require('../../utils/guildSettings');

async function items(guildId) {
  const st = await getGuildSettings(guildId).catch(() => null);
  return Array.isArray(st?.shopItems) ? st.shopItems : [];
}

module.exports = {
  group: 'fun',
  data: new SlashCommandBuilder()
    .setName('shop')
    .setDescription('Cửa hàng đổi Coin lấy role (quản lý mặt hàng trên dashboard)')
    .addSubcommand((sc) => sc.setName('list').setDescription('Xem các mặt hàng đang bán'))
    .addSubcommand((sc) => sc.setName('buy').setDescription('Mua một mặt hàng bằng Coin')
      .addStringOption((o) => o.setName('id').setDescription('Mã mặt hàng (xem trong /shop list)').setRequired(true))),
  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const list = await items(interaction.guildId);
    if (sub === 'list') {
      if (!list.length) {
        return interaction.reply({ content: '🛒 Cửa hàng đang trống — quản trị viên có thể thêm mặt hàng ở dashboard, mục **Shop**.', flags: MessageFlags.Ephemeral });
      }
      const label = await currency.getCurrency(interaction.guildId);
      const bal = await currency.getBalance(interaction.guildId, interaction.user.id);
      const desc = list.map((it) => `**${it.id}** — ${it.name} · **${currency.format(it.price, label)}**${it.roleId ? ` · <@&${it.roleId}>` : ''}${it.desc ? `\n　${it.desc}` : ''}`).join('\n');
      return interaction.reply({ flags: MessageFlags.Ephemeral, embeds: [embed({ title: '🛒 Cửa hàng', description: `${desc}\n\n💰 Số dư của bạn: **${currency.format(bal, label)}** — mua bằng lệnh \`/shop buy id:<mã>\`` })] });
    }
    // buy
    const id = interaction.options.getString('id').trim().toLowerCase();
    const it = list.find((x) => String(x.id).toLowerCase() === id);
    if (!it) return interaction.reply({ content: `⚠️ Không thấy mặt hàng **${id}** — xem danh sách bằng \`/shop list\`.`, flags: MessageFlags.Ephemeral });
    const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
    if (!member) return interaction.reply({ content: '⚠️ Không tìm thấy thông tin thành viên của bạn.', flags: MessageFlags.Ephemeral });
    if (it.roleId && member.roles.cache.has(it.roleId)) {
      return interaction.reply({ content: 'ℹ️ Bạn đã có role này rồi.', flags: MessageFlags.Ephemeral });
    }
    const label = await currency.getCurrency(interaction.guildId);
    let role;
    if (it.roleId) {
      role = await interaction.guild.roles.fetch(it.roleId).catch(() => null);
      if (!role) return interaction.reply({ content: '⚠️ Role của mặt hàng này không còn tồn tại — báo quản trị viên kiểm tra lại Shop trên dashboard.', flags: MessageFlags.Ephemeral });
      const me = interaction.guild.members.me;
      if (!me?.permissions.has(PermissionFlagsBits.ManageRoles) || role.position >= me.roles.highest.position) {
        return interaction.reply({ content: '⚠️ Bot không gán được role này (thiếu quyền Manage Roles hoặc role ở cao hơn bot).', flags: MessageFlags.Ephemeral });
      }
    }
    const {paid,balance}=await currency.spendCoins(interaction.guildId,interaction.user.id,it.price);
    if (!paid) return interaction.reply({content:'⚠️ Cần **'+currency.format(it.price,label)+'**, bạn có **'+currency.format(balance,label)+'**. Dùng /diemdanh để nhận thêm.',flags:MessageFlags.Ephemeral});
    if (role) {
      const granted = !member.roles.cache.has(role.id) && await member.roles.add(role.id).catch(()=>null);
      if (!granted) {
        await currency.addCoins(interaction.guildId,interaction.user.id,it.price);
        return interaction.reply({content:'⚠️ Không thể gán vai trò mới. Đã hoàn '+currency.format(it.price,label)+'.',flags:MessageFlags.Ephemeral});
      }
    }
    await require('../../utils/activity').record(interaction.guildId, 'shop', `@${interaction.user.tag} mua “${it.name}” (${currency.format(it.price, label)})`).catch(() => {});
    return interaction.reply({ flags: MessageFlags.Ephemeral, embeds: [embed({ title: '✅ Mua thành công', description: `Bạn đã mua **${it.name}** với **${currency.format(it.price, label)}**.${it.roleId ? `\nĐã gán role <@&${it.roleId}>.` : ''}\n💰 Số dư còn lại: **${currency.format(balance, label)}**.` })] });
  },
};
