const { escapeMarkdown } = require('discord.js');
const { embed } = require('../utils/embeds');
const sessions = new Map();
function parse(raw) {
  const lines = [];
  for (const row of String(raw || '').slice(0, 80000).split('\n')) {
    const text = row.replace(/\[[^\]]+\]/g, '').trim().slice(0, 240);
    for (const [, min, sec] of row.matchAll(/\[(\d{1,3}):(\d{2}(?:\.\d{1,3})?)\]/g)) {
      if (text) lines.push({ at: Math.round((Number(min) * 60 + Number(sec)) * 1000), text });
    }
  }
  return lines.sort((a,b) => a.at - b.at);
}
function frame(lines, time) {
  const index = lines.findLastIndex(l => l.at <= time);
  const begin = Math.max(0,index - 1);
  return lines.slice(begin,index + 3).map((line,n) => {
    const text = escapeMarkdown(line.text);
    return n + begin === index ? '**▶ ' + text + '**' : text;
  }).join('\n');
}
async function synced(player, track, query) {
  if (!player?.lyrics?.search) return [];
  const results = await player.lyrics.search({ q: query }).catch(() => []);
  const song = results.find(s => s.syncedLyrics && (!s.duration || !track.durationMS || Math.abs(s.duration * 1000 - track.durationMS) < 12000));
  return parse(song?.syncedLyrics);
}
async function live(i, q, track, query) {
  const lines = await synced(i.client.player, track, query);
  if (!lines.length || q.deleted || q.currentTrack !== track) return false;
  const id = i.guildId + ':' + i.user.id;
  clearInterval(sessions.get(id));
  let last, pending = false;
  const until = Date.now() + 13 * 60000;
  function stop() {
    clearInterval(timer);
    if (sessions.get(id) === timer) sessions.delete(id);
  }
  async function tick() {
    if (q.deleted || q.currentTrack !== track || Date.now() > until) return stop();
    if (pending || q.node.isPaused() && last) return;
    pending = true;
    try {
      const text = frame(lines, q.node.getTimestamp()?.current?.value || 0);
      if (text !== last) {
        await i.editReply({ embeds: [embed({ title: ('🎤 ' + query).slice(0, 250),
          description: text, footer: 'LRCLIB · Theo bài đang phát, cập nhật mỗi 3 giây' })] });
        last = text;
      }
    } catch { stop(); }
    finally { pending = false; }
  }
  const timer = setInterval(tick, 3000);
  timer.unref?.();
  sessions.set(id, timer);
  await tick();
  return true;
}
module.exports = { live, frame, parse, synced };
