const { SlashCommandBuilder, MessageFlags, RESTJSONErrorCodes } = require('discord.js');
const { getVoiceConnection } = require('discord-player');
const { setTimeout: delay } = require('node:timers/promises');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { getQueue, requireSameVoice } = require('../../music/helpers');
const { cancelAloneTimer, leaveVoice } = require('../../music/voiceGuard');
const musicPersist = require('../../utils/musicPersist');

function inVoice(voice) {
  return Boolean(voice?.channelId || voice?.channel);
}

async function confirmLeft(guild) {
  // Chờ gateway cập nhật. Khi cache còn cũ, hỏi lại Discord đúng một lần.
  for (let attempt = 0; attempt < 10; attempt++) {
    const voice = guild.members.me?.voice;
    if (voice && !inVoice(voice)) return true;
    await delay(100);
  }
  const voice = guild.members.me?.voice;
  if (!voice) return false;
  if (!inVoice(voice)) return true;
  if (!voice.fetch) return false;
  try {
    const fresh = await voice.fetch(true);
    return !!fresh && !inVoice(fresh);
  } catch (err) {
    if (err.code === RESTJSONErrorCodes.UnknownVoiceState) return true;
    throw err;
  }
}

module.exports = {
  group: 'nhạc',
  data: new SlashCommandBuilder()
    .setName('disconnect')
    .setDescription('Bot rời kênh voice'),
  async execute(interaction, client) {
    if (!(await requireSameVoice(interaction))) return;
    const { guild, guildId } = interaction;
    const queue = getQueue(interaction, client);
    const voice = guild.members.me?.voice;
    if (!queue && !inVoice(voice)) {
      return interaction.reply({ embeds: [errorEmbed('Bot không ở trong voice.')], flags: MessageFlags.Ephemeral });
    }
    await interaction.deferReply();
    let result;
    try {
      require('../../music/radio').stop(guildId);
      cancelAloneTimer(guildId);
      require('../../music/suggest').cancelPending(guildId);
      if (queue) {
        leaveVoice(queue, 'Người nghe dùng /disconnect.');
      } else {
        // discord-player 7 dùng ID bot làm group khi tham gia voice.
        const group = client.user?.id ?? guild.members.me.id;
        const connection = client.player?.voiceUtils?.getConnection?.(guildId, group)
          ?? getVoiceConnection(guildId, group) ?? getVoiceConnection(guildId);
        if (connection) await connection.destroy();
        else await voice.disconnect('Người nghe dùng /disconnect.');
      }
      // Chỉ bỏ bản lưu khi người dùng yêu cầu ngắt. QueueDelete còn xảy ra
      // khi mất kết nối ngoài ý muốn, khi đó vẫn cần bản lưu để khôi phục.
      const cleared = await musicPersist.clear(guildId);
      if (!(await confirmLeft(guild))) {
        result = errorEmbed('Chưa xác nhận được bot đã rời kênh voice. Vui lòng thử lại.');
      } else if (cleared === false) {
        result = errorEmbed('Bot đã rời voice nhưng chưa xoá được hàng chờ đã lưu. Vui lòng báo quản trị viên.');
      } else {
        result = successEmbed('👋 Đã rời kênh voice.');
      }
    } catch (err) {
      result = errorEmbed('Không rời được kênh voice. ' + err.message);
    }
    return interaction.editReply({ embeds: [result] });
  },
};
