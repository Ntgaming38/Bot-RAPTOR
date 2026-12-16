const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const prizes = require('../../casino/prizes');
const { store } = require('../../casino/store');
const { service } = require('../../casino/service');
const { check } = require('../../casino/game');
const currency = require('../../utils/currency');
const gw = require('../../utils/giveaways');

module.exports = {
  group: 'giveaway',
  data: new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('Tổ chức giveaway')
    .addSubcommand(s => s.setName('start').setDescription('Bắt đầu giveaway mới')
      .addStringOption(o => o.setName('prize').setDescription('Giải thưởng').setRequired(true))
      .addStringOption(o => o.setName('duration').setDescription('VD: 10m, 1h, 1d (trống = mặc định server)'))
      .addIntegerOption(o => o.setName('winners').setDescription('Số người thắng (trống = mặc định)').setMinValue(1).setMaxValue(20))
      .addChannelOption(o => o.setName('channel').setDescription('Kênh đăng (trống = kênh mặc định/kênh hiện tại)').addChannelTypes(ChannelType.GuildText)))
    .addSubcommand(s => s.setName('coin').setDescription('Quản trị viên mở giveaway Coin tự trả thưởng')
      .addIntegerOption(o => o.setName('so_coin').setDescription('Số Coin mỗi người thắng nhận được').setMinValue(1).setRequired(true))
      .addStringOption(o => o.setName('duration').setDescription('Thời gian, mặc định 10m'))
      .addIntegerOption(o => o.setName('winners').setDescription('Số người trúng, mặc định 1').setMinValue(1).setMaxValue(20))
      .addChannelOption(o => o.setName('channel').setDescription('Kênh nhận giveaway').addChannelTypes(ChannelType.GuildText)))
    .addSubcommand(s => s.setName('end').setDescription('Kết thúc giveaway sớm')
      .addStringOption(o => o.setName('message_id').setDescription('ID tin nhắn giveaway').setRequired(true)))
    .addSubcommand(s => s.setName('reroll').setDescription('Roll lại người thắng')
      .addStringOption(o => o.setName('message_id').setDescription('ID tin nhắn giveaway').setRequired(true)))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  async execute(interaction, client) {
    const sub = interaction.options.getSubcommand();
    if (sub === 'coin') return prizes.asAdmin(interaction,async()=>{
      const { options, guildId }=interaction;
      const channel=options.getChannel('channel')||interaction.channel;
      const duration=gw.parseDuration(options.getString('duration')||'10m');
      check(channel.guildId===guildId && channel.permissionsFor(interaction.member)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages]),'Chọn kênh bạn được phép gửi tin.');
      check(duration,'Thời lượng không hợp lệ. Ví dụ 10m, 1h, 1d.');
      const count=options.getInteger('winners')||1, amount=options.getInteger('so_coin',true);
      const label=await currency.getCurrency(guildId);
      const msg=await service.startDraw(channel,{host:interaction.user.id,count,amount,endsAt:Date.now()+duration});
      require('../../utils/activity').record(guildId,'giveaway',interaction.user.id+' tạo '+count+' giải × '+currency.format(amount,label)+' · '+msg.id).catch(()=>{});
      return '🎁 [Đã đăng giveaway]('+msg.url+') · '+count+' giải × '+currency.format(amount,label)+'.';
    });
    if (sub === 'start') {
      const prize = interaction.options.getString('prize', true);
      const st = await require('../../utils/guildSettings').getGuildSettings(interaction.guildId).catch(() => null);
      const timeStr = interaction.options.getString('duration') || st?.giveawayDuration || '10m';
      const winnersCount = interaction.options.getInteger('winners') || st?.giveawayWinners || 1;
      let channel = interaction.options.getChannel('channel') || interaction.channel;
      if ((!interaction.options.getChannel('channel')) && st?.giveawayChannelId) {
        channel = await interaction.guild.channels.fetch(st.giveawayChannelId).catch(() => interaction.channel);
      }
      if (!channel?.isTextBased()) {
        return interaction.reply({ embeds: [errorEmbed('Không tìm thấy kênh đăng giveaway.')], ephemeral: true });
      }
      const ms = gw.parseDuration(timeStr);
      if (!ms) return interaction.reply({ embeds: [errorEmbed('Thời gian không hợp lệ. VD: `30s`, `10m`, `2h`, `1d`.')], ephemeral: true });
      await interaction.deferReply({ ephemeral: true }).catch(() => {});
      const g = await gw.start(client, {
        guild: interaction.guild, channel,
        prize, winnersCount, durationMs: ms, host: interaction.user,
      });
      return interaction.editReply({ embeds: [successEmbed(`🎉 Đã tạo giveaway **${prize}** ở ${channel}!\n${winnersCount} người thắng • kết thúc sau ${timeStr}.`)] });
    }
    if (sub === 'end' || sub === 'reroll') {
      const mid = interaction.options.getString('message_id', true);
      const draw=prizes.find(await store.read(interaction.guildId),mid);
      if(draw) return prizes.asAdmin(interaction,async()=>{
        check(sub!=='reroll','Không quay lại giveaway Coin để tránh trả thưởng trùng.');
        check(!draw.winners,'Giveaway này đã trả thưởng.');
        const result=await service.resolveDraw(interaction.guildId,mid,true);
        return 'Đã kết thúc giveaway Coin. Số người trúng giải · '+result.winners.length+'.';
      });
      const found = await gw.findByMessageId(mid);
      if (!found || found.guildId!==interaction.guildId) return interaction.reply({ embeds: [errorEmbed('Không tìm thấy giveaway với message ID này.')], ephemeral: true });
      await interaction.deferReply();
      const { winners } = await gw.end(client, found.id, { reroll: sub === 'reroll' });
      return interaction.followUp({ embeds: [successEmbed(`${sub === 'reroll' ? 'Đã roll lại' : 'Đã kết thúc'}! Thắng: ${winners.length ? winners.map(w => `<@${w}>`).join(', ') : 'không ai'}`)] });
    }
  },
};
