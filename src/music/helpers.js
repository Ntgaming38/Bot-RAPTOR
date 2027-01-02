const { PermissionFlagsBits, MessageFlags } = require('discord.js');
const { useQueue, useMainPlayer } = require('discord-player');
const { errorEmbed } = require('../utils/embeds');

// Kiểm tra: user trong voice chưa + bot có quyền Connect/Speak không.
// Trả về voice channel, hoặc null (đã tự reply lỗi).
async function requireVoice(interaction) {
  const channel = interaction.member?.voice?.channel;
  if (!channel) {
    await interaction.reply({ embeds: [errorEmbed('Bạn phải vào kênh voice trước đã!')], flags: MessageFlags.Ephemeral }).catch(() => {});
    return null;
  }
  const me = interaction.guild.members.me;
  if (me?.voice?.channelId && me.voice.channelId !== channel.id) {
    await interaction.reply({ content: 'Hãy vào cùng phòng voice với bot.', flags: MessageFlags.Ephemeral });
    return null;
  }
  if (!channel.permissionsFor(me)?.has(PermissionFlagsBits.Connect)) {
    await interaction.reply({ embeds: [errorEmbed('Bot không có quyền vào kênh voice này.')], flags: MessageFlags.Ephemeral }).catch(() => {});
    return null;
  }
  if (!channel.permissionsFor(me)?.has(PermissionFlagsBits.Speak)) {
    await interaction.reply({ embeds: [errorEmbed('Bot không có quyền nói trong kênh voice này.')], flags: MessageFlags.Ephemeral }).catch(() => {});
    return null;
  }
  return channel;
}

// Dùng cho các lệnh ĐIỀU KHIỂN nhạc (skip/stop/volume/pause/...): người gọi phải đang
// ở CÙNG kênh voice với bot. Trước đây chỉ /play kiểm tra voice, ai trong server cũng
// stop/skip/vặn volume được dù không nghe. Trả về true nếu hợp lệ (đã tự reply lỗi khi không).
async function requireSameVoice(interaction) {
  const myChannel = interaction.member?.voice?.channel;
  if (!myChannel) {
    await interaction.reply({ embeds: [errorEmbed('Bạn phải vào kênh voice trước đã!')], flags: MessageFlags.Ephemeral }).catch(() => {});
    return false;
  }
  const botChannel = interaction.guild?.members?.me?.voice?.channel;
  if (botChannel && botChannel.id !== myChannel.id) {
    await interaction.reply({ embeds: [errorEmbed('Bạn phải ở cùng kênh voice với bot mới điều khiển nhạc được.')], flags: MessageFlags.Ephemeral }).catch(() => {});
    return false;
  }
  return true;
}

function getQueue(interaction, client) {
  try {
    const q = useQueue(interaction.guildId);
    if (q) return q;
  } catch {}
  try {
    return client?.player?.nodes?.get(interaction.guildId) || null;
  } catch {
    return null;
  }
}

function currentOf(queue) {
  return queue?.currentTrack || queue?.current || null;
}

function upcomingOf(queue) {
  try {
    const t = queue?.tracks;
    if (!t) return [];
    if (Array.isArray(t)) return t;
    if (typeof t.toArray === 'function') return t.toArray();
    return t.data || [];
  } catch {
    return [];
  }
}

function trackTitle(t) {
  return t?.cleanTitle || t?.title || 'Không rõ tên';
}

// Dịch lỗi kỹ thuật thành tiếng Việt dễ hiểu
const { explain: friendlyPlayError } = require('./errors');

function playerOf(client) {
  try {
    return useMainPlayer();
  } catch {
    return client?.player || null;
  }
}

const YOUTUBEI_IDENTIFIER = 'com.retrouser955.discord-player.discord-player-youtubei';

// Kiểm tra "sức khỏe" của YoutubeExtractor: trên host Botkeep, bước tạo phiên
// Innertube luôn chết (undici HeadersOverflowError) nên instance nằm mãi với
// innertube === null — mọi lần đụng vào nó đều phải chờ nó thử lại rồi mới fail.
// Trả true CHỈ khi chắc chắn có instance và innertube đang null/undefined;
// không có instance, store lạ, hay bất cứ nghi ngờ nào khác → false (đi đường cũ).
function isYoutubeExtractorDead(player) {
  try {
    const store = player?.extractors?.store;
    if (!store) return false;
    let ext = null;
    if (typeof store.get === 'function') {
      try { ext = store.get(YOUTUBEI_IDENTIFIER) || null; } catch {}
    }
    if (!ext) {
      let values = [];
      if (typeof store.values === 'function') values = [...store.values()];
      else if (Array.isArray(store)) values = store;
      ext = values.find((x) => {
        const id = x?.identifier || x?.constructor?.identifier || '';
        return String(id).toLowerCase().includes('youtubei');
      }) || null;
    }
    if (!ext) return false;
    return ext.innertube == null;
  } catch {
    return false;
  }
}

// Chuyển "01:25" / "85" / "1:05:11" thành mili-giây; sai định dạng -> NaN.
// (Trước đây nằm trong lệnh /seek; lệnh đã bỏ nhưng bảng nhạc web vẫn dùng
// để tua — nên giữ ở đây làm hàm dùng chung.)
function parseTime(value) {
  const str = String(value).trim();
  if (!/^\d{1,6}(?::[0-5]\d){0,2}$/.test(str)) return NaN;
  return str.split(':').reduce((sec, n) => sec * 60 + Number(n), 0) * 1000;
}

module.exports = { requireVoice, requireSameVoice, getQueue, currentOf, upcomingOf, trackTitle, friendlyPlayError, playerOf, isYoutubeExtractorDead, parseTime };
