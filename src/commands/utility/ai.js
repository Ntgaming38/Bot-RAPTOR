const { SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags } = require('discord.js');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const aiChat = require('../../utils/aiChat');

function needAdmin(interaction) {
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    interaction.reply({ embeds: [errorEmbed('Chỉ Admin (Manage Server) mới dùng được lệnh này.')], flags: MessageFlags.Ephemeral }).catch(() => {});
    return false;
  }
  return true;
}

module.exports = {
  group: 'utility',
  data: new SlashCommandBuilder()
    .setName('ai')
    .setDescription('AI Chat — bot chỉ trò chuyện trong kênh được chỉ định (chỉ Admin)')
    .addSubcommand((s) => s.setName('reset').setDescription('Xóa bộ nhớ hội thoại AI ở kênh hiện tại'))
    .addSubcommand((s) => s.setName('status').setDescription('Xem trạng thái AI Chat'))
    .addSubcommand((s) => s.setName('on').setDescription('Bật AI Chat cho server này'))
    .addSubcommand((s) => s.setName('off').setDescription('Tắt AI Chat'))
    .addSubcommand((s) => s
      .setName('channel')
      .setDescription('Chọn kênh chat riêng — AI CHỈ trả lời trong kênh này (bỏ trống = gỡ, quay về chế độ tag)')
      .addChannelOption((o) => o.setName('channel').setDescription('Kênh text (để trống = gỡ kênh riêng)').addChannelTypes(ChannelType.GuildText)))
    .addSubcommand((s) => s
      .setName('persona')
      .setDescription('Đặt tính cách/cách trả lời của bot (gõ "reset" để về mặc định)')
      .addStringOption((o) => o.setName('text').setDescription('Mô tả tính cách (tối đa 1000 ký tự)').setRequired(true).setMaxLength(1000))),
  async execute(interaction) {
    if (!needAdmin(interaction)) return;
    const sub = interaction.options.getSubcommand();
    const gs = require('../../utils/guildSettings');
    const st = await gs.getGuildSettings(interaction.guildId).catch(() => ({}));
    const cfg = aiChat.cfgOf(st);
    if (!interaction.deferred && !interaction.replied) await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

    if (sub === 'reset') {
      aiChat.clearHistory(interaction.guildId, interaction.channelId);
      return interaction.editReply({ content: 'Đã xóa bộ nhớ AI của kênh này. Tin nhắn Discord vẫn được giữ.' });
    }
    if (sub === 'status') {
      return interaction.editReply({
        content: [
          'Nhà cung cấp · ' + (cfg.provider === 'bridge' ? 'Cầu nối AI · Gemini dự phòng' : 'Gemini'),
          `**AI Chat:** ${cfg.enabled ? '🟢 Đang bật' : '⚪ Đang tắt'}`,
          'Gemini · ' + (aiChat.keyConfigured() ? 'Đã cấu hình' : 'Chưa cấu hình AI_API_KEY'),
          `**Model:** ${cfg.model}`,
          `**Kênh chat riêng:** ${cfg.channelId ? `<#${cfg.channelId}>` : 'chưa đặt (chỉ trả lời khi được tag @RAPTOR)'}`,
          `**Tính cách:** ${cfg.persona.slice(0, 200)}${cfg.persona.length > 200 ? '…' : ''}`,
        ].join('\n'),
      });
    }
    if (sub === 'on' || sub === 'off') {
      await gs.saveGuildSettings(interaction.guildId, { aiChatCfg: { ...cfg, enabled: sub === 'on', persona: st.aiChatCfg?.persona || null, model: st.aiChatCfg?.model || null } });
      return interaction.editReply({ embeds: [successEmbed(sub === 'on'
        ? `Đã bật AI Chat. ${(cfg.provider === 'bridge' || aiChat.keyConfigured()) ? (cfg.channelId ? 'AI chỉ trò chuyện trong kênh chat riêng đã đặt.' : 'Tag @RAPTOR để trò chuyện — hoặc đặt kênh riêng bằng /ai channel.') : '⚠️ Cần cấu hình AI_API_KEY để Gemini trả lời.'}`
        : 'Đã tắt AI Chat.')] });
    }
    if (sub === 'channel') {
      const ch = interaction.options.getChannel('channel');
      await gs.saveGuildSettings(interaction.guildId, { aiChatCfg: { ...(st.aiChatCfg || {}), channelId: ch ? ch.id : null } });
      return interaction.editReply({ embeds: [successEmbed(ch
        ? `Đã đặt ${ch} làm kênh chat riêng — cứ nhắn trong kênh này là bot trả lời, khỏi cần tag. AI sẽ CHỈ trả lời trong kênh này, tag ở kênh khác bot sẽ im lặng.`
        : 'Đã gỡ kênh chat riêng — bot chỉ trả lời khi được tag @RAPTOR.')] });
    }
    if (sub === 'persona') {
      const text = interaction.options.getString('text', true);
      const persona = text.trim().toLowerCase() === 'reset' ? null : text.trim();
      await gs.saveGuildSettings(interaction.guildId, { aiChatCfg: { ...(st.aiChatCfg || {}), persona } });
      return interaction.editReply({ embeds: [successEmbed(persona ? 'Đã lưu tính cách mới cho bot.' : 'Đã đưa tính cách về mặc định.')] });
    }
  },
};
