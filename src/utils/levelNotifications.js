const { ChannelType } = require('discord.js');
const style = require('./messageStyle');

// Không chuyển sang kênh vừa chat hoặc tin nhắn riêng nếu kênh đã chọn không dùng được.
function levelChannel(guild, id) {
  if (typeof id !== 'string' || !/^\d{1,20}$/.test(id)) return null;
  const channel = guild?.channels.cache.get(id);
  if (!channel || channel.guildId !== guild.id || channel.id !== id ||
      ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) return null;
  const me = guild.members.me;
  const permissions = me && channel.permissionsFor(me);
  return permissions?.has('ViewChannel') && permissions.has('SendMessages') ? channel : null;
}

async function announceLevel(guild, userId, level) {
  // Có thể quản trị viên vừa đổi kênh trong lúc bot trao vai trò thưởng.
  const st = await require('./guildSettings').getGuildSettings(guild.id, {strict:true}).catch(()=>null);
  if (st?.levelEnabled !== true || st.levelUpMessage !== true) return;
  const ch = levelChannel(guild, st.levelUpChannelId);
  if (!ch) return;
  const text = '🎉 <@'+userId+'> đã lên **level '+level+'**!';
  const look = ch.permissionsFor(guild.members.me).has('EmbedLinks') ? st.levelLook : null;
  await ch.send({...style.content(text, look),allowedMentions:{parse:[],users:[userId]}}).catch(()=>{});
}
module.exports = {levelChannel, announceLevel};
