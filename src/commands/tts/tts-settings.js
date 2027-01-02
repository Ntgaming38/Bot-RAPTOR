// /tts-settings — hub cài đặt và thống kê TTS (gộp các lệnh con để vừa giới
// hạn 100 lệnh của Discord): từ điển, công tắc, kênh/role, thống kê, góp ý,
// riêng tư và xóa hàng chờ. Các lệnh hay dùng (/join, /leave, /tts, /voices,
// /myvoice, /speed) vẫn là lệnh riêng.
const { SlashCommandBuilder, MessageFlags, PermissionFlagsBits } = require('discord.js');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { requireVoiceChannel, requireGuild } = require('./_helpers');
const { players } = require('../../tts/service');
const {
  getGuildSettings, saveGuildSettings, getUserSettings, saveUserSettings, dayStr, monthPrefix,
} = require('../../tts/settings');
const { BUILTIN_TEENCODE } = require('../../tts/format');
const { voiceLabel } = require('../../tts/voices');

const MAX_DICT = 300;

// Ai được sửa từ điển: Quản lý server, hoặc role đã gán bằng dictionary role.
function canEditDictionary(interaction, settings) {
  if (interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return true;
  if (settings.dictRoleId && interaction.member?.roles?.cache?.has(settings.dictRoleId)) return true;
  return false;
}

function dictLines(settings) {
  const entries = settings.dictionary || [];
  if (!entries.length) return '_(Trống — chỉ còn teencode có sẵn khi đọc.)_';
  return entries.slice(0, 50).map((e) => `· \`${e.term}\` → ${e.say ? `“${e.say}”` : '_(bỏ qua từ này)_'}${e.builtin ? ' (có sẵn)' : ''}`).join('\n')
    + (entries.length > 50 ? `\n…và ${entries.length - 50} từ nữa.` : '');
}

// Thống kê ký tự đã đọc (Mongo; chưa có Mongo thì báo 0).
async function usageStats(guildId, { from, to, userId } = {}) {
  const zero = { total: 0, byUser: [], byVoice: [] };
  let TtsUsage;
  try {
    if (!require('../../db').isMongo()) return zero;
    ({ TtsUsage } = require('../../db'));
  } catch { return zero; }
  const match = { guildId };
  if (userId) match.userId = userId;
  if (from || to) {
    match.date = {};
    if (from) match.date.$gte = from;
    if (to) match.date.$lte = to;
  }
  try {
    const rows = await TtsUsage.find(match).lean();
    const total = rows.reduce((s, r) => s + (r.chars || 0), 0);
    const byUserMap = new Map();
    const byVoiceMap = new Map();
    for (const r of rows) {
      byUserMap.set(r.userId, (byUserMap.get(r.userId) || 0) + (r.chars || 0));
      byVoiceMap.set(r.voice, (byVoiceMap.get(r.voice) || 0) + (r.chars || 0));
    }
    const byUser = [...byUserMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const byVoice = [...byVoiceMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    return { total, byUser, byVoice };
  } catch (e) {
    console.warn('[tts] đọc thống kê lỗi:', e?.message);
    return zero;
  }
}

module.exports = {
  group: 'tts',
  data: new SlashCommandBuilder()
    .setName('tts-settings')
    .setDescription('Cài đặt và thống kê đọc tin nhắn (TTS)')
    .addSubcommandGroup((g) => g.setName('dictionary').setDescription('Từ điển phát âm')
      .addSubcommand((s) => s.setName('add').setDescription('Thêm/sửa một từ trong từ điển')
        .addStringOption((o) => o.setName('word').setDescription('Từ cần đổi cách đọc').setRequired(true).setMaxLength(50))
        .addStringOption((o) => o.setName('say').setDescription('Đọc thành... (để trống = bỏ qua từ này)').setMaxLength(100)))
      .addSubcommand((s) => s.setName('remove').setDescription('Xóa một từ khỏi từ điển')
        .addStringOption((o) => o.setName('word').setDescription('Từ cần xóa').setRequired(true).setMaxLength(50)))
      .addSubcommand((s) => s.setName('list').setDescription('Xem từ điển phát âm'))
      .addSubcommand((s) => s.setName('role').setDescription('Cho một role được sửa từ điển')
        .addRoleOption((o) => o.setName('role').setDescription('Role được sửa từ điển (để trống = chỉ Quản lý server)'))))
    .addSubcommand((s) => s.setName('config').setDescription('Bật/tắt đọc tên, báo vào-rời, báo chia sẻ màn hình, giọng riêng')
      .addBooleanOption((o) => o.setName('names').setDescription('Đọc tên người gửi trước tin nhắn'))
      .addBooleanOption((o) => o.setName('joins').setDescription('Báo khi có người vào/rời phòng'))
      .addBooleanOption((o) => o.setName('screenshare').setDescription('Báo khi có người chia sẻ màn hình'))
      .addBooleanOption((o) => o.setName('myvoice').setDescription('Cho phép mỗi người chọn giọng riêng')))
    .addSubcommandGroup((g) => g.setName('set').setDescription('Gán kênh chat và role được đọc')
      .addSubcommand((s) => s.setName('channel').setDescription('Đổi kênh chat được đọc')
        .addChannelOption((o) => o.setName('channel').setDescription('Kênh chat mới').setRequired(true)))
      .addSubcommand((s) => s.setName('roles').setDescription('Chỉ đọc tin của người có role này (để trống = đọc tất cả)')
        .addRoleOption((o) => o.setName('role').setDescription('Role được đọc'))))
    .addSubcommand((s) => s.setName('channel').setDescription('Xem kênh chat đang được đọc'))
    .addSubcommand((s) => s.setName('quota').setDescription('Xem số ký tự đã đọc hôm nay'))
    .addSubcommand((s) => s.setName('usage').setDescription('Xem thống kê dùng TTS trong tháng'))
    .addSubcommand((s) => s.setName('dashboard').setDescription('Xem thống kê TTS theo kỳ')
      .addStringOption((o) => o.setName('period').setDescription('Kỳ thống kê').addChoices(
        { name: 'Hôm nay', value: 'today' }, { name: '7 ngày qua', value: 'week' }, { name: 'Tháng này', value: 'month' }))
      .addUserOption((o) => o.setName('user').setDescription('Chỉ xem của một người')))
    .addSubcommand((s) => s.setName('feedback').setDescription('Gửi góp ý về TTS cho chủ bot (tối đa 3/ngày)')
      .addStringOption((o) => o.setName('message').setDescription('Góp ý của bạn').setRequired(true).setMaxLength(500)))
    .addSubcommandGroup((g) => g.setName('privacy').setDescription('Riêng tư: xem/tắt/xóa dữ liệu TTS của bạn')
      .addSubcommand((s) => s.setName('status').setDescription('Xem bot đang lưu gì về bạn'))
      .addSubcommand((s) => s.setName('stop').setDescription('Tắt đọc tin của bạn và ngừng lưu'))
      .addSubcommand((s) => s.setName('resume').setDescription('Bật lại đọc tin của bạn'))
      .addSubcommand((s) => s.setName('delete').setDescription('Xóa toàn bộ dữ liệu TTS của bạn')))
    .addSubcommand((s) => s.setName('clear').setDescription('Xóa các câu đang chờ đọc')),

  async execute(interaction, client) {
    if (!(await requireGuild(interaction))) return;
    const group = interaction.options.getSubcommandGroup(false);
    const sub = interaction.options.getSubcommand();
    const settings = await getGuildSettings(interaction.guildId);
    const isManager = interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);

    // --- Từ điển ---
    if (group === 'dictionary') {
      if (sub === 'list') {
        return interaction.reply({
          embeds: [successEmbed(`📖 **Từ điển phát âm** (${(settings.dictionary || []).length}/${MAX_DICT} từ)\n${dictLines(settings)}\n\nTeencode có sẵn: ${Object.keys(BUILTIN_TEENCODE).slice(0, 12).join(', ')}…\nThêm/sửa: \`/tts-settings dictionary add word:<từ> say:<đọc thành>\` (để trống say = bỏ qua từ đó).`)],
          flags: MessageFlags.Ephemeral,
        });
      }
      if (!canEditDictionary(interaction, settings)) {
        return interaction.reply({ embeds: [errorEmbed('Sửa từ điển cần quyền Quản lý server, hoặc role đã được gán bằng `/tts-settings dictionary role`.')], flags: MessageFlags.Ephemeral });
      }
      if (sub === 'add') {
        const word = interaction.options.getString('word', true).trim().toLowerCase();
        const say = (interaction.options.getString('say') || '').trim();
        if (!/^[\p{L}\p{N}]+$/u.test(word)) {
          return interaction.reply({ embeds: [errorEmbed('Từ trong từ điển phải là một từ duy nhất (chữ/số, không có khoảng trắng hay dấu câu).')], flags: MessageFlags.Ephemeral });
        }
        const dict = [...(settings.dictionary || [])];
        const idx = dict.findIndex((e) => (e.term || '').toLowerCase() === word);
        if (idx === -1 && dict.length >= MAX_DICT) {
          return interaction.reply({ embeds: [errorEmbed(`Từ điển đã đầy (${MAX_DICT} từ). Xóa bớt từ cũ trước đã.`)], flags: MessageFlags.Ephemeral });
        }
        if (idx === -1) dict.push({ term: word, say });
        else dict[idx] = { ...dict[idx], say };
        await saveGuildSettings(interaction.guildId, { dictionary: dict });
        return interaction.reply({ embeds: [successEmbed(`📖 Đã lưu: \`${word}\` → ${say ? `“${say}”` : '_(bỏ qua từ này)_'}.`)], flags: MessageFlags.Ephemeral });
      }
      if (sub === 'remove') {
        const word = interaction.options.getString('word', true).trim().toLowerCase();
        const dict = (settings.dictionary || []).filter((e) => (e.term || '').toLowerCase() !== word);
        if (dict.length === (settings.dictionary || []).length) {
          return interaction.reply({ embeds: [errorEmbed(`Không có từ \`${word}\` trong từ điển.`)], flags: MessageFlags.Ephemeral });
        }
        await saveGuildSettings(interaction.guildId, { dictionary: dict });
        return interaction.reply({ embeds: [successEmbed(`📖 Đã xóa \`${word}\` khỏi từ điển.`)], flags: MessageFlags.Ephemeral });
      }
      if (sub === 'role') {
        const role = interaction.options.getRole('role');
        await saveGuildSettings(interaction.guildId, { dictRoleId: role ? role.id : null });
        return interaction.reply({ embeds: [successEmbed(role ? `📖 Role ${role} đã được sửa từ điển.` : '📖 Đã bỏ role sửa từ điển — giờ chỉ Quản lý server mới sửa được.')], flags: MessageFlags.Ephemeral });
      }
    }

    // --- Cấu hình công tắc ---
    if (sub === 'config') {
      if (!isManager) {
        return interaction.reply({ embeds: [errorEmbed('Đổi cấu hình TTS cần quyền Quản lý server.')], flags: MessageFlags.Ephemeral });
      }
      const patch = {};
      for (const key of ['names', 'joins', 'screenshare', 'myvoice']) {
        const v = interaction.options.getBoolean(key);
        if (v !== null && v !== undefined) patch[key === 'myvoice' ? 'myvoiceAllowed' : key] = v;
      }
      if (!Object.keys(patch).length) {
        return interaction.reply({
          embeds: [successEmbed(`⚙️ **Cài đặt TTS hiện tại**\n· Đọc tên người gửi: **${settings.names ? 'BẬT' : 'TẮT'}**\n· Báo vào/rời phòng: **${settings.joins ? 'BẬT' : 'TẮT'}**\n· Báo chia sẻ màn hình: **${settings.screenshare ? 'BẬT' : 'TẮT'}**\n· Cho chọn giọng riêng: **${settings.myvoiceAllowed ? 'BẬT' : 'TẮT'}**\n\nĐổi bằng \`/tts-settings config names:<bật/tắt> joins:<bật/tắt> screenshare:<bật/tắt> myvoice:<bật/tắt>\`.` )],
          flags: MessageFlags.Ephemeral,
        });
      }
      const updated = await saveGuildSettings(interaction.guildId, patch);
      return interaction.reply({ embeds: [successEmbed(`⚙️ Đã lưu cấu hình TTS.\n· Đọc tên: **${updated.names ? 'BẬT' : 'TẮT'}** · Báo vào/rời: **${updated.joins ? 'BẬT' : 'TẮT'}** · Báo chia sẻ màn hình: **${updated.screenshare ? 'BẬT' : 'TẮT'}** · Giọng riêng: **${updated.myvoiceAllowed ? 'BẬT' : 'TẮT'}**`)] });
    }

    // --- Gán kênh / role ---
    if (group === 'set') {
      if (!isManager) {
        return interaction.reply({ embeds: [errorEmbed('Gán kênh/role cho TTS cần quyền Quản lý server.')], flags: MessageFlags.Ephemeral });
      }
      if (sub === 'channel') {
        const channel = interaction.options.getChannel('channel', true);
        if (channel.isThread?.() || channel.type === 2 || channel.type === 13) {
          return interaction.reply({ embeds: [errorEmbed('Kênh được đọc phải là kênh chat thường (không phải thread hay kênh thoại).')], flags: MessageFlags.Ephemeral });
        }
        await saveGuildSettings(interaction.guildId, { channelId: channel.id });
        return interaction.reply({ embeds: [successEmbed(`📺 Kênh chat được đọc đã đổi thành <#${channel.id}>. (Bot chỉ đọc khi đang ở trong kênh thoại.)`)] });
      }
      if (sub === 'roles') {
        const role = interaction.options.getRole('role');
        await saveGuildSettings(interaction.guildId, { allowedRoleId: role ? role.id : null });
        return interaction.reply({ embeds: [successEmbed(role ? `👥 Từ giờ chỉ đọc tin của người có role ${role}.` : '👥 Đã bỏ giới hạn role — đọc tin của tất cả mọi người.')], flags: MessageFlags.Ephemeral });
      }
    }

    // --- Xem kênh đang đọc ---
    if (sub === 'channel') {
      const ch = settings.channelId ? `<#${settings.channelId}>` : '_(chưa gán — dùng /join ở kênh chat muốn đọc, hoặc /tts-settings set channel)_';
      const role = settings.allowedRoleId ? `<@&${settings.allowedRoleId}>` : 'tất cả mọi người';
      return interaction.reply({
        embeds: [successEmbed(`📺 **Kênh đang được đọc:** ${ch}\n**Chỉ đọc tin của:** ${role}\n**Giọng bot:** ${voiceLabel(settings.voice)}`)],
        flags: MessageFlags.Ephemeral,
      });
    }

    // --- Thống kê ---
    if (sub === 'quota') {
      const today = dayStr();
      const stats = await usageStats(interaction.guildId, { from: today, to: today });
      const mine = stats.byUser.find(([uid]) => uid === interaction.user.id);
      return interaction.reply({
        embeds: [successEmbed(`📊 **Hôm nay (${today})** — server này đã đọc **${stats.total.toLocaleString('vi-VN')} ký tự**.\nBạn đã đọc: **${(mine?.[1] || 0).toLocaleString('vi-VN')} ký tự**.\n\nTTS của RAPTOR miễn phí, không giới hạn ký tự (không như Voxy tính credit).`)],
        flags: MessageFlags.Ephemeral,
      });
    }
    if (sub === 'usage') {
      const month = monthPrefix();
      const stats = await usageStats(interaction.guildId, { from: month + '-01', to: month + '-31' });
      const topUsers = stats.byUser.length
        ? stats.byUser.map(([uid, n], i) => `${i + 1}. <@${uid}> — ${n.toLocaleString('vi-VN')} ký tự`).join('\n')
        : '_(Chưa có ai dùng trong tháng này.)_';
      const topVoices = stats.byVoice.length
        ? stats.byVoice.map(([v, n]) => `· ${voiceLabel(v)} — ${n.toLocaleString('vi-VN')} ký tự`).join('\n')
        : '';
      return interaction.reply({
        embeds: [successEmbed(`📊 **Tháng ${month}** — server này đã đọc **${stats.total.toLocaleString('vi-VN')} ký tự**.\n\n**Top người dùng:**\n${topUsers}\n${topVoices ? `\n**Giọng được dùng nhiều nhất:**\n${topVoices}` : ''}`)],
        flags: MessageFlags.Ephemeral,
      });
    }
    if (sub === 'dashboard') {
      const period = interaction.options.getString('period') || 'month';
      const user = interaction.options.getUser('user');
      const now = new Date();
      let from, to, label;
      if (period === 'today') { from = to = dayStr(now); label = `hôm nay (${from})`; }
      else if (period === 'week') {
        const d = new Date(now); d.setDate(d.getDate() - 6);
        from = dayStr(d); to = dayStr(now); label = `7 ngày qua (${from} → ${to})`;
      } else { from = monthPrefix(now) + '-01'; to = monthPrefix(now) + '-31'; label = `tháng ${monthPrefix(now)}`; }
      const stats = await usageStats(interaction.guildId, { from, to, userId: user?.id });
      const byUser = user
        ? `**${user.username}:** ${stats.total.toLocaleString('vi-VN')} ký tự`
        : (stats.byUser.length
          ? stats.byUser.map(([uid, n], i) => `${i + 1}. <@${uid}> — ${n.toLocaleString('vi-VN')} ký tự`).join('\n')
          : '_(Chưa có dữ liệu.)_');
      const byVoice = stats.byVoice.length
        ? stats.byVoice.map(([v, n]) => `· ${voiceLabel(v)} — ${n.toLocaleString('vi-VN')} ký tự`).join('\n')
        : '';
      return interaction.reply({
        embeds: [successEmbed(`📈 **Thống kê TTS — ${label}**\nTổng: **${stats.total.toLocaleString('vi-VN')} ký tự**\n\n${byUser}${byVoice ? `\n\n**Theo giọng:**\n${byVoice}` : ''}`)],
        flags: MessageFlags.Ephemeral,
      });
    }

    // --- Góp ý ---
    if (sub === 'feedback') {
      const msg = interaction.options.getString('message', true).trim();
      const today = dayStr();
      const u = await getUserSettings(interaction.user.id);
      let count = u.feedbackCount || 0;
      if (u.feedbackDay !== today) count = 0;
      if (count >= 3) {
        return interaction.reply({ embeds: [errorEmbed('Bạn đã gửi đủ 3 góp ý hôm nay rồi. Hãy gửi tiếp vào ngày mai nhé.')], flags: MessageFlags.Ephemeral });
      }
      await saveUserSettings(interaction.user.id, { feedbackDay: today, feedbackCount: count + 1 });
      console.log(`[tts-feedback] ${interaction.user.tag} (${interaction.user.id}) @ ${interaction.guildId}: ${msg}`);
      return interaction.reply({ embeds: [successEmbed(`💬 Cảm ơn góp ý của bạn! Đã ghi lại (${count + 1}/3 hôm nay). Chủ bot sẽ xem trong log của bot.`)], flags: MessageFlags.Ephemeral });
    }

    // --- Riêng tư ---
    if (group === 'privacy') {
      const u = await getUserSettings(interaction.user.id);
      if (sub === 'status') {
        return interaction.reply({
          embeds: [successEmbed(`🔒 **Dữ liệu TTS của bạn**\n· Giọng riêng: ${u.voice ? voiceLabel(u.voice) : 'chưa đặt (theo giọng bot)'}\n· Đọc tin của bạn: **${u.privacyStop ? 'ĐANG TẮT' : 'BẬT'}**\n· Góp ý hôm nay: ${u.feedbackDay === dayStr() ? u.feedbackCount : 0}/3\n\nBot chỉ lưu giọng riêng, trạng thái tắt/bật và số ký tự bạn đã đọc (cho thống kê). Dùng \`privacy stop\` để tắt đọc tin của bạn, \`privacy delete\` để xóa hết.`)],
          flags: MessageFlags.Ephemeral,
        });
      }
      if (sub === 'stop') {
        await saveUserSettings(interaction.user.id, { privacyStop: true });
        return interaction.reply({ embeds: [successEmbed('🔒 Đã tắt: bot sẽ không đọc tin nhắn của bạn nữa và không lưu thêm gì về bạn. Bật lại bằng `/tts-settings privacy resume`.')], flags: MessageFlags.Ephemeral });
      }
      if (sub === 'resume') {
        await saveUserSettings(interaction.user.id, { privacyStop: false });
        return interaction.reply({ embeds: [successEmbed('🔓 Đã bật lại: bot sẽ đọc tin nhắn của bạn như bình thường.')], flags: MessageFlags.Ephemeral });
      }
      if (sub === 'delete') {
        try {
          const { TtsUser, TtsUsage } = require('../../db');
          if (require('../../db').isMongo()) {
            await TtsUser.deleteOne({ userId: interaction.user.id });
            await TtsUsage.deleteMany({ userId: interaction.user.id });
          }
        } catch (e) { console.warn('[tts] xóa dữ liệu riêng tư lỗi:', e?.message); }
        await saveUserSettings(interaction.user.id, { voice: null, privacyStop: false, feedbackDay: null, feedbackCount: 0 });
        return interaction.reply({ embeds: [successEmbed('🗑️ Đã xóa toàn bộ dữ liệu TTS của bạn (giọng riêng, thống kê ký tự, góp ý). Tin nhắn của bạn sẽ được đọc lại bình thường từ giờ.')], flags: MessageFlags.Ephemeral });
      }
    }

    // --- Xóa hàng chờ ---
    if (sub === 'clear') {
      const voiceChannel = await requireVoiceChannel(interaction);
      if (!voiceChannel) return;
      const player = players.get(interaction.guildId);
      if (!player || !player.connected) {
        return interaction.reply({ embeds: [errorEmbed('Bot không ở trong kênh thoại nào.')], flags: MessageFlags.Ephemeral });
      }
      const n = player.clearQueue();
      return interaction.reply({ embeds: [successEmbed(n > 0 ? `🧹 Đã xóa **${n} câu** đang chờ đọc. (Câu đang đọc dở thì dùng /skip để bỏ qua.)` : '🧹 Hàng chờ đang trống — không có câu nào để xóa.')], flags: MessageFlags.Ephemeral });
    }

    return interaction.reply({ embeds: [errorEmbed('Lệnh con không hợp lệ.')], flags: MessageFlags.Ephemeral });
  },
};
