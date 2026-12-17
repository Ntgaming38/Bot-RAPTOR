const { SlashCommandBuilder, MessageFlags, ModalBuilder, LabelBuilder, UserSelectMenuBuilder,
  TextInputBuilder, TextInputStyle, ButtonStyle } = require('discord.js');
const { row, button } = require('../../casino/board');
const { GameError, check, coins } = require('../../casino/game');
const transfers = require('../../casino/transfers');
const flags = MessageFlags.Ephemeral;

async function showForm(i) {
  const label = await require('../../utils/currency').getCurrency(i.guildId).catch(() => 'tiền');
  const person = new UserSelectMenuBuilder().setCustomId('nguoi_nhan').setMinValues(1).setMaxValues(1)
    .setPlaceholder('Chọn thành viên trong server');
  const amount = new TextInputBuilder().setCustomId('so_coin').setStyle(TextInputStyle.Short)
    .setRequired(true).setMaxLength(16).setPlaceholder('Ví dụ 5000');
  return i.showModal(new ModalBuilder().setCustomId('pay:form:' + i.user.id).setTitle('Chuyển ' + label)
    .addLabelComponents(new LabelBuilder().setLabel('Người nhận').setUserSelectMenuComponent(person),
      new LabelBuilder().setLabel('Số ' + label).setDescription('Nhập số nguyên. Bạn sẽ xem lại trước khi chuyển.')
        .setTextInputComponent(amount)));
}

async function handle(i) {
  const [, action, owner, id] = i.customId?.split(':') || [];
  const sender = i.user.id;
  const deny = () => i.reply({ flags, content: 'Hãy mở /chuyencoin của bạn trong server.' });
  if (!i.guild || i.guild.id !== i.guildId || (owner && owner !== sender)) return deny();
  if (action === 'open') return showForm(i);
  const decision = action === 'confirm' || action === 'cancel';
  if (decision) {
    if (owner !== sender || !id || !i.message?.flags?.has(flags)) return deny();
    await i.deferUpdate();
  } else {
    if (i.customId && (action !== 'form' || owner !== sender || !i.isModalSubmit())) return deny();
    await i.deferReply({ flags });
  }
  const payload = { components: [], allowedMentions: { parse: [] } };
  try {
    if (decision) {
      const tx = await transfers.resolve(i.guild, sender, id, action === 'confirm');
      payload.content = tx.cancelled ? 'Đã hủy. Số dư không thay đổi.' :
        '✅ Đã chuyển **' + coins(tx.amount, tx.label) + '** cho <@' + tx.recipient + '>.\nVí còn **' + coins(tx.balance, tx.label) + '**.';
    } else {
      const form = action === 'form';
      const user = form ? i.fields.getSelectedUsers('nguoi_nhan', true).first() : i.options.getUser('nguoi_nhan', true);
      const raw = form ? i.fields.getTextInputValue('so_coin').trim() : null;
      check(!form || /^\d{1,16}$/.test(raw), 'Chỉ nhập chữ số, ví dụ 5000.');
      const amount = form ? Number(raw) : i.options.getInteger('so_coin', true);
      const tx = await transfers.preview(i.guild, sender, user?.id, amount);
      const ref = ':' + sender + ':' + tx.id;
      payload.content = '**Xác nhận chuyển ' + coins(amount, tx.label) + '**\nNgười nhận · <@' + tx.recipient + '> (`' + tx.recipient +
        '`)\nDự kiến còn **' + coins(tx.remaining, tx.label) + '** trong ví. Không mất phí.\nHết hạn <t:' + Math.ceil(tx.expires / 1000) + ':R>.';
      payload.components = [row(button('pay:confirm' + ref, 'Xác nhận chuyển', ButtonStyle.Success),
        button('pay:cancel' + ref, 'Hủy'))];
    }
  } catch (e) {
    if (!(e instanceof GameError)) console.warn('[chuyencoin]', e.message);
    payload.content = e instanceof GameError ? e.message : 'Chưa xác minh được giao dịch. Kiểm tra /coin trước khi thử lại.';
    // Một lần bấm lặp không được ghi đè biên nhận thành công.
    if (decision) return i.followUp({ ...payload, flags });
  }
  return i.editReply(payload);
}

module.exports = {
  group: 'fun',
  data: new SlashCommandBuilder().setName('chuyencoin').setDescription('Chuyển Coin từ ví của bạn cho một người chơi trong server')
    .setDMPermission(false)
    .addUserOption(o => o.setName('nguoi_nhan').setDescription('Người chơi nhận Coin').setRequired(true))
    .addIntegerOption(o => o.setName('so_coin').setDescription('Số Coin chuyển từ ví của bạn').setRequired(true).setMinValue(1)),
  execute: handle, showForm,
};
