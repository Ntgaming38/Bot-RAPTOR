// Gợi ý nhạc cho /play — 3 tính năng:
//  1) Tìm bằng từ khóa có từ 2 kết quả → bảng chọn bài (select menu); hết 60 giây
//     không ai chọn thì tự phát bài đầu tiên.
//  2) Không tìm thấy → thử các truy vấn nới lỏng (đổi sang SoundCloud / bỏ dấu
//     tiếng Việt / rút gọn 4 từ đầu) rồi hiện cùng bảng chọn; vẫn không có thì
//     trả false để /play đi tiếp đường cũ (yt-dlp dự phòng → lỗi thân thiện).
//  3) Một bài bắt đầu phát → gợi ý tối đa 3 bài liên quan (SoundCloud) kèm nút
//     bấm thêm thẳng vào hàng chờ.
//
// Tương tác được events/interactionCreate.js chuyển về đây theo customId:
//   select `musicpick:<nonce>` → handlePickSelect
//   nút    `musicadd:<nonce>:<idx>` → handleAddButton

const crypto = require('node:crypto');
const { ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require('discord.js');
const { QueryType } = require('discord-player');
const { embed, errorEmbed } = require('../utils/embeds');
const { playerOf, friendlyPlayError, trackTitle, isYoutubeExtractorDead } = require('./helpers');
const { logMusicEvent } = require('./diag');

const PICK_TTL_MS = 60_000;           // hạn chọn bài trong bảng picker
const ADD_TTL_MS = 5 * 60_000;        // hạn bấm nút "thêm bài liên quan"
const RELATED_COOLDOWN_MS = 120_000;  // mỗi guild tối đa 1 tin gợi ý liên quan mỗi 2 phút
const MAX_PICK = 5;
const MAX_RELATED = 3;

// ── Tiện ích thuần (có test: raptor-harness/test-music-suggest.js) ──────────

// Bỏ dấu tiếng Việt: "Nhạc trẻ Đêm" -> "Nhac tre Dem"
function stripDiacritics(s) {
  return String(s || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

// Gỡ "nhiễu" khỏi tiêu đề trước khi tìm bài liên quan:
// đoạn trong ( ) / [ ] và đoạn ft./feat. phía sau.
function cleanTitleForSearch(title) {
  let t = String(title || '');
  t = t.replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ');
  t = t.replace(/\b(?:ft|feat|featuring)\b\.?\s+.*$/i, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

function truncate(s, n) {
  const str = String(s || '');
  return str.length > n ? `${str.slice(0, n - 1).trimEnd()}…` : str;
}

// Các truy vấn thử lại khi tìm ra 0 kết quả — tối đa 3, theo thứ tự:
//  a) nguyên văn trên SoundCloud (nếu nguồn vừa fail không phải SoundCloud)
//  b) bỏ dấu tiếng Việt, giữ nguyên nguồn vừa fail
//  c) chỉ 4 từ đầu, giữ nguyên nguồn vừa fail
function relaxedQueries(query, failedEngine) {
  const q = String(query || '').trim();
  const out = [];
  const seen = new Set();
  const push = (query2, engine) => {
    if (!query2 || out.length >= 3) return;
    if (query2 === q && engine === failedEngine) return; // trùng hệt lần vừa fail
    const key = `${engine}::${query2.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ query: query2, searchEngine: engine });
  };
  if (failedEngine !== QueryType.SOUNDCLOUD_SEARCH) push(q, QueryType.SOUNDCLOUD_SEARCH);
  const noAccent = stripDiacritics(q);
  if (noAccent !== q) push(noAccent, failedEngine);
  const short = q.split(/\s+/).slice(0, 4).join(' ');
  if (short !== q) push(short, failedEngine);
  return out;
}

// Phân loại URL để playUrl chọn đường phát (hàm thuần — có test):
//  'soundcloud' → phát thẳng bằng engine SoundCloud
//  'youtube'    → tạo track giữ URL gốc, lấy âm thanh khi đến lượt
//  'auto'       → QueryType.AUTO như cũ
const SC_URL_RE = /(soundcloud\.com|snd\.sc)/i;
const YT_URL_RE = /(youtube\.com|youtu\.be|music\.youtube\.com)/i;
function engineForUrl(url) {
  const u = String(url || '');
  if (SC_URL_RE.test(u)) return 'soundcloud';
  if (YT_URL_RE.test(u)) return 'youtube';
  return 'auto';
}

// Options cho select menu chọn bài: tối đa 5, value = chỉ số trong danh sách
function buildPickOptions(tracks) {
  return (tracks || []).slice(0, MAX_PICK).map((t, i) => ({
    label: truncate(`${trackTitle(t)} — ${t?.author || '?'}`, 100),
    description: truncate(`Thời lượng: ${t?.duration || '?'}`, 100),
    value: String(i),
  }));
}

// ── Kho chờ theo nonce (bảng chọn bài + nút thêm bài liên quan) ─────────────
const pickStore = new Map(); // nonce -> { userId, guildId, voiceChannelId, tracks, expiresAt, ... }
const addStore = new Map();  // nonce -> { guildId, tracks, expiresAt }
const lastRelatedAt = new Map(); // guildId -> mốc thời gian lần cuối gửi gợi ý liên quan

function newNonce() {
  return crypto.randomBytes(4).toString('hex');
}

function sweepStore(store, now = Date.now()) {
  for (const [k, v] of store) {
    if (!v || (!v.timer && v.expiresAt <= now)) store.delete(k);
  }
}

function setPending(store, entry) {
  sweepStore(store); // dọn mục hết hạn mỗi lần thêm mới
  const nonce = newNonce();
  store.set(nonce, entry);
  return nonce;
}

function cancelPending(gid) {
  for (const [id, entry] of pickStore) {
    if (entry.guildId !== gid) continue;
    clearTimeout(entry.timer);
    pickStore.delete(id);
    entry.message?.edit({ content: 'Đã ngắt nhạc nên hủy yêu cầu đang chờ.', embeds: [], components: [] }).catch(() => {});
  }
}

function getPending(store, nonce) {
  const entry = store.get(nonce);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    // Với menu chọn bài, bộ hẹn giờ còn phải xử lý tự phát đúng một lần.
    if (!entry.timer) store.delete(nonce);
    return null;
  }
  return entry;
}

function isOwner(entry, userId) {
  return !!entry && entry.userId === userId;
}

// ── Phát nhạc dùng chung ────────────────────────────────────────────────────

function snapshotTrack(t) {
  return {
    url: t?.url || null,
    title: trackTitle(t),
    author: t?.author || '?',
    duration: t?.duration || '?',
    thumbnail: t?.thumbnail || null,
  };
}

function sourceLabelOf(track, fallback) {
  if (track?.bridgedTrack?.source === 'soundcloud') return 'SoundCloud (thay thế YouTube)';
  const id = String(track?.extractor?.identifier || '').toLowerCase();
  if (id.includes('soundcloud')) return 'SoundCloud';
  if (id.includes('youtube')) return 'YouTube';
  return fallback || 'Tìm kiếm';
}

function engineLabel(engine) {
  if (engine === QueryType.SOUNDCLOUD_SEARCH || engine === QueryType.SOUNDCLOUD) return 'SoundCloud';
  if (engine === QueryType.YOUTUBE_SEARCH || engine === QueryType.YOUTUBE) return 'YouTube';
  return 'nguồn khác';
}

// Hàng chờ chỉ chứa link gốc. Luồng YouTube được mở khi thực sự đến lượt.
async function playUrl(player, { voiceChannel, url, requestedBy, textChannel, guildId, knownTrack }) {
  let wasActive = false;
  try {
    const q0 = player.nodes?.get?.(guildId);
    wasActive = !!(q0?.currentTrack || q0?.current);
  } catch {}
  const kind = engineForUrl(url);
  logMusicEvent({ type: 'attempt', guildId, url, source: kind, detail: 'playUrl' });
  const applyVolume = async (res) => {
    try {
      const st = await require('../utils/guildSettings').getGuildSettings(guildId).catch(() => null);
      const dv = st?.musicDefaultVolume;
      if (!wasActive && Number.isFinite(dv)) {
        const q = res?.queue || player.nodes?.get?.(guildId);
        if (q?.node?.setVolume) q.node.setVolume(Math.min(100, Math.max(0, dv)));
      }
    } catch {}
  };
  const previous = player.nodes?.get?.(guildId);
  // Trong lúc tải metadata, người nghe có thể đã ngắt nhạc hoặc sang phòng khác.
  const checkSession = result => {
    const guild = voiceChannel.guild;
    const member = guild?.members?.cache?.get(requestedBy?.id);
    const botRoom = guild?.members?.me?.voice?.channelId;
    if (previous?.deleted || (botRoom && botRoom !== voiceChannel.id) ||
        (member && !requestedBy.bot && member.voice?.channelId !== voiceChannel.id)) {
      throw Object.assign(new Error('Đã hủy yêu cầu vì phòng voice thay đổi.'), { code: 'QUEUE_DELETED' });
    }
    if (result?.playlist && guild && !player.nodes?.get?.(guildId)) {
      require('./room').guardTracks({ guild, tracks: { toArray: () => [] } }, result.playlist,
        require('../utils/guildSettings').lastKnown(guildId));
    }
    return result;
  };
  const options = { nodeOptions: { metadata: { channel: textChannel } }, requestedBy, afterSearch: checkSession };
  let target = url;
  if (kind === 'youtube') {
    const { youtubeTrack } = require('./youtube');
    target = await youtubeTrack(player, url, requestedBy, guildId, knownTrack);
  } else {
    options.searchEngine = kind === 'soundcloud' ? QueryType.SOUNDCLOUD : QueryType.AUTO;
  }
  checkSession();
  const res = await player.play(voiceChannel, target, options);
  if (res.track?.raw?.playbackError) {
    const error = new Error(res.track.raw.playbackError);
    error.code = 'PLAYBACK_ERROR';
    if (res.queue?.deleted) error.code = 'QUEUE_DELETED';
    throw error;
  }
  await applyVolume(res);
  return res;
}

// Embed "🎶 Đã thêm vào hàng chờ" — cùng format với play.js
function addedEmbed(track, { label, footerUser, note } = {}) {
  track = track?.bridgedTrack || track;
  const lines = [
    `**${track?.cleanTitle || track?.title || 'Bài hát'}**`,
    `Tác giả: ${track?.author || '?'}`,
    `Thời lượng: ${track?.duration || '?'}`,
    `Nguồn: ${label}`,
  ];
  if (note) lines.push(`_${note}_`);
  return embed({
    title: '🎶 Đã thêm vào hàng chờ',
    description: lines.join('\n'),
    thumbnail: track?.thumbnail,
    footer: footerUser ? `Yêu cầu bởi ${footerUser}` : undefined,
  });
}

// ── Tính năng 1: bảng chọn bài ──────────────────────────────────────────────

// Hiện bảng chọn (dùng cho cả tìm thường lẫn gợi ý nới lỏng).
// Hết hạn mà chưa ai chọn → tự phát bài đầu tiên trong danh sách.
async function showPicker(interaction, client, { tracks, resolved, channel, title, note }) {
  const snaps = tracks.slice(0, MAX_PICK).map(snapshotTrack);
  const nonce = newNonce();
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`musicpick:${nonce}`)
    .setPlaceholder('🎵 Chọn một bài để phát...')
    .addOptions(buildPickOptions(snaps));
  const lines = snaps.map((t, i) => `${i + 1}. **${truncate(t.title, 80)}** — ${t.author} • ${t.duration}`);
  if (note) lines.unshift(`_${note}_`);
  const msg = await interaction.followUp({
    embeds: [embed({
      title,
      description: lines.join('\n'),
      footer: `Chỉ ${interaction.user.tag} chọn được • Không chọn thì bot phát bài đầu sau 60 giây`,
    })],
    components: [new ActionRowBuilder().addComponents(menu)],
  });
  // Discord có thể mất vài giây để gửi. Chỉ bắt đầu đếm sau khi có tin nhắn.
  const expiresAt = Date.now() + PICK_TTL_MS;
  const entry = {
    userId: interaction.user.id,
    guildId: interaction.guildId,
    voiceChannelId: channel.id,
    tracks: snaps,
    expiresAt,
    requester: interaction.user,
    textChannel: interaction.channel,
    label: resolved?.label,
    message: msg,
  };
  pickStore.set(nonce, entry);
  entry.timer = setTimeout(() => {
    autoPlayFirst(client, nonce).catch(() => {});
  }, Math.max(0, expiresAt - Date.now()));
  if (entry.timer.unref) entry.timer.unref();
  return nonce;
}

async function autoPlayFirst(client, nonce) {
  const entry = pickStore.get(nonce);
  if (!entry) return; // đã có người chọn rồi
  pickStore.delete(nonce);
  const player = playerOf(client);
  const first = entry.tracks[0];
  if (!player || !first?.url) return;
  try {
    const guild = client?.guilds?.cache?.get(entry.guildId);
    const vc = guild?.channels?.cache?.get(entry.voiceChannelId);
    const member = guild?.members?.cache?.get(entry.userId)
      ?? await guild?.members?.fetch?.(entry.userId).catch(() => null);
    if (!(await require('../utils/commandPolicy').musicAvailable(entry.guildId)) ||
        (guild?.members?.me?.voice?.channelId && guild.members.me.voice.channelId !== entry.voiceChannelId)) {
      await entry.message?.edit({ content: 'Phòng hoặc cài đặt nhạc đã thay đổi nên không tự phát.', embeds: [], components: [] }).catch(() => {});
      return;
    }
    if (!vc || member?.voice?.channelId !== entry.voiceChannelId) {
      await entry.message?.edit({
        content: 'Người yêu cầu đã rời phòng nên không tự phát.',
        embeds: [], components: [],
      }).catch(() => {});
      return;
    }
    const res = await playUrl(player, {
      voiceChannel: vc,
      url: first.url,
      knownTrack: first,
      requestedBy: entry.requester,
      textChannel: entry.textChannel,
      guildId: entry.guildId,
    });
    await entry.message?.edit({
      embeds: [addedEmbed(res?.track, {
        label: sourceLabelOf(res?.track, entry.label),
        footerUser: entry.requester?.tag,
        note: '⏱️ Hết giờ chọn — bot phát bài đầu tiên trong danh sách.',
      })],
      components: [],
    }).catch(() => {});
  } catch (e) {
    await entry.message?.edit({ embeds: [errorEmbed(friendlyPlayError(e))], components: [] }).catch(() => {});
  }
}

// Xử lý khi người dùng chọn 1 bài trong bảng (interactionCreate chuyển về)
async function handlePickSelect(interaction, client) {
  const nonce = String(interaction.customId || '').split(':')[1];
  const entry = getPending(pickStore, nonce);
  if (!entry) {
    return interaction.reply({ content: 'Danh sách chọn đã hết hạn, dùng /play lại nhé.', ephemeral: true }).catch(() => {});
  }
  if (!isOwner(entry, interaction.user.id)) {
    return interaction.reply({ content: 'Bài này do người khác yêu cầu — dùng /play để chọn bài của bạn.', ephemeral: true }).catch(() => {});
  }
  const idx = parseInt(interaction.values?.[0], 10);
  const picked = Number.isInteger(idx) ? entry.tracks[idx] : null;
  if (!picked?.url) {
    return interaction.reply({ content: 'Danh sách chọn đã hết hạn, dùng /play lại nhé.', ephemeral: true }).catch(() => {});
  }
  // Người chọn phải còn ở đúng kênh voice lúc yêu cầu
  const guild = interaction.guild || client?.guilds?.cache?.get(entry.guildId);
  const vc = guild?.channels?.cache?.get(entry.voiceChannelId);
  if (!vc || interaction.member?.voice?.channelId !== entry.voiceChannelId) {
    return interaction.reply({ content: 'Bạn cần ở trong kênh voice lúc nãy mới chọn bài được — vào lại kênh rồi dùng /play nhé.', ephemeral: true }).catch(() => {});
  }
  const player = playerOf(client);
  if (!player) {
    return interaction.reply({ embeds: [errorEmbed('Player nhạc chưa khởi tạo.')], ephemeral: true }).catch(() => {});
  }
  // Chốt chọn: gỡ khỏi kho để hạn giờ không tự phát chồng
  pickStore.delete(nonce);
  if (entry.timer) clearTimeout(entry.timer);
  await interaction.deferUpdate().catch(() => {});
  try {
    const res = await playUrl(player, {
      voiceChannel: vc,
      url: picked.url,
      knownTrack: picked,
      requestedBy: interaction.user,
      textChannel: interaction.channel,
      guildId: entry.guildId,
    });
    await interaction.editReply({
      embeds: [addedEmbed(res?.track, { label: sourceLabelOf(res?.track, entry.label), footerUser: interaction.user.tag })],
      components: [],
    }).catch(() => {});
  } catch (e) {
    console.error('[musicpick]', e?.message);
    await interaction.editReply({ embeds: [errorEmbed(friendlyPlayError(e))], components: [] }).catch(() => {});
  }
}

// ── Tính năng 2: gợi ý khi không tìm thấy ───────────────────────────────────

// Thử lần lượt các truy vấn nới lỏng; thấy kết quả là hiện bảng chọn ngay.
// Trả true nếu đã hiện bảng chọn, false nếu mọi đường đều 0 kết quả.
async function tryRelaxedSuggestions(interaction, client, { channel, resolved }) {
  const player = playerOf(client);
  if (!player) return false;
  const ytDead = isYoutubeExtractorDead(player);
  for (const c of relaxedQueries(resolved.query, resolved.searchEngine)) {
    // Extractor YouTube đã chết: bỏ qua các ứng viên tìm trên YouTube —
    // mỗi lần thử đều phải chờ nó tạo phiên lại rồi mới fail, rất lâu.
    if (ytDead && c.searchEngine === QueryType.YOUTUBE_SEARCH) continue;
    let tracks = [];
    try {
      const r = await player.search(c.query, { requestedBy: interaction.user, searchEngine: c.searchEngine });
      tracks = r?.tracks || [];
    } catch {}
    if (tracks.length) {
      await showPicker(interaction, client, {
        tracks,
        resolved,
        channel,
        title: '🔍 Không thấy bài đó — có phải bạn muốn một trong các bài này?',
        note: `Bot thử tìm lại "${c.query}" trên ${engineLabel(c.searchEngine)}.`,
      });
      return true;
    }
  }
  return false;
}

// Đường /play cho adapter tìm kiếm (từ khóa thường hoặc "sc <tên>").
// Trả true = đã xử lý xong (đã phát / đã hiện bảng chọn / đã báo lỗi);
// trả false = không tìm thấy ở mọi đường → /play đi tiếp đường cũ.
async function handleKeywordPlay(interaction, client, { channel, resolved }) {
  const player = playerOf(client);
  if (!player) return false;
  // Tìm trên YouTube mà extractor YouTube đã chết (innertube null): bỏ qua
  // hẳn lần tìm YouTube (chắc chắn 0 kết quả sau một lúc chờ dài), đi thẳng
  // vào gợi ý nới lỏng — ứng viên đầu tiên của luồng nới lỏng là nguyên văn
  // truy vấn trên SoundCloud.
  if (resolved.searchEngine === QueryType.YOUTUBE_SEARCH && isYoutubeExtractorDead(player)) {
    return tryRelaxedSuggestions(interaction, client, { channel, resolved });
  }
  let tracks = [];
  try {
    const r = await player.search(resolved.query, { requestedBy: interaction.user, searchEngine: resolved.searchEngine });
    tracks = r?.tracks || [];
  } catch {}
  if (tracks.length >= 2) {
    await showPicker(interaction, client, { tracks, resolved, channel, title: '🔎 Chọn bài bạn muốn phát' });
    return true;
  }
  if (tracks.length === 1) {
    try {
      const res = await playUrl(player, {
        voiceChannel: channel,
        url: tracks[0].url,
        knownTrack: tracks[0],
        requestedBy: interaction.user,
        textChannel: interaction.channel,
        guildId: interaction.guildId,
      });
      await interaction.followUp({
        embeds: [addedEmbed(res?.track, {
          label: sourceLabelOf(res?.track, resolved.label),
          footerUser: interaction.user.tag,
          note: resolved.note || undefined,
        })],
      });
      return true;
    } catch (e) {
      console.error('[play-suggest] phát kết quả duy nhất lỗi:', e?.message);
      if (!/No results|Empty|Noresult/i.test(e?.message || '')) {
        await interaction.followUp({ embeds: [errorEmbed(friendlyPlayError(e))] }).catch(() => {});
        return true;
      }
      // Search thấy mà phát không trích xuất được → rơi xuống gợi ý nới lỏng
    }
  }
  return tryRelaxedSuggestions(interaction, client, { channel, resolved });
}

// ── Tính năng 3: gợi ý bài liên quan khi bài mới bắt đầu phát ───────────────

// Tìm bài liên quan tới 1 bài (SoundCloud): tìm "tác giả + tiêu đề đã gỡ nhiễu",
// loại chính bài đó + trùng URL, trả tối đa `limit` bản chụp (url/title/author/...).
// Dùng chung cho gợi ý liên quan (suggestRelated) và tự phát nối tiếp (autoplay).
async function findRelatedTracks(player, track, limit = MAX_RELATED) {
  if (!player?.search || !track) return [];
  const q = `${track.author || ''} ${cleanTitleForSearch(track.title)}`.trim();
  if (!q) return [];
  const r = await player.search(q, { requestedBy: track.requestedBy || undefined, searchEngine: QueryType.SOUNDCLOUD_SEARCH }).catch(() => null);
  const seen = new Set([track.url]);
  const rel = [];
  for (const t of r?.tracks || []) {
    if (!t?.url || seen.has(t.url)) continue;
    seen.add(t.url);
    rel.push(snapshotTrack(t));
    if (rel.length >= limit) break;
  }
  return rel;
}

// Được PlayerStart (index.js) gọi chạy nền — mọi lỗi đều tự nuốt.
async function suggestRelated(queue, track) {
  try {
    if (!queue || !track) return;
    const guildId = queue.guild?.id;
    const textChannel = queue.metadata?.channel;
    if (!guildId || !textChannel?.send) return;
    const now = Date.now();
    if (now - (lastRelatedAt.get(guildId) || 0) < RELATED_COOLDOWN_MS) return;
    let upcoming = 0;
    try {
      const t = queue.tracks;
      upcoming = typeof t?.size === 'number' ? t.size : (t?.toArray?.() || []).length;
    } catch {}
    if (upcoming >= 3) return; // hàng chờ đã nhiều bài thì thôi
    const player = queue.player || playerOf(null);
    if (!player?.search) return;
    const rel = await findRelatedTracks(player, track, MAX_RELATED);
    if (!rel.length) return;
    const nonce = setPending(addStore, { guildId, tracks: rel, expiresAt: Date.now() + ADD_TTL_MS });
    const row = new ActionRowBuilder().addComponents(
      rel.map((t, i) => new ButtonBuilder()
        .setCustomId(`musicadd:${nonce}:${i}`)
        .setLabel(truncate(t.title, 80))
        .setStyle(ButtonStyle.Secondary)),
    );
    lastRelatedAt.set(guildId, Date.now());
    await textChannel.send({
      embeds: [embed({
        title: '🎧 Nghe tiếp bài liên quan?',
        description: rel.map((t, i) => `${i + 1}. **${truncate(t.title, 80)}** — ${t.author} • ${t.duration}`).join('\n'),
        footer: 'Bấm nút để thêm bài vào hàng chờ • Gợi ý hết hạn sau 5 phút',
      })],
      components: [row],
    }).catch(() => {});
  } catch {}
}

// Xử lý nút "thêm bài liên quan" (interactionCreate chuyển về)
async function handleAddButton(interaction, client) {
  const parts = String(interaction.customId || '').split(':');
  const entry = getPending(addStore, parts[1]);
  const idx = parseInt(parts[2], 10);
  const picked = entry && Number.isInteger(idx) ? entry.tracks[idx] : null;
  if (!picked?.url) {
    return interaction.reply({ content: 'Gợi ý đã hết hạn.', ephemeral: true }).catch(() => {});
  }
  const vc = interaction.member?.voice?.channel;
  if (!vc) {
    return interaction.reply({ content: 'Vào kênh voice rồi bấm thêm bài nhé.', ephemeral: true }).catch(() => {});
  }
  const player = playerOf(client);
  if (!player) {
    return interaction.reply({ embeds: [errorEmbed('Player nhạc chưa khởi tạo.')], ephemeral: true }).catch(() => {});
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    await playUrl(player, {
      voiceChannel: vc,
      url: picked.url,
      knownTrack: picked,
      requestedBy: interaction.user,
      textChannel: interaction.channel,
      guildId: interaction.guildId,
    });
    await interaction.editReply({ content: `🎶 Đã thêm **${truncate(picked.title, 100)}** vào hàng chờ` }).catch(() => {});
  } catch (e) {
    console.error('[musicadd]', e?.message);
    await interaction.editReply({ embeds: [errorEmbed(friendlyPlayError(e))] }).catch(() => {});
  }
}

module.exports = {
  handleKeywordPlay,
  addedEmbed,
  sourceLabelOf,
  tryRelaxedSuggestions,
  handlePickSelect,
  handleAddButton,
  suggestRelated,
  findRelatedTracks,
  playUrl,
  // Hàm thuần + kho chờ — cho test
  stripDiacritics,
  cleanTitleForSearch,
  relaxedQueries,
  buildPickOptions,
  engineForUrl,
  truncate,
  pickStore,
  addStore,
  setPending,
  getPending,
  cancelPending,
  isOwner,
};
