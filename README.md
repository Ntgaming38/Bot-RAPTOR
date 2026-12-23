# 🤖 Discord Bot 24/24 — discord.js v14 + Nhạc + Giveaway + Level + Ticket + Log

Bot hoàn chỉnh, chạy 24/24, lệnh slash `/`, dễ thêm chức năng mới.

## RAPTOR 1.0.70 · Bàn lớn Liêng L4 chơi liên tục

Trong Discord, gõ `/lieng` hoặc đến kênh Liêng rồi chọn **Mở bàn lớn**. Điện thoại và máy tính dùng chung ván, ghế và số dư với Discord. Chỉ thành viên có quyền xem và đọc lịch sử kênh Liêng mới được mở dữ liệu bàn. Mỗi người chỉ xem được bài trên tay mình. Đóng trang vẫn giữ ghế.

Chọn **Tham gia → Chọn BOT** để thêm từ 1 đến 5 đối thủ nếu còn chỗ. Mặc định **AI chiến thuật** mô phỏng 360 lần chia bài mỗi lượt từ các lá chưa biết, cân nhắc số đối thủ, tổng cược và số cần theo. Chủ bàn có thể đổi sang **BOT thường** trước khi chia bài. Cả hai chế độ chạy trực tiếp trong RAPTOR, không cần mô hình chat hay khóa API.

Nút mở bàn dùng chung cấu hình với Tài Xỉu. Đặt `KEEP_ALIVE=true`, `DASHBOARD_URL` là địa chỉ HTTPS công khai, `CLIENT_ID` và `DISCORD_CLIENT_SECRET`, đăng ký đường dẫn `/dashboard/callback` trên cùng tên miền trong Discord Developer Portal. Sau khi cập nhật, bot tự làm mới bảng đang bật. Trong `/health`, `lieng.boardConfirmed` cho biết Discord đã trả về ít nhất một bảng đang bật có đúng nút mở bàn.

1. Vào **Dashboard → Liêng**, bật bàn, chọn một kênh văn bản khác kênh Tài Xỉu và lưu. Bàn mặc định tắt. RAPTOR cần quyền xem kênh, đọc lịch sử, gửi tin, nhúng liên kết và đính kèm tệp.
2. Chọn **Bám cuối kênh** để đưa bảng xuống dưới khi có tin mới, tối đa một lần mỗi 30 giây. **Ghim tin nhắn** cần thêm quyền ghim. **Giữ nguyên vị trí** chỉ sửa tin hiện có. `/lieng` và nút Liêng ở mục Giải trí của `/help` dẫn đến cùng một bàn.
3. Bấm **Tập với 3 BOT** để thử miễn phí. Để chơi theo chế độ server, bấm **Tham gia**. Người vào đầu tiên là chủ bàn và có thể chọn **Mức cược** từ 1 đến số dư trong ví, kể cả thấp hơn gợi ý của quản trị viên. Nếu đổi cược khi có người khác ngồi cùng, mỗi người đồng ý mức mới một lần trước khi chia. BOT có tiền cược ảo không giới hạn.
4. Chọn **Thêm BOT** hoặc chờ bạn bè rồi bấm **Bắt đầu** một lần. Sau 6 giây xem kết quả, bàn tự chia ván kế và thu cược theo mức đã chọn. Một mình với BOT có thể bấm **Chơi tiếp** để chia ngay. Người bấm **Chờ ván sau** tự vào ở lần chia kế tiếp. Bàn giữ ghế và thêm một BOT nếu chỉ còn một người thiếu đối thủ. Khi không còn người đủ cược, bàn dừng và BOT rời ghế.
5. Nhấn **Xem bài** mỗi lượt. Sau 30 giây, bot tự nhường nếu chưa cần theo, nếu có thì bỏ bài. **Bỏ bài và đóng trang đều giữ ghế và tiếp tục tính cược**. Để ngừng chơi, chọn **Rời sau ván** khi đang chơi hoặc **Rời bàn** lúc xem kết quả. Tố là tổng tiền bỏ thêm, bao gồm tiền theo. Chọn 25%, 50%, 75%, 100% hoặc nhập số nguyên. Không có trần cược riêng ngoài số dư và phạm vi số nguyên an toàn của ví. Không thu phí.
6. Sáp > Liêng > Ảnh > Điểm. A23 thấp nhất và QKA cao nhất trong Liêng. Đồng hạng và giá trị chia đều từng quỹ, phần lẻ theo thứ tự ghế. Khi có người tất tay, chia quỹ phụ theo tiền đã góp và hoàn phần không ai theo. Lịch sử giữ 15 ván gần nhất, không lật bài đã bỏ. Không gửi DM.

## RAPTOR 1.0.62 · Chuyển Coin giữa người chơi

- Dùng `/chuyencoin nguoi_nhan:@Minh so_coin:500` hoặc chọn **Chuyển Coin** cạnh **Lịch sử** trên bàn Tài Xỉu. Cũng có thể mở từ `/coin` hoặc `/help` → **Ví của tôi** → **Chuyển Coin**.
- Trên Discord, chọn người nhận và nhập số Coin. Trên bàn web, dán ID Discord rồi bấm **Xem lại**. Kiểm tra tên, ID và số tiền trước khi xác nhận. Yêu cầu hết hạn sau 2 phút. Yêu cầu mới thay thế yêu cầu trước đó của bạn trong cùng server.
- Người chơi chuyển miễn phí từ 1 đến toàn bộ số dư khả dụng cho thành viên khác cùng server. Số đang cược đã được giữ riêng. Lệnh hoạt động cả khi gỡ bàn chơi. Gõ `/coin` để xem 3 giao dịch chuyển và nhận gần nhất. Bot không gửi tin nhắn riêng.
- Chuyển Coin trừ ví người gửi và cộng ví người nhận trong cùng giao dịch. Không tính lãi/lỗ Tài Xỉu. Quản trị viên có thể tắt `chuyencoin` trên Dashboard.

## RAPTOR 1.0.51 · Phát Coin và giveaway không giới hạn ngân sách

- Chỉ chủ server hoặc người có quyền Discord **Quản trị viên (Administrator)** trên server đó được phát Coin mới qua `/tangcoin`, tự tặng và mở giveaway Coin. Quyền Quản lý máy chủ, Quản lý vai trò, vai trò xếp cao hoặc quyền chủ bot đều không tự cấp quyền này.
- Vào **Dashboard → Tài Xỉu → Quà tặng và giveaway → Tặng cho mình**. Nhập số Coin và xác nhận. Cũng có thể chọn chính mình bằng `/tangcoin` hoặc nhập ID Discord của mình ở mục **Tặng trực tiếp**.
- Gửi quà và mở giveaway không còn hạn mức mỗi ngày hoặc mỗi người. Số Coin phải nguyên dương và ví phải lưu được chính xác cả phần thắng đang chờ. Mọi người được đặt cược đến hết số dư thực có. Ví dụ, để đặt 5 triệu Coin hãy nhập `5000000` hoặc chọn **Tất tay** nếu ví có đúng số đó.

## RAPTOR 1.0.50 · Tự cập nhật từ GitHub trên VPS Solare

Dùng cho bản cài ở `/root/Bot-RAPTOR` trên Linux với dịch vụ `bot-raptor.service` đang hoạt động. Cần Node.js, npm, Git, tar, flock và systemd. Máy chủ chủ động lấy mã từ GitHub, không cần khóa Solare, webhook, cổng mới hay token Discord cho bộ cập nhật.

**Chỉ cấp quyền ghi lên `main` cho người tin cậy.** Mã và lệnh cài đặt trong nhánh này sẽ được chạy bằng quyền root trên VPS. Nên bảo vệ nhánh và xem lại các thay đổi trước khi gộp. Pull request chưa gộp không kích hoạt cập nhật.

### Cài một lần

Chạy nguyên dòng sau trong Console bằng tài khoản root. Giữ bot hoạt động khi cài. Lần đầu cũng được kiểm thử trước khi đổi bản. Chọn lúc ít người dùng vì khởi động lại có thể ngắt nhạc.

```bash
cd /root/Bot-RAPTOR && git fetch origin main && git show FETCH_HEAD:scripts/auto-update.cjs > .git/raptor-install.cjs && node .git/raptor-install.cjs install
```

Bộ hẹn giờ chạy ngay lần đầu và kiểm tra lại khoảng 2 phút sau mỗi lượt, kể cả sau khi VPS khởi động lại. Nếu chủ VPS đã dừng bot thì hệ thống bỏ qua lượt đó. Chỉ cập nhật khi nhánh hiện tại là `main`, các tệp Git quản lý không có sửa đổi cục bộ và có thể tiến thẳng tới commit mới của `Ntgaming38/Bot-RAPTOR`.

1. Chạy `npm test` trên bản sao riêng. Dùng lại bản sao thư viện đang chạy nếu chỉ thay mã hoặc tăng phiên bản. Khi cấu hình cài đặt thay đổi, chạy `npm ci` trong thư mục thử trước. Không chép `.env` hay dữ liệu người chơi vào thư mục thử.
2. Khi đạt, dừng dịch vụ trong lúc chuyển phiên bản, khởi động lại rồi chờ tối đa 120 giây để Discord báo sẵn sàng cho đúng phiên và phiên bản. Theo dõi thêm 5 giây để phát hiện lỗi khởi động lại liên tục.
3. Nếu bước khởi động thất bại, khôi phục mã và thư viện cũ. Không tự chạy script chuyển dữ liệu, không khôi phục cơ sở dữ liệu. Với bản cần thay đổi dữ liệu thủ công, hãy tạm dừng bộ hẹn giờ và sao lưu trước khi phát hành.
4. Bản lỗi kiểm thử hoặc khởi động sẽ được bỏ qua tới khi có commit mới hoặc chủ VPS yêu cầu thử lại. Khi mất kết nối GitHub, máy tự kiểm tra lại ở lượt sau.

### Quản lý trên Console

| Việc cần làm | Lệnh |
|---|---|
| Xem bộ hẹn giờ | `systemctl is-active bot-raptor-update.timer` |
| Xem bản đang cài và trạng thái bot | `cd /root/Bot-RAPTOR && git log -1 --oneline && systemctl is-active bot-raptor.service` |
| Xem nhật ký cập nhật | `journalctl -u bot-raptor-update.service -n 25 --no-pager` |
| Kiểm tra ngay | `systemctl start bot-raptor-update.service` |
| Thử lại bản lỗi sau khi xử lý nguyên nhân | `cd /root/Bot-RAPTOR && rm -f .git/raptor-auto/failed && systemctl start bot-raptor-update.service` |
| Ngừng các lượt sau, giữ bot hoạt động | `systemctl disable --now bot-raptor-update.timer` |
| Bật lại | `systemctl enable --now bot-raptor-update.timer` |

Nếu đang cập nhật, hãy chờ lượt đó kết thúc trước khi sửa mã trên VPS. Bộ cập nhật chạy từ bản cài riêng trong `.git` để vẫn khôi phục được khi bản mới lỗi. Khi cần nâng cấp chính bộ cập nhật hoặc đổi đường dẫn Node.js, chạy lại dòng cài đặt.

## RAPTOR 1.0.54 · Trò chuyện và điều khiển bot bằng tiếng Việt

**AI Chat không trừ Coin.** Sau khi cập nhật, bot mặc định dùng chế độ trên VPS kể cả khi đã lưu khóa Gemini hoặc từng chọn Muse. Lệnh, tra cứu server và trả lời cơ bản chạy ngay khi quản trị viên bật AI Chat. Hỏi đáp tự do cần một mô hình cài trên VPS. Tài nguyên máy chủ vẫn do chủ bot quản lý.

### Bật trên Discord

1. Vào **Dashboard → Trò chuyện AI**, bật AI Chat và chọn kênh. Nếu bỏ trống, RAPTOR chỉ trả lời khi được tag. Nên chọn kênh riêng với kênh nhận yêu cầu bài hát. Khi đặt trùng kênh, AI Chat được ưu tiên.
2. Chọn **Thân thiện**, **Hài hước** hoặc **Chuyên nghiệp**. Hai tùy chọn ghi nhớ và điều khiển bằng tin nhắn có thể bật tắt riêng. Bấm **Lưu AI Chat**.
3. Dùng `/ai status` để xem trạng thái mô hình và kênh. Các lệnh `/ai on`, `/ai off`, `/ai channel`, `/ai persona` và `/ai reset` dành cho người quản lý server.

| Thử nhắn trong kênh đã chọn | RAPTOR xử lý |
|---|---|
| Gọi tôi là Minh nhé. Tôi thích nhạc Trịnh. (gửi từng tin) | Ghi nhớ biệt danh và sở thích nếu đã bật ghi nhớ |
| Xưng em, gọi tôi là anh | Ghi nhận cách xưng hô |
| Quên mình đi | Xóa ngữ cảnh của chính người hỏi tại kênh này |
| Nội quy server là gì? | Tìm kênh nội quy công khai mà mọi người có thể đọc |
| Raptor mở nhạc Sơn Tùng đi | Tìm và phát bài đầu tiên, kiểm tra lại phòng thoại và quyền trước khi phát |
| Tạm dừng nhạc, tiếp tục phát nhạc, chuyển bài, âm lượng 30% (mỗi lần một yêu cầu) | Dùng các lệnh nhạc hiện có, giữ quy tắc DJ và bỏ phiếu |
| Hôm nay tôi điểm danh chưa? Tôi còn bao nhiêu Coin? | Nút mở ví chỉ cho người hỏi. Không tự điểm danh hoặc trừ tiền |
| Điểm danh | Mở nút xác nhận nhận thưởng |
| Ai đang đứng đầu bảng xếp hạng? | Chọn xem thứ hạng Coin hoặc cấp độ, không công khai số dư |
| Mở bảng quản trị, mở thư viện nhạc, RAPTOR làm được gì? | Mở bảng chức năng cá nhân để tiếp tục theo quyền Discord |

Mô hình chỉ tạo văn bản. Bot chỉ thực hiện thao tác nhận diện trực tiếp từ lời người dùng, không thực thi chỉ dẫn sinh ra bởi mô hình. Tránh gửi thông tin nhạy cảm trong kênh chat chung. Bộ nhớ hội thoại tách theo server, kênh và người, lưu trong RAM tối đa 20 tin, dùng tối đa 10 tin gần nhất (Qwen3 4B Instruct dùng câu mới và tối đa 4 cặp hỏi đáp gần nhất trong cửa sổ 4.096 token, các bản Qwen3 nhỏ dùng 3 tin), hết hạn sau 30 phút không tương tác hoặc khi bot khởi động lại. `/ai reset` xóa bộ nhớ của cả kênh. Việc xóa bộ nhớ không xóa tin trên Discord.

### Hỏi đáp tự do trên VPS

Bạn có thể yêu cầu RAPTOR so sánh theo tiêu chí, hướng dẫn từng bước hoặc nêu số ví dụ cụ thể. Khi cần câu trả lời nhanh, thêm “trả lời ngắn gọn”. Bot tiếp nhận tối đa 2.000 ký tự mỗi tin. Với câu dài hơn, bot nhắc bạn chia tin để tránh bỏ sót ý cuối. Câu trả lời chi tiết có thể mất hơn một phút trên VPS ít CPU. Khi hỏi phần thưởng và thời gian chờ điểm danh, RAPTOR đọc cấu hình thật của server mà không tự nhận thưởng.


**Qwen3 trên Linux x64**. Trong **Dashboard → Trò chuyện AI**, chọn **Trên VPS** rồi **Cài Qwen trên VPS**. Chỉ chủ ứng dụng Discord hoặc tài khoản được đặt làm `BOT_OWNER_ID` mới có nút cài cho toàn máy. Chờ báo sẵn sàng, bật AI Chat cho server và lưu. Có thể dùng `/ai status` để xem trạng thái và kênh. Mô hình nhỏ có thể trả lời sai, phù hợp hơn với các câu ngắn.

- Cần `curl`, `tar`, môi trường chạy được bản Linux x64 của llama.cpp và khoảng 1 GB RAM khả dụng. Bản khởi đầu 0.6B tải một lần khoảng 547 MB từ bản phát hành llama.cpp b13372 và kho mô hình Ollama. Kiểm tra SHA-256 trước khi giải nén hoặc dùng lại. Không cần chạy dịch vụ Ollama hay mở cổng Internet.
- Tiến trình riêng chỉ nghe trên loopback, dùng khóa tạm, một luồng cho 0.6B và tối đa hai luồng cho 1.7B hoặc 4B Instruct, tối đa 320 token cho câu thường, 768 token cho yêu cầu chi tiết trên 4B Instruct hoặc 480 token trên hai bản nhỏ và 128 token khi bạn yêu cầu ngắn gọn, nhả mô hình khi rảnh 120 giây. Nếu bot chạy bằng root, Qwen chạy bằng UID/GID 65534 và dùng bộ nhớ đệm `/var/cache/bot-raptor-ai`. Tài khoản thường dùng `data/ai-local`.
- Thay cho nút cài, chạy `node scripts/setup-ai.cjs && systemctl restart bot-raptor.service` trong thư mục dự án bằng tài khoản chạy bot. Đặt `AI_LOCAL_AUTO=true` nếu muốn tự cài khi Discord đăng nhập và thiếu mô hình Ollama mặc định. Đặt `AI_LOCAL_AUTO=false` để chặn Qwen đi kèm. Lệnh tắt `AI_LOCAL_MODEL=off` luôn được ưu tiên.
- `/health` chỉ cung cấp trạng thái chung. Với Qwen đi kèm, `ai.status=ready` xác nhận mô hình đã tạo được văn bản khi khởi động. `basic` là chỉ dùng tính năng cơ bản. Khi khởi động lỗi, kiểm tra nhật ký `journalctl -u bot-raptor.service -g ai-local -n 15 --no-pager`. Mỗi server vẫn tự bật hoặc tắt AI và chọn kênh.

#### Theo dõi hoạt động

- **Dashboard → Vận hành RAPTOR** xuất hiện cho chủ bot tại trang chọn server và trong mục **Trò chuyện AI**. Bảng làm mới mỗi 15 giây khi trang đang mở. Nút **Khởi động lại AI** chỉ chạy lại llama.cpp tích hợp nếu hàng đợi trống và AI đang rảnh. Bot Discord vẫn hoạt động.
- Bảng hiển thị CPU toàn VPS, RAM khả dụng theo Ubuntu, đĩa trống và thời gian tạo câu trả lời của tối đa 20 lượt AI cục bộ thành công gần nhất. Cảnh báo khi RAM khả dụng dưới 10% hoặc 512 MiB, ổ đĩa trống dưới 10% hoặc 1 GiB.
- Phiên bản GitHub lấy từ lần tải nhánh main gần nhất. Chủ bot có thể xem tối đa 6 lần triển khai hoặc lỗi gần đây trong 2.200 dòng nhật ký dịch vụ. Nếu VPS chặn một bản lỗi, cảnh báo vẫn hiện khi các lượt kiểm tra tiếp theo bỏ qua bản đó. Thông báo trên Dashboard chỉ xem được khi bot và web đang chạy. Không gửi tin nhắn riêng.
- Với chế độ chỉ giữ 4B, sau lỗi thiếu RAM khả dụng lúc khởi động, RAPTOR tự thử lại sau 1, 2, 4 rồi 5 phút mỗi lần. Nếu tổng RAM thấp hơn yêu cầu, cần nâng RAM trước khi khởi động lại AI.
- Khi chờ AI cục bộ quá 1,5 giây, người hỏi thấy vị trí trong hàng. RAPTOR cập nhật chính tin này khi có câu trả lời. Nội dung dài được chia thành các tin tối đa 1.900 ký tự. Giới hạn sinh văn bản của mô hình vẫn áp dụng.

#### Chọn mô hình dùng chung

- Trên VPS `bot-raptor` đã bật Qwen và trình tự cập nhật, bản 1.0.57 ưu tiên riêng Qwen3 4B Instruct. Khi 4B trả lời đúng câu thử và lưu lựa chọn thành công, bot xóa hai tệp 0.6B và 1.7B đã xác minh SHA-256 trong thư mục riêng. Chế độ này tắt so sánh và chuyển mô hình trên Dashboard, kể cả sau khi khởi động lại. Cấu hình ghim bản nhỏ hoặc `AI_LOCAL_PRESET=compare` được ưu tiên nếu chủ máy chủ động đặt lại.
- Trong `/health`, `ai.storage.phase=clean` cho biết hai tệp cũ đã vắng mặt. `removedBytes` đếm dung lượng tệp đã xóa trong lần khởi động này. Trạng thái `incomplete` có nghĩa là còn tệp chưa thể dọn an toàn. Nếu kiểm tra 4B hoặc lưu lựa chọn thất bại, bot giữ nguyên các tệp cũ.


- Trên các VPS khác, Qwen tích hợp và trình tự cập nhật RAPTOR sẽ thử hai bản lớn hơn nếu chưa ghim mô hình. Khi Ollama không hoạt động, tên cũ trong `AI_LOCAL_MODEL` không ghim bản llama.cpp. Cần ít nhất 2.350 MiB RAM khả dụng cho 1.7B và 4.050 MiB cho 4B khi thử từng bản. Máy khác có thể dùng nút **Thử 1.7B và 4B** trong **Trò chuyện AI**. Dự trù 3,86 GB tải thêm và giữ ít nhất 640 MiB trống sau mỗi lần tải. Bot kiểm tra RAM khả dụng trước và sau khi tải. Nếu thiếu RAM khả dụng lúc khởi động, sau 150 giây bot thử lại một lần khi rảnh. Trạng thái `memory_capacity` nghĩa là tổng RAM Ubuntu nhận được thấp hơn mức cần cho bản đó. Đối chiếu `free -h` với cấu hình VPS.
- `qwen3:1.7b` được ưu tiên để thay 0.6B khi trả lời đúng câu kiểm tra. `qwen3:4b-instruct` là bản Instruct 2507, phù hợp để thử các câu phức tạp nếu chấp nhận độ trễ cao hơn. Hai mô hình được thử lần lượt. Khi chuyển, bản hiện tại tiếp tục phục vụ đến lúc bản mới sẵn sàng và hoàn tất các lượt đang xử lý. Sau đó chỉ còn một mô hình chạy.
- Chỉ chủ ứng dụng hoặc `BOT_OWNER_ID` được đổi giữa các mô hình đã kiểm tra bằng nút **Đổi mô hình**. Thay đổi áp dụng cho toàn bộ server dùng AI trên VPS. Server vẫn tự bật AI Chat và chọn kênh riêng. Kiểm tra mô hình và số luồng bằng `/ai status`. Mục `ai.checks` trong `/health` cho biết kết quả và thời gian trả lời câu thử ngắn, không phải thời gian trả lời người dùng.
- Đặt `AI_LOCAL_PRESET=qwen3:0.6b`, `qwen3:1.7b` hoặc `qwen3:4b-instruct` để ghim mô hình khi Qwen tích hợp đã bật. Dùng `AI_LOCAL_PRESET=compare` để thử cả hai khi có đủ tài nguyên. Giữ lựa chọn cũ trên đĩa nếu bản mới không tải được. `AI_LOCAL_AUTO=false` chặn các bản tích hợp. `AI_LOCAL_MODEL=off` tắt toàn bộ mô hình cục bộ.
- Dữ liệu mô hình và lựa chọn lưu trong thư mục bộ nhớ đệm riêng. Nhật ký và trang trạng thái chỉ ghi kết quả kiểm tra kỹ thuật, không ghi nội dung câu trả lời.

**Dùng Ollama có sẵn**

- Cài [Ollama cho Linux](https://docs.ollama.com/linux) trên cùng máy với RAPTOR nếu VPS đủ tài nguyên. Để chỉ dùng mô hình cục bộ, đặt `OLLAMA_NO_CLOUD=1` trong môi trường **dịch vụ Ollama** theo [hướng dẫn chính thức](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features). Giữ cổng 11434 chỉ nghe trên máy.
- Tải mô hình một lần bằng `ollama pull qwen3:1.7b`. Kiểm tra bằng `ollama list` và `/ai status` sau khoảng 30 giây. Không cần thêm khóa API. RAPTOR ưu tiên mô hình Ollama có sẵn trên máy.
- Để chọn mô hình khác đã có trên máy, đặt `AI_LOCAL_MODEL` trong môi trường RAPTOR rồi khởi động lại bot. Đặt `AI_LOCAL_MODEL=off` để chỉ dùng chế độ cơ bản. Khi mô hình không khả dụng hoặc trả lời quá chậm, bot vẫn nhận lệnh và trò chuyện đơn giản.
- Giữ `AI_ALLOW_EXTERNAL=false` để khóa API bên ngoài. Chỉ khi chủ VPS chủ động đặt `AI_ALLOW_EXTERNAL=true` thì Gemini và Muse mới có thể hoạt động theo cấu hình server, kể cả cài đặt đã lưu trước 1.0.49. Các dịch vụ ngoài có thể thu phí và nhận nội dung chat. Không gửi khóa trong Discord.

## RAPTOR 1.0.48 · Danh sách server, cấp độ và ví Coin

Trên **Dashboard → Chọn server**, mở **Server RAPTOR đang tham gia** để xem tổng số, tên và ID của các server hiện có bot. Tìm theo tên hoặc ID và bấm **Làm mới** để cập nhật. Danh sách chỉ hiện với chủ ứng dụng Discord hoặc chủ nhóm sở hữu ứng dụng. Nếu đặt `BOT_OWNER_ID`, chỉ tài khoản Discord có ID đó xem được. Quyền quản lý vẫn xét riêng theo từng server.

### Tài Xỉu – Đỏ son & Ngà

Mẫu A1.1 dùng nền sơn mài đỏ son, cành mai vàng và hai thẻ màu ngà. Hai bên bảng hiện **TÀI** màu xanh ngọc và **XỈU** màu đỏ son. Bấm **Luật** trên Discord hoặc **Luật chơi** trên bàn web để xem khoảng điểm. Trên bảng chung, vòng vàng đánh dấu kết quả mới nhất, ở cuối hàng lịch sử bên phải.

Bát sứ úp trên đĩa lắc nhẹ khi nhận cược, tăng tốc trong 4 giây khóa lựa chọn rồi chuyển sang 3 viên xúc xắc thật của phiên. Discord, bàn web và bản xem trước trên Dashboard dùng chung hoạt ảnh. Nếu Discord đang tắt tự phát GIF, bạn có thể chỉ thấy khung đầu.

![Bát úp trên đĩa khi khóa lựa chọn](docs/taixiu-lac.gif)

**Bảng chung và bảng riêng trên Discord** hiển thị số giây còn lại. Trong 59 giây chọn cửa, bot cập nhật số giây, tổng xu và số người qua phần chữ. Ảnh giữ nguyên để tránh nhấp nháy. Khi khóa lựa chọn, tổng xu và số người từng cửa xuất hiện trên ảnh. Nếu Discord phản hồi chậm hoặc giới hạn tốc độ, bot bỏ qua số đã trễ. Giờ khóa vẫn giữ nguyên. Bấm **Mở bàn lớn** để theo dõi đồng hồ trên web trong cả lúc chọn cửa và 4 giây lắc.

Ở chế độ **Bám cuối kênh** và **Ghim tin nhắn**, nếu bảng sẽ tròn một giờ trước khi phiên kế tiếp mở bát, bot đăng bảng mới lúc hiện kết quả và dọn bảng cũ. Link đến tin nhắn thay đổi. Muốn giữ link cố định, chọn **Giữ nguyên vị trí**. Discord có thể giới hạn việc sửa tin cũ (mã 30046).

Quản trị viên có quyền **Quản lý máy chủ** có thể bấm **Thống kê** sau khi khóa lựa chọn để xem số mốc Discord đã xác nhận, các giây bị thiếu, độ trễ và lỗi giới hạn. Nếu bot vừa khởi động lại hoặc vừa chuyển bảng, số liệu chỉ tính từ lúc bắt đầu theo dõi tin hiện tại. Discord xác nhận đã nhận bản sửa không đảm bảo mọi thiết bị đã hiển thị kịp.

Bấm **Tài**, **Xỉu** hoặc chọn mức xu rồi nhấn **Gửi** để xác nhận trước khi hết giờ. Bấm **Điểm Danh** màu xanh lá để nhận xu, mặc định 15 phút một lần. Nút này dùng chung thời gian chờ với `/diemdanh`. Dùng `/taixiu` hoặc **Ví của tôi** để mở bảng riêng, nơi bạn có thể chọn **Chữ lớn**. Chỉ bạn thấy số dư của mình.

Bảng riêng mới nhất của bạn trong mỗi server đếm cùng nhịp với bảng chung. Bảng theo dõi tối đa 5 phút và dừng sau khi hiện kết quả. Bấm **Làm mới** hoặc mở lại **Ví của tôi** để tiếp tục. Sau khi bot khởi động lại, hãy mở lại bảng riêng. Bảng chung tự khôi phục.

**Kết quả cá nhân** hiện sau khi mở bát. Bot không tự gửi tin nhắn riêng hoặc phản hồi thắng/thua trên Discord. Xem kết quả chung trên bảng; kết quả cá nhân nằm trong Ví của tôi, Thống kê và dưới bàn web. Ví dụ, đặt 500 xu và trúng thì lãi 500 xu, nhận tổng 1.000 xu gồm cả gốc. Nếu trượt, 500 xu đã trừ khi xác nhận là toàn bộ số xu mất. Bộ ba hoàn lại 500 xu. Mỗi kết quả ghi số dư sau phiên. Bạn có thể xem lại trong **Ví của tôi** hoặc **Thống kê** kể cả sau khi bot khởi động lại. Mục **Thống kê** tóm tắt 50 kết quả chung và 10 lượt riêng gần nhất.

**Lịch sử** nằm cạnh **Ví của tôi** trên bảng chung và có trong bảng cá nhân. Bot mở tin chỉ bạn thấy. Chọn một trong 50 phiên đã kết thúc, mỗi trang có tối đa 10 phiên. Bạn xem được ba mặt xúc xắc, tổng điểm, kết quả, giờ mở bát, số người và tổng xu từng cửa. Chỉ bạn thấy lựa chọn, lãi/lỗ hoặc khoản hoàn và số dư sau phiên của mình. Phiên cũ hiển thị các thông tin đã lưu.

Trên bàn web, bấm **Lịch sử** hoặc chọn trực tiếp một trong 10 ô kết quả. Dùng **Cũ hơn**, **Mới hơn** và **Mới nhất** để chuyển phiên. Khi có kết quả mới, bàn giữ nguyên phiên bạn đang xem nếu phiên đó vẫn còn trong lịch sử.

[Ảnh mẫu lịch sử phiên trên điện thoại](docs/taixiu-lich-su.png)

**Bàn lớn** mở trong trình duyệt. Đặt `KEEP_ALIVE=true` và `DASHBOARD_URL=https://bot.example.com` trong cấu hình VPS, thay bằng tên miền HTTPS thật của bot. Cấu hình `CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `SESSION_SECRET` và đăng ký chính xác địa chỉ `https://bot.example.com/dashboard/callback` trong mục OAuth2 của Discord. Khi có `RENDER_EXTERNAL_URL`, bot có thể dùng địa chỉ đó nếu thiếu `DASHBOARD_URL`. Khởi động lại bot. Nút **Mở bàn lớn** xuất hiện trên bảng chung và bảng cá nhân khi đủ cấu hình. Nếu chưa bật web, các nút trong Discord vẫn hoạt động.

Thành viên đăng nhập bằng Discord và cần quyền xem kênh, đọc lịch sử. Trang `/taixiu/<ID server>` dùng chung ví và phiên với Discord. Nhấn biểu tượng bốn góc để vào toàn màn hình nếu trình duyệt hỗ trợ. Khi dùng proxy ngược, cho phép truyền liên tục `text/event-stream` tại `/taixiu/<ID server>/events`. Bàn web đếm ngược trên thiết bị theo giờ khóa của bot. Các lượt đặt xu không đặt lại đồng hồ. Khi khóa lựa chọn, bàn chuyển sang đếm 4, 3, 2, 1 giây tới lúc mở bát. Kết quả chỉ hiện khi máy chủ đã xác nhận. Khi đổi tab, trình duyệt đọc lại trạng thái lúc bạn trở lại.

![Bàn lớn trên máy tính với dữ liệu mẫu](docs/taixiu-ban-lon.jpg)

### Thiết lập kênh và cách chơi

Trong **Dashboard → Tài Xỉu**, chọn một kênh văn bản, xem thử các trạng thái và bấm **Lưu và đăng bảng**. Hoặc người có quyền Quản lý server dùng `/taixiu` trong kênh mong muốn để tạo bảng lần đầu. Bot cần quyền xem kênh, đọc lịch sử, gửi tin, nhúng liên kết và đính kèm tệp. Khi bot khởi động, RAPTOR tự đăng ký lại danh sách lệnh. Nếu máy chủ từng tắt lệnh Tài Xỉu tên cũ, cài đặt đó vẫn áp dụng cho `/taixiu`.

- **Bám cuối kênh** chuyển bảng sau khi có tin nhắn của thành viên, tối đa một lần mỗi 30 giây. Bot chỉ dọn tin bảng cũ của chính nó. **Ghim** cần quyền Ghim tin nhắn. **Giữ nguyên vị trí** chỉ sửa tin đã đăng.
- **`/taixiu` hoặc Ví của tôi** mở bảng cá nhân. Chọn **Làm mới** để cập nhật. Kênh chung chỉ hiện số người và tổng xu hai bên. Số dư trong ví đã trừ số xu đang chờ kết quả.
- **Cách chơi**. Chọn số xu rồi xác nhận Tài hoặc Xỉu, hoặc chọn cửa trước. Nhập số nguyên từ 1 đến toàn bộ số dư, không có mức trần cố định. **Tất tay** yêu cầu xác nhận lại nếu số dư thay đổi. Mặc định 20 lượt/ngày. Các phiên tự chạy liên tục. Mặc định mỗi phiên có **59 giây chọn**, 4 giây lắc và 6 giây xem kết quả. Bàn cũ đang dùng 30 giây tự chuyển sang 59 giây từ phiên tiếp theo. Có thể đổi lại trong **Dashboard → Tài Xỉu → Thời gian chọn**. Phiên trống chỉ ghi lịch sử. Mỗi người chỉ được chọn một lần mỗi phiên. Nếu ba viên cùng mặt, bot hoàn xu. Các kết quả khác từ 4–10 là Xỉu, 11–17 là Tài. Thắng nhận lại gốc cộng lãi bằng số đã chọn. Thua mất số đã chọn.
- **`/coin`** mở ví riêng của mỗi người trong từng server. Số dư khởi điểm là 5.000 Coin, dùng chung cho Tài Xỉu, nhiệm vụ, cửa hàng, gacha và quà tặng. Khi gỡ bàn chơi, ví và điểm danh vẫn hoạt động. Quản trị viên có thể tắt từng lệnh trong **Quản lý lệnh**.
- **`/diemdanh`** và nút Điểm Danh dùng chung thời gian chờ, mặc định 15 phút. Mỗi lượt nhận cố định 100 Coin. Nhiệm vụ điểm danh tự thưởng thêm 30 Coin ở lượt đầu mỗi ngày. Mốc ngày là 0 giờ Việt Nam, thời gian chờ không đặt lại khi sang ngày hoặc khởi động lại.
- Trong **Dashboard → Tài Xỉu**, chọn **Tiền tệ** để đổi nhãn Coin, Xu, ¥ hoặc VND. Số dư giữ nguyên. Phần **Điểm danh** cho nhập số Coin và số phút nguyên dương, kể cả trên 150 Coin. Bấm **Lưu điểm danh** để áp dụng riêng phần này ngay giữa phiên. Server đã lưu chế độ giảm dần vẫn giữ cấu hình cũ.
- Với **Giảm dần và thưởng chuỗi**, lượt 1–4 nhận đủ mức cơ sở, lượt 5–8 nhận một nửa, từ lượt 9 nhận một phần mười. Làm tròn xuống, tối thiểu 1 Coin. Lượt đầu ngày cộng thêm 10 Coin cho mỗi ngày liên tiếp sau ngày đầu tiên, tối đa 60 Coin.
- **`/quests`** tự thưởng 50 Coin khi đủ 20 tin nhắn và 50 Coin khi đủ 15 phút thoại. **`/coin` → Kiếm Coin** cho nhận thêm một lần mỗi ngày 100 và 150 Coin tương ứng. Nhiệm vụ thoại cần bật cấp độ, XP thoại và đặt XP/phút lớn hơn 0. Kênh AFK và tự tắt nghe không được tính.
- **`/tangcoin nguoi_nhan:@Minh so_coin:500`** và **`/giveaway coin so_coin:500 winners:3 duration:10m`** dành cho chủ server và người có quyền Administrator. Tối đa 5 giveaway Coin đang chạy mỗi server và 20 người trúng mỗi lần. Người tổ chức không tham gia rút thăm.

![Bản mẫu bảng cá nhân có số dư ở cạnh dưới](docs/taixiu-vi.webp)

### Chuyển credits cũ sang Coin

Lệnh `/credits` đã gỡ. Việc cập nhật mã nguồn không tự chuyển số dư. Script chuyển credits sang Coin theo tỉ lệ 1:1 trong từng server rồi đặt số dư credits cũ về 0. Ví chưa từng mở được tạo với 5.000 Coin trước khi cộng. Coin là điểm ảo trong server, không quy đổi thành tiền thật.

1. Nếu bản 1.0.47 từng bị ngắt giữa lúc chuyển, đối chiếu số dư với bản sao lưu trước khi chạy lại. Bản cũ không có biên nhận khi đã cộng Coin nhưng chưa xóa credits. Nếu đã chuyển xong, không cần chạy lại.
2. Kiểm tra nguồn dữ liệu bot đang dùng. Từ thư mục dự án, chạy `node scripts/migrate-credits-to-coin.js --dry-run` để xem số người và số Coin dự kiến. Khi có `MONGODB_URI`, script dùng MongoDB và dừng nếu kết nối lỗi. Thêm `--data-dir /duong-dan/ban-sao` để chỉ dùng JSON trong bản sao có `social.json` và thư mục `casino`.
3. Dừng bot và sao lưu cả nguồn credits lẫn ví trước khi ghi thật. Đối chiếu lại bản chạy thử rồi chạy cùng lệnh với cùng nguồn dữ liệu, bỏ `--dry-run`. Kiểm tra lại bằng `--dry-run`, xác nhận không còn credits chờ chuyển rồi khởi động bot. Từ 1.0.48, biên nhận lưu cùng ví giúp tiếp tục khi bị gián đoạn mà không cộng lại.

**Chuỗi Tài và Xỉu** tính theo các phiên liên tiếp cùng cửa trong từng server, kể cả phiên trống. Đổi cửa hoặc ra Bộ ba sẽ ngắt chuỗi. Xác suất ra Bộ ba luôn là 6/216 (khoảng 2,78%). Phiên đầu tiên và phiên ngay sau Bộ ba có xác suất ra Tài và Xỉu bằng nhau, mỗi cửa 105/216.

| Số phiên liên tiếp cùng cửa | Tỷ lệ chuỗi kết thúc ở độ dài này | Xác suất lặp thêm nếu đã đạt độ dài này |
|---|---:|---:|
| 1 | 50% | 50% |
| 2 | 30% | 40% |
| 3 | 15% | 25% |
| 4 | 4% | 20% |
| 5 | 1% | 0% |

Bot dùng lịch sử để điều chỉnh xác suất trước khi chốt ba viên xúc xắc. Tổng điểm khớp với kết quả và từng tổ hợp trong cùng một cửa có cơ hội ngang nhau. Sau 5 phiên cùng cửa, phiên kế tiếp chỉ có thể ra cửa kia (97,22%) hoặc Bộ ba (2,78%). Người chọn cửa kia khi đó chỉ có thể thắng hoặc hoàn xu. Số người và số xu đã chọn không ảnh hưởng đến kết quả.

Dữ liệu được ghi theo server vào collection `casino_tables` hoặc `data/casino/<guildId>.json` theo chế độ lưu của bot. Dùng một tiến trình nếu lưu JSON. Khi sao lưu VPS cần giữ thư mục dữ liệu này hoặc bản sao MongoDB. File xuất cài đặt Dashboard không chứa ví và lịch sử giao dịch. Không cần cài thêm thư viện.

## RAPTOR 1.0.24 · Trang chủ và Dashboard

- Tại `/`, chọn một trong năm cảnh để đổi nền trang giới thiệu. Lựa chọn này chỉ có tác dụng trên trang đang mở. Giao diện bảng nhạc và bảng vai trò trong Discord vẫn được chọn riêng.
- Bấm **Mở Dashboard** để đăng nhập nếu cần. Tại `/dashboard`, lọc **Đã có bot** hoặc **Chưa mời**. Nút **Mời bot** mở Discord ở tab mới và chọn sẵn server. Kiểm tra quyền trước khi xác nhận. Trở về trang chọn server để quản lý sau khi mời.
- Trong server, nhấn **Ctrl + K** hoặc **⌘ + K** rồi gõ `chao mung`, `nhac`, `role` hoặc `xp`. Dùng phím mũi tên và Enter để mở, Esc để đóng. Trên điện thoại, ô tìm kiếm và nút mở menu nằm cùng một hàng.
- **Tổng quan** hiển thị trạng thái bot tại lần tải gần nhất. Nút làm mới chỉ cập nhật số liệu. Các công tắc nhanh lưu ngay, không lưu kèm nội dung đang soạn ở mục khác.
- **Quản lý lệnh** cho phép tìm theo tên, nhóm và mô tả. Bấm **Lưu** để áp dụng mọi lựa chọn, kể cả lệnh đang bị bộ lọc ẩn.

## Soạn tin và bảng chọn vai trò

- Trong **Chào mừng**, chọn kênh, viết nội dung rồi mở **Logo, ảnh lớn và màu viền**. Dán link ảnh trực tiếp, ưu tiên HTTPS có thể xem công khai, vào **Logo góc phải** hoặc **Ảnh lớn**. Logo chỉ thay hình nhỏ trong tin nhắn. Đổi ảnh đại diện của bot là thao tác riêng của chủ bot, áp dụng cho mọi server.
- Chọn **Viền hồng + dải cầu vồng** để thử kiểu lời chào gọn. Mẫu này tắt thẻ tự vẽ, bật dải màu và thêm 🔥, ✅ nếu chưa có cảm xúc. Ảnh lớn thay dải màu. Các nút biến như `{member}`, `{count}`, `{role}` chèn nội dung tại con trỏ. Để trống lời chào để dùng mẫu có sẵn.
- Bản xem trước dưới mỗi mục cập nhật trong lúc soạn. Bấm **Điện thoại** để thu nhỏ. Tên, thời gian và dữ liệu của sự kiện tương lai chỉ là minh họa. Liên kết ảnh cần truy cập được từ Discord. Nếu ảnh lỗi, kiểm tra link hoặc quyền xem ảnh.
- **Lưu** ở Chào mừng và Tạm biệt chỉ lưu cấu hình. **Gửi thử lên Discord** đăng tin thật theo cấu hình đã lưu. Các nút ghi rõ đăng, gửi hay cập nhật bảng tác động ngay đến kênh đã chọn. Với nhạc, lưu cài đặt trước khi tạo bảng.
- Trong **Vai trò**, tạo hoặc chọn bảng, chọn kênh, kiểu chọn và giao diện. Thêm role, emoji, nhãn và ghi chú rồi bấm **Lưu và đăng bảng**. Bảng cũ dùng Cổ điển cho đến khi bạn đổi. Có thể chọn giao diện bằng `/rolepanel create` hoặc `/rolepanel edit` với tùy chọn `theme` và thêm ghi chú bằng `/rolepanel add` với `note`. Cấp quyền Quản lý vai trò và đặt role bot cao hơn các role cần cấp.

## Phòng nhạc

![Bốn thẻ nhạc được dựng bằng mã của bot](assets/music/preview.webp)

1. Trong một kênh văn bản dành riêng cho nhạc, quản trị viên chạy `/musicboard setup`. Bot cần quyền xem kênh, gửi tin, nhúng liên kết và đọc lịch sử. Cấp thêm quyền đính kèm tệp để hiển thị ảnh. `/musicboard status` xem kênh, `/musicboard remove` tắt bảng và nhận bài bằng tin nhắn.
2. Vào voice rồi gửi tên bài hoặc liên kết vào kênh đó. Cần bật **Message Content Intent** trong Discord Developer Portal để bot đọc được tên bài. Bot lấy kết quả đầu tiên. Dùng **Tìm bài** hoặc `/play` để xem danh sách lựa chọn. AutoMod và các giới hạn lệnh vẫn áp dụng.
3. Dùng `/theme` để chọn Galaxy Neon, RAPTOR Gaming, Tokyo Night (Shibuya hoặc Tokyo Rain), Anime Sakura hoặc **05 · Tokyo Arcade**. Galaxy Neon vẫn là mặc định. Các server đang dùng giao diện cũ giữ nguyên lựa chọn và bố cục. Bảng chung tự cập nhật và dùng lại tin nhắn đã lưu khi khởi động.
4. Trong Dashboard → **Phòng nhạc**, quản trị viên có thể phát bài trước, tạm dừng, tiếp tục, bỏ qua, đổi âm lượng hoặc ngắt voice. Kéo thả hoặc bấm ↑ ↓ để đổi thứ tự trong 100 bài chờ đầu. Khi danh sách thay đổi, tải lại thứ tự trước khi thử tiếp. Tab hiển thị CPU, RAM, ping theo mẫu 5 giây khi đang mở, trạng thái dịch vụ, sự cố gần đây và gợi ý xử lý.

### 05 · Tokyo Arcade

![Mèo DJ giữa phố Tokyo](assets/music/arcade.webp)

Quản trị viên chọn `/theme` → **05 · Tokyo Arcade**, hoặc vào **Dashboard → Phòng nhạc → Thiết lập → Giao diện** để xem trước rồi bấm **Lưu cài đặt nhạc**. Mở `/nowplaying` hoặc xem bảng chung đã tạo bằng `/musicboard setup`.

- Khi chờ, dùng **Tìm bài**, **Radio** hoặc **Playlist**. Khi phát, ba nút chuyển thành **Tạm dừng** (hoặc **Phát tiếp**), **Tiếp** và **Thêm bài**.
- Menu dưới thẻ có chú thích từng thao tác. Khi đang phát, mở menu để xem hàng chờ, chỉnh âm lượng, lưu bài, mở EQ hoặc dừng và rời voice.
- Nếu thiếu quyền đính kèm tệp, bot vẫn hiển thị thông tin bằng chữ và giữ các nút điều khiển.

### Dashboard → Phòng nhạc

Đăng nhập Discord với quyền **Quản lý máy chủ** rồi chọn server. Các mục có ghi chú ngay cạnh thao tác.

| Mục | Chức năng |
| --- | --- |
| Điều khiển | Điều chỉnh âm lượng, bài trước và tiếp theo, sắp xếp, gỡ, trộn, xóa hàng chờ, vote, hẹn giờ, tua, EQ, lặp, tự phát và lời đồng bộ hoặc lời tĩnh. |
| Tìm bài & AI DJ | Tìm theo tên, dùng tiền tố `sc ` để tìm SoundCloud, dán link bài YouTube hoặc SoundCloud, chọn gợi ý theo tâm trạng, bật/tắt radio. Kết quả tìm kiếm dùng trong 5 phút và gắn với tài khoản, server hiện tại. |
| Thư viện | Playlist chung, ghim, yêu thích, playlist cá nhân và lịch sử. Phát một bài hoặc cả playlist. Dữ liệu cá nhân gắn với tài khoản Discord đăng nhập. |
| Xếp hạng | Xem thứ hạng cá nhân, huy hiệu, thời gian nghe, bài nổi bật và Wrapped theo tháng. |
| Thiết lập | Tạo, chuyển, mở hoặc gỡ bảng Discord. Xem trước và lưu giao diện, chọn DJ, bỏ phiếu, giới hạn bài, chặn trùng và Voice 24/7. |
| Hệ thống | Chẩn đoán nguồn nhạc, công cụ âm thanh, quyền voice, biểu đồ tài nguyên, tình trạng dịch vụ và gợi ý xử lý lỗi. |

Để yêu cầu nhạc, bật radio, lưu bài hoặc bỏ phiếu, vào voice bằng tài khoản đã đăng nhập và ở cùng phòng với bot nếu bot đang kết nối. Nút **Tiếp** là thao tác quản trị trực tiếp. **Bỏ phiếu** dùng chung số phiếu với Discord. Web hỗ trợ phát bài YouTube và SoundCloud. Dùng `/play` trong Discord cho tệp âm thanh trực tiếp.

### Lệnh trên Discord

| Lệnh | Cách dùng |
| --- | --- |
| `/musicsettings` | Cần quyền Quản lý máy chủ. Mặc định chặn bài trùng và giới hạn 5 bài chờ mỗi người. `limit:0` tắt giới hạn, `duplicates:false` cho phép trùng. DJ và quản trị viên được miễn. Có thể chỉnh tại Dashboard. |
| `/musicsettings dj:@DJ` | Giới hạn các thao tác điều khiển cho DJ và quản trị viên. Người nghe vẫn có thể yêu cầu nhạc và bỏ phiếu. Chọn @everyone để bỏ vai trò DJ. |
| `/voteskip` | Cần quá nửa số người thật trong cùng phòng. `/skip` và nút Tiếp chuyển sang bỏ phiếu với người thường khi có vai trò DJ hoặc `vote:true`. |
| `/sleep minutes:30` | Dừng nhạc và rời voice sau 30 phút. Cho phép 1–720 phút, 0 để hủy. Bỏ trống để xem giờ hẹn. `/musicsettings stay:true` giữ bot trong phòng khi hết bài hoặc vắng người, cho đến khi ngắt hoặc hết hẹn. Mặc định tắt. |
| `/previous` và `/lyrics` | Phát lại bài trước hoặc xem lời theo tiến trình (mỗi 3 giây, tối đa 13 phút). Nếu LRCLIB thiếu mốc đồng bộ, bot thử lời tĩnh từ lyrics.ovh. |
| `/aidj` | Chọn tâm trạng rồi chọn một gợi ý để tìm. Gọi AI khi server bật Gemini, có khóa và cho phép dùng AI. Chỉ gửi tâm trạng đã chọn. Có danh sách dự phòng khi AI tắt hoặc gặp lỗi. |
| `/shared` và `/pin` | Mỗi server có một playlist chung và một danh sách ghim, tối đa 25 bài mỗi loại. `add` lưu bài hiện tại, `list` chọn phát, `remove` gỡ bài của mình. DJ hoặc quản trị có thể gỡ bài của người khác. Nếu đặt DJ thì chỉ DJ và quản trị được ghim. `/shared play` thêm cả danh sách theo giới hạn hàng chờ. |
| `/musicrank` và `/wrapped` | Huy hiệu theo tổng giờ nghe và tổng kết server theo tháng. Ví dụ `/wrapped month:2026-12`. Dữ liệu tháng bắt đầu từ 1.0.19, giữ ba tháng hoạt động gần nhất theo múi giờ server. |

Xem [ghi chú từng bản](CHANGELOG.md). Khi bot khởi động, cơ chế đăng ký lệnh sẵn có sẽ kiểm tra thay đổi. Giữ thư mục `assets/music` cùng mã nguồn để có ảnh và phông tiếng Việt.

## Bảng điều khiển RAPTOR

Gõ `/help` rồi nhấn Enter để mở ba bảng C3 trong một phản hồi riêng. Mỗi lệnh thuộc một bảng duy nhất.

- **Hướng dẫn lệnh** (xanh) gồm tiện ích, cấp độ, hỗ trợ, giveaway, quản trị, AI và hệ thống.
- **Giải trí** (hồng) gồm nhạc, thư viện nhạc, trò chơi và cộng đồng. Bấm nhanh **Phát nhạc**, **Tài Xỉu**, **Liêng**, **Nhiệm vụ**.
- **Ví của tôi** (vàng) gồm `/coin`, `/diemdanh`, `/chuyencoin`, `/shop` và `/tangcoin` dành cho quản trị viên. Bấm **Điểm danh**, **Chuyển Coin** hoặc **Mở ví**. Số dư dùng chung với Tài Xỉu. Bảng riêng mới nhất tự cập nhật khi thay đổi số dư hoặc đơn vị tiền trong tối đa 10 phút, đến khi mở bảng khác. Chọn **Làm mới số dư** để đọc lại ví của bạn trên server này.

Số dư, phần thưởng, nút chuyển và biểu mẫu chuyển trên Discord dùng đơn vị server chọn trong Dashboard → Tài Xỉu (Coin, Xu, ¥ hoặc VND). Đổi nhãn giữ nguyên giá trị, tên lệnh và tham số.

Chọn nhóm để liệt kê lệnh, chọn lệnh để xem hướng dẫn mà không chạy lệnh. Các nhóm và nút ẩn theo quyền, kênh và cấu hình server. Nếu thiếu quyền gửi ảnh, bot dùng tiêu đề chữ.

Các tính năng khác vẫn mở bằng lệnh, ví dụ `/nowplaying`, `/favorite list`, `/rank` và `/shop list`.

| Mục | Cách sử dụng |
| --- | --- |
| Bảng Nhạc | `/nowplaying`. Bảng gần nhất tự cập nhật mỗi 15 giây trong 10 phút. Mở lại bảng để tiếp tục. |
| Tua và hiệu ứng | `/seek` nhận giây, MM:SS hoặc HH:MM:SS. `/equalizer` có Bass Boost, Nightcore, Slowed, Karaoke và Âm gốc. Đổi EQ ngay trong lúc phát trên Discord hoặc Dashboard. Chọn Âm gốc để tắt hiệu ứng. Karaoke giảm âm ở giữa hai kênh, nên mức giảm giọng hát tùy bản thu. |
| Tủ nhạc | `/favorite add` lưu bài hiện tại. `/favorite list` phát lại, `/favorite remove` bỏ một bài. Tối đa 25 bài cho mỗi người trong mỗi server. |
| Radio | `/radio` chọn 1 trong 8 thể loại SoundCloud. Radio ưu tiên hàng chờ, tắt lặp và chỉ hoạt động khi còn người nghe. Tắt bằng lựa chọn **Tắt radio** hoặc ngắt voice. Cài đặt `/autoplay` độc lập. |
| Thống kê | `/musicstats` đếm lượt, thời gian phát và ước tính thời gian nghe theo mẫu 10 giây từ 1.0.15. Lưu tối đa 500 bài và 2.000 người trong bảng xếp hạng mỗi server. |
| Chẩn đoán nhạc | `/musiccheck` đọc thử phần đầu âm thanh YouTube của video mẫu 0909mbJpvGY, thử tìm SoundCloud, kiểm tra chương trình và trạng thái voice. Kết quả nguồn lưu 60 giây. Kiểm tra không phát âm thanh vào phòng. |
| Hệ thống | `/botstatus` hiển thị CPU tiến trình theo một lõi, RAM, ping, thời gian chạy và kho dữ liệu. `/changelog` xem năm bản gần nhất. |
| Quản lý máy chủ | `/diagnose` kiểm tra thêm tác vụ nền và cấu hình AI. `/errorlog` hiện lỗi hệ thống trong phiên và lỗi nhạc gần đây của server, chỉ hiển thị nhóm lỗi. |
| Bảo trì | `/maintenance` xem trạng thái hoặc bật/tắt một nhóm lệnh trong server. AI bảo trì sẽ ngừng nhận câu hỏi mới và bỏ qua câu trả lời đang chờ. `/disconnect` và `/musiccheck` vẫn dùng được nếu được bật trên Dashboard. |
| AI Chat | `/ai status` xem nhà cung cấp. `/ai reset` xóa ngữ cảnh hội thoại trong bộ nhớ của kênh hiện tại, giữ tin nhắn Discord và các kênh khác. |

Tủ nhạc và thống kê lưu trong MongoDB khi bot đã chọn Mongo lúc khởi động,
hoặc `data/music-library.json` với chế độ JSON. Không cần thêm khóa API.
Bộ giám sát thử chạy lại riêng các tác vụ thất bại và tránh chạy chồng.
Khi có lỗi nghiêm trọng, bot thử gửi tin riêng cho chủ ứng dụng, tối đa
một lần mỗi 15 phút cho cùng loại lỗi. Có thể xem trạng thái bằng
`/diagnose` nếu chủ ứng dụng tắt tin nhắn riêng.

## ✨ Chức năng

### Cơ bản
| Nhóm | Lệnh | Mô tả |
|------|------|-------|
| utility | `/ping` | Đo độ trễ bot |
| utility | `/help` | Liệt kê tất cả lệnh |
| utility | `/serverinfo` | Thông tin server |
| utility | `/userinfo [user]` | Thông tin người dùng |
| utility | `/avatar [user]` | Xem avatar |
| moderation | `/ban <user> [lydo]` | Ban member |
| moderation | `/kick <user> [lydo]` | Kick member |
| moderation | `/timeout <user> <phut> [lydo]` | Mute tạm thời |
| moderation | `/unban <user_id>` | Gỡ ban |
| moderation | `/clear <soluong>` | Xóa 1–100 tin nhắn |
| fun | `/say <noidung>` | Bot nhắc lại |
| fun | `/poll <cauhoi> <lua-chon>` | Tạo bình chọn (VD: `Có|Không`) |

### 🎵 Nhạc (cần vào kênh voice trước)
Vào voice rồi dùng:
- `/play <bài>` — phát nhạc YouTube / SoundCloud / link trực tiếp
- `/queue`, `/nowplaying`, `/skip`, `/pause`, `/resume`
- `/volume <0-100>`, `/loop <off/track/queue/autoplay>`, `/shuffle`, `/disconnect`
- Lưu ý: YouTube hay chặn bot. Nếu lỗi, thêm `YOUTUBE_COOKIE` trong `.env` (xem `.env.example`), hoặc thử link SoundCloud hay mp3 trực tiếp.

### 🎉 Giveaway (nút tham gia, tự quay, giữ được khi restart)
- `/giveaway start <giai> <thoigian> [nguoithang]` — VD thời gian: `30s`, `10m`, `2h`, `1d`
- Member nhấn nút **Tham gia** trên tin nhắn giveaway
- `/giveaway end <message_id>` — kết thúc sớm
- `/giveaway reroll <message_id>` — roll lại
- Dữ liệu lưu ở `data/giveaways.json`, restart bot vẫn tự quay đúng giờ.

### 🏆 Level / XP

- Cấp độ mặc định **tắt** cho cả chat và thoại. Server đã lưu lựa chọn bật vẫn giữ nguyên. Tắt hệ thống không xóa XP cũ và tạm dừng cập nhật bảng xếp hạng.
- Người có quyền **Quản lý server** vào **Dashboard → Cấp độ**, bật **Hệ thống cấp độ**, bật **Thông báo khi lên cấp**, chọn **Kênh thông báo lên cấp** rồi lưu. Để tính XP mà không gửi tin, chọn **Không gửi thông báo**.
- Bot chỉ báo lên cấp trong kênh đã chọn của chính server đó. Nếu bỏ chọn, kênh bị xóa hoặc bot mất quyền xem hay gửi tin, bot im lặng. Không gửi sang kênh chat hoặc DM.
- `/rank` và `/leaderboard show` chỉ hiện kết quả cho người dùng lệnh. Bảng xếp hạng tự cập nhật có kênh riêng do quản trị viên đặt qua Dashboard hoặc `/leaderboard setup`.

### 🎫 Ticket
1. Set (tùy chọn) trong `.env`: `TICKET_CATEGORY_ID` (category chứa ticket), `TICKET_STAFF_ROLE_ID` (role staff)
2. `/ticket setup` trong kênh #hỗ-trợ → bot gửi bảng **Tạo ticket**
3. Member nhấn nút → bot tạo kênh riêng `ticket-ten`
4. Staff nhấn **Nhận ticket**, xong nhấn **Đóng ticket** (hoặc `/ticket close`)

### 🛡️ Log chi tiết (cần `LOG_CHANNEL_ID`)
Tự log vào 1 kênh:
- Xóa / sửa tin nhắn (kèm nội dung trước–sau)
- Member vào / rời, vào–rời–chuyển voice
- Ban / unban, kick/timeout/clear, mở/đóng ticket, xóa từ cấm

## 📁 Cấu trúc

```
src/
  index.js            ← chạy bot, khởi tạo Player nhạc, tự load commands + events
  deploy-commands.js  ← đăng ký lệnh slash (npm run deploy)
  config.js           ← đọc .env
  keepAlive.js        ← webserver giữ online
  commands/
    utility/ moderation/ fun/
    music/play.js, skip.js, stop.js, queue.js, nowplaying.js, pause.js, resume.js, volume.js, loop.js, shuffle.js
    giveaway/giveaway.js
    level/rank.js, leaderboard.js
    ticket/ticket.js
  events/
    ready.js, interactionCreate.js (lệnh + nút),
    messageCreate.js (lọc từ cấm + XP),
    messageDelete.js, messageUpdate.js, voiceStateUpdate.js,
    guildMemberAdd.js, guildMemberRemove.js, guildBanAdd.js, guildBanRemove.js
  utils/
    embeds.js, logger.js, levels.js, giveaways.js, tickets.js
data/                 ← levels.json, giveaways.json, tickets.json (tự tạo)
```

## 🚀 Cài đặt

### 1. Tạo bot
1. https://discord.com/developers/applications → New Application
2. Tab **Bot** → Reset Token → copy token
3. Bật intent: `SERVER MEMBERS`, `MESSAGE CONTENT`
4. **OAuth2 → URL Generator**: scopes `bot` + `applications.commands`, quyền `Administrator` (test) → mời bot
5. Lấy `CLIENT_ID` (General Information) và `GUILD_ID` (chuột phải server → Copy ID, cần bật Developer Mode)

### 2. Chạy
```bash
npm install
copy .env.example .env
# dán DISCORD_TOKEN, CLIENT_ID, GUILD_ID (+ LOG_CHANNEL_ID, YOUTUBE_COOKIE nếu có)
npm run deploy
npm start
```

### 3. Bật nhạc voice
- Trong Developer Portal không cần thêm gì, chỉ cần bot có quyền Connect/Speak trong kênh voice.
- Trên VPS Linux cài ffmpeg hệ thống nếu `ffmpeg-static` lỗi: `sudo apt install ffmpeg`.
- Deploy Render/Railway: start command `node src/index.js`.

## 🌙 Chạy 24/24
- **Railway/Render**: push GitHub → deploy, thêm biến môi trường như `.env`, `KEEP_ALIVE=true`. Xóa `GUILD_ID` để lệnh hiện global (~1h).
- **VPS + PM2**: `pm2 start ecosystem.config.js` → `pm2 save` → `pm2 startup`
- **Docker**: `docker build -t discord-bot .` → `docker run -d --restart always --env-file .env -p 3000:3000 discord-bot`
- **UptimeRobot**: ping `https://<app>/health` mỗi 5 phút.

## ➕ Thêm lệnh/event mới
- Lệnh: copy `src/commands/_mau.js.example` → `src/commands/<nhóm>/ten.js`, sửa, `npm run deploy`, restart.
- Event: tạo `src/events/ten.js` export `{ name, execute }`, restart là tự load.

## 🛟 Lỗi thường gặp
- **Lệnh không hiện:** chưa `npm run deploy`, thiếu scope `applications.commands` → mời lại. Lệnh global chờ ~1h, lúc dev để `GUILD_ID`.
- **Nhạc lỗi/No results:** YouTube chặn IP host free. Thêm `YOUTUBE_COOKIE`, hoặc dùng SoundCloud/link mp3.
- **Bot không vào voice:** thiếu quyền Connect/Speak, hoặc thiếu intent `GuildVoiceStates` (code đã bật sẵn).
- **`Used disallowed intents`:** bật Members + Message Content intent trên portal.
- **Không log:** chưa set `LOG_CHANNEL_ID`, bot không có quyền xem/gửi kênh log.
