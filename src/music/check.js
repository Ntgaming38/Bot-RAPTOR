const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { PermissionFlagsBits } = require('discord.js');
const { QueryType } = require('discord-player');
const { resolveYtdlpBinaryPath } = require('./ytdlpBin');
const { explain } = require('./errors');
const config = require('../config');
const exec = promisify(execFile);
const cache = new WeakMap();

async function version(file, flag) {
  if (!file) throw new Error('ENOENT');
  const { stdout } = await exec(file, [flag], { timeout: 4000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 });
  return stdout.split('\n')[0].replace(/^ffmpeg version /, '').split(' ')[0].slice(0, 45);
}

async function probe(name, action, ms = 12_000) {
  const controller = new AbortController();
  let timer;
  try {
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => { reject(new Error('timeout')); controller.abort(); }, ms);
    });
    const result = await Promise.race([action(controller.signal), deadline]);
    return '🟢 **' + name + '** · ' + result;
  } catch (err) {
    return '🔴 **' + name + '** · ' + explain(err);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

function probes(player) {
  const hit = cache.get(player);
  if (hit && Date.now() < hit.until) return hit.promise;
  const bin = resolveYtdlpBinaryPath();
  const promise = Promise.all([
    probe('FFmpeg', () => version(require('./ffmpeg'), '-version')),
    probe('yt-dlp', () => version(bin, '--version')),
    probe('Opus', () => { require('opusscript'); return 'đã nạp'; }),
    config.youtubeEnabled ? probe('YouTube', async signal => {
      // Chỉ đọc khối âm thanh đầu của video cố định, không vào voice.
      const stream = await require('./fallback').createYtdlpStream('https://youtu.be/0909mbJpvGY', { signal });
      stream.destroy();
      return 'đã nhận dữ liệu âm thanh mẫu';
    }) : '⚪ **YouTube** · đang tắt',
    probe('SoundCloud', async () => {
      const result = await player.search('lofi beats', { searchEngine: QueryType.SOUNDCLOUD_SEARCH, ignoreCache: true });
      if (!result?.tracks?.length) throw new Error('No results');
      return 'tìm kiếm hoạt động';
    }),
  ]);
  cache.set(player, { until: Date.now() + 60_000, promise });
  return promise;
}

function voiceStatus(i, player) {
  const voice = i.guild.members.me?.voice;
  const channel = voice?.channel || i.member?.voice?.channel;
  if (!channel) return '⚪ **Voice** · vào phòng rồi kiểm tra lại quyền';
  const perms = channel.permissionsFor(i.guild.members.me);
  const missing = ['ViewChannel', 'Connect', 'Speak'].filter(p => !perms?.has(PermissionFlagsBits[p]));
  if (missing.length) return '🔴 **Voice** · thiếu ' + missing.join(', ');
  if (voice?.serverMute || voice?.suppress) return '🔴 **Voice** · bot đang bị tắt tiếng hoặc chưa được mời nói';
  if (!voice?.channel) return '🟢 **Voice** · có quyền kết nối và nói, bot chưa vào phòng';
  const state = player.nodes.get(i.guildId)?.dispatcher?.voiceConnection?.state?.status;
  return (state === 'ready' ? '🟢' : '🟠') + ' **Voice** · ' + (state || 'chưa có kết nối của trình phát');
}

async function musicCheck(i, client) {
  if (!client.player) return '🟠 Trình phát chưa khởi tạo.';
  const lines = await probes(client.player);
  return [...lines, voiceStatus(i, client.player)].join('\n');
}

module.exports = { musicCheck, probe, voiceStatus, version };
