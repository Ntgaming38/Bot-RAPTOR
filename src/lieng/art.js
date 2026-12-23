const { createCanvas, GlobalFonts, loadImage } = require('@napi-rs/canvas');
const path = require('node:path');
const { coins } = require('../casino/game');
const game = require('./game');
const { face, score } = require('./cards');
const assets = path.join(__dirname, '../../assets');
GlobalFonts.registerFromPath(path.join(assets, 'music/InterBold.ttf'), 'Lieng');
let background, portraits;
const avatars = new Map();
async function avatar(url) {
  if (!/^https:\/\/cdn\.discordapp\.com\/(embed\/avatars|avatars|guilds)\//.test(url)) return null;
  if (!avatars.has(url)) {
    if (avatars.size >= 100) avatars.delete(avatars.keys().next().value);
    avatars.set(
      url,
      fetch(url, { signal: AbortSignal.timeout(850), redirect: 'error' })
        .then(async (r) => (r.ok ? loadImage(Buffer.from(await r.arrayBuffer())) : null))
        .catch(() => null),
    );
  }
  return avatars.get(url);
}
function text(c, str, x, y, size, width, color = '#fff6eb') {
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = color;
  c.font = 'bold ' + size + 'px Lieng, sans-serif';
  c.fillText(str, x, y, width);
}
function box(c, x, y, w, h, color, edge, r = 16) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = color;
  c.fill();
  if (edge) {
    c.lineWidth = 3;
    c.strokeStyle = edge;
    c.stroke();
  }
}
function backs(c, x, y) {
  for (const a of [-0.22, 0, 0.22]) {
    c.save();
    c.translate(x + 95 * a, y);
    c.rotate(a);
    box(c, -22, -32, 44, 64, '#900f27', '#fff1cd', 5);
    box(c, -16, -26, 32, 52, '#57091c', '#d35656', 3);
    c.rotate(Math.PI / 4);
    c.fillStyle = '#ffbd86';
    c.fillRect(-7, -7, 14, 14);
    c.restore();
  }
}
function chips(c, x, y) {
  for (const [dx, n, color] of [[-42, 3, '#c63039'], [43, 2, '#287899'], [0, 5, '#dc902f']]) {
    c.save();
    c.translate(x + dx, y);
    c.scale(1, 0.4);
    for (let i = 0; i < n; i++) {
      c.beginPath();
      c.arc(0, 0, 29, 0, Math.PI * 2);
      c.fillStyle = color;
      c.fill();
      c.strokeStyle = '#341416';
      c.lineWidth = 4;
      c.stroke();
      c.setLineDash([10, 15]);
      c.strokeStyle = '#fff0c4';
      c.lineWidth = 8;
      c.beginPath();
      c.arc(0, 0, 24, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
      c.translate(0, -16);
    }
    c.restore();
  }
}

const spots = [[600, 580], [600, 117], [202, 228], [998, 228], [202, 492], [998, 492]];
const arrangements = [[], [0], [0,1], [0,2,3], [0,2,1,3], [0,2,3,4,5], [0,2,1,3,4,5]];
async function board(s) {
  const t = s.lieng, h = t.hand, players = h?.players || t.seats;
  const cv = createCanvas(1200, 740), c = cv.getContext('2d');
  background ??= loadImage(path.join(assets, 'lieng/l4.webp'));
  portraits ??= loadImage(path.join(assets, 'lieng/bots.webp'));
  const sprite = await portraits;
  const photos = await Promise.all(players.map(p => avatar(p.avatar)));
  c.drawImage(await background, 0, 0, 1200, 740);
  const last = game.rematch(t) && t.history[0];
  const ready = game.readyPlayers(t);
  const ai = game.smart(t);
  const label = h ? 'TỔNG CƯỢC' : last ? last.cancel ? 'ĐÃ HOÀN CƯỢC' : 'TỔNG CƯỢC CUỐI VÁN' : 'CƯỢC ĐẦU VÁN';
  if (!players.length) {
    const shade = c.createRadialGradient(600,365,0,600,365,485);
    shade.addColorStop(0,'#19040dde');
    shade.addColorStop(1,'#19040d00');
    c.fillStyle = shade;
    c.fillRect(0,0,1200,740);
    chips(c,600,188);
    text(c, 'R A P T O R    /    L 4', 600, 242, 28, 600, '#ffcf86');
    c.fillStyle = '#ffebc6';
    c.font = 'bold 134px Lieng, sans-serif';
    c.fillText('LIÊNG',600,357);
    text(c, '2 – 6 ghế    •    Bạn bè & AI chiến thuật', 600, 465, 36, 860);
    text(c, coins(game.stake(t),game.label(s)) + ' / ghế',600,532,31,670,'#ffcf86');
  } else {
    const total = h ? game.sum(players) : last ? last.total : game.stake(t);
    box(c, 384, 283, 432, 181, '#200911eb', '#d09b60', 35);
    chips(c,600,297);
    text(c, label, 600, 340, 24, 438, '#ffd9a4');
    text(c, total.toLocaleString('vi-VN'), 600, 390, 61, 402, '#ffdf9e');
    text(c, last ? last.label : game.label(s), 600, 436, 24, 414);
    players.forEach((p, i) => {
      const [x, y] = spots[arrangements[players.length][i]];
      const active = h?.turn === i;
      const prev = last && !last.cancel && last.rows.find(row => row.id === p.id);
      const accent = active || (prev && prev.award > prev.bet) ? '#73ffcb' : '#dcab77';
      c.save();
      if (p.fold) c.globalAlpha = 0.64;
      if (h && !p.fold) backs(c, x + 65, y - 29);
      const ax = x - (h && !p.fold ? 119 : 56);
      box(c, ax, y - 92, 112, 112, '#481120', accent, 56);
      const tile = p.bot && Number(p.id.slice(1));
      if (p.bot && tile < 4) {
        c.save();
        c.clip();
        c.drawImage(sprite, (tile % 2) * 193 + 32, Math.floor(tile / 2) * 128, 128, 128, ax, y - 92, 112, 112);
        c.restore();
      } else if (photos[i]) {
        c.save();
        c.clip();
        c.drawImage(photos[i], ax, y - 92, 112, 112);
        c.restore();
      } else text(c, p.bot ? 'R' : Array.from(p.name)[0] || '?', ax + 56, y - 36, 48, 86);
      box(c, x - 158, y + 4, 316, 98, active ? '#07362c' : '#1c1017fa', accent, 22);
      const tag = p.bot ? ai ? 'AI · ' : 'BOT · ' : '';
      text(c, tag + p.name, x, y + 32, 32, 283);
      const waiting = ready && !p.bot && !ready.includes(p.id);
      const status = waiting ? 'Chưa sẵn sàng' : i || ready ? 'Sẵn sàng' : 'Chủ bàn';
      const line = h ? (active ? 'Đến lượt' : p.action) + ' · ' + p.bet.toLocaleString('vi-VN') :
        prev ? (prev.fold ? 'Bỏ bài' : prev.hand || 'Thắng') + ' · ' + (prev.award > prev.bet ? '+' : '') +
          (prev.award - prev.bet).toLocaleString('vi-VN') : status;
      text(c, line, x, y + 72, 28, 284, accent);
      c.restore();
    });
  }
  return cv.encode('webp', 87);
}

// Ảnh bài chỉ được đính kèm phản hồi riêng của chính người bấm.
async function hand(p) {
  const cv = createCanvas(800, 224),
    c = cv.getContext('2d');
  const grad = c.createLinearGradient(0, 0, 800, 224);
  grad.addColorStop(0, '#620a18');
  grad.addColorStop(1, '#130f19');
  box(c, 0, 0, 800, 224, grad);
  p.cards.forEach((n, i) => {
    c.save();
    c.translate(110 + 102 * i, 112);
    c.rotate((i - 1) * 0.14);
    box(c, -62, -85, 124, 170, '#fff', '#e1ced1', 10);
    const color = n % 4 >= 2 ? '#c81e38' : '#121622';
    text(c, face(n).slice(0, -1), -34, -52, 38, 52, color);
    const path = [
      'M0 -29 Q-52 12 -22 17 Q-8 20 0 7 Q8 20 22 17 Q52 12 0 -29 M0 0 L-10 28 H10 Z',
      'M0 -20 L-10 28 H10 Z',
      'M0 -32 L23 0 L0 32 L-23 0Z',
      'M0 28 C-70 -23 -15 -41 0 -17 C15 -41 70 -23 0 28',
    ][n % 4];
    c.translate(0, 16);
    c.fillStyle = color;
    c.fill(new (require('@napi-rs/canvas').Path2D)(path));
    if (n % 4 === 1)
      for (const [x, y] of [
        [0, -16],
        [-15, 3],
        [15, 3],
      ]) {
        c.beginPath();
        c.arc(x, y, 14, 0, 2 * Math.PI);
        c.fill();
      }
    c.restore();
  });
  text(c, 'BÀI CỦA BẠN', 595, 71, 24, 310, '#ffc2b0');
  text(c, score(p.cards).name, 595, 136, 60, 330);
  return cv.encode('webp', 94);
}
module.exports = { board, hand };
