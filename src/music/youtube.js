// Lấy âm thanh khi đến lượt bài, kể cả bài đã nằm trong hàng chờ từ trước.
const { GuildQueueEvent, QueryType } = require('discord-player');
const fallback = require('./fallback');
const { logMusicEvent } = require('./diag');

async function youtubeTrack(player, url, requestedBy, guildId, knownTrack) {
  let meta = knownTrack;
  if (!meta?.title) {
    try {
      meta = await fallback.resolveDirectUrl(url, { metadataOnly: true });
    } catch (error) {
      logMusicEvent({ type: 'error', guildId, url, source: 'youtube-metadata', detail: error.message });
      // oEmbed vẫn có thể trả tên bài khi yt-dlp chưa lấy được định dạng.
      const endpoint = new URL('https://www.youtube.com/oembed');
      endpoint.searchParams.set('url', url);
      endpoint.searchParams.set('format', 'json');
      const info = await fetch(endpoint, { signal: AbortSignal.timeout(5000) })
        .then(res => res.ok ? res.json() : null).catch(() => null);
      if (!info?.title) throw new Error('Không lấy được tên video YouTube. Bạn thử tìm bằng tên bài nhé.');
      meta = { title: info.title, author: info.author_name, thumbnail: info.thumbnail_url };
    }
  }
  const track = fallback.makeYtdlpTrack(player, url, meta, requestedBy);
  if (!track) throw new Error('Không tạo được bài hát từ link YouTube.');
  return track;
}

function titleWords(title) {
  const text = String(title || '').normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/đ/g, 'd').replace(/\b(official|video|lyrics?|audio|mv|hd|4k)\b/g, ' ');
  return new Set(text.match(/[\p{L}\p{N}]+/gu));
}

function matchesSong(original, candidate) {
  const expected = titleWords(original.title);
  const actual = titleWords(candidate.title);
  if (!expected.size || !actual.size) return false;
  const common = [...expected].filter(word => actual.has(word)).length;
  if (common / Math.max(expected.size, actual.size) < 0.75) return false;
  if (original.durationMS > 0 && candidate.durationMS > 0) {
    return Math.abs(original.durationMS - candidate.durationMS) <= Math.max(10000, original.durationMS * 0.12);
  }
  // Khi thiếu thời lượng, chỉ nhận tiêu đề đủ dài và trùng toàn bộ từ.
  return common >= 3 && common === expected.size && common === actual.size;
}

async function soundCloudStream(track, queue, signal) {
  const result = await queue.player.search(track.cleanTitle || track.title, {
    requestedBy: track.requestedBy || undefined,
    searchEngine: QueryType.SOUNDCLOUD_SEARCH,
  });
  signal.throwIfAborted();
  const match = result.tracks.find(song => song.source === 'soundcloud' && matchesSong(track, song));
  if (!match?.extractor) return null;
  const stream = await match.extractor.stream(match);
  if (!stream) return null;
  if (signal.aborted) {
    stream.destroy?.();
    signal.throwIfAborted();
  }
  track.bridgedTrack = match;
  track.bridgedExtractor = match.extractor;
  return stream;
}

async function youtubeStream(track, queue) {
  const context = { guildId: queue.guild.id, title: track.title, url: track.url };
  const controller = new AbortController();
  const { signal } = controller;
  const cancel = target => {
    if (target === queue) controller.abort();
  };
  const events = queue.player.events;
  const finish = (target, ended) => {
    if (ended === track) cancel(target);
  };
  function cleanup() {
    events.off(GuildQueueEvent.QueueDelete, cancel);
    events.off(GuildQueueEvent.ConnectionDestroyed, cancel);
    events.off(GuildQueueEvent.PlayerFinish, finish);
    events.off(GuildQueueEvent.PlayerSkip, finish);
  }
  events.on(GuildQueueEvent.QueueDelete, cancel);
  events.on(GuildQueueEvent.ConnectionDestroyed, cancel);
  events.on(GuildQueueEvent.PlayerFinish, finish);
  events.on(GuildQueueEvent.PlayerSkip, finish);
  let pipe, youtubeError;
  let searchTimer;
  track.bridgedTrack = null;
  track.bridgedExtractor = null;
  delete track.raw.playbackError;
  delete track.raw.interrupted;
  const source = Symbol();
  track.raw.activeSource = source;
  try {
    for (const retry of [false, true]) {
      try {
        pipe = await fallback.createYtdlpStream(track.url, {
          ...context, retry, signal,
          onInterrupted() {
            if (!signal.aborted && track.raw.activeSource === source) track.raw.interrupted = true;
          },
        });
        pipe.once('close', cleanup);
        return pipe;
      } catch (error) {
        youtubeError = error;
        signal.throwIfAborted();
        logMusicEvent({
          ...context, type: 'stream-dead', source: 'ytdlp-pipe',
          detail: `Lần ${retry ? 2 : 1} — ${error.message}`,
        });
        if (/thiếu chương trình|ENOENT|EACCES/i.test(error.message)) break;
      }
    }
    const deadline = new Promise((_, reject) => {
      searchTimer = setTimeout(() => reject(new Error('SoundCloud không phản hồi sau 15 giây')), 15000);
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    const stream = await Promise.race([soundCloudStream(track, queue, signal), deadline]);
    if (!stream) throw new Error('Không tìm thấy bản SoundCloud phù hợp');
    logMusicEvent({ ...context, type: 'fallback', source: 'soundcloud', detail: `Đổi sang ${track.bridgedTrack.title}` });
    return stream;
  } catch (error) {
    if (!signal.aborted) {
      logMusicEvent({ ...context, type: 'error', source: 'soundcloud', detail: error.message });
    }
    // discord-player 7 phát PlayerError nhưng vẫn có thể trả về kết quả từ play().
    track.raw.playbackError = signal.aborted
      ? 'Đã hủy yêu cầu phát nhạc.'
      : 'Lỗi nguồn YouTube. ' + require('./errors').explain(youtubeError) + ' Chưa tìm được bản SoundCloud thay thế.';
    controller.abort();
    throw new Error(track.raw.playbackError);
  } finally {
    clearTimeout(searchTimer);
    if (!pipe || pipe.closed) cleanup();
  }
}

module.exports = { youtubeTrack, youtubeStream, matchesSong };
