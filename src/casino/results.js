const { MessageFlags } = require('discord.js');
const { coins, label, outcome } = require('./game');

// Số dư sau phiên có thể khác số dư hiện tại nếu người chơi đã điểm danh hoặc đặt tiếp.
function latest(user) { return user.recent?.[0] || user.last; }
function title(h) {
  if(h.net>0) return 'Trúng +'+coins(h.net);
  if(h.net<0) return 'Trượt '+coins(h.net);
  return h.amount ? 'Hoàn '+coins(h.amount) : 'Hoàn xu';
}
function detail(h) {
  if(h.net>0) return 'Nhận '+coins(h.amount+h.net)+' gồm '+coins(h.amount)+' tiền gốc';
  if(h.net<0) return 'Đã trừ khi đặt cược, không trừ thêm';
  return 'Bộ ba · Lãi/lỗ 0 xu';
}
function summary(h) {
  return '#'+h.id+' · '+title(h)+(h.balanceAfter!=null?' · Số dư sau phiên '+coins(h.balanceAfter):'');
}
function message(h) {
  const icon=h.net>0?'🟢':h.net<0?'🔴':'🟡';
  const sum=h.dice.reduce((a,b)=>a+b,0);
  return [
    icon+' **'+title(h)+'** · Phiên #'+h.id,
    'Bạn đặt '+label[h.side]+' '+coins(h.amount)+' · 🎲 '+h.dice.join(' + ')+' = '+sum+' ('+label[outcome(h.dice)]+')',
    detail(h),
    '🪙 **Số dư sau phiên · '+coins(h.balanceAfter)+'**',
  ].join('\n');
}
async function send(i,h) {
  const reply=await i.followUp({content:message(h),flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}});
  // Chỉ dọn tin kết quả. Không dùng deleteReply vì modal xuất phát từ bảng chung.
  if(reply?.id && reply.id!==i.message?.id && i.webhook?.deleteMessage) {
    const {webhook}=i;
    setTimeout(()=>webhook.deleteMessage(reply.id).catch(()=>{}),30_000).unref();
  }
}
async function notify(client,uid,r,h,interaction) {
  // Trên Discord, ưu tiên phản hồi riêng của đúng lần đặt. Trên web, sau khi
  // bot khởi động lại hoặc nếu phản hồi hết hạn, chỉ nhắn riêng cho chủ ví.
  if(interaction) {
    try { await send(interaction,h);return; }
    catch { /* Discord có thể đã hủy phản hồi riêng. */ }
  }
  if(!client?.users?.send) throw new Error('Không gửi được tin riêng.');
  await client.users.send(uid,{
    content:'🎲 **Tài Xỉu** · <#'+r.channelId+'>\n'+message(h),allowedMentions:{parse:[]},
  });
}
function createNotices() {
  // Không lưu interaction/token vào Mongo hoặc JSON. Đổi vị trí bảng không đổi ID phiên.
  const waiting=new Map();
  function watch(i,roundId) {
    const key=i.guildId+':'+roundId+':'+i.user.id;
    if(waiting.has(key)) return;
    const timer=setTimeout(()=>waiting.delete(key),180_000).unref();
    waiting.set(key,{i,timer});
  }
  function deliver(gid,s,client) {
    const r=s.round;
    if(r?.phase!=='result') return;
    for(const uid of Object.keys(r.bets)) {
      const key=gid+':'+r.id+':'+uid;
      const pending=waiting.get(key);
      if(!pending && !client?.users?.send) continue;
      waiting.delete(key);
      clearTimeout(pending?.timer);
      const h=s.users[uid]?.recent?.[0];
      if(h?.id!==r.id) continue;
      // Gửi sau khi đã ghi ví, không chặn chuyển phiên hay trả lại xu nếu Discord lỗi.
      notify(client,uid,r,h,pending?.i).catch(()=>console.warn('[casino] Không gửi được kết quả riêng, vẫn có thể xem trong Ví của tôi.'));
    }
  }
  return {watch,deliver};
}
module.exports={latest,title,detail,summary,createNotices};
