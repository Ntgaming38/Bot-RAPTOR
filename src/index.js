// Lọc bí mật khỏi log — PHẢI chạy trước mọi require khác: bọc console.* qua
// bộ lọc để cả log của thư viện (không chỉ của bot) cũng không in ra bí mật.
// Vụ rò cookie 1.0.9: discord-player tự dump object extractor (kèm options
// chứa cookie) vào Console khi kích hoạt lỗi, ngoài tầm hai handler dưới đây.
const { formatErr, installConsoleRedaction } = require('./utils/redact');
installConsoleRedaction();

const fs = require('node:fs');
const path = require('node:path');
const { Client, Collection, GatewayIntentBits, Partials } = require('discord.js');
const { Player, GuildQueueEvent, onBeforeCreateStream, onAfterCreateStream } = require('discord-player');
const { DefaultExtractors } = require('@discord-player/extractor');
const { YoutubeExtractor } = require('discord-player-youtubei');
const ffmpegPath = require('./music/ffmpeg');
const config = require('./config');
const { loadCommands } = require('./deploy-commands');

// Funnel HTTPS cho Dashboard (https://raptor.<tailnet>.ts.net) để nút
// "Mở bàn lớn" hiện ra. Không chặn bot: thiếu TS_AUTHKEY thì bỏ qua,
// bot vẫn chạy bằng IP:port như cũ.
try { require('./funnel').startFunnel({ port: config.port }); } catch (e) { console.error('[funnel] lỗi khởi động:', e.message); }

// Tự động chống crash khi chạy 24/24.
// formatErr lọc bí mật (token/cookie...) khỏi object lỗi trước khi in —
// object lỗi của extractor từng kéo theo cookie YouTube vào Console (1.0.5).
const ops = require('./utils/operations');
let activeClient;
for (const event of ['unhandledRejection', 'uncaughtException']) {
  process.on(event, err => {
    console.error('[' + event + ']', formatErr(err));
    ops.report(activeClient, 'process', null, event, true);
  });
}

async function main() {
  if (!config.token) {
    console.error('❌ Chưa có DISCORD_TOKEN. Copy .env.example -> .env rồi dán token vào.');
    process.exit(1);
  }

  if (config.keepAlive) {
    require('./keepAlive').startKeepAlive();
  }

  // Tạo thư mục data/ để lưu level, giveaway, ticket (giữ được khi restart nếu dùng volume)
  for (const d of ['data']) {
    const p = path.join(__dirname, '..', d);
    if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
  }

  // Kết nối MongoDB Atlas nếu có MONGODB_URI (giữ XP vĩnh viễn trên Render free)
  try {
    await require('./db').connectDB();
  } catch (e) {
    console.warn('[mongo] bỏ qua, dùng JSON:', e.message);
  }
  // Economy trước đây chỉ có JSON: chuyển một lần sang Mongo (nếu đang ở chế độ
  // Mongo) để số dư credits/rep/points của mọi người không bị "về 0".
  try { await require('./utils/social').migrateJsonOnce(); } catch (e) { console.warn('[social] migrate bỏ qua:', e?.message); }

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.GuildModeration,
      GatewayIntentBits.GuildVoiceStates, // BẮT BUỘC cho nhạc
      GatewayIntentBits.GuildMessageReactions,
      GatewayIntentBits.GuildPresences, // Đếm số người đang online cho kênh trạng thái (bật thêm Presence Intent trên portal)
      GatewayIntentBits.GuildInvites, // Log invite tạo/xóa
    ],
    partials: [Partials.GuildMember, Partials.Message, Partials.Channel, Partials.Reaction],
  });
  activeClient = client;
  const db = require('./db');
  db.mongoose.connection.on('disconnected', () => {
    if (db.isMongo()) ops.report(client, 'db', null, 'MongoDB', true);
  });
  try { require('./dashboard').setClient(client); } catch {}

  client.commands = new Collection();
  const commands = await loadCommands();
  for (const cmd of commands) {
    client.commands.set(cmd.data.name, cmd);
  }
  console.log(`📦 Đã load ${commands.length} lệnh: ${commands.map(c => c.data.name).join(', ')}`);
  try { require('./dashboard/views').setCmdCount(commands.length); } catch {}

  // Load events: src/events/<tenEvent>.js — mỗi file export { name, once, execute }
  const eventsPath = path.join(__dirname, 'events');
  if (fs.existsSync(eventsPath)) {
    for (const file of fs.readdirSync(eventsPath).filter(f => f.endsWith('.js'))) {
      let event;
      try {
        event = require(path.join(eventsPath, file));
      } catch (e) {
        // Cách ly lỗi: 1 file event hỏng KHÔNG được làm sập toàn bộ bot.
        console.error(`[ERROR] Không nạp được event ${file}: ${e?.message || e} — bỏ qua file này.`);
        continue;
      }
      if (!event?.name || !event?.execute) {
        console.warn(`[WARN] Event ${file} thiếu "name" hoặc "execute".`);
        continue;
      }
      if (event.once) client.once(event.name, (...args) => event.execute(...args, client));
      else client.on(event.name, (...args) => event.execute(...args, client));
      console.log(`🎧 Đã load event: ${event.name} (${file})`);
    }
  }

  // Log lỗi gateway để không bị treo mù như trước
  client.on('error', (e) => console.error('[discord error]', e?.message));
  client.on('shardError', (e) => console.error('[shardError]', e?.message));
  client.on('shardDisconnect', (e) => console.warn('[shardDisconnect]', e?.code, e?.reason));
  client.on('shardReconnecting', () => console.log('[shardReconnecting] đang nối lại Discord...'));
  for (const event of ['error', 'shardError']) {
    client.on(event, () => ops.report(client, 'gateway', null, event, true));
  }
  client.on('warn', (m) => console.warn('[discord warn]', m));

  // LOGIN TRƯỚC — Render free handshake rất chậm (lần trước mất ~5p mới xong),
  // nên timeout 180s/lần, thử 3 lần. Đừng để ngắn quá sẽ kill oan.
  console.log(`[login] thử đăng nhập... token length=${config.token?.length || 0}`);
  let loggedIn = false;
  for (let attempt = 1; attempt <= 3 && !loggedIn; attempt++) {
    try {
      console.log(`[login] lần ${attempt}/3 (timeout 180s)...`);
      await Promise.race([
        client.login(config.token),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout 180s')), 180000)),
      ]);
      loggedIn = true;
      console.log('[login] login promise xong, đợi event ready...');
    } catch (e) {
      console.error(`[login FAILED lần ${attempt}]`, e?.message, e?.code, e?.status);
      try { await client.destroy(); } catch {}
      if (attempt < 3) {
        console.log('[login] đợi 15s thử lại...');
        await new Promise(r => setTimeout(r, 15000));
      } else {
        console.error('[login] thua 3 lần, exit để Render restart.');
        process.exit(1);
      }
    }
  }

  // Tự đăng ký lệnh slash nếu bộ lệnh thay đổi so với lần deploy trước —
  // chạy nền, không chặn boot; hỏng cũng không làm sập bot.
  require('./deploy-commands').deployIfChanged(commands).catch(() => {});

  // Bot Telegram điều khiển từ xa (chỉ chủ bot) — chạy nền; chưa đặt
  // TELEGRAM_BOT_TOKEN thì module tự tắt, không ảnh hưởng bot Discord.
  require('./utils/telegramControl').start(client).catch(() => {});

  // === PLAYER NHẠC (load SAU login để không chặn handshake Discord) ===
  const player = new Player(client, {
    skipFFmpeg: false,
    ffmpegPath,
  });
  onAfterCreateStream(require('./music/equalizer').afterCreateStream);
  client.player = player;

  // ExtractorExecutionContext (player.extractors) và Player đều khai 'error'
  // là sự kiện BẮT BUỘC có listener trong discord-player v7: thiếu listener
  // thì emitter tự console.error(...args) — in nguyên object context +
  // extractor kèm options — và cảnh báo UnhandledEventsWarning. Đó chính là
  // đường đã in cookie ra Console ở bản 1.0.9. Gắn listener TRƯỚC khi đăng
  // ký extractor; handler chỉ in tên extractor + message lỗi, không in object.
  player.extractors.on('error', (ctx, extractor, err) => {
    console.error('[extractors]', extractor?.identifier || 'extractor', 'lỗi:', err?.message || err);
  });
  player.on('error', (err) => {
    console.error('[player]', err?.message || err);
  });

  await player.extractors.loadMulti(DefaultExtractors).catch(e => console.warn('[extractors]', e.message));
  try {
    // KHÔNG truyền YOUTUBE_COOKIE cho extractor nữa (bản 1.0.9): thư viện
    // này tự dump options của nó (kèm mọi bí mật bên trong) vào log khi
    // kích hoạt lỗi. Cookie chỉ còn dùng ở các đường yt-dlp trong
    // src/music/fallback.js — từ bản 1.0.7/1.0.8 bot đã bỏ qua extractor
    // này cho mọi lượt phát YouTube nên extractor không cần cookie.
    await player.extractors.register(YoutubeExtractor, {});
    console.log('🎵 YoutubeExtractor đã sẵn sàng');
  } catch (e) {
    console.warn('[youtubei] Không load được YouTube extractor (vẫn phát được SoundCloud/link trực tiếp):', e.message);
  }

  // Lưu hàng đợi nhạc để tự phát tiếp sau khi bot khởi động lại
  const musicPersist = require('./utils/musicPersist');
  const musicSuggest = require('./music/suggest');
  const musicHistory = require('./music/history');
  const musicAutoplay = require('./music/autoplay');
  const musicDiag = require('./music/diag');
  const board = require('./music/board');
  board.register(client);
  const monitor = require('./music/monitor').register(client);
  const { youtubeStream } = require('./music/youtube');
  require('./music/voiceGuard').registerVoiceGuard(client, musicPersist, musicAutoplay);
  onBeforeCreateStream(async (track, _type, queue) => {
    if (musicSuggest.engineForUrl(track?.url) !== 'youtube') return null;
    return youtubeStream(track, queue);
  });

  const room = require('./music/room');
  const trackInfo = (t) => (t ? { url: t.url, title: t.title, userId: t.requestedBy?.id } : null);
  const saveQueue = (queue) => {
    try {
      if (!queue?.guild || queue.deleted) return;
      const current = queue.currentTrack || queue.current;
      if (!current && !(queue.tracks?.size)) { musicPersist.clear(queue.guild.id); return; }
      musicPersist.save(queue.guild.id, {
        sleepAt: room.deadline(queue),
        voiceChannelId: queue.channel?.id || null,
        textChannelId: queue.metadata?.channel?.id || null,
        volume: queue.node?.volume ?? null,
        current: trackInfo(current),
        tracks: (queue.tracks?.toArray?.() || []).map(trackInfo).filter(Boolean),
      });
    } catch {}
  };
  client.saveMusicQueue = saveQueue;
  player.events.on(GuildQueueEvent.PlayerStart, (queue, track) => {
    const playing = track.bridgedTrack || track;
    const source = track.bridgedTrack?.source === 'soundcloud' ? ' (bản thay thế trên SoundCloud)' : '';
    if (!board.enabled(queue.guild.id)) queue.metadata?.channel?.send({
      content: `▶️ Đang phát: **${playing.cleanTitle || playing.title}**${source} — yêu cầu bởi ${track.requestedBy}`,
      allowedMentions: { parse: [] },
    }).catch(() => {});
    saveQueue(queue);
    // Ghi lịch sử nghe (cho /history + bài gốc để autoplay tìm bài liên quan)
    try { musicHistory.record(queue.guild.id, playing).catch(() => {}); } catch {}
    // Gợi ý bài liên quan kèm nút thêm vào hàng chờ (chạy nền, lỗi tự nuốt trong module)
    try { if (!board.enabled(queue.guild.id)) musicSuggest.suggestRelated(queue, playing); } catch {}
  });
  for (const event of [GuildQueueEvent.AudioTrackAdd, GuildQueueEvent.AudioTracksAdd, GuildQueueEvent.AudioTrackRemove,
    GuildQueueEvent.AudioTracksRemove, GuildQueueEvent.VolumeChange]) {
    player.events.on(event, queue => saveQueue(queue));
  }
  // Báo lỗi phát trong kênh: tối đa 1 tin mỗi server mỗi 30 giây (tránh spam
  // khi cả danh sách cùng hỏng). Lỗi được ghi vào nhật ký trên Dashboard.
  const errorNoticeAt = new Map();
  player.events.on(GuildQueueEvent.PlayerError, (queue, error, failedTrack) => {
    const cur = failedTrack || queue.currentTrack;
    const reason = cur?.raw?.playbackError || require('./music/errors').explain(error);
    if (queue.deleted) return;
    ops.report(client, 'player', queue.guild.id);
    console.error('[PlayerError]', reason);
    musicDiag.logMusicEvent({
      type: 'playerError', guildId: queue.guild.id, title: cur?.title,
      url: cur?.url, source: cur?.source, detail: cur?.raw?.playbackError || error?.message,
    });
    const gid = queue.guild.id;
    const now = Date.now();
    if (now - (errorNoticeAt.get(gid) || 0) >= 30_000) {
      errorNoticeAt.set(gid, now);
      const title = String(cur?.cleanTitle || cur?.title || 'Bài hát').slice(0, 80);
      queue.metadata?.channel?.send({
        content: `⚠️ ${title} — ${reason}`, allowedMentions: { parse: [] },
      }).catch(() => {});
    }
    // v7 tự chuyển bài khi không lấy được nguồn. Chỉ nối lại luồng đang phát.
    if (!cur?.raw?.playbackError && queue.isPlaying() && queue.currentTrack === cur) {
      monitor.recover(queue, cur).catch(() => ops.report(client, 'recovery', gid));
    }
  });
  player.events.on(GuildQueueEvent.Error, (queue, error) => {
    console.error('[QueueError]', error?.message);
    const cur = queue.currentTrack || queue.current;
    musicDiag.logMusicEvent({
      type: 'error',
      guildId: queue.guild?.id,
      title: cur?.title || null,
      url: cur?.url || null,
      source: cur?.raw?.source || cur?.source || null,
      detail: error?.message || String(error),
    });
  });
  // Khôi phục giveaway đang dở sau khi restart (24/24)
  try {
    await require('./utils/giveaways').restoreAll(client);
  } catch (e) {
    console.warn('[giveaway restore]', e.message);
  }

  // Khôi phục hàng đợi nhạc: phát tiếp bài đang dở + hàng chờ đã lưu
  try {
    for (const snap of await musicPersist.all()) {
      try {
        if (snap?.sleepAt && snap.sleepAt <= Date.now()) { await musicPersist.clear(snap.guildId); continue; }
        if (!snap?.current?.url || !snap.voiceChannelId) continue;
        if (!(await require('./utils/commandPolicy').musicAvailable(snap.guildId))) continue;
        const guild = client.guilds.cache.get(snap.guildId);
        if (!guild) continue;
        const vc = await guild.channels.fetch(snap.voiceChannelId).catch(() => null);
        if (!vc?.isVoiceBased()) { await musicPersist.clear(snap.guildId); continue; }
        const tc = snap.textChannelId ? await guild.channels.fetch(snap.textChannelId).catch(() => null) : null;
        const res = await musicSuggest.playUrl(player, {
          voiceChannel: vc, url: snap.current.url, requestedBy: client.user,
          guildId: snap.guildId, textChannel: tc?.isTextBased() ? tc : vc,
        });
        const q = res?.queue;
        if (q) {
          if (snap.sleepAt) { room.sleep(client, q, snap.sleepAt); saveQueue(q); }
          if (snap.volume != null) { try { q.node.setVolume(snap.volume); } catch {} }
          for (const t of (snap.tracks || []).slice(0, 25)) {
            const sr = await player.search(t.url, { requestedBy: client.user }).catch(() => null);
            const tr = sr?.tracks?.[0];
            if (q.deleted || player.nodes.get(snap.guildId) !== q) break;
            if (tr) {
              q.addTrack(tr);
              if (t.userId && client.users.cache.has(t.userId)) tr.requestedBy = client.users.cache.get(t.userId);
            }
          }
        }
        console.log(`🎵 Đã khôi phục hàng đợi nhạc cho ${guild.name}`);
      } catch (e) { console.warn('[music restore]', snap?.guildId, e?.message); }
    }
  } catch (e) { console.warn('[music restore]', e?.message); }

  // Cảnh báo sức khỏe cho chủ bot (khởi động lại bất thường + RAM cao) + theo dõi video TikTok mới
  try { await require('./utils/tempVoice').reconcile(client); } catch (e) { console.warn('[tempVoice]', e?.message); }
  require('./casino/service').service.start(client).catch(e => console.warn('[casino]', e.message));
  try { require('./utils/healthWatch').start(client); } catch (e) { console.warn('[healthWatch]', e?.message); }
  try { require('./utils/socialFeed').startWatcher(client); } catch (e) { console.warn('[socialFeed]', e?.message); }
  try { require('./utils/aiBridge').startLoop(client); } catch (e) { console.warn('[aiBridge]', e?.message); }

  // Nút "Khởi động lại bot" trên dashboard: thoát tiến trình để Botkeep tự chạy lại
  setInterval(() => {
    try {
      if (require('./utils/restartSignal').consume()) {
        console.log('🔄 Nhận yêu cầu khởi động lại từ dashboard — thoát để nền tảng chạy lại bot...');
        setTimeout(() => process.exit(0), 1500);
      }
    } catch {}
  }, 10_000);

  // Tự cập nhật BXH ở kênh riêng mỗi 10 phút
  const refreshBoards = async () => {
    const { listLeaderboardGuilds, updateLeaderboardChannel } = require('./utils/leaderboardSettings');
    for (const gid of await listLeaderboardGuilds()) {
      await updateLeaderboardChannel(client, gid).catch(() => null);
    }
  };
  ops.supervise(client, 'Level', refreshBoards, 10 * 60_000, 60_000);

  // Xoay bảng thông báo (ticker) mỗi 5 phút + kênh trạng thái server mỗi 15 phút
  const announceTick = async () => {
    const { listAnnounceDue, rotateAnnounce } = require('./utils/announceSettings');
    for (const gid of await listAnnounceDue()) {
      await rotateAnnounce(client, gid).catch(() => null);
    }
  };
  const statsTick = async () => {
    const { listStatsGuilds, updateStatsChannel } = require('./utils/statsSettings');
    for (const gid of await listStatsGuilds()) {
      await updateStatsChannel(client, gid).catch(() => null);
    }
  };
  ops.supervise(client, 'Announce', announceTick, 5 * 60_000, 90_000);
  ops.supervise(client, 'Stats', statsTick, 15 * 60_000, 90_000);

  // Bảng trạng thái embed tự sửa tin (online/offline/bot) — quét mỗi 20 giây,
  // mỗi guild tự giữ chu kỳ riêng (mặc định 60 giây)
  try { require('./utils/statusBoard').startStatusBoardLoop(client); } catch (e) { console.warn('[statusboard]', e?.message); }

  // Tự đóng ticket im lặng quá lâu
  const ticketTick = async () => {
    await require('./utils/ticketsPro').autoCloseTick(client);
  };
  ops.supervise(client, 'Ticket', ticketTick, 10 * 60_000, 120_000);
  // XP thoại (ProBot): quét voice mỗi phút, cộng XP + role thưởng
  const voiceTick = async () => {
    try { await require('./utils/voiceXp').tickVoiceXp(client); } catch (e) { console.warn('[voiceXp]', e?.message); throw e; }
  };
  ops.supervise(client, 'VoiceXP', voiceTick, 60_000);

  // Gỡ role tạm thời hết hạn
  const tempTick = async () => {
    await require('./utils/tempRoles').sweepTempRoles(client);
  };
  ops.supervise(client, 'TempRoles', tempTick, 5 * 60_000, 180_000);
}

main().catch(e => {
  console.error('[main FAILED]', e?.message);
  process.exit(1);
});
