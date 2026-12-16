// Lịch sử chỉ đọc các phiên đã trả Coin. Không dùng vị trí của phiên làm mã nút.
const game=require('./game');
const results=require('./results');
const {row,button}=require('./board');
const {StringSelectMenuBuilder}=require('discord.js');

const pageSize=10;
const colors={tai:0x50eaff,xiu:0xff50cc,draw:0xffda68};
const outcome=(h,label)=>h.result==='draw'?'Bộ ba · Hoàn '+label:game.label[h.result]+' thắng';
const score=h=>h.dice?.length===3?h.dice.join(' + ')+' = '+h.dice.reduce((a,b)=>a+b,0)+' điểm':'Chưa lưu điểm';

function view(s,uid,target='latest') {
  const {history,round}=s;
  const currency=s.config?.currency || game.DEFAULT_CURRENCY;
  const prefix='tx:'+round.id+':history:'+round.messageId+':';
  const latest=button(prefix+'latest','Mới nhất',1);
  const index=target==='latest'?0:history.findIndex(h=>String(h.id)===target);
  const h=history[index];
  if(!h) return {
    content:history.length?'Phiên này không còn trong lịch sử. Bấm Mới nhất để xem các phiên còn lưu.':
      'Chưa có phiên nào kết thúc. Bấm Mới nhất sau khi mở bát.',
    embeds:[],components:[row(latest)],
  };

  const lines=['**'+score(h)+'**'];
  if(h.settledAt) {
    const at=Math.floor(h.settledAt/1000);
    lines.push('Mở bát <t:'+at+':T> · <t:'+at+':d>');
  }
  const fields=[];
  if(h.totals) {
    for(const side of ['tai','xiu']) {
      const {count,total}=h.totals[side];
      fields.push({name:game.label[side],value:count+' người · '+game.coins(total,currency),inline:true});
    }
  } else lines.push('Phiên cũ chưa lưu tổng '+currency+' và số người.');
  const mine=s.users[uid]?.recent?.find(b=>b.id===h.id);
  if(mine) {
    const details=['Đặt '+game.label[mine.side]+' · '+game.coins(mine.amount,currency),results.detail(mine,currency)];
    if(mine.balanceAfter!=null) details.push('Số dư sau phiên **'+game.coins(mine.balanceAfter,currency)+'**');
    fields.push({name:'Bạn · '+results.title(mine,currency),value:details.join('\n')});
  } else fields.push({name:'Lượt của bạn',value:h.totals?'Bạn không tham gia phiên này.':'Không có dữ liệu cá nhân cho phiên cũ này.'});

  const start=Math.floor(index/pageSize)*pageSize;
  const page=history.slice(start,start+pageSize);
  const select=new StringSelectMenuBuilder().setCustomId(prefix+'pick').setPlaceholder('Chọn phiên để xem')
    .addOptions(page.map(entry=>({
      label:'Phiên #'+entry.id+' · '+outcome(entry,currency),description:score(entry),value:String(entry.id),default:entry.id===h.id,
    })));
  const older=history[start+pageSize],newer=history[start-pageSize];
  return {
    content:'',
    embeds:[{title:'🎲 Phiên #'+h.id+' · '+outcome(h,currency),color:colors[h.result],description:lines.join('\n'),fields,
      footer:{text:'Lịch sử · '+history.length+' phiên · Trang '+(start/pageSize+1)+'/'+Math.ceil(history.length/pageSize)}}],
    components:[row(select),row(
      button(prefix+(older?.id??'older'),'‹ Trang cũ hơn').setDisabled(!older),
      button(prefix+(newer?.id??'newer'),'Trang mới hơn ›').setDisabled(!newer),latest)],
  };
}
module.exports={view};
