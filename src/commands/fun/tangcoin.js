const { SlashCommandBuilder, PermissionFlagsBits }=require('discord.js');
const {asAdmin,grant,maxPrize}=require('../../casino/prizes');
const {check,coins}=require('../../casino/game');
const {store}=require('../../casino/store');
module.exports={
  group:'fun',
  data:new SlashCommandBuilder().setName('tangcoin').setDescription('Quản trị viên tặng xu ảo cho một thành viên')
    .setDMPermission(false).setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addUserOption(o=>o.setName('nguoi_nhan').setDescription('Thành viên nhận quà').setRequired(true))
    .addIntegerOption(o=>o.setName('so_xu').setDescription('Xu tặng từ ngân sách server').setMinValue(1).setMaxValue(maxPrize).setRequired(true))
    .addStringOption(o=>o.setName('ly_do').setDescription('Lời nhắn trong Ví xu').setMaxLength(100)),
  execute(i) {
    return asAdmin(i,async()=>{
      const user=i.options.getUser('nguoi_nhan',true), amount=i.options.getInteger('so_xu',true);
      check(!user.bot && await i.guild.members.fetch(user.id).catch(()=>null),'Chọn một thành viên thật trong server.');
      const reason=i.options.getString('ly_do')||'Quà của quản trị viên';
      await store.update(i.guildId,s=>grant(s,{id:i.id,host:i.user.id,recipient:user.id,amount,reason},Date.now()));
      require('../../utils/activity').record(i.guildId,'giveaway',i.user.id+' tặng '+coins(amount)+' cho '+user.id).catch(()=>{});
      return '🎁 Đã cộng **'+coins(amount)+'** vào ví của <@'+user.id+'>.';
    });
  },
};
