const { moods } = require('../commands/music/aidj');
const { genres } = require('../music/radio');
const presets = require('../commands/music/equalizer').data.toJSON().options[0].choices;
const options = entries => entries.map(([value,label]) => '<option value="'+value+'">'+label+'</option>').join('');
const sections = { play:'Điều khiển', find:'Tìm bài & AI DJ', library:'Thư viện', rank:'Xếp hạng', config:'Thiết lập', health:'Hệ thống' };
const css = `
#p-u [hidden]{display:none!important}
#p-u .music-tabs{display:flex;gap:5px;flex-wrap:wrap;margin:18px 0 0;padding:5px;background:#09091c;border-radius:14px}
#p-u .music-tabs button{flex:1 0 auto;color:#cbcce0;background:transparent;border:0;font-size:13px}
#p-u .music-tabs button[aria-pressed=true]{background:#483981;color:white}
#p-u .music-pane{margin-top:15px;min-width:0}
#p-u .tool{padding:16px;background:#ffffff06;border:1px solid #ffffff16;border-radius:15px;min-width:0}
#p-u .tool h3{margin:0 0 5px}
#p-u .tool small,#p-u .explain{display:block;line-height:1.55;color:#c3c1db;font-size:13px;margin:4px 0 12px}
#p-u .tool .line{margin-top:10px}
#p-u .tool .line :is(input,select){flex:1 1 130px;width:0}
#p-u .tool .line button{flex:0 0 auto}
#p-u .tool+.tool:not(.dash-grid>*){margin-top:12px}
#p-u .accent{background:#6949c5}
#p-u .del{color:#ffb1bc}
#p-u .x-list{display:grid;gap:6px;margin-top:9px;overflow:auto;max-height:410px;min-width:0}
#p-u .x-list>div{display:flex;gap:7px;align-items:center;flex-wrap:wrap;padding:11px;border:1px solid #ffffff0f;border-radius:10px;background:#ffffff07;font-size:14px}
#p-u .x-list span{flex:1 1 140px;overflow-wrap:anywhere}
#p-u .x-list button{font-size:13px;padding:8px 10px}
#p-u .x-list small{margin:4px 0 0}
#p-u .x-list button:first-of-type:not(.del){color:var(--ice)}
#p-u .lyrics{white-space:pre-wrap;line-height:1.7;text-align:center;max-height:310px;overflow:auto;margin:10px 0;color:var(--mut)}
#p-u .lyrics strong{color:var(--ice);display:block;font-size:18px}
#p-u #mx-note{overflow-wrap:anywhere;color:var(--ice);font-size:13px;margin:10px 0}
#p-u #mx-note.bad{color:#ffb6bf}
#p-u .music-pane :is(a,output){color:var(--ice)}
#p-u #mx-report{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.65}
#p-u #mx-self{display:block;color:var(--ice);margin:10px 0}
#p-u .tool select{min-width:0;text-overflow:ellipsis}
#p-u .tool button:disabled{cursor:default}
#p-u .music-pane .zone{margin:14px 0}
#p-u #mx-board-status{overflow-wrap:anywhere}
@media(max-width:520px){#p-u .music-tabs button{flex:1 1 42%}#p-u .tool{padding:12px}#p-u .x-list>div{gap:6px}#p-u .x-list span{flex-basis:100%}#p-u #u-queue li{padding:8px 6px;gap:5px}#p-u #u-queue li span{min-width:0}#p-u #u-queue button{padding:6px 9px}}
`;
const nav = `<small id="mx-meta" class="explain"></small>
<div class="music-tabs" aria-label="Chuyên mục phòng nhạc">${Object.entries(sections).map(([id,title]) =>
  '<button data-pane="'+id+'" aria-controls="mx-'+id+'" aria-pressed="'+(id==='play')+'">'+title+'</button>').join('')}</div>
<div id="mx-note" role="status" aria-live="polite"></div>`;
const play = `<div class="dash-grid">
<div class="tool"><h3>Bỏ phiếu qua bài</h3>
<small>Mỗi người trong voice có một phiếu. Quá nửa số người đồng ý thì chuyển bài. Nút Tiếp phía trên chuyển ngay bằng quyền quản trị.</small>
<div class="line"><button id="mx-vote">Bỏ phiếu</button><output id="mx-votes"></output></div></div>
<div class="tool"><h3>Hẹn giờ ngủ</h3>
<small>Dừng nhạc, xóa hàng chờ và rời voice sau 1–720 phút, kể cả khi bật 24/7.</small>
<div class="line"><input aria-label="Số phút" type="number" id="mx-minutes" min="1" max="720" value="30" required><button id="mx-sleep">Hẹn giờ</button><button id="mx-cancel">Hủy hẹn</button></div><small id="mx-until"></small></div>
<div class="tool"><h3>Tua & hiệu ứng</h3><small>Nhập số giây hoặc phút:giây. Hãy tiếp tục phát trước khi tua hay đổi hiệu ứng.</small>
<div class="line"><input aria-label="Vị trí tua" id="mx-time" maxlength="12" placeholder="01:25"><button id="mx-seek">Tua đến</button></div>
<div class="line"><select aria-label="Hiệu ứng âm thanh" id="mx-preset">${options(presets.map(c=>[c.value,c.name]))}</select><button id="mx-eq">Áp dụng EQ</button></div></div>
<div class="tool"><h3>Lặp & tự phát</h3><small>Chế độ lặp áp dụng cho phiên nghe này. Tự phát lưu theo server và tìm bài liên quan khi hết hàng chờ.</small>
<div class="line"><select id="mx-loop-mode" aria-label="Chế độ lặp"><option value="off">Không lặp</option><option value="track">Lặp một bài</option><option value="queue">Lặp hàng chờ</option><option value="autoplay">Bài tương tự</option></select><button id="mx-loop">Đặt lặp</button></div>
<div class="line"><button id="mx-auto">Bật tự phát</button></div></div></div>
<div class="zone"><div class="line split"><h3>Lời bài đang phát</h3><button id="mx-lyrics">Hiện lời</button></div>
<small id="mx-lyric-source">Tự đánh dấu dòng đang hát khi có dữ liệu đồng bộ.</small>
<div id="mx-lines" class="lyrics"></div></div>`;
const find = `<div class="tool"><h3>Tìm bài hát</h3>
<small>Vào voice bằng tài khoản đang đăng nhập. Nhập tên, thêm “sc ” trước tên để tìm SoundCloud hoặc dán link YouTube và SoundCloud. Bấm Thêm bài để bắt đầu nếu phòng đang trống.</small>
<form class="line" id="mx-search"><input aria-label="Tên bài hoặc liên kết" id="mx-query" maxlength="500" placeholder="Tên bài hoặc liên kết" required><button class="accent">Tìm bài</button></form>
<div id="mx-results" class="x-list"></div></div>
<div class="tool"><h3>AI DJ</h3><small>Chọn tâm trạng để xem gợi ý. Bấm Tìm để chọn bản thu. Khi VPS AI chưa sẵn sàng, bot dùng gợi ý có sẵn.</small>
<div class="line"><select id="mx-mood" aria-label="Tâm trạng">${options(Object.entries(moods).map(([v,[label]])=>[v,label]))}</select><button id="mx-suggest">Gợi ý bài</button></div>
<small id="mx-source"></small><div id="mx-picks" class="x-list"></div></div>
<div class="tool"><h3>Radio</h3><small>Phát nhạc SoundCloud theo thể loại sau khi hết hàng chờ. Bật radio sẽ tắt lặp. Tắt radio vẫn giữ bài đang nghe.</small>
<div class="line"><select id="mx-genre" aria-label="Thể loại radio"><option value="off">Tắt radio</option>${options(Object.entries(genres))}</select><button id="mx-radio">Áp dụng radio</button></div></div>`;
const library = `<div class="tool"><h3>Thư viện nhạc</h3>
<div class="line"><select id="mx-kind" aria-label="Danh sách"><option value="shared">Playlist chung</option><option value="pin">Bài ghim</option><option value="favorite">Yêu thích của tôi</option><option value="playlist">Playlist cá nhân</option><option value="history">Lịch sử server</option></select><button id="mx-reload">Làm mới</button></div>
<small id="mx-shelf-help"></small>
<div class="line"><input id="mx-list-name" hidden maxlength="40" aria-label="Tên playlist mới" placeholder="Tên playlist"><button class="accent" id="mx-add">Lưu bài đang phát</button><button id="mx-all">Phát cả danh sách</button></div>
<div id="mx-shelf" class="x-list"></div></div>`;
const rank = `<div class="tool"><h3>Music Rank & tổng kết tháng</h3>
<small>Chọn toàn thời gian để xem hạng tích lũy hoặc một trong ba tháng hoạt động gần nhất để xem Wrapped. Huy hiệu thay đổi ở mốc 1, 10 và 100 giờ nghe.</small>
<div class="line"><select id="mx-month" aria-label="Kỳ thống kê"><option value="">Toàn thời gian</option></select><button id="mx-recount">Cập nhật</button></div>
<output id="mx-self"></output><small id="mx-total"></small>
<div class="dash-grid"><div><h3>Người nghe</h3><div id="mx-top" class="x-list"></div></div><div><h3>Bài nổi bật</h3><div id="mx-songs" class="x-list"></div></div></div></div>`;
const config = `<div class="tool"><h3>Bảng nhạc Discord</h3>
<small>Mỗi server có một bảng. Chọn kênh văn bản dành riêng cho nhạc. Tên bài và link gửi trong đó sẽ được bot tiếp nhận. Cần quyền gửi tin, nhúng liên kết và đọc lịch sử.</small>
<div class="line"><output id="mx-board-status"></output><a id="mx-link" target="_blank" rel="noopener noreferrer" hidden>Mở trên Discord ↗</a></div>
<div class="line"><select id="mx-channel" aria-label="Kênh bảng nhạc"></select></div><button id="u-save" disabled>Lưu cài đặt nhạc</button><div class="line"><button id="mx-setup">Đặt bảng</button><button class="del" id="mx-unset">Gỡ bảng</button></div></div>`;
const health = `<div class="tool"><h3>Chẩn đoán nhạc</h3><small>Thử nguồn YouTube, SoundCloud và kiểm tra FFmpeg, yt-dlp, Opus cùng quyền voice. Không phát âm thanh vào phòng.</small>
<button id="mx-check">Kiểm tra ngay</button><div id="mx-report" role="status"></div></div>`;
module.exports = { css, nav, play, find, library, rank, config, health };
