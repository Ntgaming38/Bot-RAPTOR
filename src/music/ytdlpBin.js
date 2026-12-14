// Tiện ích THUẦN cho đường ống yt-dlp (bản vá 1.0.8): dựng tham số dòng lệnh
// + định vị binary yt-dlp. Module này CHỈ dùng fs/path — không require gói
// youtube-dl-exec — để test nạp được mà không thực thi wrapper, và để
// fallback.js dùng chung cho cả resolveDirectUrl lẫn ống phát trực tiếp.
//
// Cách gói youtube-dl-exec đặt binary (đọc từ src/constants.js của gói):
//   YOUTUBE_DL_PATH = <YOUTUBE_DL_DIR>/<YOUTUBE_DL_FILE>
//   YOUTUBE_DL_DIR mặc định = <thư mục gói>/bin (đổi được qua env YOUTUBE_DL_DIR)
//   YOUTUBE_DL_FILE = <YOUTUBE_DL_FILENAME|yt-dlp> (+ ".exe" trên Windows)
// Resolver dưới đây bám đúng bố cục đó nhưng kiểm tra file thật bằng fs.

const fs = require('node:fs');
const path = require('node:path');

// YouTube (bản vá 1.0.12): 1.0.11 ép client android là sai — kiểm chứng
// ngày 2026-12-14 với yt-dlp 2026.12.12, client android chỉ trả storyboard
// (ảnh), không có định dạng audio nào ("Requested format is not available"
// vẫn xảy ra sau khi triển khai 1.0.11). Client tv_embedded trả đủ định
// dạng audio (139/140/249/250/233/234) mà không cần cookie hay PO token —
// kiểm chứng trên cả 2 video đã lỗi (0909mbJpvGY, uecVlQ6KZwY). Web giữ
// làm dự phòng (kèm cookie khi có).
// Dùng chung cho cả ống phát trực tiếp (buildYtdlpArgs) và đường lấy
// metadata (resolveDirectUrl trong fallback.js).
const YTDLP_EXTRACTOR_ARGS = 'youtube:player_client=tv_embedded,web';

// Tham số cho chế độ PHÁT ỐNG: audio tốt nhất ra stdout ("-o -"), không tải
// playlist, im lặng tối đa để stdout chỉ có dữ liệu audio.
function buildYtdlpArgs(url, cookiesPath, retry = false) {
  const args = [
    '-f', retry ? 'bestaudio[ext=m4a]/bestaudio/best' : 'bestaudio/best',
    '-o', '-',
    '--no-playlist',
    '--quiet',
    '--no-warnings',
    '--buffer-size', '16K',
    '--extractor-args', YTDLP_EXTRACTOR_ARGS,
  ];
  if (cookiesPath) args.push('--cookies', String(cookiesPath));
  args.push('--', String(url));
  return args;
}

// Thư mục của gói youtube-dl-exec đã cài. require.resolve CHỈ tra đường dẫn
// (đọc package.json như dữ liệu), không thực thi mã của gói.
function defaultPackageDir() {
  try {
    return path.dirname(require.resolve('youtube-dl-exec/package.json'));
  } catch {
    return null;
  }
}

// Trả đường dẫn binary yt-dlp nếu file tồn tại, ngược lại null.
// pkgDirOverride: cho test tiêm thư mục giả.
function resolveYtdlpBinaryPath(pkgDirOverride) {
  try {
    const pkgDir = pkgDirOverride || defaultPackageDir();
    if (!pkgDir) return null;
    const binDir = process.env.YOUTUBE_DL_DIR || path.join(pkgDir, 'bin');
    const base = process.env.YOUTUBE_DL_FILENAME || 'yt-dlp';
    const names = [base];
    if (process.platform === 'win32' && !base.toLowerCase().endsWith('.exe')) names.unshift(`${base}.exe`);
    for (const name of names) {
      const p = path.join(binDir, name);
      try {
        if (fs.existsSync(p)) return p;
      } catch {}
    }
    return null;
  } catch {
    return null;
  }
}

module.exports = { buildYtdlpArgs, resolveYtdlpBinaryPath, defaultPackageDir, YTDLP_EXTRACTOR_ARGS };
