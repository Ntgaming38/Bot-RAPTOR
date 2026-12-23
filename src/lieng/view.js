const { ButtonBuilder, ActionRowBuilder, ButtonStyle: Style, escapeMarkdown } = require('discord.js');
const { coins, check } = require('../casino/game');
const { face, score } = require('./cards');
const game = require('./game');
const art = require('./art');
const tableLink = (gid) => require('../casino/board').tableLink(gid, undefined, 'lieng');

const row = (...buttons) => new ActionRowBuilder().addComponents(buttons);
function button(t, key, title, style = Style.Secondary, disabled = false) {
  return new ButtonBuilder()
    .setCustomId(['lg', key, t.revision].join(':'))
    .setLabel(title)
    .setStyle(style)
    .setDisabled(disabled);
}
const name = (p) => (p.bot ? '🤖 ' : '') + escapeMarkdown(p.name);
const note = '🤖 Bạn có thể chơi một mình! Nhấn Tham gia → Thêm BOT → Bắt đầu. Bàn tự chia và thu cược mỗi ván đến khi bạn rời bàn hoặc không đủ cược.';
const rules =
  '**Liêng · RAPTOR VIP**\n' +
  note +
  '\n**AI chiến thuật** chỉ biết 3 lá của mình và thông tin công khai. AI chia thử 360 lần mỗi lượt để cân nhắc theo, tố hoặc bỏ bài. Chủ bàn có thể chuyển sang BOT thường trước khi chia.' +
  '\nBOT có tiền cược ảo không giới hạn. Sau 6 giây xem kết quả, bàn tự chia tiếp. Khi chỉ còn một người, bàn tự thêm BOT nếu cần. **Bỏ bài** hoặc đóng trang vẫn giữ ghế. Chọn **Rời bàn** lúc xem kết quả hoặc **Rời sau ván** khi đang chơi để ngừng cược.' +
  '\nChủ bàn chọn **Mức cược** từ 1 đến số dư. Nếu đổi cược khi đã có người khác ngồi cùng, mỗi người cần đồng ý mức mới một lần. Chỉ thu cược khi chia bài. Mỗi lượt 30 giây, quá giờ tự nhường nếu không cần theo, nếu có thì bỏ bài.' +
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
async function board(s, gid) {
  const t = s.lieng,
    h = t.hand,
    player = game.current(t);
  const human = t.seats.filter((p) => !p.bot).length;
  const ready = game.readyPlayers(t);
  const startLabel = game.rematch(t) ? 'Chơi tiếp' : 'Bắt đầu';
  const format = (n) => coins(n, game.label(s));
  const info = [
    '# Liêng L4 · ' +
      (h ? 'Ván #' + t.seq : t.nextAt ? 'Kết quả #' + t.seq : t.ready ? 'Chờ chơi tiếp' : t.firstReady ? 'Đã đổi mức cược' : 'Chờ người chơi') +
      '\n👤 ' +
      human +
      ' · 🤖 ' +
      (t.seats.length - human) +
      '　' +
      t.seats.length +
      '/6 · ' + (game.smart(t) ? 'AI chiến thuật' : 'BOT thường'),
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
        button(t, 'leave', 'Rời sau ván'),
      ),
    );
  } else {
    if (t.history.length) {
      const last = result(t.history[0], true);
      info.push(last.length <= 1400 ? last : result(t.history[0], false) + ' · Xem Lịch sử để biết chi tiết.');
    }
    if (t.seats.length) {
      const until = game.deadline(t);
      info.push('Chủ bàn **' + name(t.seats[0]) + '**' + (until && !t.nextAt ? ' · Hết chờ <t:' + Math.ceil(until / 1000) + ':R>' : ''));
    }
    if (t.nextAt)
      info.push('⏳ Tự chia ván mới <t:' + Math.ceil(t.nextAt / 1000) + ':R>' +
        (t.seats.length === 1 ? ' cùng BOT nếu chưa có người vào' : '') + ' · Bấm **Rời bàn** để ngừng cược.');
    if (ready)
      info.push(t.seats.length === 1 ? 'Chờ thêm người chơi hoặc Thêm BOT.' : human === 1
        ? '🤖 BOT đang chờ bạn. Nhấn **Chơi tiếp** để chia ván mới hoặc **Rời bàn** để kết thúc.'
        : ready.length + '/' + human + ' người sẵn sàng. Mỗi người bấm **' + startLabel + '** một lần để chia bài.');
    actions.push(
      row(
        button(t, 'join', 'Tham gia', Style.Success, t.seats.length >= 6),
        button(t, 'bot', 'Thêm BOT', Style.Primary, t.seats.length >= 6),
        ...(!t.nextAt || (human === 1 && game.hasBots(t)) ? [button(t, 'start', startLabel, Style.Success, t.seats.length < 2)] : []),
        button(t, 'leave', 'Rời bàn'),
      ),
    );
  }
  const link = tableLink(gid);
  if (link) actions[0].setComponents(link, ...actions[0].components);
  const extra = [button(t, 'rules', 'Luật chơi'), button(t, 'history', 'Lịch sử')];
  if (!h) extra.unshift(button(t, 'ante', 'Mức cược', Style.Secondary, !t.seats.length));
  if (!h && t.seats.length <= 1) extra.push(button(t, 'train', 'Tập với 3 BOT', Style.Primary));
  if (!h && game.hasBots(t)) extra.push(button(t, 'mode', game.smart(t) ? 'Đổi sang BOT thường' : 'Dùng AI chiến thuật'));
  if (h) info.push('🤖 Có thể chơi một mình với BOT. Bàn tự chia và thu cược mỗi ván. Chọn **Rời sau ván** để dừng.');
  else if (!game.rematch(t)) info.push(note);
  actions.push(row(...extra));
  return {
    content: info.join('\n'),
    allowedMentions: { parse: [] },
    attachments: [],
    embeds: [],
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
module.exports = { board, personal, result, rules, note, tableLink };
