const { SlashCommandBuilder } = require('discord.js');
const { QueryType } = require('discord-player');
const { embed, errorEmbed } = require('../../utils/embeds');
const { requireVoice, friendlyPlayError, playerOf } = require('../../music/helpers');
const { resolvePlayable, isSearchEngine } = require('../../music/sources');
const { logMusicEvent } = require('../../music/diag');

// Đường dự phòng yt-dlp (bản vá 1.0.8): lấy metadata bằng yt-dlp rồi phát
// TRACK dựng từ metadata đó — lúc track chạy, hook onBeforeCreateStream
// (src/index.js) cấp ỐNG yt-dlp cho track YouTube thay vì để discord-player
// tự tải link googlevideo (đường đó chết ngay trên host này). Dựng track /
// phát track hỏng -> quay về cách cũ: phát link audio trực tiếp bằng AUTO.
// Trả kết quả followUp nếu phát được, null nếu hỏng (để đường chính đi tiếp).
// Giữ nguyên format embed "(dự phòng)" như trước; volume mặc định của server
// vẫn do đường chính (player.play trực tiếp) áp dụng như cũ.
async function tryYtdlpPlay(player, interaction, channel, resolved) {
  try {
    console.log('[play] thử đường dự phòng yt-dlp...');
    const { resolveDirectUrl, makeYtdlpTrack } = require('../../music/fallback');
    const direct = await resolveDirectUrl(resolved.query);
    let res2 = null;
    const track = makeYtdlpTrack(player, resolved.query, direct, interaction.user);
    if (track) {
      try {
        res2 = await player.play(channel, track, {
          nodeOptions: { metadata: { channel: interaction.channel } },
          requestedBy: interaction.user,
        });
      } catch (e) {
        console.error('[play-fallback] phát track ống yt-dlp lỗi, quay về link trực tiếp:', e?.message);
        res2 = null;
      }
    }
    if (!res2) {
      res2 = await player.play(channel, direct.url, {
        nodeOptions: { metadata: { channel: interaction.channel } },
        requestedBy: interaction.user,
        searchEngine: QueryType.AUTO,
      });
    }
    const track2 = res2?.track;
    return interaction.followUp({
      embeds: [embed({
        title: '🎶 Đã thêm vào hàng chờ',
        description: [
          `**${track2?.cleanTitle || track2?.title || direct.title || 'Bài hát'}**`,
          `Tác giả: ${track2?.author || direct.author || '?'}`,
          `Thời lượng: ${track2?.duration || direct.duration || '?'}`,
          `Nguồn: ${resolved.label} (dự phòng)`,
        ].join('\n'),
        thumbnail: track2?.thumbnail || direct.thumbnail,
        footer: `Yêu cầu bởi ${interaction.user.tag}`,
      })],
    });
  } catch (e2) {
    console.error('[play-fallback]', e2?.message);
    return null;
  }
}

module.exports = {
  group: 'nhạc',
  data: new SlashCommandBuilder()
    .setName('play')
    .setDescription('Phát nhạc (YouTube / SoundCloud / link)')
    .addStringOption(o => o.setName('song').setDescription('Tên bài hát, link YouTube/SoundCloud/mp3 (thêm "sc " ở đầu để tìm SoundCloud)').setRequired(true)),
  async execute(interaction, client) {
    const channel = await requireVoice(interaction);
    if (!channel) return;
    const player = playerOf(client);
    if (!player) return interaction.reply({ embeds: [errorEmbed('Player nhạc chưa khởi tạo.')], ephemeral: true });

    const raw = interaction.options.getString('song', true);
    let resolved;
    try {
      resolved = resolvePlayable(raw);
    } catch (e) {
      return interaction.reply({ embeds: [errorEmbed(friendlyPlayError(e))], ephemeral: true });
    }
    // Ghi chẩn đoán bền (Console Botkeep không giữ log runtime)
    logMusicEvent({ type: 'attempt', guildId: interaction.guildId, url: resolved.query, source: resolved.adapter, detail: `searchEngine=${resolved.searchEngine}` });

    await interaction.deferReply();
    const wasActive = (() => {
      try {
        const q0 = player.nodes?.get?.(interaction.guildId);
        return !!(q0?.currentTrack || q0?.current);
      } catch { return false; }
    })();
    // Link YouTube: extractor YouTube đang chết trên host này (tạo phiên
    // Innertube luôn fail, chờ rất lâu mới ra 0 kết quả) → đi THẲNG đường
    // yt-dlp (có cookie) cho nhanh. yt-dlp hỏng mới rơi xuống đường extractor
    // như cũ; cờ ytdlpTried chặn không cho catch chạy lại yt-dlp lần 2.
    let ytdlpTried = false;
    if (resolved.adapter === 'youtube') {
      ytdlpTried = true;
      const done = await tryYtdlpPlay(player, interaction, channel, resolved);
      if (done) return;
    }
    try {
      // Adapter tìm kiếm (từ khóa thường hoặc "sc <tên>"): suggest.js search
      // trước để hiện bảng chọn bài, hoặc gợi ý nới lỏng khi không thấy bài nào.
      // Không thấy ở mọi đường → ném lỗi No results để rơi xuống catch chung
      // (yt-dlp dự phòng → lỗi thân thiện) như đường cũ.
      if (isSearchEngine(resolved.searchEngine)) {
        const done = await require('../../music/suggest').handleKeywordPlay(interaction, client, { channel, resolved });
        if (done) return;
        const ne = new Error('No results');
        ne.suggestTried = true; // catch khỏi chạy lại gợi ý nới lỏng lần nữa
        throw ne;
      }
      const res = await player.play(channel, resolved.query, {
        nodeOptions: { metadata: { channel: interaction.channel } },
        requestedBy: interaction.user,
        searchEngine: resolved.searchEngine,
      });
      const track = res?.track;
      // Volume mặc định theo server (dashboard tab Music) khi bắt đầu phiên mới
      try {
        const st = await require('../../utils/guildSettings').getGuildSettings(interaction.guildId).catch(() => null);
        const dv = st?.musicDefaultVolume;
        if (!wasActive && Number.isFinite(dv)) {
          const q = res?.queue || player.nodes?.get?.(interaction.guildId);
          if (q?.node?.setVolume) q.node.setVolume(Math.min(100, Math.max(0, dv)));
        }
      } catch {}
      const lines = [
        `**${track.cleanTitle || track.title}**`,
        `Tác giả: ${track.author || '?'}`,
        `Thời lượng: ${track.duration || '?'}`,
        `Nguồn: ${resolved.label}`,
      ];
      if (resolved.note) lines.push(`_${resolved.note}_`);
      await interaction.followUp({
        embeds: [embed({
          title: '🎶 Đã thêm vào hàng chờ',
          description: lines.join('\n'),
          thumbnail: track.thumbnail,
          footer: `Yêu cầu bởi ${interaction.user.tag}`,
        })],
      });
    } catch (e) {
      console.error('[play]', e?.message);
      const noResult = /No results|Empty|Noresult/i.test(e?.message || '');
      // Đường trực tiếp mà ra lỗi không-thấy-bài trên engine tìm kiếm:
      // thử gợi ý nới lỏng trước (yt-dlp vẫn là đường cuối, lỗi thân thiện sau cùng)
      if (noResult && !e?.suggestTried && isSearchEngine(resolved.searchEngine)) {
        try {
          const suggested = await require('../../music/suggest').tryRelaxedSuggestions(interaction, client, { channel, resolved });
          if (suggested) return;
        } catch (e3) {
          console.error('[play-suggest]', e3?.message);
        }
      }
      // Extractor chính không ra kết quả (hay gặp ở SoundCloud) → thử yt-dlp lấy link trực tiếp
      if (noResult && !ytdlpTried && (resolved.adapter === 'soundcloud' || resolved.adapter === 'youtube')) {
        const done = await tryYtdlpPlay(player, interaction, channel, resolved);
        if (done) return;
      }
      const msg = friendlyPlayError(e);
      if (interaction.deferred) await interaction.followUp({ embeds: [errorEmbed(msg)] }).catch(() => {});
      else await interaction.reply({ embeds: [errorEmbed(msg)], ephemeral: true }).catch(() => {});
    }
  },
};
