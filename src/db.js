const mongoose = require('mongoose');
const config = require('./config');

// Backend lưu trữ được CHỐT MỘT LẦN khi connectDB chạy lúc boot:
// - Có MONGODB_URI + kết nối thành công → 'mongo' cho cả phiên chạy.
// - Không có URI, hoặc kết nối thất bại lúc boot → 'json' cho cả phiên chạy.
// Trước đây isMongo() xét readyState ở TỪNG lần đọc/ghi: Mongo chập chờn giữa
// chừng sẽ khiến dữ liệu ghi lặng lẽ xuống JSON rồi "biến mất" khi Mongo hồi
// lại (split-brain). Giờ nếu Mongo rớt giữa chừng, các thao tác Mongo sẽ
// chờ/lỗi theo driver và được log — không âm thầm đổi nguồn dữ liệu nữa.
let latchedMode = null; // 'mongo' | 'json' | null = chưa chốt (trước khi boot xong)
let listenersBound = false;

function isMongo() {
  if (latchedMode) return latchedMode === 'mongo';
  return mongoose.connection.readyState === 1;
}

function storageMode() {
  return latchedMode || (mongoose.connection.readyState === 1 ? 'mongo' : 'json');
}

function bindConnectionLogs() {
  if (listenersBound) return;
  listenersBound = true;
  mongoose.connection.on('disconnected', () => {
    console.warn('[db] ⚠️ MongoDB MẤT KẾT NỐI giữa chừng — backend đã chốt "mongo" nên dữ liệu KHÔNG rẽ sang JSON; các thao tác sẽ chờ driver tự nối lại hoặc báo lỗi. Kiểm tra Atlas/network ngay.');
  });
  mongoose.connection.on('reconnected', () => {
    console.log('[db] 🍃 MongoDB đã nối lại.');
  });
  mongoose.connection.on('error', (e) => {
    console.error('[db] Lỗi kết nối MongoDB:', e?.message || e);
  });
}

async function connectDB() {
  if (!config.mongodbUri) {
    latchedMode = 'json';
    console.log('📁 Không có MONGODB_URI → dùng file JSON trong data/ cho cả phiên chạy.');
    return false;
  }
  bindConnectionLogs();
  try {
    await mongoose.connect(config.mongodbUri);
    latchedMode = 'mongo';
    console.log('🍃 Đã kết nối MongoDB Atlas (giữ XP/giveaway/ticket vĩnh viễn). Backend lưu trữ chốt: MONGO.');
    // Gỡ index unique cũ của roleboards (giờ cho nhiều bảng/server)
    try {
      await mongoose.connection.collection('roleboards').dropIndex('guildId_1');
      console.log('[db] đã gỡ index guildId_1 cũ của roleboards');
    } catch {}
    return true;
  } catch (e) {
    latchedMode = 'json';
    console.error('❌ Kết nối MongoDB thất bại lúc boot → chốt backend JSON cho cả phiên chạy (dữ liệu phiên này nằm ở data/, KHÔNG tự hợp nhất vào Mongo sau này):', e.message);
    return false;
  }
}

// === Level ===
const levelSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  userId: { type: String, required: true, index: true },
  xp: { type: Number, default: 0 },
  level: { type: Number, default: 0 },
  lastMsg: { type: Number, default: 0 },
}, { timestamps: false });
levelSchema.index({ guildId: 1, userId: 1 }, { unique: true });
levelSchema.index({ guildId: 1, level: -1, xp: -1 });
const Level = mongoose.models.Level || mongoose.model('Level', levelSchema);

// === Giveaway ===
const giveawaySchema = new mongoose.Schema({
  look: { type:Object, default:undefined },
  gid: { type: String, required: true, unique: true },
  guildId: String,
  channelId: String,
  messageId: String,
  prize: String,
  winnersCount: { type: Number, default: 1 },
  endsAt: Number,
  entries: { type: [String], default: [] },
  ended: { type: Boolean, default: false },
  hostId: String,
  hostTag: String,
});
giveawaySchema.index({ messageId: 1 });
const Giveaway = mongoose.models.Giveaway || mongoose.model('Giveaway', giveawaySchema);

// === Ticket ===
const ticketSchema = new mongoose.Schema({
  channelId: { type: String, required: true, unique: true },
  ownerId: String,
  ownerTag: String,
  guildId: String,
  type: String,
  typeLabel: String,
  reason: String,
  createdAt: Number,
  claimedBy: String,
  claimedTag: String,
  // Các field runtime của tickets.js (thiếu các field này mongoose strict sẽ âm thầm bỏ khi lưu)
  number: Number,
  priority: String,
  openingMessageId: String,
  closed: Boolean,
  lastActivity: Number,
});
const Ticket = mongoose.models.Ticket || mongoose.model('Ticket', ticketSchema);

const ratingSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  stars: Number,
  at: Number,
});
const TicketRating = mongoose.models.TicketRating || mongoose.model('TicketRating', ratingSchema);

// === Welcome settings theo server (setup bằng /welcome setup trong Discord) ===
const welcomeSettingsSchema = new mongoose.Schema({
  look: { type:Object, default:undefined },
  guildId: { type: String, required: true, unique: true },
  channelId: { type: String, default: null },
  title: { type: String, default: null },
  roleChannelId: { type: String, default: null },
  rulesChannelId: { type: String, default: null },
  announceChannelId: { type: String, default: null },
  chatChannelId: { type: String, default: null },
  imageUrl: { type: String, default: null },
  color: { type: String, default: null },
  reactions: { type: [String], default: undefined },
  autoRoleId: { type: String, default: null },
  bannerUrl: { type: String, default: null },
  bannerRainbow: { type: Boolean, default: undefined },
  welcomeText: { type: String, default: null },
  welcomeButtons: { type: Array, default: undefined },
  dmEnabled: Boolean,
  acceptRoleId: { type: String, default: null },
  cardEnabled: Boolean,
});
const WelcomeSettings = mongoose.models.WelcomeSettings || mongoose.model('WelcomeSettings', welcomeSettingsSchema);

// === Leaderboard channel riêng (tự cập nhật BXH vào 1 kênh) ===
const leaderboardSettingsSchema = new mongoose.Schema({
  look: { type:Object, default:undefined },
  guildId: { type: String, required: true, unique: true },
  channelId: { type: String, default: null },
  messageId: { type: String, default: null },
  limit: { type: Number, default: 10 },
});
const LeaderboardSettings = mongoose.models.LeaderboardSettings || mongoose.model('LeaderboardSettings', leaderboardSettingsSchema);

// === Cài đặt chung theo server (dashboard chỉnh: XP, từ cấm, log, ticket) ===
const guildSettingsSchema = new mongoose.Schema({
  ticketLook:Object, automodLook:Object, levelLook:Object, giveawayLook:Object, starboardLook:Object, musicLook:Object,
  guildId: { type: String, required: true, unique: true },
  xpMin: Number,
  xpMax: Number,
  xpCooldownSec: Number,
  levelUpMessage: Boolean,
  levelUpChannelId: { type: String, default: null },
  bannedWords: { type: [String], default: undefined },
  logChannelId: { type: String, default: null },
  ticketCategoryId: { type: String, default: null },
  ticketStaffRoleId: { type: String, default: null },
  ticketPanelImageUrl: { type: String, default: null },
  ticketTypes: { type: Array, default: undefined },
  panelTitle: { type: String, default: null },
  panelDescription: { type: String, default: null },
  showClaim: Boolean,
  showTranscript: Boolean,
  showRating: Boolean,
  closeDelaySec: Number,
  archiveCategoryId: { type: String, default: null },
  closeMode: { type: String, default: null },
  autoCloseHours: Number,
  defaultPriority: { type: String, default: null },
  musicBoardChannelId: String,
  musicBoardMessageId: String,
  musicTheme: String,
  musicDjRoleId: String,
  musicStay: Boolean,
  musicVote: Boolean,
  musicPreventDuplicates: Boolean,
  musicMemberLimit: Number,
  musicDefaultVolume: Number,
  musicAutoplay: Boolean,
  maintenanceGroups: { type: [String], default: undefined },
  giveawayChannelId: { type: String, default: null },
  giveawayWinners: Number,
  giveawayDuration: { type: String, default: null },
  language: { type: String, default: null },
  timezone: { type: String, default: null },
  prefix: { type: String, default: null },
  levelEnabled: Boolean,
  voiceXpEnabled: Boolean,
  voiceXpPerMin: Number,
  levelRoles: { type: Array, default: undefined },
  automod: { type: Object, default: undefined },
  antiraid: { type: Object, default: undefined },
  starboard: { type: Object, default: undefined },
  disabledCommands: { type: [String], default: undefined },
  shopItems: { type: Array, default: undefined },
  inviteCfg: { type: Object, default: undefined },
  embedTemplates: { type: Array, default: undefined },
  gachaCfg: { type: Object, default: undefined },
  socialFeedCfg: { type: Object, default: undefined },
  scamCfg: { type: Object, default: undefined },
  tempVoiceCfg: { type: Object, default: undefined },
  aiChatCfg: { type: Object, default: undefined },
  warnEscalation: { type: Object, default: undefined },
  customCmdCfg: { type: Object, default: undefined },
});
const GuildSettings = mongoose.models.GuildSettings || mongoose.model('GuildSettings', guildSettingsSchema);

// === Bảng thông báo ghim (xoay nhiều tin theo phút) ===
const announceSettingsSchema = new mongoose.Schema({
  look: { type:Object, default:undefined },
  guildId: { type: String, required: true, unique: true },
  channelId: { type: String, default: null },
  messageId: { type: String, default: null },
  title: { type: String, default: null },
  text: { type: String, default: null },
  intervalMin: { type: Number, default: 0 },
  idx: { type: Number, default: 0 },
  lastRotated: { type: Number, default: 0 },
  color: { type: String, default: null },
});
const AnnounceSettings = mongoose.models.AnnounceSettings || mongoose.model('AnnounceSettings', announceSettingsSchema);

// === Kênh trạng thái server (tự đổi tên theo số liệu) ===
const statsSettingsSchema = new mongoose.Schema({
  look: { type:Object, default:undefined },
  guildId: { type: String, required: true, unique: true },
  voiceChannelId: { type: String, default: null },
  template: { type: String, default: null },
  mode: { type: String, default: 'single' },
  categoryId: { type: String, default: null },
  multi: { type: Object, default: undefined },
  multiNames: { type: Object, default: undefined },
  // Bảng trạng thái embed tự sửa tin (utils/statusBoard.js)
  boardChannelId: { type: String, default: null },
  boardMessageId: { type: String, default: null },
  boardIntervalSec: { type: Number, default: 60 },
});
const StatsSettings = mongoose.models.StatsSettings || mongoose.model('StatsSettings', statsSettingsSchema);

// === Bảng chọn role (button role, admin tự thêm role) ===
const rolePanelSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  channelId: { type: String, default: null },
  messageId: { type: String, default: null },
  title: { type: String, default: null },
  description: { type: String, default: null },
  items: { type: [{ roleId: String, label: String, emoji: String }], default: [] },
});
const RolePanel = mongoose.models.RolePanel || mongoose.model('RolePanel', rolePanelSchema);

// === Tin nhắn tạm biệt (goodbye) theo server ===
const goodbyeSettingsSchema = new mongoose.Schema({
  look: { type:Object, default:undefined },
  guildId: { type: String, required: true, unique: true },
  channelId: { type: String, default: null },
  title: { type: String, default: null },
  text: { type: String, default: null },
  imageUrl: { type: String, default: null },
  color: { type: String, default: null },
});
const GoodbyeSettings = mongoose.models.GoodbyeSettings || mongoose.model('GoodbyeSettings', goodbyeSettingsSchema);

// === Nhiều bảng chọn role kiểu ProBot (mỗi bảng tên riêng: Game, Color...) ===
const roleBoardSchema = new mongoose.Schema({
  look: { type:Object, default:undefined },
  guildId: { type: String, required: true, index: true },
  name: { type: String, required: true },
  channelId: { type: String, default: null },
  messageId: { type: String, default: null },
  title: { type: String, default: null },
  description: { type: String, default: null },
  items: { type: [{ roleId: String, label: String, emoji: String, note: String }], default: [] },
  display: { type: String, default: null },
  theme: String,
  exclusive: Boolean,
  maxPicks: Number,
  requiredRoleId: { type: String, default: null },
  footer: { type: String, default: null },
  thumbnailUrl: { type: String, default: null },
  rainbowBar: Boolean,
  placeholder: { type: String, default: null },
});
roleBoardSchema.index({ guildId: 1, name: 1 }, { unique: true });
const RoleBoard = mongoose.models.RoleBoard || mongoose.model('RoleBoard', roleBoardSchema);

// === Role tạm thời (tự gỡ khi hết hạn) ===
const tempRoleSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  userId: { type: String, required: true },
  roleId: { type: String, required: true },
  expiresAt: { type: Number, required: true },
  byTag: String,
});
tempRoleSchema.index({ expiresAt: 1 });
tempRoleSchema.index({ guildId: 1, userId: 1, roleId: 1 }, { unique: true });
const TempRole = mongoose.models.TempRole || mongoose.model('TempRole', tempRoleSchema);

// === Log kiểu ProBot: kênh + bật/tắt từng loại ===
const logSettingsSchema = new mongoose.Schema({
  look: { type:Object, default:undefined },
  guildId: { type: String, required: true, unique: true },
  channelId: { type: String, default: null },
  toggles: { type: Object, default: undefined },
});
const LogSettings = mongoose.models.LogSettings || mongoose.model('LogSettings', logSettingsSchema);

// === Ticket nâng cao: đếm số, blacklist, lịch sử đóng ===
const ticketCounterSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  seq: { type: Number, default: 0 },
});
const TicketCounter = mongoose.models.TicketCounter || mongoose.model('TicketCounter', ticketCounterSchema);

const closedTicketSchema = new mongoose.Schema({
  guildId: { type: String, index: true },
  channelId: String,
  number: Number,
  ownerId: String,
  ownerTag: String,
  type: String,
  typeLabel: String,
  priority: String,
  reason: String,
  createdAt: Number,
  closedAt: Number,
  closedBy: String,
  closedByTag: String,
  claimedBy: String,
  claimedTag: String,
  auto: { type: Boolean, default: false },
  closedVia: String,
});
const ClosedTicket = mongoose.models.ClosedTicket || mongoose.model('ClosedTicket', closedTicketSchema);

const ticketBlacklistSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  userId: { type: String, required: true, index: true },
  reason: String,
  by: String,
  at: Number,
});
ticketBlacklistSchema.index({ guildId: 1, userId: 1 }, { unique: true });
const TicketBlacklist = mongoose.models.TicketBlacklist || mongoose.model('TicketBlacklist', ticketBlacklistSchema);

// === Warns kiểm duyệt theo server ===
const warnSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  userId: { type: String, required: true, index: true },
  list: { type: [{ by: String, byTag: String, reason: String, at: Number }], default: [] },
});
warnSchema.index({ guildId: 1, userId: 1 }, { unique: true });
const Warn = mongoose.models.Warn || mongoose.model('Warn', warnSchema);

// === Custom Commands theo server (admin tự tạo lệnh !tên → bot trả lời sẵn) ===
const customCommandSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  name: { type: String, required: true },
  response: { type: String, required: true },
  createdBy: { type: String, default: null },
  uses: { type: Number, default: 0 },
  createdAt: { type: Number, default: Date.now },
});
customCommandSchema.index({ guildId: 1, name: 1 }, { unique: true });
const CustomCommand = mongoose.models.CustomCommand || mongoose.model('CustomCommand', customCommandSchema);

// === Key đổi biệt danh bot theo server (chủ bot cấp, server nhập key mới
// được đặt biệt danh cho bot trong server đó — quyết định 2026-11-18) ===
// Chỉ lưu HASH sha256 của key, không lưu key gốc. guildId null = chưa server
// nào nhận; key gắn vào đúng 1 server khi nhập lần đầu.
const renameKeySchema = new mongoose.Schema({
  keyHash: { type: String, required: true, unique: true, index: true },
  guildId: { type: String, default: null, index: true },
  note: { type: String, default: '' },
  createdBy: { type: String, default: null },
  createdAt: { type: Number, default: Date.now },
  redeemedAt: { type: Number, default: null },
});
const RenameKey = mongoose.models.RenameKey || mongoose.model('RenameKey', renameKeySchema);

// Quyen doi biet danh bot cap theo ID NGUOI DUNG Discord (chu bot cap —
// thay the key theo server tu 2026-11-18: quyen di theo nguoi, chi dung
// tai khoan duoc cap moi doi duoc, admin khac cung server khong co quyen).
const renameGrantSchema = new mongoose.Schema({
  userId: { type: String, unique: true },
  note: String,
  grantedBy: String,
  createdAt: { type: Date, default: Date.now },
});
const RenameGrant = mongoose.models.RenameGrant || mongoose.model('RenameGrant', renameGrantSchema);

// === Hoạt động gần đây (cho thẻ Overview trên dashboard) ===
const activityEventSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  type: String,
  text: String,
  ts: { type: Number, index: true },
});
const ActivityEvent = mongoose.models.ActivityEvent || mongoose.model('ActivityEvent', activityEventSchema);

// === Nhắc việc (/remind) ===
const reminderSchema = new mongoose.Schema({
  guildId: String,
  channelId: String,
  userId: String,
  text: String,
  dueAt: { type: Number, index: true },
  done: { type: Boolean, default: false },
});
const Reminder = mongoose.models.Reminder || mongoose.model('Reminder', reminderSchema);

// === Hàng đợi nhạc lưu qua restart ===
const musicQueueSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  voiceChannelId: String,
  textChannelId: String,
  volume: Number,
  sleepAt: Number,
  current: { type: Object, default: null },
  tracks: { type: Array, default: [] },
  ts: Number,
});
const MusicQueue = mongoose.models.MusicQueue || mongoose.model('MusicQueue', musicQueueSchema);

// === Lịch sử nghe nhạc theo server (25 bài gần nhất, cho /history + autoplay) ===
const musicLibrarySchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  data: { type: mongoose.Schema.Types.Mixed, default: {} },
});
const MusicLibrary = mongoose.models.MusicLibrary || mongoose.model('MusicLibrary', musicLibrarySchema);

const musicHistorySchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  entries: { type: Array, default: [] },
});
const MusicHistory = mongoose.models.MusicHistory || mongoose.model('MusicHistory', musicHistorySchema);

// === Thống kê mời thành viên (role theo link mời) ===
const inviteStatSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  userId: { type: String, required: true, index: true },
  total: { type: Number, default: 0 },
  byCode: { type: Object, default: undefined },
});
inviteStatSchema.index({ guildId: 1, userId: 1 }, { unique: true });
const InviteStat = mongoose.models.InviteStat || mongoose.model('InviteStat', inviteStatSchema);

// === Nhiệm vụ hằng ngày (/quests) ===
const questProgressSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  userId: { type: String, required: true, index: true },
  day: String,
  chat: { type: Number, default: 0 },
  voice: { type: Number, default: 0 },
  daily: { type: Boolean, default: false },
  checkin: { type: Boolean, default: false },
  rewarded: { type: Object, default: undefined },
});
questProgressSchema.index({ guildId: 1, userId: 1, day: 1 }, { unique: true });
const QuestProgress = mongoose.models.QuestProgress || mongoose.model('QuestProgress', questProgressSchema);

// === Playlist nhạc cá nhân (/playlist) ===
const playlistSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  userId: { type: String, required: true, index: true },
  name: String,
  tracks: { type: Array, default: [] },
  updatedAt: Number,
});
playlistSchema.index({ guildId: 1, userId: 1, name: 1 }, { unique: true });
const Playlist = mongoose.models.Playlist || mongoose.model('Playlist', playlistSchema);

// === Trạng thái nguồn tin mạng xã hội (chống đăng trùng) ===
const feedStateSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  seen: { type: [String], default: [] },
});
const FeedState = mongoose.models.FeedState || mongoose.model('FeedState', feedStateSchema);

// === Kênh voice tạm (module kiểu VoiceMaster) ===
const tempChannelSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  channelId: { type: String, required: true, unique: true },
  ownerId: { type: String, required: true },
});
const TempChannel = mongoose.models.TempChannel || mongoose.model('TempChannel', tempChannelSchema);

// === Kinh tế xã hội: Rep / Credits / Points (trước đây chỉ ở data/social.json) ===
const socialProfileSchema = new mongoose.Schema({
  guildId: { type: String, required: true },
  userId: { type: String, required: true },
  rep: { type: Number, default: 0 },
  credits: { type: Number, default: 0 },
  points: { type: Number, default: 0 },
  lastRepAt: { type: Number, default: 0 },
  lastRepTo: { type: String, default: null },
  lastDailyAt: { type: Number, default: 0 },
}, { timestamps: false });
socialProfileSchema.index({ guildId: 1, userId: 1 }, { unique: true });
const SocialProfile = mongoose.models.SocialProfile || mongoose.model('SocialProfile', socialProfileSchema);

// === TTS (đọc tin nhắn trong kênh thoại, kiểu Voxy) — 1.0.75 ===
// Cài đặt theo server: kênh chat được đọc, giọng bot, tốc độ phiên, các
// công tắc (đọc tên người nói / báo vào-rời / báo chia sẻ màn hình / cho
// chọn giọng riêng), role được đọc, role được sửa từ điển, từ điển phát âm.
const ttsGuildSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  channelId: { type: String, default: null },
  voice: { type: String, default: 'vi-VN-HoaiMyNeural' },
  names: { type: Boolean, default: true },
  joins: { type: Boolean, default: true },
  screenshare: { type: Boolean, default: true },
  myvoiceAllowed: { type: Boolean, default: true },
  allowedRoleId: { type: String, default: null },
  dictRoleId: { type: String, default: null },
  dictionary: { type: [{ term: String, say: String }], default: undefined },
}, { timestamps: false });
const TtsGuild = mongoose.models.TtsGuild || mongoose.model('TtsGuild', ttsGuildSchema);

// Cài đặt theo người dùng, dùng chung mọi server: giọng riêng, dừng lưu tin
// (privacy), đếm góp ý trong ngày (giới hạn 3/ngày/người).
const ttsUserSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  voice: { type: String, default: null },
  privacyStop: { type: Boolean, default: false },
  feedbackDay: { type: String, default: null },
  feedbackCount: { type: Number, default: 0 },
}, { timestamps: false });
const TtsUser = mongoose.models.TtsUser || mongoose.model('TtsUser', ttsUserSchema);

// Thống kê dùng TTS: một dòng cho mỗi (server, người, giọng, ngày) để
// /usage và /dashboard cộng dồn theo ngày/tháng/người/giọng.
const ttsUsageSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  userId: { type: String, required: true },
  voice: { type: String, required: true },
  date: { type: String, required: true },
  chars: { type: Number, default: 0 },
}, { timestamps: false });
ttsUsageSchema.index({ guildId: 1, userId: 1, voice: 1, date: 1 }, { unique: true });
const TtsUsage = mongoose.models.TtsUsage || mongoose.model('TtsUsage', ttsUsageSchema);

module.exports = { mongoose, connectDB, isMongo, storageMode, Level, Giveaway, Ticket, TicketRating, WelcomeSettings, LeaderboardSettings, GuildSettings, AnnounceSettings, StatsSettings, RolePanel, GoodbyeSettings, LogSettings, Warn, RoleBoard, TicketCounter, ClosedTicket, TicketBlacklist, TempRole, ActivityEvent, Reminder, MusicQueue, MusicLibrary, MusicHistory, InviteStat, QuestProgress, Playlist, FeedState, TempChannel, SocialProfile, CustomCommand, RenameKey, RenameGrant, TtsGuild, TtsUser, TtsUsage };
