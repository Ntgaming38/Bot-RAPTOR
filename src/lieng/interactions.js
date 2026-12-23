const {
  ActionRowBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  LabelBuilder,
  PermissionFlagsBits: P,
} = require('discord.js');
const { store } = require('../casino/store');
const { check, GameError, coins } = require('../casino/game');
const { service, url } = require('./service');
const game = require('./game');
const view = require('./view');

function modal(i, t, ante) {
  const field = new TextInputBuilder()
    .setCustomId('amount')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(16)
    .setPlaceholder('Nhập số nguyên, ví dụ 5000000');
  if (ante) field.setValue(String(game.stake(t)));
  return i.showModal(
    new ModalBuilder()
      .setCustomId('lg:' + (ante ? 'set' : 'bet') + ':' + t.revision)
      .setTitle(ante ? 'Cược đầu ván' : 'Tố thêm')
      .addLabelComponents(
        new LabelBuilder()
          .setLabel(ante ? 'Mức cược mỗi người (từ 1)' : 'Tổng tiền bỏ thêm, gồm phần theo')
          .setTextInputComponent(field),
      ),
  );
}

async function handle(i, open = false) {
  const parts = open ? ['', 'open'] : (i.customId || '').split(':');
  const [, key] = parts,
    rev = parts.at(-1);
  const flags = MessageFlags.Ephemeral;
  try {
    if (!['ante', 'custom'].includes(key)) await i.deferReply({ flags });
    const s = await store.read(i.guildId),
      t = s.lieng;
    check(t?.config.enabled, 'Nhờ quản trị viên vào Dashboard → Liêng để chọn kênh và bật bàn.');
    const channel = i.guild.channels.cache.get(t.config.channelId);
    check(
      channel?.permissionsFor(i.member)?.has([P.ViewChannel, P.ReadMessageHistory]),
      'Bạn không xem được kênh Liêng.',
    );
    if (open || i.channelId !== channel.id) {
      const link = view.tableLink(i.guildId);
      const data = {
        content:
          '🃏 [Liêng L4 · ' + (game.smart(t) ? 'AI chiến thuật' : 'BOT thường') + '](' +
          url(i.guildId, t) + ') tại <#' + channel.id + '>\n' + view.note,
        components: link ? [new ActionRowBuilder().addComponents(link)] : [],
        allowedMentions: { parse: [] },
      };
      return i.deferred ? i.editReply(data) : i.reply({ ...data, flags });
    }
    if (key === 'rules') return i.editReply(view.rules);
    if (key === 'history') {
      const entries = t.history.map((r, n) => view.result(r, n === 0));
      return i.editReply({
        content: entries.join('\n').slice(0, 1950) || 'Chưa có ván nào.',
        allowedMentions: { parse: [] },
      });
    }
    if (key === 'view') return await i.editReply(await view.personal(s, i.user.id));
    check(Number(rev) === t.revision, 'Lượt đã thay đổi. Hãy bấm lại trên bàn.');
    if (key === 'raise') return await i.editReply(await view.personal(s, i.user.id, true));
    if (key === 'ante' || key === 'custom') {
      check(
        key === 'ante' ? !t.hand && game.owner(t) === i.user.id : game.current(t)?.id === i.user.id,
        key === 'ante' ? 'Chỉ chủ bàn được đổi mức cược trước khi chia bài.' : 'Chưa đến lượt bạn.',
      );
      return await modal(i, t, key === 'ante');
    }
    const action = { type: key, expected: parts.length === 4 ? Number(parts[2]) : undefined };
    if (key === 'mode') {
      action.type = 'setup';
      action.count = t.seats.filter(p => p.bot).length;
      action.smart = !game.smart(t);
    } else if (key === 'set' || key === 'bet') {
      const raw = i.fields.getTextInputValue('amount').trim();
      check(/^\d+$/.test(raw), 'Nhập số nguyên dương.');
      action.type = key === 'set' ? 'ante' : 'raise';
      action.amount = Number(raw);
    } else if (/^p(25|50|75|100)$/.test(key)) {
      const p = game.current(t);
      check(p?.id === i.user.id, 'Chưa đến lượt bạn.');
      action.type = 'raise';
      action.percent = Number(key.slice(1));
    } else
      check(
        ['join', 'leave', 'start', 'bot', 'train', 'call', 'all', 'fold'].includes(key),
        'Thao tác không hợp lệ.',
      );
    const user = {
      id: i.user.id,
      name: Array.from(i.member?.displayName || i.user.username)
        .slice(0, 16)
        .join('')
        .replace(/[\r\n@]/g, ' '),
      avatar: i.user.displayAvatarURL({ extension: 'png', size: 128 }),
    };
    const publicButton = ['join', 'leave', 'bot', 'start', 'train', 'mode'].includes(key);
    const state = await service.perform(
      i.guild,
      channel.id,
      user,
      action,
      Number(rev),
      publicButton ? i.message.id : null,
    );
    const after = state.lieng;
    const msg =
      {
        train: 'Đấu tập với 3 BOT, không trừ ví. Nhấn Xem bài để chơi.',
        join: t.hand || t.nextAt ? 'Bạn sẽ tham gia từ ván sau. Bàn tự chia và thu cược mỗi ván đến khi bạn rời bàn hoặc không đủ cược.' : t.ready ? 'Đã vào bàn. Nhấn Chơi tiếp khi sẵn sàng.' :
          game.owner(after) === user.id ? 'Bạn là chủ bàn. Nhấn Mức cược để chọn số tiền đầu ván hoặc Thêm BOT để chơi một mình.' :
          after.firstReady ? 'Đã vào bàn. Nhấn Bắt đầu khi sẵn sàng.' : 'Đã vào bàn. Đang chờ chủ bàn chia bài.',
        leave: t.queue.some((p) => p.id === user.id)
          ? 'Đã rời hàng chờ.'
          : t.hand ? 'Bạn sẽ rời bàn sau khi tính kết quả ván này.' : 'Đã rời bàn.',
        bot: 'Đã thêm BOT.',
        setup: game.smart(after) ? 'Đã bật AI chiến thuật.' : 'Đã chọn BOT thường.',
        ante: 'Đã đổi cược đầu ván thành ' + coins(game.stake(after), game.label(state)) + '.',
        start: after.hand
          ? 'Đã chia bài. Bạn có 30 giây mỗi lượt. Bàn tự chia tiếp sau 6 giây xem kết quả. Chọn Rời sau ván để dừng.'
          : after.seq === t.seq ? 'Bạn đã sẵn sàng. Đang chờ người chơi khác xác nhận.' : 'Đã so bài và thanh toán. Xem kết quả trên bàn.',
      }[action.type] || 'Đã ghi nhận lượt của bạn.';
    return i.editReply({ content: msg + ' [Về bàn](' + url(i.guildId, after) + ')' });
  } catch (e) {
    if (!(e instanceof GameError)) console.warn('[lieng]', e.message);
    const content = e instanceof GameError ? e.message : 'Không thể xử lý. Hãy kiểm tra lại bàn Liêng.';
    const data = { content, allowedMentions: { parse: [] } };
    return i.deferred ? i.editReply(data) : i.reply({ ...data, flags });
  }
}
module.exports = { handle };
