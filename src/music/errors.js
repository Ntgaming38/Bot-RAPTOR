// Không đưa đường dẫn, cookie hay thông báo thô của extractor ra Discord.
function explain(error) {
  if (error?.code === 'PLAYBACK_ERROR' || error?.code === 'MUSIC_LIMIT') return error.message;
  const msg = [error?.code, error?.message || error, error?.cause?.code].join(' ');
  if (/YOUTUBE_DISABLED/.test(msg)) return 'YouTube đang tắt. Hãy thử SoundCloud.';
  if (/sign in to confirm|not a bot|headers.overflow|UND_ERR_HEADERS_OVERFLOW|requested format is not available/i.test(msg))
    return 'YouTube từ chối yêu cầu hoặc không trả định dạng âm thanh. Thử /play với “sc tên bài”.';
  if (/missing permissions|missing access|50013|50001|cannot join|speak permission/i.test(msg))
    return 'Thiếu quyền Discord. Kiểm tra quyền Xem kênh, Kết nối và Nói trong phòng voice.';
  if (/ENOENT|EACCES|Thiếu chương trình/i.test(msg)) return 'Thiếu chương trình hoặc quyền chạy. Dùng /musiccheck để kiểm tra.';
  if (/timeout|timed out|ECONN|ENOTFOUND|EAI_AGAIN|fetch failed|network|thời gian chờ|không phản hồi/i.test(msg))
    return 'Kết nối mạng bị gián đoạn hoặc quá hạn. Thử lại sau và kiểm tra /musiccheck.';
  if (/ffmpeg|opus|decode|encode/i.test(msg)) return 'Không giải mã được âm thanh. Kiểm tra FFmpeg và Opus bằng /musiccheck.';
  if (/403|429|forbidden|private video|unavailable/i.test(msg)) return 'Nguồn nhạc giới hạn truy cập hoặc bài đã bị ẩn. Thử nguồn khác.';
  if (/No results|Empty|Noresult/i.test(msg)) return 'Không tìm thấy bài. Thử link trực tiếp hoặc “sc tên bài” để tìm trên SoundCloud.';
  if (/đã hủy|đã dừng|abort/i.test(msg)) return 'Đã hủy yêu cầu phát nhạc.';
  return 'Nguồn nhạc không trả âm thanh. Thử bài khác hoặc kiểm tra /musiccheck.';
}
module.exports = { explain };
