// /myvoice — xem/đổi giọng đọc riêng của bạn (dùng cho tin bạn gửi và /tts).
// Quản lý server đổi được giọng của người khác: /myvoice voice:<giọng> user:<@người>.
// Chọn "Theo giọng của bot" để quay về giọng chung của server.
const { SlashCommandBuilder, MessageFlags, PermissionFlagsBits } = require('discord.js');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { voiceChoices, requireGuild } = require('./_helpers');
const { getUserSettings, saveUserSettings, getGuildSettings } = require('../../tts/settings');
const { VOICES, voiceLabel } = require('../../tts/voices');

module.exports = {
  group: 'tts',
  data: new SlashCommandBuilder()
    .setName('myvoice')
    .setDescription('Xem hoặc đổi giọng đọc riêng (quản lý đổi được giọng người khác)')
    .addStringOption((o) => o.setName('voice').setDescription('Giọng đọc').addChoices(
      { name: 'Theo giọng của bot', value: '__default__' },
      ...voiceChoices(),
    ))
    .addUserOption((o) => o.setName('user').setDescription('Đổi giọng cho người này (cần quyền Quản lý server)')),
  async execute(interaction) {
    if (!(await requireGuild(interaction))) return;
    const settings = await getGuildSettings(interaction.guildId);
    const target = interaction.options.getUser('user');
    const isOther = target && target.id !== interaction.user.id;
    if (isOther && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      return interaction.reply({ embeds: [errorEmbed('Đổi giọng của người khác cần quyền Quản lý server.')], flags: MessageFlags.Ephemeral });
    }
    const targetId = target ? target.id : interaction.user.id;
    const targetName = target ? `<@${target.id}>` : 'bạn';
    const userSettings = await getUserSettings(targetId);
    const choice = interaction.options.getString('voice');
    if (!choice) {
      const mine = userSettings.voice ? voiceLabel(userSettings.voice) : `Theo giọng của bot (${voiceLabel(settings.voice)})`;
      const effective = userSettings.voice || settings.voice;
      const lines = VOICES.map((v) => `${v.id === effective ? '▶️' : '·'} **${v.label}** — \`${v.id}\` (${v.langLabel}, ${v.gender})`);
      return interaction.reply({
        embeds: [successEmbed(`🎙️ **Giọng riêng của ${targetName}:** ${mine}\n\n${lines.join('\n')}\n\nĐổi bằng \`/myvoice voice:<giọng>${target ? ` user:${targetName}` : ''}\`. Chọn "Theo giọng của bot" để quay về giọng chung của server.`)],
        flags: MessageFlags.Ephemeral,
      });
    }
    if (!settings.myvoiceAllowed) {
      return interaction.reply({ embeds: [errorEmbed('Server này đã tắt cho chọn giọng riêng (xem /tts-settings config).')], flags: MessageFlags.Ephemeral });
    }
    if (choice === '__default__') {
      await saveUserSettings(targetId, { voice: null });
      return interaction.reply({ embeds: [successEmbed(`🎙️ Giọng của ${targetName} đã về **theo giọng của bot** (${voiceLabel(settings.voice)}).`)], flags: MessageFlags.Ephemeral });
    }
    await saveUserSettings(targetId, { voice: choice });
    await interaction.reply({ embeds: [successEmbed(`🎙️ Giọng riêng của ${targetName} đã đổi thành **${voiceLabel(choice)}**. Tin ${isOther ? 'người này gửi' : 'bạn gửi'} và lệnh /tts sẽ đọc bằng giọng này.` )], flags: MessageFlags.Ephemeral });
  },
};
