# Bot ARK ASA 1.0.0

Bot Discord độc lập cho The Island và Ragnarok. Bản này có bảng A1, Dashboard, phân quyền, theo dõi tài nguyên và giao tiếp với ARK ASA Manager 1.1.22 qua Tailscale. Bot không cần cơ sở dữ liệu, mã nguồn hay token của RAPTOR.

## Chạy thử trên máy tính

Dùng Node.js 22.12 trở lên. Giải nén mã nguồn vào thư mục mới. Với PowerShell, chạy trong thư mục đó.

```powershell
npm ci
npm test
Copy-Item .env.example .env
```

Chỉ sao chép tệp mẫu lần đầu. Trong [Discord Developer Portal](https://discord.com/developers/applications), tạo ứng dụng riêng và cài bot vào server của bạn với phạm vi `bot` và `applications.commands`. Cấp quyền xem kênh, gửi tin nhắn, đính kèm tệp và đọc lịch sử tại kênh quản lý. Bot không cần Administrator.

Điền các giá trị trong `.env` trên máy chạy bot. Không chia sẻ token, mã ghép nối hoặc tệp dữ liệu. Không chép `.env` hay thư mục `data` từ RAPTOR.

| Biến | Giá trị |
|---|---|
| ARK_BOT_TOKEN | Token của bot mới |
| ARK_CLIENT_ID | Application ID của ứng dụng mới |
| ARK_OWNER_ID | User ID Discord của bạn |
| ARK_GUILD_ID | ID server Discord duy nhất được phép điều khiển |
| ARK_ORIGIN | Địa chỉ HTTPS Tailscale riêng của bot, dạng `https://ark.example.ts.net`, không có dấu gạch cuối |
| ARK_CLIENT_SECRET | Client Secret trong OAuth2 của ứng dụng mới |
| ARK_SESSION_SECRET | Chuỗi ngẫu nhiên riêng, tối thiểu 32 ký tự |
| ARK_PORT | Cổng nội bộ, mặc định 8798 |

Chạy `npm start`. Để trống ARK_ORIGIN nếu chỉ thử đăng ký lệnh Discord. Khi đó Dashboard và đường truyền đến game đều tắt. Để dùng dữ liệu thật, thiết lập đầy đủ bước tiếp theo.

## Dashboard và máy chủ game

1. Dùng Tailscale Serve tại tên máy riêng, chuyển HTTPS đến `http://127.0.0.1:8798`. Giữ nguyên địa chỉ Host và chuyển tiếp giao thức HTTPS. Không thay proxy của RAPTOR. Chỉ cho thiết bị cần dùng truy cập địa chỉ này trong tailnet.
2. Trong OAuth2 của ứng dụng mới, đăng ký URL chuyển hướng bằng ARK_ORIGIN nối với `/dashboard/callback`. Có thể tạo khóa phiên tại máy chạy bot bằng `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Điền đủ biến, khởi động lại rồi mở `/dashboard` và đăng nhập Discord.
3. Tại **Kết nối VPS ARK**, tạo mã dùng một lần, hiệu lực 5 phút. Mở **Giám sát → Ghép nối RAPTOR** trong ARK ASA Manager 1.1.22. Đây là tên chức năng trong Manager phiên bản cũ. Kiểm tra tên máy mới và hai ID trước khi ghép lại. Không mở RCON ra ngoài.
4. Chạy `/ark status` trước, sau đó dùng `/ark panel` trong kênh riêng. Bảng A1 làm mới mỗi 30 giây. Người xem kênh có thể thấy tài nguyên và số người chơi. Chỉ chủ đã cấu hình được dùng lệnh và nút. Administrator của server đó và thành viên được cấp ID chỉ được xem Dashboard. Cấp lại quyền xem nếu cần.
5. Chỉ chạy một tiến trình cho mỗi token. Dừng bản thử trên máy tính trước khi chuyển sang VPS. Phiên web lưu trong bộ nhớ và hết hiệu lực khi khởi động lại. Giữ riêng `data/ark.json` của bot mới.

## Vận hành

Lệnh `/ark players`, `/ark mods` và `/ark settings` trả lời riêng. Chọn map trên bảng chỉ đổi thông tin hiển thị. Nút **Đổi map** chuyển máy chủ đang chạy. Thao tác dừng, khởi động lại, chuyển map và đổi mod cần xác nhận trong 45 giây. Khi mất kết nối, kiểm tra nhật ký trước khi gửi lại tác vụ.

Bộ kiểm thử chạy cục bộ với dữ liệu mô phỏng. Việc đăng nhập Discord thật và ghép nối cần thông tin ứng dụng mới.
