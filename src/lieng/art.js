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
async function board(s) {
  const t = s.lieng,
    h = t.hand,
    players = h?.players || t.seats;
  const cv = createCanvas(1080, 636),
    c = cv.getContext('2d');
  background ??= loadImage(path.join(assets, 'lieng/l4.webp'));
  c.drawImage(await background, 0, 0, 1080, 636);
  portraits ??= loadImage(path.join(assets, 'lieng/bots.webp'));
  const sprite = await portraits;
  const photos = await Promise.all(players.map((p) => avatar(p.avatar)));
  if (!players.length) {
    text(c, 'R A P T O R    /    V I P', 540, 195, 31, 750, '#ffc192');
    text(c, 'LIÊNG', 540, 304, 124, 740);
    text(c, '2 – 6 ghế    •    Người chơi & BOT', 540, 419, 36, 850);
  } else {
    const wide = players.length <= 4;
    players.forEach((p, i) => {
      const x = (wide ? [207, 873, 873, 207] : [190, 540, 890, 890, 540, 190])[i];
      const y = i < (wide ? 2 : 3) ? 112 : 489;
      const active = h?.turn === i,
        accent = active ? '#5fffc6' : '#e47773';
      c.save();
      if (p.fold) c.globalAlpha = 0.6;
      if (h && !p.fold) backs(c, x + 94, y - 41);
      box(c, x - 146, y - 56, 100, 100, '#481120', accent, 50);
      if (p.bot && p.id !== 'b4') {
        const tile = Number(p.id.slice(1));
        c.save();
        c.clip();
        c.drawImage(
          sprite,
          (tile % 2) * 193 + 32,
          Math.floor(tile / 2) * 128,
          128,
          128,
          x - 146,
          y - 56,
          100,
          100,
        );
        c.restore();
      } else if (photos[i]) {
        c.save();
        c.clip();
        c.drawImage(photos[i], x - 146, y - 56, 100, 100);
        c.restore();
      } else text(c, p.bot ? 'BOT' : Array.from(p.name)[0], x - 96, y - 8, 31, 86);
      box(c, x - 152, y + 20, 304, 97, active ? '#072f2b' : '#151320f7', accent);
      text(c, (p.bot ? 'BOT ' : '') + p.name, x, y + 46, 32, 281, active ? accent : undefined);
      const action = active ? 'Lượt' : p.action;
      const waiting = t.ready && !p.bot && !t.ready.includes(p.id);
      const status = waiting ? 'Chờ xác nhận' : i || t.ready ? 'Sẵn sàng' : 'Chủ bàn';
      text(
        c,
        h ? action + ' · ' + p.bet.toLocaleString('vi-VN') : status,
        x,
        y + 90,
        29,
        278,
        active ? accent : '#ffaaa0',
      );
      c.restore();
    });
    box(c, 252, 259, 576, 149, '#190912da', '#b04045', 32);
    text(c, h ? 'TỔNG CƯỢC' : 'CƯỢC ĐẦU VÁN', 540, 301, 28, 500, '#ffbaa2');
    text(c, coins(h ? game.sum(players) : game.stake(t), game.label(s)), 540, 359, 54, 538);
  }
  return cv.encode('webp', 90);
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
