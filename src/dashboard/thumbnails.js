// Chỉ nhận ảnh cục bộ và kích thước cố định từ các tuyến của Dashboard.
// Chia sẻ cả tác vụ đang chạy để nhiều lượt tải đầu chỉ mã hóa một lần.
const previews = new Map();

async function resize(source, width, format) {
  const {loadImage, createCanvas} = require('@napi-rs/canvas');
  const image = await loadImage(source);
  const height = Math.max(1, Math.round(image.height * width / image.width));
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, width, height);
  return canvas.encode(format, format === 'jpeg' ? 82 : 70);
}

function preview(key, source, width, format = 'webp') {
  const id = [key, width, format].join(':');
  if (!previews.has(id)) {
    previews.set(id, resize(source, width, format).catch(() => {
      previews.delete(id);
      return null;
    }));
  }
  return previews.get(id);
}

module.exports = {preview};
