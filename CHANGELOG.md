# Ghi chú bản vá — Bot-RAPTOR

Quy tắc (sư phụ chốt 2026-12-02): mỗi bản vá tăng số cuối của phiên bản
(1.0.1 → 1.0.2 …) trong `package.json` và ghi một mục vào file này:
ngày, tình huống gây lỗi, cách sửa, cách kiểm chứng.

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

## 1.0.60 — 2026-12-17 · Vận hành RAPTOR và hội thoại Qwen

- Sửa tình trạng 4B ngừng thử khi thiếu RAM lúc khởi động. Tự thử lại với khoảng chờ tăng dần và giữ nguyên chế độ chỉ dùng 4B.
- Chủ bot xem CPU, RAM khả dụng, đĩa trống, hàng đợi, thời gian trả lời, phiên bản và lịch sử cập nhật trên Dashboard. Cảnh báo khi bản mới bị chặn, tài nguyên thấp hoặc bộ hẹn giờ ngừng chạy. Có thể khởi động lại AI riêng khi rảnh.
- AI cục bộ báo vị trí chờ. Chia câu trả lời dài, kiểm tra lại quyền gửi từng phần, giữ tối đa 4 cặp hỏi đáp gần nhất cho 4B và tăng giới hạn câu trả lời chi tiết lên 768 token.
- Kiểm chứng bằng bộ kiểm thử tự động, mô phỏng cập nhật VPS, kiểm tra Dashboard trên màn hình hẹp và thử khởi động lại Qwen3 4B Instruct.

## 1.0.59 — 2026-12-17 · Cách ly kiểm thử Qwen khi cập nhật VPS

- Khi VPS đã lưu lựa chọn 4B, hai bài kiểm thử cài mới có thể đọc nhầm `selection.json` của bot đang chạy và làm bản cập nhật bị chặn. Dùng thư mục tạm riêng cho từng bài kiểm tra khởi động, bỏ ảnh hưởng của cấu hình ghim mô hình từ môi trường.
- Kiểm chứng bằng cách mô phỏng kho mô hình sẵn có, kiểm tra tệp cũ không bị sửa, chạy `npm test` và thử nâng từ 1.0.56 khi bản 1.0.58 đã bị đánh dấu lỗi.

## 1.0.58 — 2026-12-17 · Tách kiểm thử theo cấu hình máy

- Khi chạy kiểm thử trực tiếp trong thư mục đã cài bộ cập nhật trên máy bot-raptor, trường hợp nâng cấp thông thường nhận nhầm chính sách chỉ dùng 4B. Mô phỏng rõ từng loại máy cho hai bài kiểm tra và giữ nguyên các điều kiện kiểm tra an toàn.
- Kiểm tra thêm trường hợp đang chạy 4B từ trước, dọn hai tệp cũ và khởi động lại khi câu thử không đạt. Kiểm chứng bằng `npm test` trong thư mục có dấu hiệu của trình cập nhật và trong bản cài thử.

## 1.0.57 — 2026-12-17 · Chỉ giữ Qwen3 4B Instruct trên bot-raptor

- Hai tệp 0.6B và 1.7B vẫn chiếm khoảng 1,88 GB sau khi thử. Trên VPS bot-raptor đã cài Qwen và bật tự cập nhật, khởi động thẳng 4B Instruct, kiểm tra câu trả lời và lưu lựa chọn trước khi xóa riêng hai tệp đã xác minh. Không đụng tới Ollama, dữ liệu bot hay tệp lạ.
- Ngừng tự tải lại mô hình cũ và khóa thao tác đổi bản trong chế độ này. Hiển thị kết quả dọn tệp trên Dashboard và trong `ai.storage`.
- Kiểm chứng bằng `npm test`, thử tình huống 4B lỗi, lưu thất bại, tệp lạ, khởi động lại và cập nhật từ 1.0.56.

## 1.0.56 — 2026-12-17 · Kiểm tra bộ nhớ khi nâng Qwen

- Cả hai mô hình cùng báo thiếu bộ nhớ khi khởi động. Phân biệt tổng RAM Ubuntu nhận được, RAM khả dụng và lỗi đọc bộ nhớ. Hiện lý do trên Dashboard. Khi chỉ thiếu RAM khả dụng, thử lại một lần sau 150 giây nếu bot rảnh, không hạ ngưỡng an toàn.
- Câu toán có cụm “bao nhiêu tiền” từng mở ví. Chỉ dùng cụm này cho câu hỏi trực tiếp về số dư, giữ thao tác xem ví riêng tư.
- Kiểm chứng bằng `npm test`, mô phỏng RAM thấp, thử lại sau khi máy rảnh, chạy câu toán và câu hỏi tiếp theo trên hai mô hình.

## 1.0.55 — 2026-12-17 · Nâng cấp Qwen đã bật trên VPS

- Trên VPS đã cập nhật, Qwen vẫn dừng ở 0.6B và chưa chạy hai bài thử. Đọc cả trạng thái của trình cập nhật, bỏ phụ thuộc vào mã phiên systemd. Tách tên Ollama cũ khỏi lựa chọn llama.cpp. Tiếp tục tôn trọng `AI_LOCAL_PRESET` và các tùy chọn tắt AI.
- Dùng kiểm tra RAM khả dụng theo từng bản và dung lượng đĩa trước khi tải. Giữ mô hình đang phục vụ khi không đủ tài nguyên.
- Kiểm chứng bằng `npm test`, mô phỏng cấu hình Ollama cũ, kiểm tra chuyển mô hình và đọc `ai.checks` sau khi cập nhật.

## 1.0.54 — 2026-12-17 · Qwen3 1.7B và 4B Instruct trên VPS

- Bản 0.6B trả lời nhanh nhưng dễ sai kiến thức. Thêm bản 1.7B và 4B Instruct, dùng tối đa hai luồng CPU mỗi tiến trình. Bản 4B Thinking mặc định không cho ra câu trả lời trong giới hạn kiểm tra khởi động, nên dùng đúng tệp Instruct 2507.
- VPS có ít nhất 6,5 GiB RAM chạy trình tự cập nhật systemd của RAPTOR và đã bật Qwen tích hợp sẽ thử lần lượt hai bản khi chưa ghim mô hình. Tải thêm tối đa 3,86 GB. Có thể đặt `AI_LOCAL_PRESET=qwen3:0.6b` trước khi cập nhật để giữ bản cũ.
- Chỉ thay mô hình sau khi kiểm tra SHA-256 và sinh đúng đáp án mẫu. Chuyển từ 0.6B sang 1.7B nếu đạt. Bản 4B Instruct được thử rồi dừng, có thể chọn lại trên Dashboard bằng tài khoản chủ bot. Giữ câu trả lời đang xử lý và lựa chọn sau khi khởi động lại. Nội dung trò chuyện vẫn ở trên VPS, phí 0 Coin.
- Kiểm chứng bằng `npm test`, thử câu hỏi tiếng Việt, mô phỏng nâng cấp, chuyển mô hình và kiểm tra tình huống mô hình mới không vượt qua kiểm tra.

## 1.0.53 — 2026-12-16 · AI trả lời cụ thể hơn

- Bỏ yêu cầu chỉ viết 1–2 câu và trần 100 token của Qwen3 0.6B. Câu hỏi thông thường dùng tối đa 320 token, giải thích nhiều ý dùng tối đa 480 token, yêu cầu ngắn gọn dùng tối đa 128 token. Tăng thời gian chờ theo độ dài, giữ một luồng xử lý và 0 Coin.
- Đọc đủ câu hỏi tới 2.000 ký tự và giữ thêm ngữ cảnh cho câu hỏi tiếp theo. Ưu tiên nội quy công khai khi cần giải thích luật. Báo khi mô hình dừng vì giới hạn độ dài.
- Phân biệt câu hỏi thông thường với lệnh xem bảng xếp hạng và nhiệm vụ. Trả lời số liệu thành viên, online và phòng thoại công khai trong cùng một tin. Giải thích điểm danh theo cấu hình từng server, không làm lộ số dư.
- Kiểm tra bằng `npm test`, đối chiếu câu trả lời thật với Qwen và mô phỏng quy trình nâng cấp VPS.

## 1.0.52 — 2026-12-16 · Qwen3 0.6B trên VPS

- Khi thiếu Ollama, bot cũ chỉ trả lời theo mẫu. Chủ bot có thể cài Qwen3 0.6B từ Dashboard hoặc Console. Chạy riêng trên VPS với một luồng tính toán, kiểm tra toàn vẹn tệp và xác nhận bằng câu trả lời thử. Giữ nguyên kênh, quyền bật AI từng server và mức phí 0 Coin.
- Thêm trạng thái trên Dashboard, `/ai status` và `/health`. Xếp lần lượt các yêu cầu cục bộ, giới hạn lịch sử gửi cho mô hình nhỏ và tránh lưu thông báo lỗi vào hội thoại.
- Kiểm chứng bằng `npm test`, cài từ thư mục trống, thử sinh văn bản tiếng Việt qua luồng xử lý Discord mô phỏng và thử giao diện trên điện thoại, máy tính.

## 1.0.51 — 2026-12-16 · Quà tặng Coin không giới hạn ngân sách

- Bỏ ngân sách 10.000 Coin mỗi ngày cho quà trực tiếp và giveaway. Chủ server và người có quyền Administrator được tự tặng bằng `/tangcoin` hoặc **Tặng cho mình** trên Dashboard. Người tổ chức vẫn không được tham gia quay thưởng.
- Kiểm tra quyền ở cả lệnh Discord và API. Quyền Quản lý máy chủ hoặc vai trò xếp cao không đủ để phát Coin. Ẩn lịch sử phát quà với người thiếu quyền.
- Giữ các biên nhận trong ngày từ bản cũ để chặn yêu cầu lặp. Kiểm tra độ chính xác số dư kể cả khi có cược chờ trả thưởng. Giữ nguyên số dư và cách tính thắng thua.
- Kiểm chứng bằng `npm test` với ví thử, quyền Discord mô phỏng, API Dashboard, tặng và tất tay 50 triệu Coin, trả giải nhiều người và gửi lại cùng mã giao dịch.

## 1.0.50 — 2026-12-16 · Tự cập nhật RAPTOR từ GitHub trên VPS

- Trước đây mỗi lần phát hành cần kéo mã và khởi động lại bằng tay. Sau khi chủ VPS cài bộ hẹn giờ, máy kiểm tra nhánh `main` sau mỗi 2 phút. Chỉ thay bản đang chạy khi có mã mới và kiểm thử đạt.
- Chạy kiểm thử trong thư mục riêng, giữ cấu hình và dữ liệu người chơi trên VPS. Nếu thư viện thay đổi, chuẩn bị chúng trước khi dừng bot.
- Chờ Discord xác nhận đúng phiên khởi động. Nếu thất bại, khôi phục mã và thư viện trước đó, tạm bỏ qua bản lỗi. Khi mất điện giữa chừng, lần kiểm tra tiếp theo ưu tiên khôi phục.
- Đóng kết nối HTTP của các bài thử Tài Xỉu trước khi chuyển sang bộ đếm thời gian mô phỏng, tránh báo lỗi muộn trên VPS một lõi.
- Kiểm chứng bằng `npm test`, kho Git thử nghiệm, mô phỏng lỗi kết nối và kiểm tra cấu hình bằng `systemd-analyze verify`. Xem hướng dẫn cài, dừng và đọc nhật ký trong README.

## 1.0.49 — 2026-12-16 · Trợ lý tiếng Việt trên VPS, 0 Coin

- AI Chat dùng chức năng có sẵn và Ollama trên VPS. Chặn API ngoài, Muse và Gemini dự phòng theo mặc định, kể cả khi đã lưu khóa cũ. Xem trạng thái bằng `/ai status`.
- Tách ngữ cảnh theo người, server và kênh. Thêm ba phong cách, ghi nhớ cách xưng hô và sở thích trong phiên, cho phép tự xóa bằng “quên mình đi”. Không gửi trả lời đang chờ khi đổi kênh hoặc tắt AI.
- Cho điều khiển nhạc bằng tin nhắn tiếng Việt. Tôn trọng quyền DJ, kênh thoại, bảo trì và lệnh đã tắt. Ví, điểm danh và tra cứu thứ hạng dùng nút dành cho người hỏi. Không tự dùng Coin hoặc thực thi văn bản do AI trả về.
- Thêm cài đặt ghi nhớ, điều khiển và trạng thái mô hình trên Dashboard. Kiểm thử bằng `npm test`, mô phỏng Discord, Ollama và kiểm tra giao diện ở 320, 390, 1.366 px.

## 1.0.48 — 2026-12-16 · Danh sách server, thông báo cấp độ và ví Coin

- Chủ bot xem tổng số, tên và ID các server RAPTOR đang tham gia trên Dashboard, kể cả khi chưa tham gia server đó. Tách quyền xem khỏi quyền quản lý, kiểm tra tại API và không lưu danh sách vào phiên đăng nhập.
- Cấp độ mặc định tắt. Chỉ người quản lý server bật trên Dashboard. Cả chat và thoại chỉ báo lên cấp trong kênh đã chọn, bỏ qua khi thiếu kênh hoặc mất quyền. Dừng bảng xếp hạng tự động khi tắt cấp độ, trả kết quả tra cứu cá nhân riêng tư.
- Bản 1.0.47 hiển thị số dư trước khi cộng 30 Coin của nhiệm vụ điểm danh. Đã sửa số dư trả về và tách dữ liệu kiểm thử khỏi tiến độ thật. Giữ ví và điểm danh hoạt động khi tắt bàn Tài Xỉu.
- Kiểm tra và trừ Coin trong một lần ghi khi mua hàng hoặc mở gacha. Hoàn Coin khi cửa hàng không gán được vai trò. Ghi biên nhận thưởng nhiệm vụ trong ví để tránh cộng lại. Ẩn số dư cá nhân khỏi kênh chung và chỉ cung cấp thứ hạng cho AI.
- Script chuyển credits ghi biên nhận cùng lần cộng Coin rồi mới xóa số nguồn tương ứng. Tùy chọn `--data-dir` chỉ dùng JSON. Không tự chuyển sang JSON khi MongoDB lỗi. Nếu script 1.0.47 đã bị ngắt, đối chiếu bản sao lưu trước khi tiếp tục.
- Đồng bộ nhãn tiền tệ đã chọn với ảnh xem trước trên Dashboard và xác nhận đồng hồ vẫn hiển thị đúng nhãn sau khi nhận cược.
- Kiểm chứng bằng `npm test` với 189/189 bài đạt trên dữ liệu tách biệt, gồm kiểm tra quyền, giao diện, hai lần mua đồng thời, ngắt giữa chừng và thử lại trên JSON và MongoDB mô phỏng.

## 1.0.47 — 2026-12-16 · Gộp credits thành Coin, bỏ lệnh `/credits` và daily

- Chỉ còn một tiền tệ duy nhất là **Coin**. Hệ credits cũ (SocialProfile `credits`, `/credits daily` 100/ngày, nhiệm vụ chat +50 / voice +50 / daily +30) đã bỏ. Mọi cộng/trừ tiền đều qua ví Coin trong bản ghi casino của server (`casino_tables` / `data/casino/<gid>.json`, số dư khởi điểm 5.000) qua module mới `src/utils/currency.js` (`getBalance`, `addCoins` kẹp sàn 0, `getTopCoins`, `format`, `getCurrency`).
- **Bỏ lệnh `/credits` hoàn toàn** (xóa `src/commands/fun/credits.js`; deploy sẽ gỡ lệnh khỏi Discord, còn 91 lệnh). Bỏ `daily` trong `social.js` (`claimDaily`, `DAILY_CREDITS`, `addCredits`, `getTopCredits`, trường `credits`/`lastDailyAt`). Nhiệm vụ `daily` đổi thành **`checkin`** ("Điểm danh chăm chỉ", làm `/diemdanh` hôm nay, +30 Coin); `quests.onDaily` đổi thành `quests.onCheckIn`. Trường `credits`/`lastDailyAt` vẫn giữ trong schema Mongoose `SocialProfile` để script migration còn đọc được.
- **Điểm danh mặc định cố định mỗi lần** (`checkInMode: 'fixed'` thay `tiered`); cách giảm dần + thưởng chuỗi vẫn chọn được trên Dashboard. Cấu hình server đã lưu giữ nguyên chế độ cũ (chỉ bổ sung khi thiếu).
- **Tặng Coin không giới hạn mỗi người** (bỏ `prizes.maxPrize` 2.000): `/tangcoin`, `/giveaway coin` và Dashboard bỏ `max="2000"`; chỉ còn ngân sách chung 10.000/ngày. Tùy chọn `so_xu` đổi thành `so_coin`.
- **Tiền tệ đổi nhãn được**: `CURRENCIES = ['Coin','Xu','¥','VND']`, mặc định Coin, lưu theo server ở `s.config.currency`, chỉnh trên Dashboard mục Tài Xỉu (ô chọn Tiền tệ). Chỉ đổi nhãn hiển thị, số dư không đổi. Bản ghi cũ thiếu `currency` được backfill Coin; bản ghi thiếu hẳn `config` được tạo lại từ mặc định; mọi chỗ đọc `s.config.currency` chịu được `config` thiếu (mặc định Coin).
- **Migration credits → Coin 1:1**: script mới `scripts/migrate-credits-to-coin.js` (chạy tay trên VPS sau deploy, dừng bot trước). Đọc credits từ Mongo hoặc `data/social.json`, cộng vào ví Coin cùng người/cùng server, rồi đặt credits về 0. `--dry-run` chỉ in đối chiếu không ghi; `--data-dir` chạy trên bản sao; chạy lại an toàn (credits đã 0 thì không còn gì để chuyển). Người chưa mở ví nhận thêm 5.000 khởi điểm rồi mới cộng credits.
- Sửa lỗi phát hiện khi rà soát: `clock.state` (đồng hồ đếm giây) không có `config` nên `board.caption` đọc `s.config.currency` bị lỗi và bỏ nhịp sửa bảng — đã đưa `config` vào `clock.state` (cả lúc tạo và lúc `track()` cập nhật) và đọc `s.config?.currency` ở mọi nơi.
- Kiểm thử: `npm test` 176/176 xanh (172 cũ + 4 mới: cấu hình tiền tệ + `coins()` từng nhãn, ví Coin cộng/trừ/sàn 0/BXH, nhiệm vụ checkin thưởng Coin, migration dry-run/chạy thật/chạy lại).
- Chưa chạy migration trên VPS (chạy sau deploy). Số lệnh deploy sẽ là 91 (bỏ `/credits`).

## 1.0.46 — 2026-12-16 · Tài Xỉu Đỏ son & Ngà, lệnh `/taixiu` và tùy chỉnh điểm danh

- Thay `/casino` bằng `/taixiu` trong danh sách lệnh, bảng điều khiển và hướng dẫn. Giữ cài đặt tắt lệnh cũ cho cả nút Discord và bàn web.
- Đổi bảng Discord và bàn web sang mẫu A1.1, nền sơn mài đỏ son, thẻ ngà và bát sứ hoa mai. Trong lúc nhận cược, Discord cập nhật số giây, tổng xu và số người bằng chữ. Khi khóa, ảnh hiển thị số liệu đã chốt của hai cửa.
- Bỏ mô tả tệp đính kèm để ảnh Discord không hiện nhãn Chữ thay thế. Vẫn hiển thị trạng thái và tổng xu bằng chữ. Kiểm tra lại số dư, lịch sử và việc không tự gửi tin riêng khi thắng, thua hoặc hoàn xu.
- Giảm thời gian điểm danh mặc định từ 30 xuống 15 phút. Giữ mức xu cũ và lần nhận gần nhất. Cho nhập số xu vượt 150 và thời gian chờ theo phút trên Dashboard. Có thể lưu ngay giữa phiên, chọn mức cố định hoặc giữ cách giảm dần và thưởng chuỗi.
- Kiểm tra lưu và tải lại cài đặt, quyền quản lý, điểm danh sát mốc chờ qua nút và lệnh, khởi động lại và nhận xu đồng thời.
- Kiểm chứng bằng `npm test`, kiểm tra 25 khung hình của hoạt ảnh và chạy thử ba trạng thái trên trình duyệt ở năm chiều rộng từ 320 đến 1.440 px.

## 1.0.45 — 2026-12-16 · Sửa kiểm thử đổi bảng Tài Xỉu

- 1.0.44 bỏ tin riêng kết quả nhưng 4 kiểm thử đổi bảng (1.0.41) vẫn chờ DM `notices.length === 1`, làm `npm test` rớt 4/169 (đổi bảng sticky/pin, ghim lỗi, thay bảng muộn). Bản đổi bảng vẫn chạy đúng — chỉ khẳng định kiểm thử là cũ.
- Sửa 4 kiểm thử đó về `notices.length === 0`, bỏ khẳng định nội dung DM "Trúng +100 xu". Không đổi code chạy.
- Kiểm tra bằng `npm test`: 169/169 xanh.

## 1.0.44 — 2026-12-16 · Bỏ thông báo riêng kết quả Tài Xỉu

- Không gửi DM hoặc phản hồi riêng tự động khi thắng, thua hoặc hoàn xu; bỏ hẹn gửi và xóa tin kết quả. Bảng chung vẫn công bố kết quả; số dư và lịch sử vẫn cập nhật như trước.
- Sửa lời hướng dẫn khi xác nhận lựa chọn. Điểm Danh và thông báo lỗi vẫn chỉ hiện cho người thao tác.
- Cập nhật kiểm thử thắng/thua/hoàn xu, khôi phục phiên và ghi dữ liệu thất bại, xác nhận không gửi tin riêng và không trả xu hai lần.

## 1.0.43 — 2026-12-16 · Điểm danh ngay trên bảng Tài Xỉu

- Bảng chung, bảng riêng và bản xem trước chỉ hiển thị số giây còn lại khi chọn cửa. Bot vẫn khóa theo mốc đã lưu, giữ nguyên nhịp lắc và trả kết quả.
- Nút Điểm Danh màu xanh lá thay Chữ lớn trên bảng chung. Nút dùng chung ví và thời gian chờ 30 phút với /diemdanh, chỉ người bấm thấy kết quả nhận xu. Chữ lớn vẫn có trong Ví của tôi.
- Kiểm tra bằng node --check, npm test, mô phỏng đếm đủ 59 giây và thử điểm danh bằng nút lẫn lệnh ngay trước và đúng mốc 30 phút.

## 1.0.42 — 2026-12-16 · Bảng Tài Xỉu gọn hơn trên điện thoại

- Hai bên ảnh chỉ hiện TÀI và XỈU. Bỏ khoảng điểm khỏi mặt bảng Discord, bản xem trước và nút chọn trên web. Người chơi vẫn xem được cách tính điểm trong Luật.
- Đổi nền sang giấy ngà với nét mực xanh ngọc và đỏ son. Đưa mã phiên lên giữa, dành góc dưới bên trái cho nhãn mô tả ảnh của Discord và đánh dấu kết quả mới nhất bằng vòng vàng. Giữ bát sứ động và chỉ hiện mặt xúc xắc khi mở bát.
- Bàn web dùng cùng hình nền, màu hai cửa và kiểu xúc xắc. Giữ cách hiển thị tổng xu, số người, ví riêng, lịch sử, đồng hồ và thời gian 59/4/6 giây.
- Kiểm tra bằng `node --check`, `npm test`, xem hoạt ảnh và chạy thử bàn web từ 320 đến 1440 px qua các pha mở, lắc và kết quả.

## 1.0.41 — 2026-12-16 · Đồng hồ bảng chính Tài Xỉu

- Bảng chính có thể bỏ giây dù Ví và Chữ lớn vẫn chạy đều. Tin chính dùng lại qua nhiều phiên có thể gặp giới hạn sửa tin trên một giờ của Discord (mã 30046).
- Với Bám cuối kênh và Ghim tin nhắn, bot kiểm tra tuổi tin từ ID Discord sau khi chốt xu. Nếu tin sẽ tròn một giờ trước lúc mở bát kế tiếp, bot đăng kết quả trên bảng mới, ghim theo cài đặt và chỉ dọn bảng cũ sau khi lưu thành công. Chế độ Giữ nguyên vị trí giữ link cũ. Không đổi giờ khóa, cách lắc, tỷ lệ hay trả xu.
- Nút Thống kê hiển thị riêng cho người có quyền Quản lý máy chủ số mốc Discord xác nhận, giây thiếu, độ trễ và mã 429/30046. Không ghi nội dung phản hồi vào log.
- Kiểm tra bằng `node --check`, `npm test` và mô phỏng đồng thời bảng chính, Ví, Chữ lớn với 10 lượt đặt. Có kiểm thử khởi động lại với tin cũ, lỗi ghim, tin cố định và mất giây riêng ở bảng chính.

## 1.0.40 — 2026-12-16 · Funnel: truyền khóa Tailscale bằng cờ --authkey

- Sau khi thêm TS_AUTHKEY vào .env và khởi động lại, node `raptor` vẫn không đăng ký vào tailnet, tailscaled chờ xác thực tương tác, địa chỉ https://raptor.taila33658.ts.net không mở được. Khóa trong .env đã kiểm tra là đúng định dạng (tskey-auth-, 61 ký tự, không khoảng trắng). Nguyên nhân: module funnel bản 1.0.32–1.0.39 chỉ truyền khóa qua biến môi trường TS_AUTHKEY, nhưng `tailscale up` không nhận khóa theo đường đó.
- Sửa: truyền khóa bằng cờ `--authkey=` (đúng cách wrapper TCG đã chạy tốt từ 2026-12-14), giữ thêm biến môi trường. Khóa không ghi ra log (module chỉ ghi nhãn và mã thoát, không ghi argv).
- Kiểm tra bằng `node --check`, `npm test` và kiểm chứng địa chỉ Funnel trả HTTP 200 sau khi triển khai.

## 1.0.39 — 2026-12-16 · Giữ nhịp khi bảng chung phải chờ gửi

- Bảng chung có thể đứng ở 23 rồi nhảy xuống 21, trong khi bảng riêng vẫn hiện 22. Bản 1.0.38 bỏ cả nhịp và báo nhầm lỗi 429 ngay cả khi discord.js chỉ yêu cầu chờ ngắn trước khi gửi.
- Với đồng hồ Discord, bot để thư viện chờ nếu sau khi chờ vẫn còn ít nhất nửa giây để đọc số đó. Bot kiểm tra lại ngay trước khi gửi để loại số đã cũ. Khi Discord thực sự trả HTTP 429, bot bỏ nhịp và tôn trọng thời gian chờ. Nhật ký bảng chung tách số lượt chờ ngắn thành công và số phản hồi HTTP 429.
- Kiểm tra bằng `node --check`, `npm test` và mô phỏng hai bảng với discord.js. Thử chờ ngắn riêng ở kênh chung, chờ dài, số hết hạn trong lúc chờ và HTTP 429. Giữ nguyên luật, giờ khóa, ảnh, ví và đồng hồ web.

## 1.0.38 — 2026-12-15 · Tách nhịp hiển thị khỏi phản hồi bảng chung

- Bản 1.0.37 chờ Discord sửa xong bảng chung mới hẹn giây tiếp theo, khiến cả ví và bảng chữ lớn đứng khi phản hồi chậm. Nay một đồng hồ theo giờ khóa đánh thức từng bảng riêng. Mỗi tin chỉ có một yêu cầu đang gửi. Nếu phản hồi bảng chung trễ sang giây kế tiếp và còn ít nhất nửa giây, bot gửi ngay số hiện tại.
- Nhật ký `[casino-clock]` ghi phiên bản khi khởi động và thống kê bảng chung sau phiên đầu hoặc khi phát hiện trục trặc. Số lần Discord xác nhận là số yêu cầu sửa chữ thành công, không đo được thời điểm điện thoại vẽ lại tin nhắn.
- Kiểm chứng bằng `npm test`, mô phỏng phản hồi mất 1,1 giây và giữ một yêu cầu đến sau khi mở bát. Kiểm tra bảng riêng, thời điểm chốt phiên và việc bỏ qua số cũ. Giữ nguyên luật chơi và thời lượng.

## 1.0.37 — 2026-12-15 · Đếm giây bằng chữ trên bảng Tài Xỉu

- Khi Discord trên điện thoại giữ nguyên thời gian tương đối, người chơi khó biết còn bao nhiêu giây. Bảng chung, **Ví của tôi**, **Chữ lớn** và `/casino` cùng đếm từ giờ khóa của máy chủ. Giờ khóa vẫn hiện bên cạnh số giây.
- Chỉ cập nhật chữ trong lúc mở. Ảnh ghi khoảng điểm cố định của từng cửa, còn số người, tổng xu và số dư riêng nằm trong tin nhắn. Bot gộp lượt đặt trùng giây, dùng trạng thái trong bộ nhớ, chờ Discord phản hồi rồi mới hẹn nhịp tiếp theo. Khi chậm hoặc bị giới hạn tốc độ, bot bỏ qua số đã trễ. Giữ thời gian theo dõi bảng riêng tối đa 5 phút và nút **Làm mới**.
- Khi mở bát và ghi ví thành công, bot báo riêng số xu trúng, trượt hoặc hoàn cùng số dư sau phiên. Nếu đặt trên web, bot khởi động lại giữa phiên hoặc phản hồi riêng hết hạn, bot thử gửi tin nhắn trực tiếp. Vẫn xem được kết quả trong **Lịch sử** nếu chặn tin nhắn.
- Kiểm chứng bằng `node --check`, `npm test` và mô phỏng với discord.js. Phiên trống đếm 59 đến 1 với một ảnh, 58 lần sửa chữ và không đọc lại dữ liệu theo giây. Thử 10 lượt đặt trong 2 giây, phản hồi chậm, lỗi 429, đổi bảng, khởi động lại và gửi kết quả riêng. Giữ nguyên nhịp 59/4/6 giây, mốc mở bát, đồng hồ web, lịch sử, tỷ lệ và trả xu.

## 1.0.36 — 2026-12-15 · Dùng mốc giờ Discord khi chọn cửa Tài Xỉu

- Khi sửa tin mỗi giây, bảng có thể đứng số rồi nhảy cóc nếu Discord phản hồi chậm. Bảng chung, **Ví của tôi**, **Chữ lớn** và `/casino` nay hiển thị giờ khóa cùng thời gian tương đối theo `endAt`. Bỏ nhịp sửa từng giây và màu đỏ cuối phiên. Discord quyết định cách hiển thị thời gian. **Mở bàn lớn** vẫn đếm từng giây.
- Khi đăng bảng mới, bot chốt giờ khóa ngay trước khi gửi và lưu đúng mốc đó. Lượt đặt đến trong cùng đợt hoặc khi đang sửa tin được gộp để cập nhật tổng mới nhất. Các lượt riêng lẻ đến sau khi sửa xong vẫn cập nhật ngay.
- Kiểm chứng bằng `npm test` và mô phỏng với discord.js. Phiên trống không sửa tin trong 59 giây chọn cửa. Khi 10 lượt đến trong lúc lần sửa đầu chưa xong, bảng chỉ cần thêm một lần sửa. Kiểm tra mô tả ảnh, chuyển bảng, khởi động lại, khóa và mở bát theo giờ đã lưu. Giữ nguyên lịch sử, thời lượng 59/4/6 giây, xúc xắc và cách trả xu.

## 1.0.35 — 2026-12-15 · Sửa đồng hồ đứng yên trên bảng Tài Xỉu Discord

- Bảng chung có thể đứng ở 59 giây nếu mở trước khi phần nhạc khởi động xong hoặc kênh tạm thời biến mất khỏi bộ nhớ đệm. Đồng hồ nay chạy ngay khi Discord sẵn sàng, tự hẹn nhịp kế tiếp trước khi gửi và tính lại số giây theo giờ khóa đã lưu.
- Bảng riêng mở bằng `/casino`, **Ví của tôi** và **Chữ lớn** tự đếm từng giây thay cho dòng “Khi cập nhật còn…”. Mỗi người theo dõi một bảng riêng mới nhất trong tối đa 5 phút. Bấm **Làm mới** để tiếp tục. Nhịp đếm chỉ sửa chữ, giữ ảnh và nút. Bản xem trước Dashboard dùng cùng cách ghi số giây.
- Giữ nguyên thời gian 59/4/6 giây, cách chốt kết quả và trả xu. Khi Discord chậm, bỏ qua số cũ. Mỗi tin chỉ có một yêu cầu cập nhật đang gửi.
- Kiểm chứng bằng `npm test` và mô phỏng trọn phiên với discord.js, gồm mất kênh tạm thời, đổi bảng, đặt xu, đóng tin riêng, chuyển phiên và kiểm tra số dư không lọt ra bảng chung.

## 1.0.34 — 2026-12-15 · Lịch sử chi tiết từng phiên Tài Xỉu

- Thêm nút **Lịch sử** trên bảng chung, bảng cá nhân Discord, bàn web và bản xem trước Dashboard. Trên Discord, chọn phiên theo mã trong tin riêng, tối đa 10 phiên mỗi trang. Trên web, bấm trực tiếp vào ô kết quả hoặc chọn trong danh sách. Khi phiên mới kết thúc, mã phiên đang xem vẫn giữ nguyên. Nếu phiên đã hết hạn, giao diện báo rõ.
- Giữ 50 phiên đã kết thúc. Khi mở bát, lưu thêm thời điểm, số người và tổng xu từng cửa. Mỗi người có thể xem cửa đã chọn, số xu, kết quả và số dư của chính mình. Tăng giới hạn lưu riêng từ 10 lên 50 lượt. Mục Thống kê vẫn tóm tắt 10 lượt gần nhất. Dữ liệu cũ thiếu thông tin được ghi rõ.
- Kiểm chứng bằng `npm test` và thử trên trình duyệt từ 320 đến 1.400 px. Kiểm tra quyền riêng tư, chuyển trang, khởi động lại, phiên trống, phiên cũ, lượt hoàn xu, phiên đang lắc và trường hợp có kết quả mới lúc đang xem.

## 1.0.33 — 2026-12-15 · Đếm ngược khi chọn cửa và mở bát Tài Xỉu

- Bảng chung từng chỉ hiện giờ khóa trên một số thiết bị. Trong 59 giây chọn cửa, bot hiển thị số giây còn lại, đánh dấu đỏ 5 giây cuối và bỏ qua số cũ khi Discord phản hồi chậm. Chỉ sửa chữ khi số giây thay đổi. Các lượt đặt trong cùng nhịp được gộp vào lần cập nhật tổng xu kế tiếp.
- Trong 4 giây lắc, Discord hiển thị mốc mở bát từ `revealAt` đã lưu. Không sửa thêm tin giữa lúc lắc và mở bát, kể cả khi bot khởi động lại. Mô tả ảnh dùng chữ dễ đọc. Phiên cũ thiếu mốc này vẫn hiện thông báo đang lắc.
- Bàn web đếm 4 → 3 → 2 → 1 theo giờ máy chủ. Trở lại tab, nối lại luồng sự kiện hoặc khởi động lại bot giữa lúc lắc vẫn dùng hạn cũ. Hết giờ, bàn đọc lại kết quả và chỉ hiện xúc xắc khi máy chủ công bố. Dashboard có mẫu “Mở bát sau 4 giây”.
- Giữ 59 giây chọn, 4 giây lắc, 6 giây xem kết quả, cách chốt xúc xắc, tỷ lệ và quy tắc trả xu. Giữ cập nhật kết quả riêng và Funnel HTTPS của cả hai lần cập nhật 1.0.32.
- Kiểm chứng bằng `npm test`, kiểm tra cú pháp và mô phỏng trọn phiên. Kiểm tra số lần sửa bảng khi lắc, mốc thiếu, đồng hồ thiết bị lệch, trở lại tab, kết nối lại và khôi phục giữa phiên.

## 1.0.32 — 2026-12-15 · Funnel HTTPS cho Dashboard

- Dashboard trước đây chỉ có địa chỉ HTTP `http://164.152.123.66:26380`, nút "Mở bàn lớn" trong Discord bắt buộc địa chỉ `https:` nên không hiện. Bot nay tự mở Tailscale Funnel khi khởi động (tên máy `raptor`, địa chỉ `https://raptor.<tailnet>.ts.net`) nếu `.env` có `TS_AUTHKEY` (tạo trong Tailscale Admin → Settings → Keys, Ephemeral TẮT).
- Không chặn bot: thiếu khóa thì bỏ qua, tải/chạy Tailscale lỗi thì chỉ ghi log, bot vẫn chạy bằng IP:port như cũ. Khóa auth truyền qua biến môi trường của tiến trình con, không qua argv, không ghi log. Địa chỉ IP:port cũ vẫn hoạt động song song.
- Kiểm chứng bằng `npm test` (mới: test/funnel.test.js — cổng, đọc khóa, bỏ qua khi thiếu khóa, lệnh up/funnel đúng cổng và hostname). Sau khi thêm khóa và restart, kiểm tra `https://raptor.taila33658.ts.net` trả 200 rồi mới đổi `DASHBOARD_URL` trong `.env` sang địa chỉ HTTPS đó.

## 1.0.31 — 2026-12-15 · Bát đĩa động dưới tiêu đề Tài Xỉu

- Thay ba viên xúc xắc trang trí bằng bát sứ úp trên đĩa. Bát lắc nhẹ khi nhận cược và lắc nhanh trong 4 giây sau khi khóa. Chỉ hiện mặt xúc xắc khi công bố kết quả. Giữ nguyên tỷ lệ, xu và thời gian mỗi phiên.
- Dùng GIF 25 khung trên bảng Discord, bảng cá nhân, bàn web và bản xem trước Dashboard. Chỉ vùng giữa ảnh chuyển động. Bot tiếp tục sửa đồng hồ bằng chữ mỗi giây, không tải lại ảnh theo từng nhịp.
- Tệp GIF đã có sẵn trong dự án. VPS không cần cài Blender hay thư viện mới. Nếu cần dựng lại, xem hai lệnh đầu tệp `scripts/build-casino-roll.js`.
- Kiểm chứng bằng `npm test` và bản mô phỏng trên trình duyệt với màn hình điện thoại, máy tính. Kiểm tra tốc độ, vùng chuyển động, ẩn kết quả và chuyển sang phiên mới.

## 1.0.30 — 2026-12-15 · Giảm nhấp nháy bảng Tài Xỉu trên Discord

- Sau lượt đặt xu đầu tiên, bot vẽ đồng hồ vào ảnh và gửi lại tệp mỗi giây. Discord phải tải lại ảnh ở từng nhịp đếm.
- Giữ đồng hồ ở dòng chữ trên bảng chung. Khi chỉ còn thời gian thay đổi, bot giữ nguyên tệp và nút. Khi có người đặt thêm, lắc xúc xắc, hiện kết quả hoặc mở phiên mới, bot cập nhật ảnh tương ứng.
- Kiểm chứng bằng `npm test` với 58 nhịp đếm sau khi đặt xu, nhiều lượt chọn, chuyển bảng khi có người đang đặt xu và chuyển phiên. So sánh tệp ảnh ở hai thời điểm trong cùng phiên.

## 1.0.29 — 2026-12-15 · Giới hạn chuỗi Tài và Xỉu

- Mỗi cửa ra tối đa 5 phiên liên tiếp. Chuỗi dài 1, 2, 3, 4, 5 phiên có xác suất lần lượt là 50%, 30%, 15%, 4%, 1%. Bộ ba giữ xác suất 6/216, hoàn xu và ngắt chuỗi.
- Dùng lịch sử riêng của server, kể cả phiên trống. Không dùng số xu hay người đặt để tính kết quả. Giữ mặc định 59 giây chọn, 4 giây lắc, 6 giây hiện kết quả. Không thêm thông báo hay phiên phụ. Kết quả đã chốt trước khi cập nhật vẫn giữ nguyên.
- Kiểm chứng bằng `npm test` với cả hai cửa, đủ 216 tổ hợp xúc xắc, mọi giá trị chọn trọng số, lịch sử cũ dài hơn 5, khởi động lại giữa lúc lắc, trả xu và 55 phiên trống liên tiếp.

## 1.0.28 — 2026-12-15 · 59 giây chọn Tài/Xỉu

- Người chơi có thêm thời gian chọn cửa, nhập xu và xác nhận. Discord và bàn web dùng chung mốc khóa sau 59 giây. Giữ 4 giây lắc và 6 giây xem kết quả.
- Bàn cũ dùng 30 giây tự đổi từ phiên kế tiếp. Giữ nguyên hạn phiên đang chơi và các mức 15, 45, 60 giây. Dashboard cho phép xem trước và lưu mức 59 giây hoặc chọn lại 30 giây.
- Kiểm chứng bằng `npm test` với đồng hồ từng giây, xác nhận sát giờ khóa, chuyển phiên tự động, khởi động lại và lưu cài đặt trên Dashboard.

## 1.0.27 — 2026-12-15 · Bàn Tài Xỉu lớn, chạy liên tục

- **Hiển thị.** Ảnh gần vuông bị thu nhỏ, từng bước đặt xu sinh thêm tin riêng làm trôi bảng. Đổi sang ảnh ngang 2:1 và chữ Discord. Thêm Chữ lớn, dùng một cửa sổ để chọn và xác nhận. Không gửi thêm tin khi đặt thành công từ bảng chung.
- **Tự mở phiên.** Bot đếm ngay khi đăng bảng, ghi cả kết quả phiên trống và mở phiên tiếp theo sau 6 giây xem kết quả. Bảng cũ tự chuyển khi khởi động. Đặt lịch cập nhật theo giây, bỏ khung hình trễ và giữ ảnh khi chưa có ai chọn. Discord phản hồi chậm không chặn trả xu.
- **Bàn lớn.** Bật nút Mở bàn lớn bằng `DASHBOARD_URL` trên VPS có Dashboard. Trang web cho thành viên dùng đăng nhập Discord, kiểm tra quyền kênh và dùng chung logic xác nhận với bot. Đồng hồ chạy theo mốc khóa, dữ liệu mới cập nhật qua SSE. Thống kê 50 phiên và lưu riêng 10 lượt gần nhất.
- **Kiểm chứng.** Chạy `npm test`. Kiểm tra nhiều phiên trống, di chuyển bảng khi có người chọn, cập nhật chậm, trả thưởng một lần, chọn đồng thời từ hai giao diện, quyền kênh và dữ liệu riêng tư. Kiểm tra trình duyệt máy tính và điện thoại với dữ liệu mẫu.

## 1.0.26 — 2026-12-15 · Tài Xỉu Tokyo Neon và ví xu ảo

- **Bảng chơi.** Mỗi server có một bảng chung với ba chế độ hiển thị. Mở `/casino` hoặc **Ví của tôi** để xem riêng số dư, số lượt và kết quả. Chọn số xu bất kỳ hoặc **Tất tay** rồi xác nhận. Không đặt trần tiền cược ngoài số xu đang có. Mỗi người chỉ chọn một lần trong phiên.
- **Cân bằng.** Ví ban đầu có 5.000 xu. Mỗi 30 phút được dùng `/diemdanh` một lần. Thưởng giảm theo số lượt trong ngày. `/coin` có thêm thưởng chat, voice và thông tin chuỗi ngày. Xếp hạng tuần, tháng chỉ dựa trên kết quả chơi.
- **Quản trị.** Dashboard có xem trước, ghim, bám cuối kênh, quản lý giải và quà. Chỉ người có quyền Quản trị viên mới dùng `/tangcoin` hoặc `/giveaway coin`. Bot tự trả thưởng và chặn quay lại giải xu. Tách biệt với credits.
- **Khôi phục.** Lưu số dư, phiên, hạn điểm danh, ngân sách và giải vào MongoDB hoặc JSON. Lưu bộ xúc xắc trước khi phát hoạt ảnh để có thể quyết toán sau khi khởi động lại.
- **Kiểm chứng.** Chạy `npm test`. Thử đủ 216 kết quả, bấm đồng thời, chọn hết ví, nhận thưởng qua nửa đêm, đổi vị trí bảng, khởi động lại giữa phiên và khi đang trả giải.

## 1.0.25 — 2026-12-15 · Đổi EQ khi đang phát nhạc

- **Lỗi.** Khi đổi EQ, discord-player 7.2 mở lại nguồn để phát tiếp tại vị trí cũ. Nếu lần mở thứ hai thất bại, trình phát có thể bỏ bài hoặc kết thúc hàng chờ dù thao tác đổi hiệu ứng trả về thành công.
- **Sửa.** Lệnh `/equalizer`, bảng nhạc và Dashboard dùng chung bộ xử lý trên luồng đang phát. Bass Boost điều chỉnh ba dải thấp, Nightcore và Slowed đổi tốc độ, Karaoke giảm âm trung tâm của bản stereo. Âm gốc trả về tốc độ chuẩn và tắt EQ. Mỗi hàng chờ có lựa chọn riêng.
- **Kiểm chứng.** Chạy `npm test`. Đổi liên tiếp các chế độ, kiểm tra gói âm thanh Opus sau mỗi lần đổi, giữ nguyên bài và hàng chờ, sang bài tiếp theo rồi tắt hiệu ứng. Kiểm tra thêm khi tạm dừng, chuyển bài, chọn lại cùng hiệu ứng hoặc khi bộ lọc gặp lỗi.

## 1.0.24 — 2026-12-15 · Làm mới trang chủ và Dashboard

- **Giao diện.** Trang chủ có năm cảnh Tokyo và gaming. Dashboard gom điều hướng vào một thanh trên điện thoại, thêm tám lối tắt và tìm kiếm tiếng Việt không dấu bằng Ctrl/⌘ + K. Giữ 19 danh mục và 18 bản xem trước.
- **Chọn server.** Trước đây, server thiếu bot vẫn mở trang cấu hình rồi báo lỗi. Giờ có bộ lọc, nút mời đúng server, kiểm tra lại khi quay về và chuyển hướng khi truy cập nhầm. Nút mở Dashboard đưa người chưa đăng nhập đến Discord.
- **Tổng quan.** Thay nhãn Online cố định bằng trạng thái kết nối của bot khi lấy số liệu. Có giờ cập nhật và nút làm mới. Đồng bộ hai chiều công tắc XP, XP thoại, Starboard và Anti-Raid sau khi lưu thành công.
- **Quản lý lệnh.** Giữ lựa chọn khi tìm kiếm và chuyển mục. Khóa Lưu khi chưa tải được dữ liệu, cho phép thử lại. Bỏ giới hạn âm thầm cắt danh sách sau 100 lệnh và chỉ nhận tên lệnh hợp lệ, không trùng.
- **Kiểm chứng.** Chạy `npm test`. Thử tìm không dấu, lọc server, đổi cảnh, thu gọn menu, bật tắt nhanh và lưu lại từ phần chi tiết. Kiểm tra cả hai chế độ sáng tối trên màn hình nhỏ và lớn. Các thử nghiệm dùng dữ liệu mô phỏng, không đăng tin lên Discord.

## 1.0.23 — 2026-12-15 · Dashboard và bảng tự chọn role

- Gom 19 danh mục quản trị theo nhóm, thêm hướng dẫn và các thẻ phụ để bớt cuộn. Đồng bộ giao diện Tokyo cho trang đăng nhập, danh sách server và phần quản trị. Thêm bản xem thử khi chủ bot đổi ảnh đại diện.
- Trước đây quản trị viên khó kiểm tra nội dung và kênh đích. Thêm 18 bản xem trước dưới phần soạn, hỗ trợ khung điện thoại, logo, ảnh lớn, màu viền và dòng cuối. Gồm chào mừng, tạm biệt, bảng role, embed, bảng tin, trạng thái, ticket, nhạc, XP, xếp hạng, giveaway, nhật ký, phòng tạm, Starboard, video, AI, AutoMod và lọc link. Dữ liệu tương lai được minh họa, xem thử không gửi tin hay gọi AI.
- Thêm mẫu lời chào viền hồng với dải cầu vồng và nút chèn biến. Kiểm tra link ảnh khi lưu, cảnh báo khi ảnh không tải được. Cảnh báo nếu bấm gửi thử khi bản nháp khác bản đã lưu.
- Bảng role mới có Tokyo Arcade, RAPTOR Gaming, Tokyo Night và Cổ điển. Cho phép sắp thứ tự và đặt ghi chú. Thành viên xem riêng role của mình nếu còn chỗ đặt nút. Giữ mã nút cũ, kiểm tra quyền cấp và gỡ role. Khi không có quyền đính kèm tệp, bot vẫn hiển thị các lựa chọn.
- Tách thao tác lưu cấp độ, kiểm duyệt, ticket và giveaway để không ghi nhầm bản nháp của mục khác. Sửa gửi lặp bảng role và trạng thái, giữ tin cũ khi sửa trong cùng kênh. Thông báo và bảng xếp hạng chỉ báo đã đăng sau khi Discord phản hồi thành công.
- Kiểm chứng bằng `npm test`, gồm Dashboard với dữ liệu mô phỏng, API nội bộ, schema MongoDB, tin Discord và kiểm tra quyền. Thử đổi link ảnh, xem trên khung điện thoại, lưu, mở lại cấu hình và kiểm tra tin phát ra. Không thêm gói phụ thuộc.

## 1.0.22 — 2026-12-14 · Tokyo Arcade

- Trên điện thoại, bảng cũ chiếm nhiều dòng ngay cả khi chưa có bài. Chọn 05 · Tokyo Arcade bằng /theme để dùng thẻ mèo DJ với ba nút thay đổi theo trạng thái chờ, phát hoặc tạm dừng. Các thao tác khác nằm trong menu có chú thích.
- /panel, /nowplaying và bảng chung dùng cùng bố cục. Hiển thị tiến độ, người yêu cầu, số người nghe, bài tiếp theo, âm lượng, số bài chờ và chế độ lặp. Khi thiếu quyền đính kèm ảnh, bot hiện thông tin bằng chữ.
- Dashboard hỗ trợ xem trước, lưu giao diện và mở nhanh tìm bài, radio hoặc playlist. Giữ nguyên giao diện đã lưu và các quyền điều khiển của từng server.
- Kiểm chứng bằng npm test, node --check, kết xuất WebP, API cục bộ và mô phỏng thao tác trên Dashboard.

## 1.0.21 — 2026-12-14 · Hoàn thiện Phòng nhạc trên Dashboard

- Trước đây nhiều lệnh mới chỉ dùng được trên Discord. Web nay có sáu mục kèm hướng dẫn, quản lý bảng Discord, hẹn giờ, vote, tua và EQ, lặp, tự phát, lời đồng bộ, tìm bài, AI DJ và radio.
- Dùng chung thư viện, bài ghim, lịch sử, playlist, Music Rank, Wrapped và kiểm tra nguồn nhạc. Giữ quyền quản trị, kiểm tra người trong voice, ID bài, phiên bản hàng chờ và tài khoản Discord đăng nhập.
- Thêm mô tả cho 19 lựa chọn nâng cao trên Discord. Gộp nhóm nhạc trong danh sách lệnh web.
- Kiểm chứng bằng npm test, node --check, API cục bộ và kiểm thử tương tác cả sáu mục trên DOM mô phỏng.

## 1.0.20 — 2026-12-14 · Dashboard nhạc và giám sát RAPTOR

- Tab Phòng nhạc có nền theo theme của server, phát bài trước, tạm dừng, tiếp tục, bỏ qua, chỉnh âm lượng và ngắt voice. Kéo thả hoặc dùng mũi tên để sắp xếp. API kiểm tra quyền server, yêu cầu cùng nguồn và phiên bản hàng chờ để tránh đổi nhầm bài.
- Chỉnh giao diện, DJ, giới hạn, chống trùng, bỏ phiếu và voice 24/7 trên web. Biểu đồ CPU, RAM và ping lấy mẫu 5 giây. Hiện trạng thái dịch vụ, lịch sử lỗi đã lọc và hướng xử lý.
- Đồng bộ bản lưu sau khi sắp xếp, hủy bộ chọn đang chờ khi ngắt nhạc và kiểm tra lại phòng trước khi phát. /changelog hiển thị năm bản gần nhất. Tổng cộng 88 lệnh.
- Kiểm chứng bằng npm test (65/65), node --check (45 tệp JavaScript), kiểm thử API HTTP cục bộ, hàng chờ discord-player 7.2.0 và tương tác Dashboard trong DOM mô phỏng.

## 1.0.19 — 2026-12-14 · Thư viện chung, lời đồng bộ và thống kê

- #30–32 · /lyrics theo vị trí bài đang phát nếu LRCLIB có mốc thời gian, giữ lời tĩnh dự phòng. /aidj gợi ý theo tâm trạng, dùng AI khi bật Gemini và có khóa, kèm danh sách có sẵn. Sửa nhánh thử lại AI tham chiếu biến message ngoài phạm vi. /shared cho phép góp bài, chọn phát, mở cả playlist và gỡ bài.
- #34, #35, #38 · /musicrank có huy hiệu, /wrapped tổng kết server và thời gian nghe cá nhân theo múi giờ server (giữ ba tháng hoạt động gần nhất từ bản này), /pin ghim bài. Chỉ người thêm, DJ hoặc quản trị viên được gỡ.
- Kiểm chứng bằng npm test với quyền gỡ, ID cũ, phân tách server, mốc lời khi tua và dừng, AI dự phòng, giới hạn lưu dữ liệu tháng.

## 1.0.18 — 2026-12-14 · Quyền phòng nhạc và hẹn giờ

- #27–29 · /musicsettings chọn vai trò DJ và chế độ biểu quyết. /voteskip đếm quá nửa số thành viên thật đang ở cùng kênh, mỗi người một phiếu mỗi bài. /sleep 1–720 phút, 0 để hủy. Lưu hạn cùng hàng chờ để tránh phát lại khi quá giờ.
- #33, #36, #37 · Kiểm tra trùng URL và giới hạn 5 bài chờ mỗi người theo mặc định. DJ và quản trị viên được miễn. Voice 24/7 mặc định tắt, bật để ở lại khi hết bài hoặc vắng người. Vẫn tôn trọng ngắt chủ động.
- Kiểm chứng bằng npm test với đổi bài, người ngoài phòng, trùng liên kết, thêm hàng loạt, hủy hẹn, đổi phiên và bật tắt 24/7.

## 1.0.17 — 2026-12-14 · Bảng nhạc cố định

- /musicboard setup đặt một bảng chung trong kênh văn bản, nhận tên hoặc link và phát kết quả đầu tiên. Dùng status để xem vị trí và remove để tắt. Kiểm tra AutoMod, lệnh bị tắt và kênh voice trước khi phát.
- Khôi phục theo ID sau khi khởi động lại. Cập nhật khi đổi bài và mỗi 15 giây khi phát. Bốn hàng nút, menu nâng cao, /previous, âm lượng ±10 và thông tin hàng chờ. Các thao tác mở riêng theo từng người.
- Kiểm chứng bằng npm test với hai yêu cầu tạo bảng cùng lúc, đọc lại bảng đã lưu, nút cũ, kênh khác và người chưa vào voice.

## 1.0.16 — 2026-12-14 · Bốn giao diện phòng nhạc

- Bảng nhạc trước đây chỉ có chữ. Thêm /theme cho quản trị viên để chọn Galaxy Neon, RAPTOR Gaming, Tokyo Night (Shibuya hoặc Tokyo Rain) và Anime Sakura theo server.
- /panel và /nowplaying dựng ảnh cục bộ, hiển thị tên, nghệ sĩ, trạng thái, tiến trình và giữ bảng chữ nếu thiếu quyền đính kèm.
- Kiểm chứng bằng npm test với năm nền, chữ Việt dài, trạng thái chờ và giới hạn menu Discord.

## 1.0.15 — 2026-12-14 · Bảng điều khiển, nhạc và vận hành

- **Bảng lệnh.** Mở `/panel` hoặc `/help` để chọn 77 lệnh theo 9 nhóm.
  Bảng riêng có banner RAPTOR, nút nhanh và ô nhập. Lệnh phức tạp mở
  liên kết slash để nhập tham số trong Discord.
- **#17–20.** `/musiccheck` kiểm tra mẫu YouTube, tìm kiếm SoundCloud,
  FFmpeg, yt-dlp, Opus và voice. Thử nối lại một lần khi âm thanh gián đoạn
  hoặc ngừng tiến triển 30 giây. Báo lỗi theo nguồn, mạng, bộ giải mã và quyền.
- **#21–26.** Bảng Nhạc cập nhật mỗi 15 giây trong 10 phút. Thêm `/seek`,
  `/favorite`, `/radio`, `/equalizer`, `/musicstats`.
- **Vận hành.** Thêm `/botstatus`, `/diagnose`, `/errorlog`, `/changelog`
  và `/maintenance`. Thử lại tác vụ nền riêng lẻ, giới hạn cảnh báo cho
  chủ bot. Thêm `/ai reset` cho bộ nhớ kênh hiện tại.

**Kiểm chứng.** Chạy `npm test`, kiểm tra cú pháp, nạp bộ lệnh, thử bộ lọc
FFmpeg với tín hiệu mẫu. Kiểm thử tự động dùng Discord và MongoDB mô phỏng.

## 1.0.14 — 2026-12-14 · Nhạc và kết nối voice

- **#11 · Hạn chọn bài.** Trước đây thời gian gửi menu bị trừ vào 60 giây.
  Bot bắt đầu đếm sau khi Discord xác nhận đã gửi và dùng chung mốc hết hạn
  cho thao tác chọn và tự phát. Gửi lỗi không để lại mục chờ.
- **#12 · Tự phát.** Khi hết giờ, bot kiểm tra lại người yêu cầu có còn ở
  phòng ban đầu. Nếu họ đã rời hoặc đổi phòng, bot gỡ menu và báo lý do.
- **#13 · Lịch sử.** Mỗi lượt phát mới có một ID riêng. Nút phát lại tìm
  theo ID để không phát nhầm khi danh sách đổi thứ tự. Nút cũ theo số thứ tự
  và bài đã bị loại khỏi lịch sử sẽ báo hết hạn.
- **#14 · Playlist.** Mở bài bằng cùng hàm với /play. Nếu bài đầu lỗi, bot
  báo lỗi và đếm bài bỏ qua, thử bài tiếp theo rồi xếp các bài còn lại.
  Bot phân biệt bài đang phát với bài mới được xếp hàng.
- **#15 · Bản lưu hàng chờ.** /disconnect xoá bản lưu đúng server và chờ
  các lần ghi MongoDB trước đó. Mất kết nối ngoài ý muốn vẫn giữ bản lưu,
  quy tắc rời sau 60 giây khi hết nhạc không đổi.
- **#16 · Ngắt voice.** Khi mất hàng chờ, bot đóng kết nối theo server và
  ID bot hoặc yêu cầu Discord ngắt voice. Chỉ xác nhận thành công sau khi
  kiểm tra trạng thái, báo lỗi nếu vẫn còn kết nối.

**Kiểm chứng.** Chạy `npm test` trên Node.js 24. Các ca mới trong
`test/music.test.js` mô phỏng gửi chậm 2,5 giây, chọn ở giây 59, đổi phòng,
đổi thứ tự lịch sử, playlist lỗi, khởi động lại và ngắt voice có hoặc không
có hàng chờ. Không cần token Discord hay kết nối Atlas để chạy kiểm thử.

## 1.0.13 — 2026-12-14

**Tình huống.** Bot tìm thấy tên bài YouTube và vào voice, nhưng luồng
yt-dlp có thể kết thúc mà chưa trả dữ liệu. discord-player 7.2.0 mặc định
rời phòng ngay khi hết bài. RAPTOR nghe nhầm sự kiện `Empty` nên bộ đếm
60 giây và tự phát nối tiếp không chạy.

**Cách sửa**

- Dùng `EmptyQueue`, tắt cơ chế rời ngay của thư viện và để RAPTOR chờ
  60 giây khi hết bài hoặc hết người nghe. Bài mới hủy bộ đếm của hàng
  chờ trống. Lệnh `/disconnect` vẫn rời ngay.
- Giữ cấu hình YouTube của 1.0.12. Đọc thử đầu luồng trước khi giao cho
  FFmpeg, thử lại một lần ưu tiên M4A khi mở luồng lỗi. Khi có tên bài,
  tìm bản gần khớp trên SoundCloud, đối chiếu thời lượng nếu có và báo
  nguồn thực tế cho người nghe. Không thêm bài thay thế lần thứ hai.
- Ghi lỗi từng lần tải và lý do rời phòng vào nhật ký nhạc trên Dashboard.
  Đồng bộ `package-lock.json` với `youtube-dl-exec` 3.1.20.

**Kiểm chứng.** Chạy `npm test` với hàng chờ discord-player 7.2.0 và
kết nối voice giả lập. Thử thêm lệnh `/play` với nguồn thử báo lỗi định
dạng ở lượt đầu và trả WebM ở lượt sau. FFmpeg giải mã đủ 3 giây PCM.
Cần xác nhận khả năng tải video YouTube thật từ mạng Solare và nghe trên Discord.

## 1.0.12 — 2026-12-14

**Tình huống:** 1.0.11 không sửa được `/play` YouTube. Sư phụ thử
~10:12 JST: bot vào voice rồi out ra ngay, y như cũ. Console Solare và
`data/music-diag.json` vẫn ghi `[youtube] 0909mbJpvGY: Requested format
is not available` từ ống yt-dlp (video là bài NONSTOP DJ Thái Hoàng).
Kiểm chứng trên máy đệ với yt-dlp 2026.12.12: client android chỉ trả
storyboard (ảnh), không có định dạng audio nào — giả thuyết của 1.0.11
sai; YouTube giờ đòi PO token cho client android/web.

**Cách sửa:**
- Đổi hằng `YTDLP_EXTRACTOR_ARGS` (dùng chung cho ống phát trực tiếp
  `buildYtdlpArgs` và lấy metadata `resolveDirectUrl`) từ
  `youtube:player_client=android,web` sang
  `youtube:player_client=tv_embedded,web`. Client tv_embedded trả đủ
  định dạng audio (139/140/249/250/233/234) mà không cần cookie hay PO
  token — kiểm chứng trên cả 2 video đã lỗi (0909mbJpvGY, uecVlQ6KZwY).
  Web giữ làm dự phòng (kèm cookie khi có).
- Không đổi gì khác: youtube-dl-exec vẫn 3.1.20, cookie vẫn dùng như cũ.

**Kiểm chứng:** `node --check` các file sửa; bộ test harness chạy lại
xanh (xem dưới). Kiểm chứng thực tế còn chờ: đồng bộ Solare + restart,
rồi `/play` một link YouTube và nghe thử trong voice (bot phải ở lại
phòng và phát ra tiếng). Nếu tv_embedded cũng bị IP máy chủ chặn thì
hướng tiếp theo là gắn plugin PO token (bgutil-ytdlp-pot-provider).

## 1.0.11 — 2026-12-14

**Tình huống:** Sau khi đưa bot lên Solare (1.0.10), `/play` YouTube tìm
được tên bài, bot vào voice rồi out ra ngay, không có nhạc. Console Solare
07:41 JST: yt-dlp thất bại 4 lần với lỗi `Requested format is not
available` (2 video khác nhau) — cả đường lấy metadata lẫn ống phát đều
dùng client web mặc định của YouTube, client này không còn trả định dạng
tải được. Không phải lỗi kết nối voice (log không có lỗi voice nào).

**Cách sửa:**
- Nâng `youtube-dl-exec` ^3.1.14 → ^3.1.20 (kèm `allowScripts` tương ứng)
  để lấy binary yt-dlp mới nhất.
- Thêm `--extractor-args youtube:player_client=android,web` cho cả hai
  đường yt-dlp: ống phát trực tiếp (`buildYtdlpArgs` trong
  `src/music/ytdlpBin.js`, hằng `YTDLP_EXTRACTOR_ARGS` dùng chung) và lấy
  metadata (`resolveDirectUrl` trong `src/music/fallback.js` qua option
  `extractorArgs` của youtube-dl-exec) — client android vẫn trả định dạng
  cổ điển tải được, web chỉ làm dự phòng.

**Kiểm chứng:** `node --check` các file sửa; bộ test harness chạy lại
xanh (xem dưới). Kiểm chứng thực tế còn chờ: đồng bộ Solare + restart,
rồi `/play` một link YouTube và nghe thử trong voice (bot phải ở lại
phòng và phát ra tiếng, không chỉ nhắn "Đang phát").

## 1.0.10 — 2026-12-14

**Tình huống:** Botkeep account #2 bị đình chỉ (2026-12-13), Bot-RAPTOR
down từ 09:28 13/12, kháng nghị chưa có hồi âm. Sư phụ chốt đưa bot lên
Solare (tài khoản Gen.G_VN), chia đôi gói với TCG_Manager. Nhưng Solare
chạy cố định `index.js` ở gốc server sau `npm install`, trong khi bot vào
từ `src/index.js` và chỉ đọc biến `PORT` (mặc định 3000) — còn Pterodactyl
cấp cổng qua `SERVER_PORT`. Không có file gốc thì server mới không khởi
động được.

**Cách sửa:**
- Thêm `index.js` ở gốc repo: nếu chưa có `PORT` mà có `SERVER_PORT` thì
  gán `PORT = SERVER_PORT`, rồi nạp `src/index.js`. Chạy local/Botkeep
  (không có `SERVER_PORT`) giữ nguyên hành vi cũ.

**Kiểm chứng:** `node --check index.js` đạt; bộ test harness chạy lại
xanh (xem dưới). Sau khi trỏ Git Repo Solare vào main: server khởi động,
bot online ℝ𝔸ℙ𝕋𝕆ℝ#0697, 65 lệnh, MongoDB connected, keep-alive đúng cổng
được cấp.

## 1.0.1 — 2026-12-02

**Tình huống:** YouTube đổi cấu trúc trình phát; thư viện phát YouTube cũ
không còn đọc được (console Botkeep báo lỗi trích xuất chữ ký giải mã).
Hệ quả: `/play` bằng link YouTube, hoặc bài chỉ có trên YouTube, đều trả
về "Không tìm thấy bài này". Đường SoundCloud không bị ảnh hưởng.

**Cách sửa:** (commit ac02571 + bản vá phiên bản này)
- Nâng `discord-player-youtubei` 2.0.0 → 3.1.4 (lõi `youtubei.js` 16.0.1 → 18.3.0).
- Thêm `simple-ytdl-core` ^1.2.2 — bản mới dùng nhưng không tự khai báo.
- Đổi tên `YoutubeiExtractor` → `YoutubeExtractor` trong `src/index.js`
  theo tên xuất mới của thư viện.

**Kiểm chứng:** nạp thử đúng cách bot đăng ký extractor (đạt), tìm kiếm
SoundCloud vẫn ra kết quả, bộ test harness xanh. Đã sync lên Botkeep
(09:55 02/12, panel cài lại 342 gói, console sạch lỗi giải mã cũ) — NHƯNG
phát YouTube thật vẫn chưa được: hai lượt `/play` thử lúc 10:02–10:03 đều
lỗi "Không tìm thấy bài này". Log chốt hai nguyên nhân nằm ở mạng của host:
(1) phiên YouTube của thư viện mới không tạo nổi (lỗi tràn header khi gọi
YouTube, `innertube` rỗng); (2) đường dự phòng yt-dlp bị YouTube chặn bằng
"Sign in to confirm you're not a bot" vì chưa có cookie. Cách gỡ nằm ở
bản 1.0.2.

## 1.0.2 — 2026-12-02

**Tình huống:** như trên — yt-dlp dự phòng bị YouTube yêu cầu đăng nhập,
mà bot chưa có cơ chế nhận cookie.

**Cách sửa:**
- `src/music/fallback.js`: đọc biến môi trường `YOUTUBE_COOKIE` (admin tự
  dán vào panel Botkeep, không qua chat), chấp nhận chuỗi header cookie
  hoặc nguyên văn cookies.txt; tự đổi sang file `data/yt-cookies.txt`
  (quyền 0600) và truyền cho yt-dlp mỗi lần chạy dự phòng.
- Bộ phát chính vốn đã nhận cùng biến `YOUTUBE_COOKIE` này từ trước.

**Kiểm chứng:** cookie đã được nạp vào Botkeep Environment ngày
03/12/2026 (xuất từ Chrome của admin qua cookies.txt, dán nguyên văn),
bot đã khởi động lại. Chờ thử lại `/play` bằng link YouTube trên server.
Khuyến cáo dùng tài khoản Google phụ cho cookie này.

## 1.0.3 — 2026-12-02

**Tình huống:** `/play` bằng từ khóa phát thẳng kết quả đầu tiên (hay
trúng bài lạ), không tìm thấy thì báo lỗi cụt, và nghe xong không có gợi
ý bài tiếp theo.

**Cách sửa:** thêm `src/music/suggest.js` và nối vào `/play` + sự kiện
bắt đầu phát:
- Tìm bằng từ khóa: hiện danh sách 5 bài cho người gọi chọn (hết 60 giây
  bot tự phát bài đầu tiên).
- Không tìm thấy: bot tự nới cách tìm (đổi nguồn sang SoundCloud, bỏ dấu
  tiếng Việt, rút ngắn từ khóa) rồi gợi ý các bài gần giống để chọn.
- Bài bắt đầu phát: gợi ý tối đa 3 bài liên quan kèm nút bấm thêm vào
  hàng chờ (giới hạn 1 lần mỗi 2 phút mỗi server, bỏ qua khi hàng chờ
  đã dài).

**Kiểm chứng:** test harness `test-music-suggest` 41/41 đạt; các bộ test
cầu nối AI vẫn xanh. Chờ xác nhận trực tiếp trên server sau khi sync.

## 1.0.4 — 2026-12-02

**Tình huống:** hàng chờ hết là bot im lặng chờ người gọi bài; muốn nghe
lại bài vừa phát thì phải tìm lại từ đầu.

**Cách sửa:**
- Thêm `/autoplay` (bật/tắt/trạng thái, lưu theo server, mặc định tắt):
  khi bật, hết hàng chờ mà phòng voice còn người nghe thì bot tự lấy bài
  liên quan tới bài vừa phát để phát tiếp (tránh lặp 10 bài gần nhất;
  tự dừng khi phòng trống, không còn bài liên quan, hoặc lỗi 3 lần liền).
- Thêm `/history`: bot ghi lại 25 bài gần nhất của server (lưu bền qua
  khởi động lại), lệnh hiện 10 bài mới nhất kèm nút phát lại cho 5 bài
  gần nhất.

**Kiểm chứng:** test harness `test-music-autoplay` 39/39 đạt (gồm kiểm
chứng lưu-cài-đặt đọc lại đúng và tổng số lệnh 63 → 65); các bộ test cũ
vẫn xanh. Đã sync và xác nhận trực tiếp trên server 2026-12-02: console
load đúng 65 lệnh, bot online.

## 1.0.5 — 2026-12-03

**Tình huống:** sau khi nạp YOUTUBE_COOKIE (02→03/12), phát hiện lúc khởi
động, object lỗi của bộ phát YouTube bị in nguyên vào Console — và object
đó chứa cả options của extractor, tức cookie bị lộ trong log cho bất kỳ
ai xem được Console.

**Cách sửa:** thêm `src/utils/redact.js`: gom các giá trị bí mật từ env
(token Discord, Mongo URI, khóa AI, bí mật cầu nối, token Telegram,
cookie YouTube — cả từng giá trị cookie riêng lẻ) và thay bằng `***`
trong mọi log lỗi; hai handler lỗi toàn cục trong `src/index.js` giờ in
lỗi qua bộ lọc này.

**Kiểm chứng:** test harness `test-redact` 11/11 đạt (che cả chuỗi env,
từng cookie riêng lẻ, và object lỗi đúng ca rò rỉ thật; nội dung thường
không bị đụng).

---

_Các thay đổi trước khi có quy tắc này không đánh số phiên bản: cầu nối AI
cho nick 2 (commit 88ee077), vá "đang nhập" liền mạch ở chế độ Bridge
(commit 654184a)._

## 1.0.6 — 2026-12-03

- AI từng đếm và liệt kê người trong phòng thoại riêng. Số đếm và danh sách mới chỉ dùng phòng mà vai trò @everyone có quyền xem. Phòng chưa xác định được quyền cũng bị loại.
- Khi Gemini bận, tin nhắn hợp lệ được xếp hàng theo thứ tự trong từng kênh. Tối đa 3 kênh chạy cùng lúc, 5 tin chờ mỗi kênh và 50 tin chờ toàn bot. Bot báo khi hàng đợi đầy hoặc người dùng gửi trong thời gian chờ 4 giây.
- Muse và Gemini dự phòng cùng phải chuyển yêu cầu sang trạng thái đang gửi trước khi đăng. Nếu tiến trình dừng giữa lúc gửi, yêu cầu hết hạn sau 4 phút để tránh đăng lại một tin có thể đã đến Discord.
- Kiểm chứng bằng `npm test` với dữ liệu Discord và phản hồi AI giả lập, bao gồm hai lượt trả lời Muse cạnh tranh với Gemini trên kho JSON.

## 1.0.7 — 2026-12-03

**Tình huống:** bản vá 1.0.1–1.0.2 chưa đủ. Bằng chứng Console Botkeep
(lần chạy 1.0.5, 03/12): bộ phát YouTube (extractor v3) hỏng từ gốc trên
mạng của host — phiên Innertube không bao giờ tạo nổi (lỗi tràn header,
`innertube` luôn rỗng) và cả worker phát nhạc `simple-ytdl-core` cũng sập
ngay lúc khởi động vì cùng lỗi đó. Hệ quả thật khi sư phụ thử `/play`:
tìm bằng tên bài phải chờ extractor chết hẳn mới vòng qua SoundCloud,
chọn bài trong bảng chọn thì chết ở bước phát với lỗi `Cancelled` (extractor
chết vẫn bị `QueryType.AUTO` gọi tới và làm hỏng lượt phát); link YouTube
trực tiếp không phát được dù `YOUTUBE_COOKIE` đã nạp (03/12) — vì đường
chính vẫn cố qua extractor trước.

**Cách sửa:** bỏ qua extractor khi nó đã chết; yt-dlp (đã có cookie) làm
đường chính cho YouTube:
- `src/music/helpers.js`: thêm `isYoutubeExtractorDead(player)` — extractor
  có mặt nhưng `innertube == null` thì coi như chết.
- `src/commands/music/play.js`: link YouTube chạy yt-dlp TRƯỚC (tách khối
  dự phòng thành hàm dùng chung, không chạy yt-dlp hai lần cho một yêu
  cầu); extractor chỉ còn là đường cuối khi yt-dlp hỏng.
- `src/music/suggest.js`: tìm từ khóa bỏ qua hẳn lượt tìm YouTube khi
  extractor chết — hiện bảng chọn SoundCloud ngay bằng truy vấn gốc; các
  truy vấn nới lỏng cũng không quay lại YouTube. `playUrl` phát theo đúng
  nguồn (`engineForUrl`): link SoundCloud phát bằng engine SoundCloud,
  link YouTube được yt-dlp phân giải sang link trực tiếp trước khi phát —
  áp dụng cho cả bảng chọn, autoplay và phát lại từ lịch sử.

**Kiểm chứng:** harness `test-music-ytdlp-first.js` 26/26, `test-music-suggest.js`
41/41, `test-music-autoplay.js` 39/39, `test-aibridge.js` 10/10,
`test/ai.test.js` của bản 1.0.6 đạt 3/3 trên cây gộp. Kiểm chứng live
03/12: đường từ khóa/SoundCloud ĐÃ CHỐT — ảnh chụp của sư phụ 08:29 cho
thấy chọn bài → phát ngay, gợi ý bài liên quan + nút thêm chạy tốt. Đường
link YouTube chưa kịp chốt: một bài mashup (nguồn chưa xác định) báo
"Đang phát" rồi chết lặng, bot rời kênh — và Console web của Botkeep
không giữ log runtime nên không bắt được lỗi (xem bản 1.0.8).

## 1.0.8 — 2026-12-03

**Tình huống:** tiếp vụ mashup ở bản 1.0.7 — bot báo "Đang phát" rồi stream
chết ngay, hàng chờ trống, bot rời kênh, không một dòng lỗi nào bắt được:
Console web của Botkeep chỉ giữ log khởi động, hai lượt canh trực tiếp
(08:45–08:49 và 08:50–08:59) đều không trùng lúc phát. Nghi vấn chính
(chưa có bằng chứng chốt): link trực tiếp googlevideo do yt-dlp phân giải
chết trong đường stream của player (host này vốn có lỗi tràn header với
các endpoint Google). Không thể cứ đoán mò — bản này vừa đổi đường phát
vừa bắt bot tự để lại bằng chứng.

**Cách sửa:**
- Phát YouTube bằng LUỒNG yt-dlp: `src/music/fallback.js` thêm
  `createYtdlpStream` (spawn yt-dlp `-o -` kèm cookie) và `makeYtdlpTrack`;
  luồng được cấp qua hook toàn cục `onBeforeCreateStream` đăng ký trong
  `src/index.js` — track YouTube tới lượt phát là yt-dlp tự tải bằng đường
  mạng của nó, không qua HTTP stack của player. Hỏng ở bất kỳ tầng nào thì
  rơi về đường cũ (link trực tiếp → extractor) như trước.
- Nhật ký lỗi nhạc bền vững: `src/music/diag.js` ghi mọi lượt thử phát và
  mọi lỗi player vào `data/music-diag.json` (giữ 100 mục gần nhất); xem
  lại ở thẻ "🩺 Lỗi nhạc gần đây" trên dashboard (API owner
  `/dashboard/api/owner/music-diag`).
- Bot tự báo trong kênh chat khi một bài lỗi phát: PlayerError đăng
  "⚠️ Bài ... bị lỗi phát (<lý do>) — bot bỏ qua bài này." (chống spam:
  tối đa 1 tin mỗi 30 giây mỗi server) thay cho tin chung chung cũ.

**Kiểm chứng:** harness `test-music-diag-pipe.js` 24/24 đạt (ghi/đọc nhật
ký, giới hạn 100 mục, bộ tham số yt-dlp, dò đường dẫn binary),
`test-music-suggest.js` 41/41, `test-music-autoplay.js` 39/39,
`test-music-ytdlp-first.js` 26/26, `test-aibridge.js` 10/10 trên cây cuối.
Đường ống yt-dlp được kiểm chứng theo tài liệu + mã của discord-player
7.2.0 đã cài (hook `onBeforeCreateStream`); phát thật chốt trên Botkeep
khi sư phụ thử lại — từ bản này, nếu còn gãy thì lý do tự hiện trong kênh
chat và trong nhật ký dashboard.

## 1.0.9 — 2026-12-03

**Tình huống:** bản 1.0.8 lên sóng thì cookie YouTube LẠI in ra Console —
lần này không qua handler lỗi của bot (đã lọc ở 1.0.5). Truy tận gốc trong
mã của discord-player: lớp phát sự kiện của thư viện tự in toàn bộ tham số
ra console khi một sự kiện bắt buộc (`error` của `player.extractors`)
không có listener — mà code mình chưa từng gắn listener đó. Mỗi lần
extractor YouTube kích hoạt lỗi (vụ tràn header), nó phát `error` kèm
object ngữ cảnh chứa options (có cookie) → thư viện in nguyên object ra
log, kèm cảnh báo `UnhandledEventsWarning`. Một cơ chế gây cả hai triệu
chứng.

**Cách sửa:**
- Gắn listener `error` cho `player.extractors` và `player` trong
  `src/index.js` TRƯỚC khi đăng ký extractor — handler chỉ in định danh +
  thông điệp lỗi, không in object. Hết dump, hết cảnh báo (đã mô phỏng lại
  bằng chính class của thư viện: không listener → dump y hệt production;
  có listener → một dòng log sạch).
- Gỡ hẳn cookie khỏi đăng ký YoutubeExtractor (`register(..., {})`) và bỏ
  field `youtubeCookie` trong `src/config.js`: từ 1.0.7 bot không dùng
  extractor để phát YouTube nữa; `YOUTUBE_COOKIE` giờ chỉ còn được
  `src/music/fallback.js` đọc cho các đường yt-dlp (grep toàn repo xác
  nhận).
- Phòng thủ thêm: `installConsoleRedaction()` trong `src/utils/redact.js`
  bọc toàn bộ `console.*` ngay đầu `src/index.js` — mọi đầu ra (kể cả của
  thư viện) đều qua bộ lọc che bí mật trước khi in.

**Kiểm chứng:** `test-redact.js` 19/19 (11 cũ + 8 mới cho lớp bọc console:
dump kiểu extractor bị che, dòng sạch giữ nguyên, gắn hai lần không bọc
trùng); `test-music-diag-pipe` 24/24, `test-music-suggest` 41/41,
`test-music-autoplay` 39/39, `test-music-ytdlp-first` 26/26,
`test-aibridge` 10/10. Sau sync sẽ soi Console lần chạy mới: không được
còn dump `ExtractorExecutionContext`, không còn `UnhandledEventsWarning`,
không còn dấu cookie.
