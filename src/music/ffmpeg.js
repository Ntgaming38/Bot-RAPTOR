// Dùng cùng chương trình khi mở luồng và khi kiểm tra trong /musiccheck.
const fs = require('node:fs');
const bundled = require('ffmpeg-static');
module.exports = process.env.FFMPEG_PATH || (bundled && fs.existsSync(bundled) ? bundled : 'ffmpeg');
