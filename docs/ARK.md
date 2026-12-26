# Quản lý máy chủ ARK

RAPTOR 1.0.73 dùng ARK ASA Manager 1.1.22 cho hai hồ sơ riêng `ark-the-island` và `ark-ragnarok`. Bật một map mỗi lần. Chỉ bật quản lý sau khi đã ghim một chủ và một server.

## Phân quyền

| Tài khoản Discord | Dashboard ARK | Điều khiển trên web | Lệnh và nút Discord |
|---|---|---|---|
| Chủ được ghim bằng ID, còn trong server chỉ định | Có | Có | Có |
| Administrator của đúng server | Chỉ xem | Không | Không |
| Thành viên server được chủ cấp ID | Chỉ xem | Không | Không |
| Chỉ có Manage Server, hoặc chỉ quản trị server khác | Không | Không | Không |

RAPTOR kiểm tra lại tư cách thành viên trên Discord khi mở trang và gọi API. Quyền xem gồm chỉ số, trạng thái, tên người chơi và thông tin cấu hình giới hạn. Quyền cấp theo ID tách riêng với Administrator. Nếu thu hồi ID của người vẫn giữ Administrator, họ vẫn có quyền xem theo vai trò. Khi Discord không xác minh được thành viên, yêu cầu bị từ chối.

## Thiết lập một lần

1. Mở **Chọn server → Quản lý máy chủ ARK**. Nếu thiếu cấu hình, chỉ chủ bot có thể chọn một server của chính mình. Sau lần đầu, server đã ghim không đổi được qua web. Để cấu hình thủ công, đặt `ARK_OWNER_ID` bằng Discord User ID của chủ và `ARK_GUILD_ID` bằng ID server Discord duy nhất. Nếu để trống, bot lấy `BOT_OWNER_ID` và `GUILD_ID` tương ứng. Có thể dùng hai biến ARK riêng khi bot chạy lệnh toàn cục. Lưu cấu hình bí mật ngoài Git, rồi khởi động lại RAPTOR. Nếu đã tắt tự triển khai slash, dùng `npm run deploy`.
2. Bật Dashboard đăng nhập Discord và dùng HTTPS Tailscale Serve tại tên miền của RAPTOR. Giới hạn truy cập cổng nội bộ của ứng dụng cho proxy đáng tin cậy. Cho phép VPS ARK truy cập HTTPS đến tên miền đó trong tailnet. Cài hoặc đồng bộ ARK ASA Manager 1.1.22 trên VPS chạy systemd.
3. Mở **Chọn server → Quản lý máy chủ ARK → Kết nối VPS ARK → Tạo mã ghép nối**. Sao chép mã riêng tư, có hiệu lực 5 phút và dùng được một lần.
4. Trong ARK ASA Manager, mở **Giám sát → Ghép nối RAPTOR** bằng tài khoản chủ VPS. Dán mã, kiểm tra tên miền và hai ID rồi xác nhận. Dịch vụ trên VPS ARK gọi ra HTTPS. RCON vẫn nội bộ. Không gửi mã vào kênh Discord.
5. Gõ `/ark panel` trong kênh riêng. Ai đọc được kênh sẽ thấy ảnh trạng thái tài nguyên và số lượng người chơi. Chỉ chủ dùng được nút. Xóa tin nhắn bảng cũ trước khi đổi kênh. Dùng **Quyền xem Dashboard** để thêm hoặc thu hồi User ID.
6. Khi ngừng dùng, ngắt kết nối trong Dashboard RAPTOR và ngắt ghép nối trong ARK ASA Manager. Nếu đổi chủ hoặc server, ghép nối lại. Không đăng tệp `data/ark.json`, tệp riêng của dịch vụ hoặc các bản sao lưu lên Git.

## Vận hành

Bảng A1 làm mới mỗi 30 giây. Chọn map chỉ đổi bản đồ đang xem. Dùng **Đổi map** để chuyển game trong cụm luân phiên đã cấu hình. Kiểm tra **Nhật ký thao tác** nếu kết nối bị gián đoạn. `/ark status`, `/ark players`, `/ark mods` và `/ark settings` trả lời riêng cho chủ. Bật/tắt mod đã có trong thư viện tại tab Mod trên Dashboard.

Lệnh dừng, khởi động lại, chuyển map và thay đổi mod cần xác nhận trong 45 giây. Lệnh chưa giao hết hạn sau 60 giây. Sau 90 giây không có số liệu mới, RAPTOR ẩn số cũ và chặn thao tác. Dịch vụ chỉ nhận các tác vụ đã định sẵn và kiểm tra lại người chơi trước khi ngắt game. Không có lệnh shell hay RCON tùy ý. Nếu tác vụ đã được nhận mà mất phản hồi, kiểm tra VPS trước khi yêu cầu lại.
