require('dotenv').config();

module.exports = {
  token: (process.env.DISCORD_TOKEN || '').trim() || null,
  clientId: (process.env.CLIENT_ID || '').trim() || null,
  guildId: (process.env.GUILD_ID || '').trim() || null,

  welcomeChannelId: process.env.WELCOME_CHANNEL_ID || null,
  goodbyeChannelId: process.env.GOODBYE_CHANNEL_ID || null,
  autoRoleId: process.env.AUTO_ROLE_ID || null,
  logChannelId: process.env.LOG_CHANNEL_ID || null,

  bannedWords: (process.env.BANNED_WORDS || '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean),

  // === CHÀO MỪNG (kiểu mẫu trong hình) ===
  welcomeTitle: process.env.WELCOME_TITLE || null, // VD: By GIN.G_VN — để trống = tên server
  welcomeRoleChannelId: process.env.WELCOME_ROLE_CHANNEL_ID || null, // kênh chọn role ✅
  welcomeRulesChannelId: process.env.WELCOME_RULES_CHANNEL_ID || null, // kênh luật
  welcomeAnnounceChannelId: process.env.WELCOME_ANNOUNCE_CHANNEL_ID || null, // kênh thông báo
  welcomeChatChannelId: process.env.WELCOME_CHAT_CHANNEL_ID || null, // kênh chat chung
  welcomeImageUrl: process.env.WELCOME_IMAGE_URL || null, // ảnh thumbnail góc phải — để trống = logo RAPTOR (assets/raptor-logo.jpg)
  welcomeReactions: (process.env.WELCOME_REACTIONS || '🔥,✅').split(',').map(s => s.trim()).filter(Boolean),
  welcomeColor: process.env.WELCOME_COLOR || '#FF4D9D',
  keepAlive: process.env.KEEP_ALIVE === 'true',
  port: parseInt(process.env.PORT || '3000', 10),
  embedColor: process.env.EMBED_COLOR || '#5865F2',

  // === NHẠC ===
  // Biến YOUTUBE_COOKIE không đọc ở đây nữa (bản 1.0.9): nó được
  // src/music/fallback.js đọc trực tiếp từ env cho các đường yt-dlp, và
  // TUYỆT ĐỐI không truyền vào options của thư viện nào (extractor từng
  // tự dump options kèm cookie vào log).
  maxVolume: parseInt(process.env.MAX_VOLUME || '100', 10),
  // Tắt YouTube khi extractor hỏng/IP bị chặn: bot tự tìm SoundCloud thay thế.
  // Bật lại khi đã sửa: YOUTUBE_ENABLED=true
  youtubeEnabled: (process.env.YOUTUBE_ENABLED || 'true').toLowerCase() !== 'false',

  // === LEVEL ===
  levelUpMessage: process.env.LEVEL_UP_MESSAGE !== 'false', // true = báo khi lên level
  xpMin: parseInt(process.env.XP_MIN || '15', 10),
  xpMax: parseInt(process.env.XP_MAX || '25', 10),
  xpCooldownSec: parseInt(process.env.XP_COOLDOWN || '60', 10),

  // === TICKET ===
  ticketCategoryId: process.env.TICKET_CATEGORY_ID || null,
  ticketStaffRoleId: process.env.TICKET_STAFF_ROLE_ID || null,
  ticketPanelImageUrl: process.env.TICKET_PANEL_IMAGE_URL || null, // ảnh góc phải của panel (kiểu hình gấu trong mẫu)

  // === DATABASE (giữ XP/giveaway/ticket khi Render restart) ===
  // Để trống = dùng file JSON cũ trong data/. Có MONGODB_URI = dùng MongoDB Atlas.
  mongodbUri: process.env.MONGODB_URI || null,

  // === DASHBOARD WEB (tùy chỉnh bot trên trình duyệt) ===
  // Lấy ở Discord Developer Portal → General Information → Client Secret (Reset Secret nếu chưa có).
  // Thêm Redirect URL trong portal (OAuth2 → Redirects): https://<domain-render-cua-ban>/dashboard/callback
  dashboardUrl: (process.env.DASHBOARD_URL || process.env.RENDER_EXTERNAL_URL || '').trim(),
  clientSecret: (process.env.DISCORD_CLIENT_SECRET || '').trim() || null,
};
