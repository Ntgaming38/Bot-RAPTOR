const { MessageFlags, PermissionFlagsBits:P, ModalBuilder, TextInputBuilder, TextInputStyle,
  LabelBuilder, TextDisplayBuilder, StringSelectMenuBuilder }=require('discord.js');
const {store}=require('./store');
const {service}=require('./service');
const game=require('./game');
const results=require('./results');
const {view:historyView}=require('./history');
const {check,coins}=game;
const {row,button,url,selector,display,tableLink}=require('./board');
const prizes=require('./prizes');
const quests=require('../utils/quests');
const signed=n=>(n>0?'+':'')+coins(n);

function walletView(s,uid,list,now,notice='') {
  const day=game.periods(now).day;
  const u=game.wallet(s,uid,day), b=s.config.base, r=s.round;
  const wait=(u.lastClaim??-game.cooldown)+game.cooldown;
  const last=results.latest(u);
  const stake=r?.phase!=='result' && r?.bets[uid];
  const lines=[
    notice,
    '**Số dư · '+coins(u.balance)+'**　•　'+Math.max(0,s.config.plays-u.plays)+' lượt còn lại',
    stake?'Phiên #'+r.id+' · '+game.label[stake.side]+' · đã giữ '+coins(stake.amount):'',
    last?'Kết quả '+results.summary(last):'',
    u.gift?'Quà gần nhất · +'+coins(u.gift.amount)+' từ <@'+u.gift.host+'> · '+u.gift.reason:'',
    '\n**Điểm danh mỗi 30 phút** · '+(wait>now?'<t:'+Math.ceil(wait/1000)+':R>':'Sẵn sàng'),
    u.claims+' lần hôm nay · Chuỗi '+(u.streak||0)+' ngày',
    'Lượt 1–4 nhận '+b+' xu, 5–8 nhận '+b/2+' xu, sau đó '+b/10+' xu/lượt.',
    'Lượt đầu ngày được thưởng thêm theo chuỗi, tối đa 60 xu.',
    '\n**Nhiệm vụ hôm nay** · Nhận qua nút Kiếm xu',
    ...list.filter(q=>Object.hasOwn(game.rewards,q.id)).map(q=>
      (q.id==='chat'?'Trò chuyện':'Voice (bật XP thoại)')+' '+q.cur+'/'+q.target+(q.id==='voice'?' phút':' tin')+' · '+
      (u[q.id]===day?'Đã nhận':(q.done?'Sẵn sàng · ':'')+'+'+coins(game.rewards[q.id]))),
  ];
  return {embeds:[{color:0x9865ff,title:'🪙 Ví xu • RAPTOR',description:lines.filter(Boolean).join('\n'),
    footer:{text:'Đặt lại lượt chơi và nhiệm vụ lúc 00:00 giờ Việt Nam • Xu ảo, không quy đổi'}}],
    components:[row(button('coin:daily','Điểm danh',1),button('coin:earn','Kiếm xu',3))]};
}
async function wallet(i,action) {
  const gid=i.guildId,uid=i.user.id;
  const day=quests.dayKey();
  const list=await quests.listFor(gid,uid);
  let notice='';
  const s=await store.update(gid,state=>{
    check(state.config.enabled,'Tài Xỉu đang tắt.');
    const now=Date.now();
    if(action==='diemdanh') notice='✅ Điểm danh thành công · **+'+coins(game.claim(state,uid,now))+'**';
    else if(action==='earn') {
      check(day===game.periods(now).day,'Vừa sang ngày mới. Hãy mở lại /coin.');
      notice='✅ Đã nhận **+'+coins(game.collect(state,uid,day,list))+'** từ nhiệm vụ.';
    } else return false;
  });
  return walletView(s,uid,list,Date.now(),notice);
}
function info(s,action) {
  if(action==='rank') {
    const p=game.periods(Date.now());
    const sections=['week','month'].map(key=>{
      const results=game.ranking(s,key,p[key]);
      return (key==='week'?'**Top tuần**':'**Top tháng**')+'\n'+
        (results.map((u,j)=>(j+1)+'. <@'+u.id+'> · '+signed(u.net)).join('\n')||'Chưa có kết quả.');
    });
    return {content:sections.join('\n\n')+'\n\nChỉ tính lãi/lỗ từ các phiên đã kết thúc.'};
  }
  const history=s.history.slice(0,20).map(h=>'#'+h.id+' · '+h.dice.join(' + ')+' → '+game.label[h.result]).join('\n');
  return {content:'🎲 **Luật Tài Xỉu**\nChọn số xu rồi bấm Tài hoặc Xỉu trong '+s.config.seconds+' giây. Phiên tự chạy cả khi không có người chơi. Mỗi người chọn một lần.\n'+
    'Xỉu 4–10 điểm · Tài 11–17 điểm. Ba viên giống nhau hoàn xu cho cả hai bên. Thắng nhận lại gốc và lãi bằng số xu đã chọn, thua mất số đó.\n'+
    'Mỗi ngày tối đa '+s.config.plays+' lượt. Có thể chọn từ 1 xu đến toàn bộ số dư. Xu ảo riêng từng server, không chuyển nhượng hay quy đổi. Dùng /diemdanh mỗi 30 phút.\n\n**Lịch sử gần nhất**\n'+(history||'Chưa có kết quả.')};
}
// Các nút xác nhận riêng gắn với đúng phiên, tin nhắn gốc và số xu đã hiển thị.
async function personal(s,uid,gid,channelId,now,large=false) {
  const r=s.round, u=game.wallet(s,uid,game.periods(now).day);
  const prefix='tx:'+r.id+':', suffix=':'+r.messageId;
  const body=await display(s,now,u.balance,large);
  const playing=r.phase==='open' && now<r.endAt;
  const last=results.latest(u);
  const stake=r.phase!=='result' && r.bets[uid];
  const left=Math.max(0,s.config.plays-u.plays);
  const personalLines=[
    (large?'# ':'## ')+'🪙 Ví của bạn · '+coins(u.balance),
    left+' lượt còn lại · [Bảng chung]('+url(gid,r)+')',
    stake?'Đã chọn **'+game.label[stake.side]+'** · '+coins(stake.amount):'',
    last?'Kết quả '+results.summary(last):'',
    channelId!==r.channelId?'Mở bảng chung để chơi trong kênh <#'+r.channelId+'>.':'',
  ];
  body.content+='\n'+personalLines.filter(Boolean).join('\n');
  if(channelId===r.channelId) {
    if(playing && !stake && left) body.components.push(selector(prefix,r.messageId));
    const views=[
      button(prefix+(large?'personal':'large')+suffix,large?'Xem ảnh':'Chữ lớn'),
      button(prefix+(large?'large':'personal')+suffix,'Làm mới'),
      button(prefix+'history'+suffix,'Lịch sử'),
    ];
    body.components.push(row(...views));
  } else body.components.push(row(button(prefix+'history'+suffix,'Lịch sử')));
  body.components.push(row(...[tableLink(gid),button('coin:view','Ví & nhiệm vụ'),button('coin:daily','Điểm danh',3)].filter(Boolean)));
  return body;
}
// Đặt xu ngay trong một modal. Không tạo chuỗi tin riêng dưới bảng trên điện thoại.
async function showChoice(i,id,action,original,side) {
  const s=await store.read(i.guildId), now=Date.now();
  const r=game.canChoose(s,{id:Number(id),channelId:i.channelId,messageId:original||i.message.id},now);
  const uid=i.user.id,u=game.wallet(s,uid,game.periods(now).day);
  check(!r.bets[uid],'Bạn đã chọn trong phiên này.');
  check(u.plays<s.config.plays,'Bạn đã dùng hết lượt hôm nay.');
  check(u.balance>0,'Ví đã hết xu. Dùng /diemdanh để nhận thêm.');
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
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('**Ví của bạn · '+coins(u.balance)+'**\n'+
      (value==='all'?'⚠️ Tất tay. Nếu thua, số dư sẽ về 0.':'Chọn toàn bộ số dư là tất tay.')+
      '\nBấm Gửi để xác nhận. Bot sẽ báo kết quả riêng khi mở bát.'))
    .addLabelComponents(new LabelBuilder().setLabel('Cửa đã chọn').setStringSelectMenuComponent(select),
      new LabelBuilder().setLabel('Số xu').setDescription('Nhập số nguyên, không kèm dấu phân cách.').setTextInputComponent(input));
  return i.showModal(modal);
}
async function submitChoice(i,id,original,balance,view) {
  check(i.isFromMessage?.(),'Vui lòng mở lại bảng trong kênh.');
  await i.deferUpdate();
  const ref={id:Number(id),channelId:i.channelId,messageId:original};
  const raw=i.fields.getTextInputValue('amount').trim();
  check(/^\d{1,16}$/.test(raw),'Nhập số xu nguyên dương, không kèm dấu phân cách.');
  const side=i.fields.getStringSelectValues('side')[0],amount=Number(raw);
  check(amount<=Number(balance),'Số xu vượt quá số dư khi mở bảng.');
  const s=await store.update(i.guildId,state=>{
    game.confirmChoice(state,ref,i.user.id,side,amount,amount===Number(balance),Date.now());
  });
  service.watchResult(i,ref.id);
  service.betsChanged(i.guildId,s);
  // Chỉ sửa phản hồi riêng của người chơi. Bảng công khai do service làm mới.
  if(view!=='public' && i.message?.flags?.has(MessageFlags.Ephemeral)) {
    const data=await personal(s,i.user.id,i.guildId,i.channelId,Date.now(),view==='large');
    await i.editReply({...data,attachments:[]});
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
      'Bảng đã chuyển hoặc đã đóng. Dùng /casino để mở lại.');
    const selected=target==='pick'?i.values?.[0]:target;
    check(!target || selected==='latest' || /^\d+$/.test(selected),'Hãy chọn một phiên trong lịch sử.');
    return historyView(s,uid,selected);
  }
  if((action==='personal'||action==='large') && s.config.enabled && s.round?.channelId===i.channelId) {
    return personal(s,uid,gid,i.channelId,Date.now(),action==='large');
  }
  game.verify(s,ref);
  if(action==='stats') {
    const rates=game.statistics(s.history).map(({side,count,percent})=>
      '**'+game.label[side]+'** · '+count+' lần ('+percent+'%)');
    const recent=(s.users[uid]?.recent||[]).slice(0,10).map(h=>
      results.summary(h)+'\n'+game.label[h.side]+' '+coins(h.amount)+' · 🎲 '+h.dice.join(' + '));
    return {content:['## Thống kê · '+s.history.length+' phiên gần nhất',...rates,
      '## Lịch sử của bạn',...(recent.length?recent:['Chưa có lượt chơi.'])].join('\n')};
  }
  if(action==='rank'||action==='rules') return info(s,action);
  throw new game.GameError('Nút đã cũ. Vui lòng dùng bảng hiện tại.');
}
async function run(i,name) {
  check(i.guildId && !i.user.bot,'Dùng lệnh trong server Discord.');
  if(name==='casino') {
    const canPost=i.memberPermissions?.has([P.ManageGuild,P.SendMessages]);
    const r=await service.open(i.guild,i.channel,canPost);
    check(i.guild.channels.cache.get(r.channelId)?.permissionsFor(i.member)?.has(P.ViewChannel),'Bạn không có quyền xem kênh chơi.');
    const s=await store.read(i.guildId);
    game.verify(s,r);
    return personal(s,i.user.id,i.guildId,i.channelId,Date.now());
  }
  if(name) return wallet(i,name);
  if(i.customId==='coin:view') return wallet(i,'coin');
  if(i.customId==='coin:join') {
    await store.update(i.guildId,s=>prizes.join(s,i.message.id,i.channelId,i.user.id,Date.now()));
    return {content:'🎉 Đã tham gia. Nếu trúng, xu sẽ được cộng tự động vào /coin.'};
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
    response={content:e instanceof game.GameError?e.message:'Không thể xử lý. Vui lòng kiểm tra /coin hoặc /casino.'};
  }
  if(refresh && browsing) return i.editReply({embeds:[],components:[],...response,allowedMentions:{parse:[]}});
  if(refresh && !response.files) return i.followUp({...response,flags:MessageFlags.Ephemeral});
  return i.editReply({...response,...(refresh?{attachments:[]}:{}),allowedMentions:{parse:[]}});
}
module.exports={handle,walletView,info,personal};
