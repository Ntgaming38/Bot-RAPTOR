const { MessageFlags, PermissionFlagsBits:P, ModalBuilder, TextInputBuilder, TextInputStyle }=require('discord.js');
const {store}=require('./store');
const {service}=require('./service');
const game=require('./game');
const {check,coins}=game;
const {row,button,url,selector,payload}=require('./board');
const prizes=require('./prizes');
const quests=require('../utils/quests');
const signed=n=>(n>0?'+':'')+coins(n);

function walletView(s,uid,list,now,notice='') {
  const day=game.periods(now).day;
  const u=game.wallet(s,uid,day), b=s.config.base, r=s.round;
  const wait=(u.lastClaim??-game.cooldown)+game.cooldown;
  const stake=r?.phase!=='result' && r?.bets[uid];
  const lines=[
    notice,
    '**Số dư · '+coins(u.balance)+'**　•　'+Math.max(0,s.config.plays-u.plays)+' lượt còn lại',
    stake?'Phiên #'+r.id+' · '+game.label[stake.side]+' · đã giữ '+coins(stake.amount):'',
    u.last?'Kết quả #'+u.last.id+' · '+signed(u.last.net):'',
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
  const history=s.history.map(h=>'#'+h.id+' · '+h.dice.join(' + ')+' → '+game.label[h.result]).join('\n');
  return {content:'🎲 **Luật Tài Xỉu**\nChọn số xu rồi bấm Tài hoặc Xỉu trong '+s.config.seconds+' giây. Mỗi người chọn một lần, không đổi sau khi xác nhận.\n'+
    'Xỉu 4–10 điểm · Tài 11–17 điểm. Ba viên giống nhau hoàn xu cho cả hai bên. Thắng nhận lại gốc và lãi bằng số xu đã chọn, thua mất số đó.\n'+
    'Mỗi ngày tối đa '+s.config.plays+' lượt. Có thể chọn từ 1 xu đến toàn bộ số dư. Xu ảo riêng từng server, không chuyển nhượng hay quy đổi. Dùng /diemdanh mỗi 30 phút.\n\n**Lịch sử gần nhất**\n'+(history||'Chưa có kết quả.')};
}
// Các nút xác nhận riêng gắn với đúng phiên, tin nhắn gốc và số xu đã hiển thị.
async function personal(s,uid,gid,channelId,now) {
  const r=s.round,u=game.wallet(s,uid,game.periods(now).day);
  const prefix='tx:'+r.id+':', suffix=':'+r.messageId;
  const body=await payload(s,now,u.balance);
  const playing=r.phase==='waiting'||r.phase==='open' && now<r.endAt;
  const stake=playing||r.phase==='rolling'?r.bets[uid]:null;
  body.content='🪙 **'+game.coins(u.balance)+'** · '+Math.max(0,s.config.plays-u.plays)+' lượt còn lại · [Bảng chung]('+url(gid,r)+')'+
    (stake?'\nĐã chọn **'+game.label[stake.side]+'** · '+coins(stake.amount):'')+
    (u.last?'\nKết quả #'+u.last.id+' · '+signed(u.last.net):'')+
    '\n'+(channelId!==r.channelId?'Mở bảng chung để chơi trong kênh <#'+r.channelId+'>.':
      stake && playing?'Khóa lựa chọn <t:'+Math.ceil(r.endAt/1000)+':R>':body.content);
  body.components=[];
  if(channelId===r.channelId && playing && !stake && u.plays<s.config.plays) body.components.push(selector(prefix,r.messageId));
  const buttons=[button('coin:view','Ví & nhiệm vụ'),button('coin:daily','Điểm danh',3)];
  if(channelId===r.channelId) {
    buttons.push(button(prefix+'personal'+suffix,'Làm mới'));
    if(r.phase==='result') buttons.push(button(prefix+'next'+suffix,'Phiên mới',1));
  }
  body.components.push(row(...buttons));
  return body;
}
function confirmation(s,uid,ref,now,value,side) {
  const r=game.canChoose(s,ref,now);
  const u=game.wallet(s,uid,game.periods(now).day);
  check(!r.bets[uid],'Bạn đã chọn trong phiên này.');
  check(u.plays<s.config.plays,'Bạn đã dùng hết lượt hôm nay.');
  const all=value==='all', amount=all?u.balance:Number(value);
  check(u.balance>0 && amount<=u.balance,'Không đủ xu. Dùng /diemdanh để nhận thêm xu.');
  check(Number.isSafeInteger(amount) && amount>0,'Nhập số xu nguyên dương.');
  const full=amount===u.balance;
  const sides=side?[side]:['tai','xiu'];
  const buttons=sides.map(choice=>button(['tx',ref.id,'buy',ref.messageId,choice,amount,Number(full)].join(':'),
    'Xác nhận '+game.label[choice],choice==='tai'?1:4));
  return {content:'🪙 Số dư **'+coins(u.balance)+'** · Phiên #'+ref.id+'\n'+
    (full?'⚠️ **Tất tay** · Nếu thua, ví sẽ còn 0 xu.\n':'')+
    'Bạn sẽ đặt **'+coins(amount)+'**. Bấm xác nhận để trừ xu hoặc đóng tin này để hủy.',
    components:[row(...buttons)]};
}
async function play(i) {
  const gid=i.guildId,uid=i.user.id;
  const [,id,action,original,side,amount,full]=i.customId.split(':');
  const ref={id:Number(id),channelId:i.channelId,messageId:original||i.message.id};
  if(action==='next') {
    await store.update(gid,s=>{
      check(game.verify(s,ref).phase==='result','Phiên chưa kết thúc.');
      game.next(s,ref.channelId,ref.messageId);
    });
    service.wake(gid);
    return {content:'Đã mở phiên mới. Chọn số xu để chơi.'};
  }
  if(action==='buy') {
    const s=await store.update(gid,state=>{
      const balance=game.wallet(state,uid,game.periods(Date.now()).day).balance;
      check((full==='1')===(balance===Number(amount)),'Số dư đã thay đổi. Hãy chọn lại số xu.');
      game.choose(state,ref,uid,side,Number(amount),Date.now());
    });
    service.wake(gid,500);
    return {content:'✅ Phiên #'+id+' · **'+game.label[side]+'** · '+coins(Number(amount))+'. Còn **'+coins(s.users[uid].balance)+'**.'};
  }
  const s=await store.read(gid);
  if(action==='personal' && s.round?.channelId===i.channelId) return personal(s,uid,gid,i.channelId,Date.now());
  game.verify(s,ref);
  if(action==='rank'||action==='rules') return info(s,action);
  if(action==='tai'||action==='xiu') {
    const r=game.canChoose(s,ref,Date.now());
    check(!r.bets[uid],'Bạn đã chọn trong phiên này.');
    const u=game.wallet(s,uid,game.periods(Date.now()).day);
    return {content:'🪙 **'+coins(u.balance)+'** · Chọn số xu cho cửa **'+game.label[action]+'**.',
      components:[selector('tx:'+id+':',ref.messageId,action)]};
  }
  const value=action==='input'?i.fields.getTextInputValue('amount').trim():i.values?.[0];
  check((action==='amount' && value==='all') || /^\d{1,16}$/.test(value),'Nhập số xu nguyên dương, không kèm dấu phân cách.');
  return confirmation(s,uid,ref,Date.now(),value,side);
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
  if(!name && i.customId.split(':')[2]==='amount' && i.values?.[0]==='custom') {
    const [,id,,original,side]=i.customId.split(':');
    const input=new TextInputBuilder().setCustomId('amount').setLabel('Số xu nguyên dương').setStyle(TextInputStyle.Short)
      .setMaxLength(16).setRequired(true).setPlaceholder('Ví dụ 1250');
    return i.showModal(new ModalBuilder().setTitle('Nhập số xu').addComponents(row(input))
      .setCustomId(['tx',id,'input',original||i.message.id,side||''].join(':')));
  }
  const refresh=!name && i.customId.includes(':personal:') && i.message?.flags?.has(MessageFlags.Ephemeral);
  if(refresh) await i.deferUpdate();
  else await i.deferReply({flags:MessageFlags.Ephemeral});
  let response;
  try { response=await run(i,name); }
  catch(e) {
    if(!(e instanceof game.GameError)) console.warn('[casino]',e.message);
    response={content:e instanceof game.GameError?e.message:'Không thể xử lý. Vui lòng kiểm tra /coin hoặc /casino.'};
  }
  if(refresh && !response.files) return i.followUp({...response,flags:MessageFlags.Ephemeral});
  return i.editReply({...response,...(refresh?{attachments:[]}:{}),allowedMentions:{parse:[]}});
}
module.exports={handle,walletView,info,confirmation,personal};
