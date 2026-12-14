// Banner được vẽ một lần từ logo sẵn có. Bảng vẫn hoạt động nếu host thiếu Canvas.
let cached;
async function draw() {
  const { createCanvas, loadImage } = require('@napi-rs/canvas');
  const logo = await loadImage(Buffer.from(require('./logoData'), 'base64'));
  const canvas = createCanvas(1120, 240);
  const c = canvas.getContext('2d');
  const bg = c.createLinearGradient(0, 10, 1100, 230);
  bg.addColorStop(0, '#241147');
  bg.addColorStop(0.38, '#100e2c');
  bg.addColorStop(0.7, '#231457');
  bg.addColorStop(1, '#082c47');
  c.fillStyle = bg;
  c.fillRect(0, 0, 1120, 240);
  const colors = c.createLinearGradient(520, 0, 1110, 0);
  colors.addColorStop(0, '#9d6bff');
  colors.addColorStop(0.52, '#797aff');
  colors.addColorStop(1, '#3bf8e3');
  c.strokeStyle = colors;
  for (let i = 0; i < 36; i++) {
    c.globalAlpha = 0.1 + 0.25 * (i / 36);
    c.beginPath();
    c.moveTo(230, 280 + i);
    c.bezierCurveTo(568, 250 - i * 3, 530 + i * 3, 48 + i * 6, 770, 140 + i * 2);
    c.bezierCurveTo(945, 214 + i * 2, 965 + i, -16 + i * 2, 1135, 12 + i * 4);
    c.stroke();
  }
  c.globalAlpha = 1;
  c.fillStyle = colors;
  for (let i = 0; i < 38; i++) {
    const x = 665 + i * 10.5;
    const amp = 7 + 52 * Math.sin(i / 37 * Math.PI) ** 2;
    const h = 6 + amp * (0.6 + Math.sin(i * 0.55) ** 2) * (0.6 + (i * 37 % 23) / 33);
    c.beginPath();
    c.roundRect(x, 119 - h, 6.5, h * 2, 4);
    c.fill();
  }
  c.save();
  c.beginPath();
  c.arc(129, 120, 92, 0, Math.PI * 2);
  c.shadowColor = '#8f63ff';
  c.shadowBlur = 35;
  c.lineWidth = 4;
  c.stroke();
  c.clip();
  c.shadowBlur = 0;
  c.drawImage(logo, 37, 28, 184, 184);
  c.restore();
  c.fillStyle = '#fcfaff';
  c.font = 'bold 72px "DejaVu Sans", sans-serif';
  c.fillText('RAPTOR', 262, 120, 372);
  c.fillStyle = '#a9eafa';
  c.font = 'bold 25px "DejaVu Sans", sans-serif';
  c.fillText('BẢNG ĐIỀU KHIỂN', 266, 167, 340);
  return canvas.toBuffer('image/png');
}
module.exports = { banner: () => cached ||= draw().catch(() => null) };
