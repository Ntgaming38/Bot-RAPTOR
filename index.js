// Điểm vào ở gốc repo cho các host chạy cố định `node index.js`
// (vd Solare/Pterodactyl: git pull -> npm install -> node index.js).
// Host cấp cổng qua SERVER_PORT, còn bot đọc PORT — nối hai biến này
// trước khi nạp entry thật. Chạy local/Botkeep không có SERVER_PORT
// thì giữ nguyên hành vi cũ (PORT trong .env hoặc mặc định 3000).
if (!process.env.PORT && process.env.SERVER_PORT) {
  process.env.PORT = process.env.SERVER_PORT;
}

require('./src/index.js');
