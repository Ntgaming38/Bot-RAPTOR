const { randomInt } = require('node:crypto');
const { PermissionFlagsBits, MessageFlags } = require('discord.js');
const { check, periods, wallet, coins, GameError, DEFAULT_CURRENCY } = require('./game');

// Ngân sách chung cho tất cả quản trị viên, tính cả giải đã hẹn.
// Không giới hạn số Coin tặng mỗi người — chỉ giới hạn tổng ngân sách
// server mỗi ngày (10.000) để tránh phát quá tay.
const dailyBudget = 10000;
function budget(s,day) {
  return s.budget?.day === day ? s.budget : { day, spent:0, transactions:[] };
}
function reserve(s,tx,now) {
  check(s.config.enabled, 'Tài Xỉu đang tắt.');
  const currency = s.config?.currency || DEFAULT_CURRENCY;
  check(Number.isInteger(tx.amount) && tx.amount >= 1, 'Mỗi phần quà ít nhất 1 ' + currency + '.');
  const b = budget(s,periods(now).day);
  check(!b.transactions.some(t=>t.id===tx.id), 'Quà này đã được xử lý.');
  const total = tx.amount * tx.count;
  check(total + b.spent <= dailyBudget, 'Ngân sách server hôm nay còn '+coins(dailyBudget-b.spent,currency)+'.');
  b.spent += total;
  b.transactions.push({ ...tx, at:now });
  s.budget = b;
}
function grant(s,{id,host,recipient,amount,reason},now) {
  const currency = s.config?.currency || DEFAULT_CURRENCY;
  check(host !== recipient,'Không thể tự tặng '+currency+'.');
  reserve(s,{id,host,recipient,amount,count:1,reason},now);
  const u = wallet(s,recipient,s.budget.day);
  u.balance += amount;
  u.gift = { host, amount, reason };
}
function create(s,{id,channelId,host,count,amount,endsAt},now) {
  const currency = s.config?.currency || DEFAULT_CURRENCY;
  check(Number.isInteger(count) && count>=1 && count<=20 && endsAt>now, 'Kiểm tra thời lượng và số giải.');
  const draws = s.draws ??= [];
  check(draws.filter(d=>!d.winners).length<5,'Server đang có 5 giveaway '+currency+'. Hãy chờ một giveaway kết thúc.');
  reserve(s,{id,host,amount,count},now);
  draws.push({id,channelId,host,count,amount,endsAt,entries:[],day:s.budget.day});
}
function find(s,id) {
  return s.draws?.find(d=>d.id===id);
}
function join(s,id,channelId,uid,now) {
  const d=find(s,id);
  check(d && d.channelId===channelId && !d.winners && now<d.endsAt,'Giveaway này đã đóng.');
  check(uid!==d.host,'Người tổ chức không tham gia nhận giải.');
  check(!d.entries.includes(uid),'Bạn đã tham gia rồi.');
  d.entries.push(uid);
}
// Một lần ghi cho cả danh sách thắng và tất cả số dư, kể cả khi khởi động lại.
function finish(s,id,now,pick=randomInt) {
  const d=find(s,id);
  check(d && !d.winners,'Giveaway này đã trả thưởng.');
  const pool=[...new Set(d.entries)], day=periods(now).day;
  d.winners=[];
  while(pool.length && d.winners.length<d.count) {
    const uid=pool.splice(pick(pool.length),1)[0];
    const u=wallet(s,uid,day);
    u.balance+=d.amount;
    u.gift={host:d.host,amount:d.amount,reason:'Trúng giveaway'};
    d.winners.push(uid);
  }
  if(s.budget?.day===d.day) s.budget.spent-=(d.count-d.winners.length)*d.amount;
  d.participants=d.entries.length;
  delete d.entries;
  d.pending=true;
  s.draws=s.draws.filter(x=>!x.winners || x.pending || x===d);
}
function payload(d, currency = DEFAULT_CURRENCY) {
  const done=!!d.winners;
  const desc=done
    ? (d.winners.length?'🏆 Đã cộng '+currency+' cho '+d.winners.map(u=>'<@'+u+'>').join(', '):'Không có người tham gia.')+'\n'+d.participants+' người tham gia'
    : 'Bấm **Tham gia** miễn phí trước <t:'+Math.floor(d.endsAt/1000)+':R>.\nBot rút ngẫu nhiên và tự cộng vào ví /coin.';
  return { allowedMentions:{parse:[]}, embeds:[{color:0xb05cff,title:done?'🎉 Kết quả giveaway '+currency:'🎁 Giveaway '+currency+' • RAPTOR',
    description:'**'+d.count+' giải × '+coins(d.amount,currency)+'**\n'+desc,footer:{text:currency+' ảo trong server • Không quy đổi'}}],
    components:done?[]:[{type:1,components:[{type:2,style:1,custom_id:'coin:join',label:'🎉 Tham gia'}]}] };
}
function admin(i) {
  check(i.guildId && i.memberPermissions?.has(PermissionFlagsBits.Administrator),
    'Cần quyền Quản trị viên trên server này để phát Coin.');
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
module.exports={dailyBudget,budget,grant,create,find,join,finish,payload,admin,asAdmin};
