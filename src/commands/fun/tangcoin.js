const { SlashCommandBuilder, PermissionFlagsBits }=require('discord.js');
const {asAdmin,grant}=require('../../casino/prizes');
const {check}=require('../../casino/game');
const {store}=require('../../casino/store');
const currency=require('../../utils/currency');
module.exports={
  group:'fun',
  data:new SlashCommandBuilder().setName('tangcoin').setDescription('Quản trị viên tặng Coin cho một thành viên')
    .setDMPermission(false).setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addUserOption(o=>o.setName('nguoi_nhan').setDescription('Thành viên nhận quà').setRequired(true))
    .addIntegerOption(o=>o.setName('so_coin').setDescription('Coin tặng từ ngân sách server (không giới hạn mỗi người)').setMinValue(1).setRequired(true))
    .addStringOption(o=>o.setName('ly_do').setDescription('Lời nhắn trong Ví Coin').setMaxLength(100)),
  execute(i) {
    return asAdmin(i,async()=>{
      const user=i.options.getUser('nguoi_nhan',true), amount=i.options.getInteger('so_coin',true);
      check(!user.bot && await i.guild.members.fetch(user.id).catch(()=>null),'Chọn một thành viên thật trong server.');
      const reason=i.options.getString('ly_do')||'Quà của quản trị viên';
      const label=await currency.getCurrency(i.guildId);
      await store.update(i.guildId,s=>grant(s,{id:i.id,host:i.user.id,recipient:user.id,amount,reason},Date.now()));
      require('../../utils/activity').record(i.guildId,'giveaway',i.user.id+' tặng '+currency.format(amount,label)+' cho '+user.id).catch(()=>{});
      return '🎁 Đã cộng **'+currency.format(amount,label)+'** vào ví của <@'+user.id+'>.';
    });
  },
};
