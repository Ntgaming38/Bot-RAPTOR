const { Events } = require('discord.js');

module.exports = {
  name: Events.VoiceStateUpdate,
  async execute(oldState, newState, client) {
    try {
      await require('../utils/logger').logVoice(oldState, newState);
    } catch {}
    // Tự out khi voice không còn người thật
    try {
      const guild = newState.guild || oldState.guild;
      if (guild) require('../music/voiceGuard').watchAlone(client, guild);
    } catch (e) {
      console.warn('[voiceGuard]', e?.message);
    }
    // Kênh voice tạm (kiểu VoiceMaster): tạo phòng khi vào kênh tạo phòng, dọn khi trống
    try {
      await require('../utils/tempVoice').onVoiceState(oldState, newState);
    } catch (e) {
      console.warn('[tempVoice]', e?.message);
    }
    // TTS: báo người vào/rời phòng và bắt đầu chia sẻ màn hình
    try {
      await require('../tts/service').onVoiceState(client, oldState, newState);
    } catch (e) {
      console.warn('[tts voiceState]', e?.message);
    }
    // Bot bị ngắt khỏi kênh thoại (bị kick, mất mạng): dọn player TTS
    try {
      const botId = client?.user?.id;
      const leftChannel = oldState.channelId && oldState.channelId !== newState.channelId;
      if (botId && oldState.member?.id === botId && leftChannel) {
        await require('../tts/service').onBotDisconnected(client, oldState.guild);
      }
    } catch (e) {
      console.warn('[tts disconnect]', e?.message);
    }
  },
};
