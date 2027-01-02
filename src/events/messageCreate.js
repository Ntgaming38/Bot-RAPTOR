const { Events } = require('discord.js');
const config = require('../config');
const { addXp } = require('../utils/levels');

module.exports = {
  name: Events.MessageCreate,
  async execute(message, client) {
    if (message.author.bot || !message.guild) return;

    require('../casino/service').service.onChat(message);
    require('../lieng/service').service.onChat(message);

    // Chạm activity cho auto-close ticket
    try {
      require('../utils/ticketsPro').touchTicketActivity(message.channelId);
    } catch {}

    // 1) AutoMod: từ cấm / invite / link / spam (dashboard tab AutoMod)
    const st = await require('../utils/guildSettings').getGuildSettings(message.guild.id).catch(() => null);
    try {
      const { checkAutomod, punishAutomod } = require('../utils/automod');
      const banned = st?.bannedWords ?? config.bannedWords;
      const violation = await checkAutomod(message, st, banned);
      if (violation) {
        await punishAutomod(message, st, violation);
        return;
      }
    } catch {}

    // 1b) Lọc link lừa đảo (domain giả mạo Discord/Steam/Nitro) — mod có quyền quản lý tin nhắn được miễn
    try {
      const scamCfg = st?.scamCfg || {};
      if (scamCfg.enabled !== false && !message.member?.permissions?.has?.('ManageMessages')) {
        const hit = require('../utils/scamFilter').findScam(message.content, scamCfg.extraDomains || []);
        if (hit) {
          await message.delete().catch(() => {});
          const warn = await message.channel.send(require('../utils/messageStyle').content(`⚠️ ${message.author} — link **${hit}** bị nghi là lừa đảo nên đã bị xóa. Mọi người cẩn thận với link lạ nhé!`,scamCfg.look)).catch(() => null);
          if (warn) setTimeout(() => warn.delete().catch(() => {}), 12_000);
          require('../utils/activity').record(message.guild.id, 'scam', `Đã xóa link nghi lừa đảo (${hit}) của @${message.author.tag}`).catch(() => {});
          try { require('../utils/logger').logMod(message.guild, `🛡️ Xóa link nghi lừa đảo từ ${message.author.tag}: ${hit}`); } catch {}
          return;
        }
      }
    } catch {}

    // 1b2) TTS: đọc tin nhắn thường trong kênh đã gắn với /join (sau khi qua
    // AutoMod/lọc lừa đảo để tin vi phạm không bị đọc thành tiếng).
    try {
      await require('../tts/service').onMessage(client, message);
    } catch {}

    // 1c) Custom Commands: tin nhắn "!tên" khớp lệnh tự tạo của server thì bot trả lời sẵn
    let ccHandled = false;
    try {
      ccHandled = await require('../utils/customCommands').handleMessage(message, st);
    } catch {}

    // Khi hai chức năng chung kênh, tránh phát cả câu hỏi về ví như tên bài.
    const aiHere=st?.aiChatCfg?.channelId===message.channelId || message.mentions?.users?.has(message.client?.user?.id);
    const chatFirst=aiHere && require('../utils/aiChat').canReply(st,message.channelId);
    if (!ccHandled && !chatFirst && st?.musicBoardChannelId === message.channelId) {
      ccHandled = await require('../music/board').request(message, st);
    }

    // 1d) AI Chat: được tag @RAPTOR hoặc chat trong kênh AI chỉ định thì bot trả lời
    // (bỏ qua nếu tin nhắn vừa là lệnh tự tạo — tránh bot trả lời 2 lần)
    if (!ccHandled) {
      try {
        await require('../utils/aiChat').maybeReply(message, st);
      } catch {}
    }

    // 1e) Nhiệm vụ hằng ngày: đếm tin nhắn chat
    try {
      const q = await require('../utils/quests').bumpChat(message.guild.id, message.author.id);
      if (q?.completed) {
        const label = await require('../utils/currency').getCurrency(message.guild.id);
        await message.channel.send(`🎯 ${message.author} vừa hoàn thành nhiệm vụ **${q.completed.name}** (+${require('../utils/currency').format(q.completed.reward, label)})! Gõ /quests để xem nhiệm vụ hôm nay.`).catch(() => {});
        require('../utils/activity').record(message.guild.id, 'quest', `@${message.author.tag} hoàn thành nhiệm vụ “${q.completed.name}” (+${require('../utils/currency').format(q.completed.reward, label)})`).catch(() => {});
      }
    } catch {}

    // 2) Cộng XP level (tắt được: dashboard tab Level → hệ thống level)
    if (st?.levelEnabled !== true) return;
    try {
      const res = await addXp(message.guild.id, message.author.id);
      if (res?.leveled) {
        const { applyLevelRewards } = require('../utils/levels');
        if (message.member) await applyLevelRewards(message.guild, message.member, res.level);
        require('../utils/activity').record(message.guild.id, 'level', `@${message.author.tag} lên cấp ${res.level}`).catch(() => {});
        await require('../utils/levelNotifications').announceLevel(message.guild, message.author.id, res.level);
      }
    } catch {}
  },
};
