const { randomInt } = require('node:crypto');
const { PermissionFlagsBits, MessageFlags } = require('discord.js');
const { check, periods, wallet, coins, GameError, DEFAULT_CURRENCY, startingBalance } = require('./game');

// Đọc cả biên nhận của bản cũ để không cộng lại quà đã phát hôm nay.
function transactions(s,day) {
  const log=s.prizeLog ?? s.budget;
  return log?.day===day ? log.transactions : [];
}
function record(s,tx,now) {
  check(s.config.enabled, 'Tài Xỉu đang tắt.');
  const currency = s.config?.currency || DEFAULT_CURRENCY;
  check(Number.isSafeInteger(tx.amount) && tx.amount>0, 'Nhập số '+currency+' nguyên dương trong phạm vi lưu trữ.');
  const day=periods(now).day, previous=transactions(s,day);
  check(!previous.some(t=>t.id===tx.id), 'Quà này đã được xử lý.');
  s.prizeLog={day,transactions:[...previous,{...tx,at:now}]};
  delete s.budget;
}
// Chừa đủ độ chính xác cho cả tiền cược và phần lãi nếu người nhận đang chơi.
function canReceive(s,uid,amount) {
  const balance=s.users[uid]?.balance ?? startingBalance;
  const pending=s.round?.phase==='result' ? 0 : (s.round?.bets?.[uid]?.amount ?? 0);
  return Number.isSafeInteger(balance+amount+2*pending);
}
function grant(s,{id,host,recipient,amount,reason},now) {
  check(/^\d{1,20}$/.test(recipient),'Tài khoản không hợp lệ.');
  check(canReceive(s,recipient,amount),'Số dư sau khi tặng vượt độ chính xác lưu trữ.');
  record(s,{id,host,recipient,amount,count:1,reason},now);
  const u=wallet(s,recipient,s.prizeLog.day);
  u.balance+=amount;
  u.gift={host,amount,reason};
}
function create(s,{id,channelId,host,count,amount,endsAt},now) {
  const currency = s.config?.currency || DEFAULT_CURRENCY;
  check(Number.isInteger(count) && count>=1 && count<=20 && endsAt>now, 'Kiểm tra thời lượng và số giải.');
  const draws = s.draws ??= [];
  check(draws.filter(d=>!d.winners).length<5,'Server đang có 5 giveaway '+currency+'. Hãy chờ một giveaway kết thúc.');
  record(s,{id,host,amount,count},now);
  draws.push({id,channelId,host,count,amount,endsAt,entries:[],day:s.prizeLog.day});
}
function find(s,id) {
  return s.draws?.find(d=>d.id===id);
}
function join(s,id,channelId,uid,now) {
  const d=find(s,id);
  check(d && d.channelId===channelId && !d.winners && now<d.endsAt,'Giveaway này đã đóng.');
  check(uid!==d.host,'Người tổ chức không tham gia nhận giải.');
  check(!d.entries.includes(uid),'Bạn đã tham gia rồi.');
  check(canReceive(s,uid,d.amount),'Số dư sau khi nhận giải vượt độ chính xác lưu trữ.');
  d.entries.push(uid);
}
// Một lần ghi cho cả danh sách thắng và tất cả số dư, kể cả khi khởi động lại.
function finish(s,id,now,pick=randomInt) {
  const d=find(s,id);
  check(d && !d.winners,'Giveaway này đã trả thưởng.');
  const entries=[...new Set(d.entries)], day=periods(now).day;
  // Số dư có thể thay đổi sau khi tham gia. Không để một ví đầy làm kẹt các giải còn lại.
  const pool=entries.filter(uid=>canReceive(s,uid,d.amount));
  d.skipped=entries.length-pool.length;
  d.winners=[];
  while(pool.length && d.winners.length<d.count) {
    const uid=pool.splice(pick(pool.length),1)[0];
    const u=wallet(s,uid,day);
    u.balance+=d.amount;
    u.gift={host:d.host,amount:d.amount,reason:'Trúng giveaway'};
    d.winners.push(uid);
  }
  d.participants=d.entries.length;
  delete d.entries;
  d.pending=true;
  s.draws=s.draws.filter(x=>!x.winners || x.pending || x===d);
}
function payload(d, currency = DEFAULT_CURRENCY) {
  const done=!!d.winners;
  const desc=done
    ? (d.winners.length?'🏆 Đã cộng '+currency+' cho '+d.winners.map(u=>'<@'+u+'>').join(', '):d.skipped?'Không có ví đủ điều kiện nhận giải.':'Không có người tham gia.')+'\n'+d.participants+' người tham gia'+
      (d.skipped?' · '+d.skipped+' ví vượt độ chính xác lưu trữ.':'')
    : 'Bấm **Tham gia** miễn phí trước <t:'+Math.floor(d.endsAt/1000)+':R>.\nBot rút ngẫu nhiên và tự cộng vào ví /coin.';
  return { allowedMentions:{parse:[]}, embeds:[{color:0xb05cff,title:done?'🎉 Kết quả giveaway '+currency:'🎁 Giveaway '+currency+' • RAPTOR',
    description:'**'+d.count+' giải × '+coins(d.amount,currency)+'**\n'+desc,footer:{text:currency+' ảo trong server • Không quy đổi'}}],
    components:done?[]:[{type:1,components:[{type:2,style:1,custom_id:'coin:join',label:'🎉 Tham gia'}]}] };
}
// Kiểm tra quyền trong đúng server. Quyền quản lý, thứ tự role và quyền chủ bot không cấp quyền phát Coin.
function canGrant(guild,uid,permissions) {
  return Boolean(guild?.id && uid && (guild.ownerId===uid || permissions?.has(PermissionFlagsBits.Administrator)));
}
function admin(i) {
  check(i.guildId && i.guildId===i.guild?.id && canGrant(i.guild,i.user?.id,i.memberPermissions),
    'Chỉ chủ server hoặc người có quyền Quản trị viên (Administrator) được phát Coin.');
}
async function asAdmin(i,action) {
  await i.deferReply({flags:MessageFlags.Ephemeral});
  try {
    admin(i);
    const result=await action();
    await i.editReply({content:result,allowedMentions:{parse:[]}});
  } catch(e) {
    if(!(e instanceof GameError)) console.warn('[coin admin]',e.message);
    await i.editReply(e instanceof GameError?e.message:'Gặp lỗi khi xử lý. Kiểm tra ví và nhật ký trước khi thử lại.');
  }
}
module.exports={transactions,grant,create,find,join,finish,payload,canGrant,admin,asAdmin};
