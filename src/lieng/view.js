const { ButtonBuilder, ActionRowBuilder, ButtonStyle: Style, escapeMarkdown } = require('discord.js');
const { coins, check } = require('../casino/game');
const { face, score } = require('./cards');
const game = require('./game');
const art = require('./art');

const row = (...buttons) => new ActionRowBuilder().addComponents(buttons);
function button(t, key, title, style = Style.Secondary, disabled = false) {
  return new ButtonBuilder()
    .setCustomId(['lg', key, t.revision].join(':'))
    .setLabel(title)
    .setStyle(style)
    .setDisabled(disabled);
}
const name = (p) => (p.bot ? '🤖 ' : '') + escapeMarkdown(p.name);
const note = '🤖 Bạn có thể chơi một mình! Nhấn Tham gia → Thêm BOT → Bắt đầu. BOT ở lại đến khi người chơi cuối cùng rời bàn.';
const rules =
  '**Liêng · RAPTOR VIP**\n' +
  note +
  '\nBOT có tiền cược ảo không giới hạn. Sau mỗi ván có BOT, tất cả người chơi nhấn **Chơi tiếp** để chia bài. **Bỏ bài** vẫn giữ ghế. Chọn **Rời bàn** để kết thúc hoặc **Rời sau ván** để rời khi đã tính kết quả.' +
  '\nChủ bàn chọn cược trước khi người khác vào. Mỗi ghế đóng mức này lúc chia bài. Mỗi lượt 20 giây, quá giờ tự nhường nếu không cần theo, nếu có thì bỏ bài.' +
  '\n**Tố** là tổng số bỏ thêm trong lượt, gồm cả tiền theo. Không giới hạn số lần tố. Tất tay theo số dư, chỉ tranh phần quỹ đã góp. Không thu phí.' +
  '\n**Sáp > Liêng > Ảnh > Điểm.** Sáp A cao nhất. A23 thấp nhất, QKA cao nhất. Ảnh gồm ba lá J/Q/K. A tính 1, 10/J/Q/K tính 0. Lấy hàng đơn vị. Ngang hạng và giá trị thì chia đều, phần lẻ theo thứ tự ghế.' +
  '\nChỉ dùng tiền ảo, không quy đổi. Nhấn Xem bài mỗi lượt. Bài đã bỏ không công khai.';
function result(r, full) {
  const fmt = (n) => coins(n, r.label);
  const head = '**#' + r.number + '** · ' + (r.cancel ? 'Ván hủy, đã hoàn tiền' : fmt(r.total));
  if (r.cancel) return head;
  if (!full) {
    const winners = new Set(r.pots.filter((x) => !x.refund).flatMap((x) => x.winners));
    return head + ' · 🏆 ' + [...winners].map((i) => name(r.rows[i])).join(', ');
  }
  return [
    head,
    ...r.rows.map(
      (p) =>
        name(p) +
        ' · ' +
        (p.fold ? 'Bỏ bài' : p.hand ? p.cards.join(' ') + ' (' + p.hand + ')' : 'Thắng không cần lật') +
        ' · ' +
        (p.award >= p.bet ? '+' : '') +
        fmt(p.award - p.bet),
    ),
    ...r.pots.map(
      (pot, i) =>
        (pot.refund ? 'Hoàn phần dư' : i ? 'Quỹ phụ ' + i : 'Quỹ chính') +
        ' · ' +
        fmt(pot.amount) +
        ' → ' +
        pot.winners.map((j) => name(r.rows[j])).join(', '),
    ),
  ].join('\n');
}
async function board(s) {
  const t = s.lieng,
    h = t.hand,
    player = game.current(t);
  const human = t.seats.filter((p) => !p.bot).length;
  const format = (n) => coins(n, game.label(s));
  const info = [
    '**Liêng · RAPTOR VIP**　' +
      (h ? 'Ván #' + t.seq : t.ready ? 'Chờ chơi tiếp' : 'Chờ người chơi') +
      '　👤 ' +
      human +
      ' · 🤖 ' +
      (t.seats.length - human) +
      '　' +
      t.seats.length +
      '/6',
    (game.practice(t) ? 'Đấu tập · Không trừ ví' : 'Ví server') +
      ' · Cược đầu ván **' +
      format(game.stake(t)) +
      '**',
  ];
  const actions = [];
  if (h) {
    info.push(
      '🟢 Đến lượt **' +
        name(player) +
        '** · <t:' +
        Math.ceil(h.until / 1000) +
        ':R> · Đợi ván sau ' +
        t.queue.length,
    );
    actions.push(
      row(
        button(t, 'view', 'Xem bài', Style.Primary),
        button(t, 'join', 'Chờ ván sau', Style.Secondary, t.seats.length + t.queue.length >= 6),
        button(t, 'leave', game.hasBots(t) ? 'Rời sau ván' : 'Rời hàng chờ'),
      ),
    );
  } else {
    if (t.history.length) info.push(result(t.history[0], true));
    if (t.seats.length) {
      const until = game.deadline(t);
      info.push('Chủ bàn **' + name(t.seats[0]) + '**' + (until ? ' · Hết chờ <t:' + Math.ceil(until / 1000) + ':R>' : ''));
    }
    if (t.ready)
      info.push(human === 1
        ? '🤖 BOT đang chờ bạn. Nhấn **Chơi tiếp** để chia ván mới hoặc **Rời bàn** để kết thúc.'
        : '**Chơi tiếp** · ' + t.ready.length + '/' + human + ' người sẵn sàng. Chia bài khi tất cả đã xác nhận.');
    actions.push(
      row(
        button(t, 'join', 'Tham gia', Style.Success, t.seats.length >= 6),
        button(t, 'bot', 'Thêm BOT', Style.Primary, t.seats.length >= 6),
        button(t, 'start', t.ready ? 'Chơi tiếp' : 'Bắt đầu', Style.Success, t.seats.length < 2),
        button(t, 'leave', 'Rời bàn'),
      ),
    );
  }
  const extra = [button(t, 'rules', 'Luật chơi'), button(t, 'history', 'Lịch sử')];
  if (!h) extra.unshift(button(t, 'ante', 'Mức cược'));
  if (!h && t.seats.length <= 1) extra.push(button(t, 'train', 'Tập với 3 BOT', Style.Primary));
  actions.push(row(...extra));
  return {
    content: info.join('\n'),
    allowedMentions: { parse: [] },
    attachments: [],
    embeds: [
      {
        color: 0xdc2643,
        image: { url: 'attachment://l4.webp' },
        footer: {
          text:
            !h && t.seats.length <= 1
              ? '🤖 Chơi một mình? Chọn Tập với 3 BOT (không trừ ví) hoặc Tham gia → Thêm BOT → Bắt đầu.'
              : note,
        },
      },
    ],
    files: [{ name: 'l4.webp', attachment: await art.board(s) }],
    components: actions,
  };
}
async function personal(s, id, raising = false) {
  const t = s.lieng,
    h = t.hand,
    p = h?.players.find((x) => x.id === id);
  check(p, 'Bạn không tham gia ván này.');
  const turn = game.current(t) === p,
    left = game.chips(s, p),
    fmt = (n) => coins(n, game.label(s));
  const need = turn ? game.due(h) : 0;
  const raise = left > need && game.canRaise(h);
  const actions = [];
  if (raising) {
    check(turn && raise, 'Bạn không thể tố lúc này.');
    actions.push(
      row(
        ...[25, 50, 75, 100].map((n) =>
          button(
            t,
            'p' + n + ':' + left,
            n + '%',
            Style.Primary,
            Number((BigInt(left) * BigInt(n)) / 100n) <= need,
          ),
        ),
        button(t, 'custom', 'Nhập số'),
      ),
    );
  } else if (turn) {
    actions.push(
      row(
        button(t, 'fold', 'Bỏ bài', Style.Danger),
        button(
          t,
          'call:' + left,
          need ? 'Theo ' + fmt(Math.min(need, left)) : 'Nhường',
          Style.Success,
          need > 0 && !left,
        ),
        button(t, 'raise', 'Tố', Style.Primary, !raise),
        button(t, 'all:' + left, 'Tất tay', Style.Secondary, !left || (!raise && left > need)),
      ),
    );
  }
  return {
    content:
      '**' +
      score(p.cards).name +
      '** · ' +
      p.cards.map(face).join(' ') +
      ' · Còn **' +
      fmt(left) +
      '**\n' +
      (turn
        ? 'Đến lượt bạn · Cần theo ' + fmt(need) + ' · <t:' + Math.ceil(h.until / 1000) + ':R>'
        : p.action + ' · Nhấn Xem bài khi đến lượt.') +
      (raising ? '\nChọn phần trăm số dư hoặc nhập tổng tiền bỏ thêm, gồm cả phần theo.' : ''),
    files: [{ attachment: await art.hand(p), name: 'bai-cua-ban.webp' }],
    components: actions,
  };
}
module.exports = { board, personal, result, rules, note };
