const { SlashCommandBuilder } = require('discord.js');
const { QueryType } = require('discord-player');
const { embed, errorEmbed } = require('../../utils/embeds');
const { requireVoice, friendlyPlayError, playerOf } = require('../../music/helpers');
const { resolvePlayable, isSearchEngine } = require('../../music/sources');
const { logMusicEvent } = require('../../music/diag');
const { playUrl, addedEmbed, sourceLabelOf } = require('../../music/suggest');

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
    if (resolved.adapter !== 'youtube') {
      logMusicEvent({ type: 'attempt', guildId: interaction.guildId, url: resolved.query, source: resolved.adapter, detail: `searchEngine=${resolved.searchEngine}` });
    }

    await interaction.deferReply();
    const wasActive = (() => {
      try {
        const q0 = player.nodes?.get?.(interaction.guildId);
        return !!(q0?.currentTrack || q0?.current);
      } catch { return false; }
    })();
    try {
      if (resolved.adapter === 'youtube') {
        const { track } = await playUrl(player, {
          voiceChannel: channel, url: resolved.query, requestedBy: interaction.user,
          textChannel: interaction.channel, guildId: interaction.guildId,
        });
        return interaction.followUp({ embeds: [addedEmbed(track, {
          label: sourceLabelOf(track, 'YouTube'), footerUser: interaction.user.tag,
        })] });
      }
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
        afterSearch(result) {
          if (interaction.member.voice.channelId !== channel.id ||
              (interaction.guild.members.me.voice.channelId && interaction.guild.members.me.voice.channelId !== channel.id)) {
            throw Error('Đã hủy vì người nghe chuyển phòng.');
          }
          // Từ chối playlist vượt hạn mức trước khi mở một kết nối voice mới.
          if (result.playlist && !player.nodes.get(interaction.guildId)) {
            const empty = { guild: interaction.guild, tracks: { toArray: () => [] } };
            require('../../music/room').guardTracks(empty, result.playlist,
              require('../../utils/guildSettings').lastKnown(interaction.guildId));
          }
          return result;
        },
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
      // Giữ đường dự phòng cho link SoundCloud khi extractor trả về rỗng.
      if (noResult && resolved.adapter === 'soundcloud') {
        try {
          const { resolveDirectUrl } = require('../../music/fallback');
          const direct = await resolveDirectUrl(resolved.query);
          const { track } = await player.play(channel, direct.url, {
            nodeOptions: { metadata: { channel: interaction.channel } },
            requestedBy: interaction.user, searchEngine: QueryType.AUTO,
          });
          return interaction.followUp({ embeds: [addedEmbed(track, {
            label: 'SoundCloud (dự phòng)', footerUser: interaction.user.tag,
          })] });
        } catch (fallbackError) {
          logMusicEvent({ type: 'error', guildId: interaction.guildId, source: 'soundcloud', detail: fallbackError.message });
        }
      }
      const msg = friendlyPlayError(e);
      if (interaction.deferred) await interaction.followUp({ embeds: [errorEmbed(msg)] }).catch(() => {});
      else await interaction.reply({ embeds: [errorEmbed(msg)], ephemeral: true }).catch(() => {});
    }
  },
};
