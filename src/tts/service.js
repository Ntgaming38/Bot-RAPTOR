// Điều phối TTS theo server: giữ TtsPlayer, đọc tin nhắn tự động, báo
// vào/rời/chia sẻ màn hình, và kiểm tra quyền xem kênh.
const { PermissionsBitField } = require('discord.js');
const { TtsPlayer } = require('./player');
const { formatMessage, joinText, leaveText, screenshareText } = require('./format');
const { getGuildSettings, getUserSettings, dictionaryMap, recordUsage } = require('./settings');
const { DEFAULT_VOICE } = require('./voices');

const players = new Map(); // guildId -> TtsPlayer

function getPlayer(client, guild) {
  let p = players.get(guild.id);
  if (!p) {
    p = new TtsPlayer(client, guild);
    players.set(guild.id, p);
  }
  return p;
}

function dropPlayer(guildId) {
  const p = players.get(guildId);
  if (p) { try { p.destroy(); } catch {} players.delete(guildId); }
}

// Bot có quyền xem + vào + nói ở kênh thoại không.
function botVoicePerms(guild, voiceChannel) {
  const me = guild.members.me;
  if (!me) return false;
  const perms = voiceChannel.permissionsFor(me);
  return perms && perms.has(PermissionsBitField.Flags.ViewChannel)
    && perms.has(PermissionsBitField.Flags.Connect)
    && perms.has(PermissionsBitField.Flags.Speak);
}

// Mọi người trong kênh thoại có xem được kênh chat này không.
// (Voxy chỉ đọc kênh mà tất cả người trong phòng đều xem được.)
function everyoneCanSee(voiceChannel, textChannel) {
  if (!textChannel || textChannel.isThread?.()) return false;
  for (const [, member] of voiceChannel.members) {
    if (member.user.bot) continue;
    const perms = textChannel.permissionsFor(member);
    if (!perms || !perms.has(PermissionsBitField.Flags.ViewChannel)) return false;
  }
  return true;
}

// Giọng đọc cho một người: giọng riêng (nếu cho phép) > giọng của server.
async function voiceFor(guildId, userId, settings, userSettings) {
  const u = userSettings || (await getUserSettings(userId));
  if (settings.myvoiceAllowed && u.voice) return u.voice;
  return settings.voice || DEFAULT_VOICE;
}

// Đưa một câu vào hàng chờ (ghi thống kê ký tự). Trả về false nếu không đọc được.
async function enqueueSpeech(client, guild, { text, userId, userName, kind }) {
  const player = players.get(guild.id);
  if (!player || !player.connected) return false;
  const settings = await getGuildSettings(guild.id);
  const voice = await voiceFor(guild.id, userId, settings);
  const rate = player.rate || 1.0;
  player.enqueue({ text, voice, rate, userId, userName, guildId: guild.id, kind: kind || 'chat' });
  recordUsage(guild.id, userId, voice, text.length).catch(() => {});
  return true;
}

// Hook messageCreate: đọc tin nhắn thường trong kênh đã gắn.
async function onMessage(client, message) {
  try {
    if (!message.guild || message.author?.bot) return;
    if (message.channel?.isThread?.()) return;
    const player = players.get(message.guild.id);
    if (!player || !player.connected || !player.textChannelId) return;
    if (message.channelId !== player.textChannelId) return;
    const settings = await getGuildSettings(message.guild.id);
    const userSettings = await getUserSettings(message.author.id);
    if (userSettings.privacyStop) return; // người này đã tắt lưu/đọc (privacy)
    // Chỉ đọc tin của role đã gán (nếu có).
    if (settings.allowedRoleId && !message.member?.roles?.cache?.has(settings.allowedRoleId)) return;
    const voiceChannel = message.guild.channels.cache.get(player.voiceChannelId);
    if (!voiceChannel || !everyoneCanSee(voiceChannel, message.channel)) return;
    const text = formatMessage(message, dictionaryMap(settings), { anonymous: !settings.names });
    if (!text) return;
    const name = settings.names ? `${message.author.username} nói: ` : '';
    await enqueueSpeech(client, message.guild, {
      text: name + text,
      userId: message.author.id,
      userName: message.author.username,
      kind: 'chat',
    });
  } catch (e) {
    console.warn('[tts] onMessage lỗi:', e?.message);
  }
}

// Hook voiceStateUpdate: báo vào/rời/chia sẻ màn hình (nếu bật).
async function onVoiceState(client, oldState, newState) {
  try {
    const guild = newState.guild || oldState.guild;
    if (!guild) return;
    const player = players.get(guild.id);
    if (!player || !player.connected || !player.voiceChannelId) return;
    const settings = await getGuildSettings(guild.id);
    const member = newState.member || oldState.member;
    if (!member || member.user.bot) return;
    const vcId = player.voiceChannelId;
    const oldVc = oldState.channelId;
    const newVc = newState.channelId;
    const name = member.displayName || member.user.username;
    // Vào phòng
    if (settings.joins && oldVc !== vcId && newVc === vcId) {
      await enqueueSpeech(client, guild, { text: joinText(name), userId: member.id, userName: name, kind: 'announce' });
      return;
    }
    // Rời phòng
    if (settings.joins && oldVc === vcId && newVc !== vcId) {
      await enqueueSpeech(client, guild, { text: leaveText(name), userId: member.id, userName: name, kind: 'announce' });
      return;
    }
    // Bắt đầu chia sẻ màn hình
    if (settings.screenshare && newVc === vcId && !oldState.streaming && newState.streaming) {
      await enqueueSpeech(client, guild, { text: screenshareText(name), userId: member.id, userName: name, kind: 'announce' });
    }
  } catch (e) {
    console.warn('[tts] onVoiceState lỗi:', e?.message);
  }
}

// Bot bị ngắt khỏi kênh thoại (bị kick/disconnect): dọn player, giữ hàng chờ
// thì bỏ (câu cũ quá 60s sẽ tự hết hạn khi vào lại).
async function onBotDisconnected(client, guild) {
  const player = players.get(guild.id);
  if (!player) return;
  try { await player.leave(); } catch {}
  players.delete(guild.id);
}

module.exports = {
  players, getPlayer, dropPlayer,
  botVoicePerms, everyoneCanSee, voiceFor, enqueueSpeech,
  onMessage, onVoiceState, onBotDisconnected,
};
