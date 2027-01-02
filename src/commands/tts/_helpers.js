// Dùng chung cho các lệnh /tts: lựa chọn giọng, kiểm tra kênh thoại.
const { MessageFlags } = require('discord.js');
const { VOICES } = require('../../tts/voices');
const { errorEmbed } = require('../../utils/embeds');

function voiceChoices() {
  return VOICES.map((v) => ({ name: `${v.label} (${v.langLabel})`, value: v.id }));
}

// Người dùng phải đang ở trong một kênh thoại; trả về kênh hoặc null (đã báo lỗi).
async function requireVoiceChannel(interaction) {
  const channel = interaction.member?.voice?.channel;
  if (!channel) {
    await interaction.reply({ embeds: [errorEmbed('Bạn phải vào kênh thoại trước đã!')], flags: MessageFlags.Ephemeral }).catch(() => {});
    return null;
  }
  return channel;
}

// Lệnh TTS chỉ chạy trong server.
async function requireGuild(interaction) {
  if (!interaction.guildId) {
    await interaction.reply({ embeds: [errorEmbed('Lệnh TTS chỉ dùng trong server Discord.')], flags: MessageFlags.Ephemeral }).catch(() => {});
    return false;
  }
  return true;
}

module.exports = { voiceChoices, requireVoiceChannel, requireGuild };
