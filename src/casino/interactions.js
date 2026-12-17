const { MessageFlags, PermissionFlagsBits:P, ModalBuilder, TextInputBuilder, TextInputStyle,
  LabelBuilder, TextDisplayBuilder, StringSelectMenuBuilder }=require('discord.js');
const {store}=require('./store');
const {service}=require('./service');
const game=require('./game');
const results=require('./results');
const {view:historyView}=require('./history');
const {check,coins}=game;
const {row,button,dailyButton,transferButton}=require('./board');
const {personal}=require('./panels');
const prizes=require('./prizes');
const quests=require('../utils/quests');
const signed=(n,currency=game.DEFAULT_CURRENCY)=>(n>0?'+':'')+coins(n,currency);

function walletView(s,uid,list,now,notice='') {
  const day=game.periods(now).day;
  const u=game.wallet(s,uid,day), b=s.config.base, r=s.round;
  const currency=s.config?.currency || game.DEFAULT_CURRENCY;
  const wait=game.nextClaimAt(s.config,u), fixed=s.config.checkInMode==='fixed';
  const last=results.latest(u);
  const stake=r?.phase!=='result' && r?.bets[uid];
  const lines=[
    notice,
    '**Số dư · '+coins(u.balance,currency)+'**　•　'+Math.max(0,s.config.plays-u.plays)+' lượt còn lại',
    stake?'Phiên #'+r.id+' · '+game.label[stake.side]+' · đã giữ '+coins(stake.amount,currency):'',
    last?'Kết quả '+results.summary(last,currency):'',
    ...(u.transfers||[]).slice(0,3).map(tx=>(tx.delta>0?'Nhận +':'Chuyển −')+coins(Math.abs(tx.delta),currency)+
      (tx.delta>0?' từ ':' cho ')+'<@'+tx.peer+'> · <t:'+Math.floor(tx.at/1000)+':R>'),
    u.gift?'Quà gần nhất · +'+coins(u.gift.amount,currency)+' từ <@'+u.gift.host+'> · '+u.gift.reason:'',
    '\n**Điểm danh mỗi '+s.config.checkInMinutes+' phút** · '+(wait>now?'<t:'+Math.ceil(wait/1000)+':R>':'Sẵn sàng'),
    u.claims+' lần hôm nay · Chuỗi '+(u.streak||0)+' ngày',
    fixed?'Nhận cố định '+coins(b,currency)+' mỗi lần.':
      'Lượt 1–4 nhận '+coins(b,currency)+', 5–8 nhận '+coins(game.checkInValue(b,4),currency)+', sau đó '+coins(game.checkInValue(b,8),currency)+'/lượt.',
    !fixed && 'Lượt đầu ngày được thưởng thêm theo chuỗi, tối đa 60 '+currency+'.',
    '\n**Nhiệm vụ hôm nay** · Nhận qua nút Kiếm '+currency,
    ...list.filter(q=>Object.hasOwn(game.rewards,q.id)).map(q=>
      (q.id==='chat'?'Trò chuyện':'Voice (bật XP thoại)')+' '+q.cur+'/'+q.target+(q.id==='voice'?' phút':' tin')+' · '+
      (u[q.id]===day?'Đã nhận':(q.done?'Sẵn sàng · ':'')+'+'+coins(game.rewards[q.id],currency))),
  ];
  return {embeds:[{color:0x9865ff,title:'🪙 Ví '+currency+' • RAPTOR',description:lines.filter(Boolean).join('\n'),
    footer:{text:'Đặt lại lượt chơi và nhiệm vụ lúc 00:00 giờ Việt Nam • '+currency+' ảo, không quy đổi'}}],
    components:[row(dailyButton(),button('coin:earn','Kiếm '+currency,3),transferButton(currency))]};
}
async function walletOperation(i,action) {
  const gid=i.guildId,uid=i.user.id;
  const day=quests.dayKey();
  const list=await quests.listFor(gid,uid);
  let notice='';
  const s=await store.update(gid,state=>{
    // Ví dùng chung với Shop và nhiệm vụ, kể cả khi quản trị viên đã gỡ bàn chơi.
    const now=Date.now();
    if(action==='diemdanh') notice='✅ Điểm danh thành công · **+'+coins(game.claim(state,uid,now),state.config?.currency)+'**';
    else if(action==='earn') {
      check(day===game.periods(now).day,'Vừa sang ngày mới. Hãy mở lại /coin.');
      notice='✅ Đã nhận **+'+coins(game.collect(state,uid,day,list),state.config?.currency)+'** từ nhiệm vụ.';
    } else return false;
  });
  if(action==='diemdanh') {
    try {
      const q=await quests.onCheckIn(gid,uid,s.users[uid].claim);
      if(q?.completed) {
        s.users[uid].balance=q.completed.balance;
        const label=s.config?.currency || game.DEFAULT_CURRENCY;
        notice+='\n🎯 Hoàn thành nhiệm vụ **'+q.completed.name+'**: thưởng thêm **+'+coins(q.completed.reward,label)+'**!';
      }
    } catch {}
  }
  return {s,uid,list,notice};
}
async function checkIn(i) {
  return (await walletOperation(i,'diemdanh')).notice;
}
async function wallet(i,action) {
  const {s,uid,list,notice}=await walletOperation(i,action);
  return walletView(s,uid,list,Date.now(),notice);
}
function info(s,action) {
  const currency=s.config?.currency || game.DEFAULT_CURRENCY;
  if(action==='rank') {
    const p=game.periods(Date.now());
    const sections=['week','month'].map(key=>{
      const results=game.ranking(s,key,p[key]);
      return (key==='week'?'**Top tuần**':'**Top tháng**')+'\n'+
        (results.map((u,j)=>(j+1)+'. <@'+u.id+'> · '+signed(u.net,currency)).join('\n')||'Chưa có kết quả.');
    });
    return {content:sections.join('\n\n')+'\n\nChỉ tính lãi/lỗ từ các phiên đã kết thúc.'};
  }
  const history=s.history.slice(0,20).map(h=>'#'+h.id+' · '+h.dice.join(' + ')+' → '+game.label[h.result]).join('\n');
  return {content:'🎲 **Luật Tài Xỉu**\nChọn số '+currency+' rồi bấm Tài hoặc Xỉu trong '+s.config.seconds+' giây. Phiên tự chạy cả khi không có người chơi. Mỗi người chọn một lần.\n'+
    'Xỉu 4–10 điểm · Tài 11–17 điểm. Ba viên giống nhau hoàn '+currency+' cho cả hai bên. Thắng nhận lại gốc và lãi bằng số '+currency+' đã chọn, thua mất số đó.\n'+
    'Mỗi ngày tối đa '+s.config.plays+' lượt. Có thể chọn từ 1 '+currency+' đến toàn bộ số dư. '+currency+' ảo riêng từng server, chỉ chuyển trong server bằng /chuyencoin, không quy đổi. Dùng /diemdanh mỗi '+s.config.checkInMinutes+' phút.\n\n**Lịch sử gần nhất**\n'+(history||'Chưa có kết quả.')};
}
// Đặt Coin ngay trong một modal. Không tạo chuỗi tin riêng dưới bảng trên điện thoại.
async function showChoice(i,id,action,original,side) {
  const s=await store.read(i.guildId), now=Date.now();
  const currency=s.config?.currency || game.DEFAULT_CURRENCY;
  const r=game.canChoose(s,{id:Number(id),channelId:i.channelId,messageId:original||i.message.id},now);
  const uid=i.user.id,u=game.wallet(s,uid,game.periods(now).day);
  check(!r.bets[uid],'Bạn đã chọn trong phiên này.');
  check(u.plays<s.config.plays,'Bạn đã dùng hết lượt hôm nay.');
  check(u.balance>0,'Ví đã hết '+currency+'. Dùng /diemdanh để nhận thêm.');
  const picked=action==='amount'?side:action;
  const value=action==='amount'?i.values?.[0]:'custom';
  const select=new StringSelectMenuBuilder().setCustomId('side').setPlaceholder('Chọn Tài hoặc Xỉu')
    .setRequired(true).addOptions(['tai','xiu'].map(k=>({label:game.label[k],value:k,default:k===picked})));
  const input=new TextInputBuilder().setCustomId('amount').setStyle(TextInputStyle.Short)
    .setMaxLength(16).setRequired(true).setPlaceholder('Ví dụ 500');
  if(value==='all') input.setValue(String(u.balance));
  else if(game.amounts.includes(Number(value))) input.setValue(value);
  const view=original && i.message.flags?.has(MessageFlags.Ephemeral)
    ? (i.message.attachments?.size?'personal':'large'):'public';
  const modal=new ModalBuilder().setTitle('Xác nhận · Phiên #'+id)
    .setCustomId(['tx',id,'confirm',r.messageId,u.balance,view].join(':'))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('**Ví của bạn · '+coins(u.balance,currency)+'**\n'+
      (value==='all'?'⚠️ Tất tay. Nếu thua, số dư sẽ về 0.':'Chọn toàn bộ số dư là tất tay.')+
      '\nBấm Gửi để xác nhận. Xem kết quả trên bảng chung hoặc trong Ví của tôi.'))
    .addLabelComponents(new LabelBuilder().setLabel('Cửa đã chọn').setStringSelectMenuComponent(select),
      new LabelBuilder().setLabel('Số '+currency).setDescription('Nhập số nguyên, không kèm dấu phân cách.').setTextInputComponent(input));
  return i.showModal(modal);
}
async function submitChoice(i,id,original,balance,view) {
  check(i.isFromMessage?.(),'Vui lòng mở lại bảng trong kênh.');
  await i.deferUpdate();
  const ref={id:Number(id),channelId:i.channelId,messageId:original};
  const raw=i.fields.getTextInputValue('amount').trim();
  const s0=await store.read(i.guildId);
  const currency=s0.config.currency || game.DEFAULT_CURRENCY;
  check(/^\d{1,16}$/.test(raw),'Nhập số '+currency+' nguyên dương, không kèm dấu phân cách.');
  const side=i.fields.getStringSelectValues('side')[0],amount=Number(raw);
  check(amount<=Number(balance),'Số '+currency+' vượt quá số dư khi mở bảng.');
  const s=await store.update(i.guildId,state=>{
    game.confirmChoice(state,ref,i.user.id,side,amount,amount===Number(balance),Date.now());
  });
  service.betsChanged(i.guildId,s);
  // Chỉ sửa phản hồi riêng của người chơi. Bảng công khai do service làm mới.
  if(view!=='public' && i.message?.flags?.has(MessageFlags.Ephemeral)) {
    await service.showPanel(i,s,view==='large',true,true);
  }
}
async function choice(i,parts) {
  const [,id,action,original,value,view]=parts;
  try {
    if(action==='confirm') return await submitChoice(i,id,original,value,view);
    return await showChoice(i,id,action,original,value);
  } catch(e) {
    if(!(e instanceof game.GameError)) console.warn('[casino modal]',e.message);
    const body={content:e instanceof game.GameError?e.message:'Không thể xác nhận. Hãy kiểm tra Ví của tôi.',
      flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
    if(i.deferred) {
      const notice=await i.followUp(body);
      // Sau deferUpdate, deleteReply() có thể xóa bảng gốc. Chỉ dọn đúng tin lỗi.
      if(notice?.id) setTimeout(()=>i.webhook.deleteMessage(notice.id).catch(()=>{}),6500).unref();
    } else {
      await i.reply(body);
      setTimeout(()=>i.deleteReply().catch(()=>{}),6500).unref();
    }
  }
}
async function play(i) {
  const gid=i.guildId,uid=i.user.id;
  const [,id,action,original,target]=i.customId.split(':');
  const ref={id:Number(id),channelId:i.channelId,messageId:original||i.message.id};
  if(action==='next') return {content:'Bảng sẽ tự mở phiên tiếp theo.'};
  const s=await store.read(gid);
  if(action==='history') {
    // Có thể đã sang phiên khác hoặc bảng đã trôi trong lúc người chơi xem tin riêng.
    const privateView=i.message?.flags?.has(MessageFlags.Ephemeral);
    const channel=s.round && i.guild?.channels?.cache.get(s.round.channelId);
    const canRead=s.round?.channelId===i.channelId ||
      (privateView && channel?.permissionsFor(i.member)?.has([P.ViewChannel,P.ReadMessageHistory]));
    check(s.config.enabled && s.round && canRead &&
      (privateView || (!target && !original && i.message.id===s.round.messageId)),
      'Bảng đã chuyển hoặc đã đóng. Dùng /taixiu để mở lại.');
    const selected=target==='pick'?i.values?.[0]:target;
    check(!target || selected==='latest' || /^\d+$/.test(selected),'Hãy chọn một phiên trong lịch sử.');
    return historyView(s,uid,selected);
  }
  if((action==='personal'||action==='large') && s.config.enabled && s.round?.channelId===i.channelId) {
    return {panel:s,large:action==='large'};
  }
  game.verify(s,ref);
  if(action==='stats') {
    const admin=i.memberPermissions?.has(P.ManageGuild);
    const embeds=admin?[{title:'⏱️ Bảng chính · RAPTOR '+require('../../package.json').version,
      description:service.clockReport(gid)||'Số liệu sẽ có sau khi khóa lựa chọn.'}]:undefined;
    const rates=game.statistics(s.history).map(({side,count,percent})=>
      '**'+game.label[side]+'** · '+count+' lần ('+percent+'%)');
    const recent=(s.users[uid]?.recent||[]).slice(0,10).map(h=>
      results.summary(h,s.config?.currency)+'\n'+game.label[h.side]+' '+coins(h.amount,s.config?.currency)+' · 🎲 '+h.dice.join(' + '));
    return {embeds,content:['## Thống kê · '+s.history.length+' phiên gần nhất',...rates,
      '## Lịch sử của bạn',...(recent.length?recent:['Chưa có lượt chơi.'])].join('\n')};
  }
  if(action==='rank'||action==='rules') return info(s,action);
  throw new game.GameError('Nút đã cũ. Vui lòng dùng bảng hiện tại.');
}
async function run(i,name) {
  check(i.guildId && !i.user.bot,'Dùng lệnh trong server Discord.');
  if(name==='taixiu') {
    const canPost=i.memberPermissions?.has([P.ManageGuild,P.SendMessages]);
    const r=await service.open(i.guild,i.channel,canPost);
    check(i.guild.channels.cache.get(r.channelId)?.permissionsFor(i.member)?.has(P.ViewChannel),'Bạn không có quyền xem kênh chơi.');
    const s=await store.read(i.guildId);
    game.verify(s,r);
    return {panel:s};
  }
  if(name) return wallet(i,name);
  if(i.customId==='coin:view') return wallet(i,'coin');
  if(i.customId==='coin:join') {
    const state=await store.update(i.guildId,s=>prizes.join(s,i.message.id,i.channelId,i.user.id,Date.now()));
    return {content:'🎉 Đã tham gia. Nếu trúng, '+(state.config?.currency || game.DEFAULT_CURRENCY)+' sẽ được cộng tự động vào /coin.'};
  }
  if(i.customId==='coin:daily'||i.customId==='coin:earn') return wallet(i,i.customId==='coin:daily'?'diemdanh':'earn');
  return play(i);
}
async function handle(i,name) {
  const parts=!name && i.customId.split(':');
  if(parts && parts[0]==='tx' && ['tai','xiu','amount','confirm'].includes(parts[2])) return choice(i,parts);
  const browsing=parts && parts[0]==='tx' && parts[2]==='history' && !!parts[4];
  const refresh=!name && (browsing || /^tx:\d+:(personal|large):/.test(i.customId)) && i.message?.flags?.has(MessageFlags.Ephemeral);
  if(refresh) await i.deferUpdate();
  else await i.deferReply({flags:MessageFlags.Ephemeral});
  let response;
  try { response=await run(i,name); }
  catch(e) {
    if(!(e instanceof game.GameError)) console.warn('[casino]',e.message);
    response={content:e instanceof game.GameError?e.message:'Không thể xử lý. Vui lòng kiểm tra /coin hoặc /taixiu.'};
  }
  if(response.panel) return service.showPanel(i,response.panel,response.large,refresh);
  if(refresh && browsing) return i.editReply({embeds:[],components:[],...response,allowedMentions:{parse:[]}});
  if(refresh && !response.files) return i.followUp({...response,flags:MessageFlags.Ephemeral});
  return i.editReply({...response,...(refresh?{attachments:[]}:{}),allowedMentions:{parse:[]}});
}
module.exports={handle,checkIn,walletView,info,personal};
