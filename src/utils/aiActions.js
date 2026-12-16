// Chỉ phân tích tin người dùng. Không bao giờ chạy văn bản được mô hình tạo ra.
const {MessageFlags}=require('discord.js');
const {fold}=require('./aiLocal');
const policy=require('./commandPolicy');
const buttons={
  coin:['Ví của tôi','🪙'],diemdanh:['Điểm danh','✅'],quests:['Nhiệm vụ','🎯'],
  rank:['Cấp của tôi','🏅'],leaderboard:['Top cấp độ','🏆'],rich:['Top Coin','🪙'],
  nowplaying:['Phòng nhạc','🎧'],queue:['Hàng chờ','🎶'],play:['Chọn bài','▶️'],
  panel:['Mở bảng lệnh','🧭'],shop:['Cửa hàng','🛒'],taixiu:['Bàn cá nhân','🎲'],
};
const sections={ticket:'Hỗ trợ',moderation:'Quản trị',giveaway:'Giveaway',library:'Thư viện nhạc',utility:'Tiện ích',system:'Hệ thống',fun:'Giải trí'};
for(const [key,label] of Object.entries(sections))buttons[key]=[label,'🧭'];
const commands={rich:'coin'};
const noPings={parse:[],repliedUser:false};
const control=[
  [/^(tam dung|pause)( nhac| bai hat| bai nay)?$/,'pause'],
  [/^(phat tiep|tiep tuc|bat lai nhac|resume)( nhac| bai hat| phat nhac)?$/,'resume'],
  [/^(bo qua( bai| bai nay| bai hat nay)?|qua bai|chuyen bai|bai tiep theo|doi bai|skip)$/,'skip'],
  [/^(quay lai bai truoc|bai truoc|previous)$/,'previous'],
  [/^(tron bai|xao tron (bai|hang cho)|shuffle)$/,'shuffle'],
];
function parse(text) {
  const clean=text.trim().replace(/^(?:raptor)(?:\s+ơi|\s+oi)?[\s,:!]+/i,'').trim();
  const q=fold(clean).replace(/[.!?…]+$/g,'').replace(/ (nhe|nha|di|voi|giup minh|giup toi|cho minh|cho toi)$/,'').trim();
  const section=/^(?:mo |xem |quan ly )?(?:bang )?(?:chuc nang )?(ticket|ho tro|kiem duyet|quan tri|giveaway|thu vien nhac|tien ich|he thong|giai tri)$/.exec(q)?.[1];
  if(section)return ({'ticket':'ticket','ho tro':'ticket','kiem duyet':'moderation','quan tri':'moderation','giveaway':'giveaway','thu vien nhac':'library','tien ich':'utility','he thong':'system','giai tri':'fun'})[section];
  // Không lẫn câu hỏi về ví với yêu cầu nhận thưởng.
  if(/\b(diem danh|diemdanh|check[ -]?in)\b/.test(q)){
    if(/\b(bao lau|may phut|bao nhieu phut|bao nhieu (coin|xu)|duoc may|thuong|moi lan|cach (de )?diem danh|huong dan|hoat dong the nao)\b/.test(q) && !/\b(con lai|so du|con bao nhieu|hom nay toi|hom nay minh)\b/.test(q))return 'checkinInfo';
    return /^(?:hay )?(?:diem danh|diemdanh|check[ -]?in)(?: hom nay)?$/.test(q)?'diemdanh':'coin';
  }
  // “Top 3 cách học” hay “nhiệm vụ của CPU” là câu hỏi, không phải lệnh mở bảng.
  if(/\btop \d+\b/.test(q) && !/\b(coin|xu|xp|level|cap|bxh|giau nhat)\b/.test(q))return null;
  if(/\bnhiem vu cua\b/.test(q) && !/\bnhiem vu cua (minh|toi|to|em)\b/.test(q))return null;
  if(/\b(top|bxh|bang xep hang|dung dau|dan dau|giau nhat|nhieu (coin|xu) nhat)\b/.test(q)){
    if(/\b(coin|xu|giau)\b/.test(q)) return 'rich';
    if(/\b(xp|cap|level)\b/.test(q)) return 'leaderboard';
    return 'top';
  }
  if(/\b(coin|xu(?! ly| phat| huong| so)|so du|vi cua (minh|toi|to)|mo vi|xem vi)\b/.test(q) ||
    /^(?:(?:minh|toi|to|em|anh|tao|tui) )?(?:(?:dang |hien )?(?:con |co |con lai |co tat ca ))?bao nhieu tien(?: roi| trong vi)?$/.test(q))return 'coin';
  if(/\b(nhiem vu|quests?)\b/.test(q))return 'quests';
  if(/^(?:xem |mo )?(?:shop|cua hang)$/.test(q))return 'shop';
  if(/^(?:xem |mo |choi )?(?:ban )?(?:tai xiu|taixiu)$/.test(q))return 'taixiu';
  if(/\b(cap may|level may|cap do cua|level cua|bao nhieu xp|hang may|rank cua)\b|^(?:xem )?(rank|cap do|level)$/.test(q))return 'rank';
  if(/^(?:xem |mo )?(?:hang doi|hang cho|danh sach phat|queue)(?: nhac)?$/.test(q))return 'queue';
  if(/^(?:dang phat bai gi|bai gi dang phat|bai nay (?:la bai gi|ten gi)|dang nghe gi|phong nhac|nowplaying)$/.test(q))return 'nowplaying';
  if(/^(?:(?:ban|raptor) )?(?:co the )?(?:lam duoc gi|biet lam gi|giup gi|dung the nao|tro giup|huong dan|help|panel|mo bang lenh|danh sach lenh)$/.test(q))return 'panel';
  if(/[?\r\n]/.test(clean.replace(/https?:\/\/\S+/g,'')))return null;
  const request=q.replace(/^(?:(?:ban )?(?:hay |lam on |giup minh |giup toi ))/,'');
  for(const [pattern,cmd] of control) if(pattern.test(request))return {cmd};
  const volume=request.match(/^(?:chinh |dat |tang |giam )?(?:am luong|volume) (?:len |xuong |ve |thanh )?(\d{1,5})\s*%?$/);
  if(volume)return {cmd:'volume',volume:Number(volume[1])};
  if(/^(?:mo|bat|phat|cho (?:minh|toi) nghe) (?:nhac|bai|bai hat)$|^play$/.test(request))return 'play';
  if(/^(mo bai (van|nghi luan|ve )|.*\b(?:khong|duoc ko|duoc chu)\s*$)/.test(request))return null;
  const song=clean.match(/^(?:(?:bạn |ban )?(?:hãy |hay |làm ơn |lam on |giúp mình |giup minh |giúp tôi |giup toi ))?(?:(?:mở|mo|bật|bat|phát|phat) (?:nhạc|nhac|bài hát|bai hat|bài|bai)|cho (?:mình|tôi|minh|toi) nghe(?: bài| bai)?|play)\s+(.+)$/iu);
  if(song){
    const query=song[1].replace(/\s+(?:đi|di|nhé|nhe|nha|với|voi|giúp mình|giup minh|giúp tôi|giup toi)[.!]*$/iu,'').trim();
    if(query)return {cmd:'play',query};
  }
  return null;
}

function canUse(st,channelId){
  const c=st?.aiChatCfg;
  return c?.enabled===true && c.actions!==false && (!c.channelId || c.channelId===channelId) &&
    !st.maintenanceGroups?.includes('ai') && !st.disabledCommands?.includes('ai');
}
async function prompt(message,keys,content){
  const ui=require('./helpMenu');
  const items=keys.map(key=>ui.button(message.author.id,'ask:'+key,...buttons[key]));
  await message.reply({content,components:[ui.row(...items)],allowedMentions:noPings});
  return true;
}
async function handle(message,action,st){
  const {client,author,member,guild,channelId}=message;
  const say=async content=>{await message.reply({content,allowedMentions:noPings});return true;};
  if(!canUse(st,channelId))return say('Quản trị viên đang tắt thao tác bằng tin nhắn. Bạn có thể dùng lệnh Discord.');
  if(typeof action==='string'){
    if(action==='top')return prompt(message,['rich','leaderboard'],'Bạn muốn xem bảng xếp hạng nào?');
    if(action==='panel')return prompt(message,['panel','nowplaying','coin','quests'],
      'Thử “Mở nhạc Sơn Tùng đi”, “Tạm dừng nhạc”, “Âm lượng 30%” hoặc “Hôm nay tôi điểm danh chưa?”. Mở bảng lệnh để xem thêm.');
    if(action==='checkinInfo'){
      const {config}=await require('../casino/store').store.read(guild.id);
      if(!canUse(await require('./guildSettings').getGuildSettings(guild.id,{strict:true}),channelId))return false;
      const game=require('../casino/game');
      const amount=n=>game.coins(game.checkInValue(config.base,n),config.currency);
      const rewards=config.checkInMode==='tiered'
        ? 'Trong ngày, 4 lượt đầu nhận '+amount(0)+'/lượt, lượt 5–8 nhận '+amount(4)+'/lượt và từ lượt 9 nhận '+amount(8)+'/lượt. Lượt đầu ngày còn có thể được thưởng chuỗi.'
        : 'Mỗi lần điểm danh bạn nhận **'+amount(0)+'**.';
      return prompt(message,['diemdanh','coin'],rewards+'\nBạn có thể nhận tiếp sau **'+config.checkInMinutes+' phút** kể từ lần nhận trước. Bấm **Điểm danh** để nhận hoặc **Ví của tôi** để xem riêng thời gian còn lại.');
    }
    if(action==='coin')return prompt(message,['coin'],'Bấm **Ví của tôi** để xem số dư, lượt điểm danh hôm nay và thời gian nhận tiếp. Chỉ bạn xem được.');
    if(action==='diemdanh')return prompt(message,['diemdanh'],'Bấm **Điểm danh** để nhận thưởng. Kết quả chỉ hiện cho bạn.');
    if(Object.hasOwn(buttons,action))return prompt(message,[action],'Bấm nút bên dưới để mở trong Discord.');
    return false;
  }
  const {cmd,query,volume}=action;
  if(cmd==='play'){
    if(!client.player)return say('Trình phát nhạc chưa sẵn sàng.');
    return require('../music/board').requestSong(message,query,latest=>canUse(latest,channelId));
  }
  if(!control.some(([,key])=>key===cmd) && cmd!=='volume')return false;
  if(cmd==='volume' && !(Number.isInteger(volume) && volume>=0 && volume<=require('../config').maxVolume))
    return say('Hãy chọn âm lượng từ 0 đến '+require('../config').maxVolume+'%.');
  const reply=async payload=>{
    const content=payload?.content || payload?.embeds?.[0]?.data?.description || 'Hãy kiểm tra lại phòng thoại.';
    return message.reply({content:String(content).slice(0,1800),allowedMentions:noPings});
  };
  const i={guildId:guild.id,guild,channelId,channel:message.channel,user:author,member,client,
    memberPermissions:member?.permissions,commandName:cmd,options:{getInteger:()=>volume},
    reply,editReply:reply,deferReply:async()=>{}};
  if(!await policy.allowed(i,client,cmd))return true;
  const run=()=>client.commands.get(cmd).execute(i,client);
  if(client.player?.context?.provide)await client.player.context.provide({guild},run);
  else await run();
  return true;
}

// Tin nhắn thường không thể trả phản hồi ẩn. Nút chỉ mở được bởi chính người đã hỏi.
async function open(i,client,key){
  const flags=MessageFlags.Ephemeral;
  const deny=content=>i.reply({flags,content});
  if(!Object.hasOwn(buttons,key) || !canUse(await policy.readPolicy(i.guildId),i.channelId))
    return deny('Thao tác này không còn khả dụng.');
  const section=Object.hasOwn(sections,key);
  const name=(section || key==='panel')?'help':commands[key] || key;
  if(!await policy.allowed(i,client,name))return;
  const panel=require('./panelActions');
  if(key==='rich'){
    await i.deferReply({flags});
    const top=await require('./currency').getTopCoins(i.guildId,10);
    const lines=top.map(entry=>entry.rank+'. <@'+entry.userId+'>');
    return i.editReply({content:lines.length?'**Top Coin**\n'+lines.join('\n'):'Chưa có ai trong bảng xếp hạng.',allowedMentions:noPings});
  }
  if(key==='play')return panel.handle(i,client,'rp:'+i.user.id+':do:play');
  if(section || key==='panel')return require('./helpMenu').open(i,client,section?key:'home');
  return panel.run(i,client,name,key==='leaderboard'?'show':key==='shop'?'list':null);
}
module.exports={parse,handle,open,canUse};
