# Ghi chú bản vá — Bot-RAPTOR

Quy tắc (sư phụ chốt 2026-12-02): mỗi bản vá tăng số cuối của phiên bản
(1.0.1 → 1.0.2 …) trong `package.json` và ghi một mục vào file này:
ngày, tình huống gây lỗi, cách sửa, cách kiểm chứng.

[Lịch sử đầy đủ đến bản 1.0.64](docs/CHANGELOG-1.0.64.md)

## 1.0.80 — 2027-01-02 · Bỏ 3 lệnh: /musicrank, /seek, /remind (100 → 97 lệnh)

- Xóa 3 lệnh slash theo yêu cầu: `/musicrank` (hạng nghe nhạc), `/seek` (tua nhạc), `/remind` (hẹn nhắc việc). Tổng lệnh 100 → 97, còn 3 chỗ trống dưới giới hạn Discord.
- Dọn rác đi kèm: nút/mục "Tua nhạc" và "Huy hiệu và xếp hạng" khỏi bảng nhạc (board) và panel (`direct`/`inputs`), ví dụ `/seek` khỏi /help, 'seek' khỏi danh sách điều khiển DJ của phòng nhạc.
- Giữ lại những gì không phải lệnh slash: **/wrapped vẫn chạy** (dùng chung logic hạng trong `src/music/rank.js`); **tua nhạc trên dashboard web vẫn chạy** (nút tua + thanh trượt) — hàm `parseTime` chuyển từ lệnh /seek sang `src/music/helpers.js` dùng chung; **nhắc việc đã hẹn vẫn nhắc** (bộ quét `reminders.js` chạy khi bot khởi động, model Reminder giữ nguyên) — chỉ không tạo nhắc mới bằng lệnh được nữa. Bảng xếp hạng trên dashboard web vẫn hiện (không còn gắn với lệnh /musicrank).
- Kiểm chứng: test toàn bộ (xem dưới); rà soát bằng grep không còn chỗ nào gọi 3 lệnh đã bỏ.

## 1.0.78 — 2027-01-02 · Ẩn danh thật sự khi tắt đọc tên (names:false)

- Chức năng tắt tên vốn đã có từ 1.0.75 (`/tts-settings config names:false` — tin chat, /tts, "Đọc to" đều không đọc "X nói:" nữa), nhưng tin chỉ có ảnh/video/GIF/nhãn dán vẫn đọc tên ("X đã gửi một ảnh") vì `formatMessage` tự gắn tên người gửi. Bản này sửa: `formatMessage` nhận thêm `anonymous` (khi `names:false`), tin chỉ có ảnh/sticker thì đọc "Ai đó đã gửi một ảnh" thay vì tên thật. Áp dụng cả cho đọc tự động lẫn "Đọc to".
- Kiểm chứng: test mới `tts format: ẩn danh (names:false)…` (ảnh, ảnh động, video, nhãn dán đều về "Ai đó"); tin có chữ không đổi.

## 1.0.77 — 2027-01-02 · TTS vào mục Giải trí của /help, /myvoice hiện danh sách giọng

- Nhóm lệnh TTS chuyển từ mục "Hướng dẫn lệnh" sang mục **Giải trí** của bảng /help (dropdown "Xem lệnh giải trí" có thêm "Đọc tin nhắn (TTS)"), kèm nút nhanh **Đọc tin nhắn** (chạy /join) bên cạnh Phát nhạc / Tài Xỉu / Liêng / Nhiệm vụ.
- `/myvoice` không kèm giọng thì hiện **danh sách 6 giọng có sẵn** (Hoài My, Nam Minh, Aria, Guy, Jenny, Sonia) kèm giọng đang dùng, thay vì chỉ báo giọng hiện tại — để biết mà chọn. `/voices` vốn đã hiện danh sách này.

## 1.0.76 — 2027-01-02 · /myvoice đổi được giọng của người khác

- Quản lý server đổi được giọng đọc của một người cụ thể sang giọng khác: `/myvoice voice:<giọng> user:<@người>` (cần quyền Quản lý server). Không kèm `user` thì vẫn đổi giọng của chính mình như cũ. Chọn "Theo giọng của bot" để đưa người đó về giọng chung của server. Không thêm lệnh mới nên tổng vẫn đúng 100 lệnh (giới hạn Discord).

## 1.0.75 — 2027-01-02 · Đọc tin nhắn trong kênh thoại (TTS, kiểu Voxy)

- Bot vào kênh thoại bằng `/join` rồi đọc to tin nhắn trong kênh chat đã gắn, theo thứ tự, bằng giọng Edge TTS miễn phí (không tính credit). Tự đọc tin thường; bỏ qua lệnh (`/` hoặc `!`) và lệnh nhạc (`m!play`…); link đọc thành “link YouTube/TikTok/Facebook/Spotify/SoundCloud/Instagram” hoặc “đường dẫn”, GIF đọc thành “ảnh động”, tin chỉ có ảnh/video/nhãn dán thì báo ngắn. Không đọc thread; chỉ đọc kênh mà mọi người trong phòng đều xem được.
- Đọc ngay bằng `/tts` (tối đa 40 từ), hoặc chuột phải vào một tin nhắn rồi chọn **Đọc to** (tối đa 40 từ, dùng giọng riêng của người gửi, báo tên người gửi nếu bật đọc tên). `/skip` bỏ qua câu TTS đang đọc trước rồi mới bỏ qua nhạc. Xóa câu đang chờ bằng `/tts-settings clear`.
- Giọng: `/voices` xem/đổi giọng của bot (Hoài My, Nam Minh, Aria, Guy, Jenny, Sonia — tiếng Việt/Anh), `/myvoice` đặt giọng riêng của bạn (“Theo giọng của bot” để về giọng chung). `/speed` đổi tốc độ phiên hiện tại 0.5x–2.0x (về 1.0x mỗi lần `/join`); hàng chờ dài tự đọc nhanh hơn một chút; câu chờ quá 60 giây tự bỏ.
- Từ điển phát âm (`/tts-settings dictionary add/remove/list/role`, tối đa 300 từ, khớp nguyên từ, không phân biệt hoa thường; teencode `ko/dc/mn…` có sẵn; để trống “đọc thành” là bỏ qua từ đó). Mặc định chỉ Quản lý server sửa được; `/tts-settings dictionary role` cho thêm một role.
- Cài đặt (`/tts-settings config`): đọc tên người gửi, báo người vào/rời phòng, báo chia sẻ màn hình, cho chọn giọng riêng — mặc định đều BẬT. `/tts-settings set channel` đổi kênh được đọc; `/tts-settings set roles` chỉ đọc tin của một role; `/tts-settings channel` xem kênh đang gắn. `/leave` cho bot rời phòng (phòng còn người khác thì cần vào cùng phòng hoặc quyền Di chuyển thành viên).
- Thống kê miễn phí, không giới hạn: `/tts-settings quota` (ký tự hôm nay), `/tts-settings usage` (tháng này, top người dùng/giọng), `/tts-settings dashboard` (hôm nay/7 ngày/tháng, theo người). Không có mua credit, nạp tiền hay giới thiệu (RAPTOR là bot riêng, Edge TTS miễn phí). Góp ý (`/tts-settings feedback`, tối đa 3/ngày) ghi vào log của bot. Riêng tư (`/tts-settings privacy status/stop/resume/delete`): tắt đọc tin của bạn hoặc xóa hết dữ liệu TTS của bạn.
- Khi nhạc đang phát, TTS tạm dừng nhạc, mượn kết nối thoại để nói, đọc xong 2 giây thì trả nhạc lại và tiếp tục phát. `/leave` của TTS ngắt cả nhạc nếu bot rời phòng.
- Kỹ thuật: client Edge TTS viết tay bằng WebSocket có sẵn của Node (không thêm dependency; gỡ `edge-tts` vì gói này không dùng được trên Node — entry point là TypeScript). Token Sec-MS-GEC v2 tạo mới mỗi lần tổng hợp theo thuật toán công khai của thư viện edge-tts. Trình phát dùng `discord-voip` (thư viện voice của discord-player v7). Cài đặt và thống kê lưu trong MongoDB (TtsGuild/TtsUser/TtsUsage); chưa có Mongo thì dùng mặc định trong bộ nhớ.
- Giới hạn 100 lệnh của Discord: bot đã có 92 lệnh nên TTS gộp các lệnh cài đặt/thống kê vào một lệnh hub `/tts-settings` (subcommand), tổng cộng thêm 7 lệnh slash + 1 menu “Đọc to” = 100 lệnh đúng giới hạn. Bài kiểm tra panel được cập nhật để bỏ qua kiểm tra độ dài mô tả với lệnh menu (lệnh menu của Discord không có mô tả).
- Kiểm chứng bằng `npm test` và tổng hợp thử giọng Hoài My/Nam Minh thành MP3 thật (ffprobe đọc đúng 24kHz/48kbps). Cần kiểm tra tay sau khi deploy: `/join` rồi gửi tin để nghe đọc, đổi giọng từng server, từ điển, đọc khi nhạc đang phát, và menu “Đọc to”.

## 1.0.74 — 2026-12-27 · Tách ARK khỏi RAPTOR

- Chuyển bảng A1, lệnh, Dashboard, phân quyền và ghép nối ARK ASA Manager sang [mã nguồn bot riêng](https://github.com/Ntgaming38/Bot-RAPTOR/tree/ark-standalone). RAPTOR không còn chạy đồng hồ ARK, nhận dữ liệu hay gửi lệnh đến game.
- Khi Discord sẵn sàng, dọn riêng lệnh `/ark` của RAPTOR và bảng đã xác minh. Lưu danh sách quyền cùng lịch sử cũ trong tệp riêng của VPS, bỏ khóa ghép nối. Nếu gặp lỗi, giữ tệp cũ để thử lại khi khởi động.
- Giữ bản sửa kiểm thử Điểm Danh ở 1.0.73. Chạy `npm test`, kiểm tra `discordReady` và `migration1073` tại `/health`. Đường dẫn `/dashboard/ark` không còn phục vụ trang quản lý.

## 1.0.73 — 2026-12-27 · Quản lý máy chủ ARK

- Thêm mục **Quản lý máy chủ ARK** ngay trên trang Chọn server. Bảng Discord A1 cập nhật mỗi 30 giây, có The Island, Ragnarok, người chơi, CPU, RAM và ổ đĩa. Dùng `/ark panel` trong kênh được chọn.
- Khóa các lệnh Discord và nút điều khiển theo đúng một chủ sở hữu và một server. Nếu thiếu ID, chủ RAPTOR chọn server Discord do chính mình sở hữu ngay trên điện thoại. Dashboard kiểm tra thành viên trực tiếp. Administrator của server đó và thành viên được cấp ID chỉ xem. Chỉ chủ được cấp, thu hồi, ghép nối hoặc gửi tác vụ.
- Kết nối ARK ASA Manager 1.1.22 qua Tailscale HTTPS bằng mã một lần. Lưu, sao lưu, chạy, dừng, khởi động lại, chuyển map và bật/tắt mod theo map trên web. Xác nhận thao tác nhạy cảm, chặn yêu cầu trùng và ẩn số liệu quá hạn. Xem [hướng dẫn](https://github.com/Ntgaming38/Bot-RAPTOR/blob/d2a0e2e0da8093b9668bff76fc6065b6742e2256/docs/ARK.md).
- Sửa bài kiểm thử Điểm Danh vốn đòi liên kết Mở bàn lớn khi trình cập nhật chạy không có cấu hình Discord. Dùng cấu hình giả trong bài kiểm thử đó, giữ nguyên hành vi Tài Xỉu khi chạy thật.
- Kiểm chứng bằng `npm test`, thử quyền với hai server, truy cập trực tiếp API, thu hồi ID, ghép nối, kết quả tác vụ và không phát lại lệnh.

## 1.0.72 — 2026-12-25 · Ảnh đại diện bot riêng từng server

- Trước đây ảnh đại diện của bot là chung cho mọi server: đổi trong mục "Hồ sơ bot" thì đổi ở khắp nơi, và chỉ chủ bot mới đổi được. Từ 2025-09-10 Discord cho bot đặt ảnh riêng từng server qua `PATCH /guilds/{id}/members/@me` — ảnh riêng chỉ thay trong server đó.
- Trang của từng server (mục "Tên bot trong server này") nay có thêm mục "Ảnh đại diện của bot trong server này": xem ảnh hiện tại (chưa đặt thì xem ảnh chung), đặt bằng link https hoặc tải file từ máy lên (PNG/JPG/GIF/WebP, tối đa 8MB), gỡ ảnh riêng để về lại ảnh chung. Quyền giống biệt danh: chủ bot hoặc người được chủ bot cấp quyền theo từng tài khoản Discord.
- Ảnh gửi lên Discord dưới dạng data URI (tự nhận diện MIME từ chữ ký đầu file, không tin content-type người gửi). Chỉ biệt danh mới cần quyền "Change Nickname" của role bot; ảnh riêng từng server không cần thêm quyền nào.
- Kiểm tra bằng `npm test` (test mới cho data URI theo từng loại ảnh và test hiển thị mục ảnh riêng trên trang server). Kiểm tra tay trên Dashboard: vào một server, đặt ảnh riêng rồi mở Discord xem bot đổi mặt chỉ trong server đó; các server khác vẫn giữ ảnh chung; bấm gỡ thì về lại ảnh chung.

## 1.0.71 — 2026-12-24 · Tách AI sang VPS riêng

- Máy chạy Discord không còn tải, cài hoặc chạy mô hình AI. Gỡ các nút cài, đổi, thử và khởi động lại mô hình cùng các kết nối cũ. BOT Liêng vẫn tự tính nước đi.
- AI Chat mặc định tắt trên mọi server. Chủ bot cấu hình VPS AI qua HTTPS trong môi trường của dịch vụ rồi quản trị viên bật bằng `/ai on`. Nếu máy AI mất kết nối, bot không chuyển tin nhắn sang dịch vụ khác.
- Trên máy Bot_RAPTOR, sau khi trình cập nhật xác nhận Discord, bot dọn bộ nhớ đệm do RAPTOR cài. Chỉ xóa mô hình và gói chạy khớp SHA-256. Giữ tệp lạ, dữ liệu người chơi và cấu hình server.
- Kiểm tra bằng `npm test` và `/health`. Khi chưa kết nối, `ai.status` là `off` và `ai.local` là `false`. Kiểm tra `ai.cleanup.phase` để xác nhận dọn xong.

## 1.0.70 — 2026-12-23 · Liêng tự chia ván và tăng thời gian mỗi lượt

- Bản trước phải bấm chơi tiếp sau mỗi ván có BOT và bàn toàn người thật mất ghế sau khi so bài. Giờ bấm **Bắt đầu** một lần, xem kết quả 6 giây rồi bàn tự chia. Chơi một mình với BOT có thể bấm **Chơi tiếp** để bỏ qua thời gian chờ. Nếu chỉ còn một người thiếu đối thủ, RAPTOR thêm một BOT.
- Mỗi người có 30 giây mỗi lượt. **Bỏ bài** và đóng trang vẫn giữ ghế. Dùng **Rời sau ván** hoặc **Rời bàn** để ngừng cược. Bàn kiểm tra quyền xem kênh và số dư trước khi tự chia, dừng khi hết người chơi. Bàn cũ chờ bấm chơi lại một lần. Nếu quá hạn chia lại trên 60 giây hoặc lệnh bị tạm tắt, bàn tạm dừng thu cược.
- Chủ bàn tự chọn mức cược nguyên từ 1 đến số dư trên Discord và web. Quản trị viên đặt mức gợi ý. Khi đổi cược với khách đang ngồi, hủy đếm ngược và chờ từng người đồng ý mức mới.
- Kiểm tra bằng `npm test` với các tình huống tự chia nhiều ván, đếm ngược, đổi chủ bàn, rời bàn, số dư thay đổi, thao tác trùng và khôi phục khi gián đoạn.

## 1.0.69 — 2026-12-23 · Bàn Liêng L4 và AI chiến thuật trong Discord

- Bản trước chỉ có bàn lớn và AI chiến thuật trong demo. RAPTOR nay tự làm mới ảnh bàn trong kênh và thêm nút **Mở bàn lớn** ở bảng Liêng, `/lieng` và Dashboard. Sau khi đăng nhập Discord, người chơi trở lại đúng bàn.
- Đồng bộ ghế, lượt và ví giữa web với Discord. Kiểm tra thành viên, quyền kênh, trạng thái lệnh, phiên bản bàn và số dư. Chỉ trả bài riêng cho đúng người. Không lộ bài đã bỏ trong lịch sử.
- AI mặc định chia thử 360 lần mỗi lượt từ thông tin mà ghế đó được biết. Chủ bàn chọn số BOT và kiểu đối thủ trước ván. Giữ ghế qua các ván đến khi người cuối rời bàn. Ván đang chạy từ bản cũ tiếp tục dùng thuật toán cũ.
- Chạy `npm test` để kiểm tra đăng nhập, nút Discord sau khởi động lại, đồng bộ, thao tác trùng, riêng tư và chơi tiếp. Kiểm tra giao diện ở chiều rộng 320 px, 390 px và trên máy tính.

## 1.0.68 — 2026-12-23 · Giảm dung lượng khi vào Dashboard trên điện thoại

- Lần đầu mở trang có thể chậm vì biểu tượng, ảnh nền và năm ảnh xem trước dùng tệp gốc, kể cả trên màn hình nhỏ.
- Phục vụ biểu tượng 96 px, nền di động 600 px và ảnh xem trước 160 px tải khi cần. Dùng phông hệ thống trên trang giới thiệu di động. Bộ nhớ đệm chỉ giữ các kích thước cố định của ảnh tĩnh, với ảnh gốc dự phòng. Giữ ảnh đầy đủ cho máy tính và thẻ nhạc.
- Kiểm tra bằng `npm test` cho kích thước, dung lượng, định dạng, lượt tải đồng thời và đổi hình nền ở cả hai cỡ màn hình.

## 1.0.67 — 2026-12-23 · Mở nhanh trang Chọn server

- Trang đã hiện khung nhưng phải đợi API hồ sơ và quyền chủ bot mới có danh sách. Khi Discord mất kết nối, mỗi server còn phải chờ một lượt tra cứu.
- Trả các server được quản lý ngay trong HTML từ phiên đăng nhập và bộ nhớ của bot. Lọc và tìm kiếm dùng được ngay. Làm mới trong nền có giới hạn 8 giây và giữ danh sách khi gặp lỗi. Lúc bot đang kết nối, trang giữ trạng thái chờ và cho thử lại. Mở từng server vẫn kiểm tra quyền.
- Dùng phông hệ thống cho trang chọn, tải ảnh server khi cần và lưu ảnh nền tĩnh trong trình duyệt 24 giờ. Trang cá nhân vẫn tắt bộ nhớ đệm.
- Kiểm tra bằng `npm test` với API chậm, lỗi, kết nối lại, tên server chứa HTML và bộ lọc trước khi tải xong. Xác minh danh sách không gọi Discord từng server khi bot chưa sẵn sàng.

## 1.0.66 — 2026-12-23 · Liêng giữ BOT qua nhiều ván

- Bản cũ yêu cầu quản trị viên nạp quỹ để thêm BOT và dọn toàn bộ ghế khi kết thúc ván. BOT giờ dùng tiền cược ảo không giới hạn. Đã bỏ nút nạp và API chuyển tiền từ ví quản trị viên.
- Ván đang dùng quỹ cũ được quyết toán một lần theo cơ chế cũ. Giữ lại số dư quỹ đã lưu, không tự chuyển sang ví nào. Ván mới chỉ ghi số tiền BOT thực sự cược, ví người chơi nhận phần thắng theo quỹ chính và quỹ phụ.
- Bàn có BOT giữ ghế, mức cược và chế độ đấu tập đến khi người cuối cùng rời bàn. Chơi tiếp cần từng người xác nhận. Rời sau ván vẫn tính kết quả ván đang chơi. Không tự thu cược trong lúc chờ.
- Kiểm chứng bằng `npm test` với tất tay 50 triệu, 5 BOT, xác nhận đồng thời, chuyển chủ bàn, rời bàn giữa ván, đấu tập, phục hồi sau khởi động lại, quỹ cũ và Dashboard.

## 1.0.65 — 2026-12-17 · Liêng RAPTOR VIP (L4)

- Thêm /lieng và nút Liêng trong Giải trí của /help. Bàn có 2–6 ghế, hướng dẫn chơi một mình với BOT, bài riêng ngay trong kênh và lịch sử kết quả. Không gửi DM.
- Dashboard → Liêng có kênh riêng, bám cuối kênh, ghim hoặc giữ vị trí. Mặc định tắt. Chặn dùng chung kênh với Tài Xỉu, chỉ thay bảng khi gửi thành công.
- Cược, theo, tố và tất tay dùng ví chung hoặc điểm tập. Chia quỹ phụ, hoàn phần dư, không thu phí. Quỹ BOT do chủ server hoặc Administrator chuyển từ ví của mình. Ván và tiền lưu cùng nhau để tránh trừ lặp sau khi khởi động lại.
- Kiểm tra bằng npm test, gồm bài đồng điểm, tất tay nhiều mức, cách ly bài riêng, quyền và kênh, đổi bảng và phục hồi sau khởi động lại.

## 1.0.64 — 2026-12-17 · Ba bảng C3 trong /help

- Bỏ tùy chọn `group` của `/help`. Gõ lệnh để mở thẳng ba bảng, sau đó chọn nhóm ngay trong bảng cần xem.
- Trước đây phần tra cứu lặp lại các lệnh giải trí và ví. Mỗi lệnh nay thuộc đúng một trong ba bảng Hướng dẫn lệnh, Giải trí và Ví của tôi. Giữ ảnh terminal xanh, dùng ảnh hoa anh đào cho giải trí và ảnh Coin vàng cho ví.
- Đọc số dư cùng nguồn với `/coin` theo người dùng và server. Chỉ lưu nền chung, có thể làm mới số dư và điểm danh trên bảng riêng. Giữ tương thích với menu cũ.
- Bảng riêng mới nhất cập nhật theo giao dịch và nhãn tiền tệ trong tối đa 10 phút. Nút chuyển, biểu mẫu và mô tả trong bảng dùng đơn vị của server.
- Kiểm tra bằng `npm test`. Duyệt toàn bộ lệnh và lệnh con, quyền truy cập, số dư khác nhau, trường hợp ví bằng 0, thiếu ảnh và nút cũ.

## 1.0.63 — 2026-12-17 · Hai khung riêng cho /help B3

- Trước đây các nút nằm chung dưới ảnh và chọn lệnh khi tra cứu có thể chạy ngay thao tác. Khung xanh chỉ hướng dẫn cách dùng, có menu nhóm, lệnh và thao tác. Khung tím luôn hiện các nút nhanh khả dụng và số dư của người gọi.
- Điểm danh giữ nguyên mục đang xem, không lặp giao dịch khi phải gửi lại bảng bằng chữ. Bảng nhạc tiếp tục dùng `/nowplaying`.
- Kiểm tra bằng `npm test`. Rà từng nhóm, quyền xem, hướng dẫn lệnh con, trường hợp thiếu ảnh, nút cũ và cập nhật ví.

## 1.0.62 — 2026-12-17 · Chuyển Coin giữa người chơi

- Trước đây chỉ có thao tác phát Coin của quản trị viên. Thêm `/chuyencoin` và nút **Chuyển Coin** cạnh **Lịch sử** trên bàn Discord và web, cùng lối tắt ở ví và bảng giải trí.
- Xác nhận riêng trong 2 phút. Kiểm tra lại thành viên, quyền dùng lệnh, số dư và phần thưởng cược đang chờ. Ghi cả hai ví một lần và lưu ba biên nhận gần nhất mỗi bên. Giữ nguyên quyền của `/tangcoin` và giveaway.
- Kiểm chứng bằng `npm test`. Thử gửi trọn số dư, gửi trong khi đang cược, hủy, bấm lặp, đổi server, tắt lệnh hoặc rời server trước khi xác nhận. Kiểm tra giao diện di động và máy tính.

## 1.0.61 — 2026-12-17 · Trang chủ RAPTOR B2.1

- Hai lệnh mở bảng trùng chức năng. Gộp vào `/help`, bỏ đăng ký `/panel` và giữ tùy chọn mở thẳng từng nhóm. Đường dẫn từ AI và phòng nhạc mở đúng bảng riêng.
- Ảnh hai cột có biểu tượng cửa sổ lệnh và tai nghe, tên người gọi, ví, tiến độ nhiệm vụ và thưởng điểm danh. Thiếu quyền đính kèm thì hiện bảng chữ. Chỉ lưu nền chung trong bộ nhớ.
- Tra cứu theo nhóm và mở giải trí ngay trên bảng. Nút điểm danh dùng cùng giao dịch với `/diemdanh`, cập nhật ví và thời gian chờ. Khi thao tác, bot kiểm tra lại quyền và cấu hình server.
- Kiểm chứng bằng `npm test`. Thử `/help` bằng hai tài khoản, chuyển trang, quay về, điểm danh hai lần và so sánh với `/coin`.
