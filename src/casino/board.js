const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, StringSelectMenuBuilder } = require('discord.js');
const path=require('node:path');
const game=require('./game');
const art=require('./art');
const gif=path.join(art.dir,'rolling.gif');
function row(...buttons) { return new ActionRowBuilder().addComponents(...buttons); }
function button(id,label,style=2) { return new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style); }
function selector(prefix,ref='',side='') {
  const options=game.amounts.map(a=>({label:game.coins(a),value:String(a)}));
  options.push({label:'Nhập số xu',value:'custom'},{label:'Tất tay',value:'all',description:'Dùng toàn bộ số dư sau khi xác nhận'});
  const suffix=ref?':'+ref+':'+side:'';
  return row(new StringSelectMenuBuilder().setCustomId(prefix+'amount'+suffix).setPlaceholder('🪙 Chọn số xu hoặc Tất tay').addOptions(options));
}
async function payload(s,now=Date.now(),balance) {
  const r=s.round, prefix='tx:'+r.id+':', components=[];
  const rolling=r.phase==='rolling', done=r.phase==='result';
  const name=rolling?'rolling.gif':'raptor.webp';
  let content='Chọn số xu rồi xác nhận **Tài** hoặc **Xỉu** trong tin riêng.';
  const buttons=[];
  if (done) {
    content='🎲 **'+r.dice.join(' + ')+' = '+r.dice.reduce((a,b)=>a+b,0)+'**  •  '+
      (r.result==='draw'?'Bộ ba, đã hoàn xu.':game.label[r.result]+' thắng. Vào **Ví của tôi** để xem kết quả của bạn.');
    buttons.push(button(prefix+'next','Phiên mới',3));
  } else if (rolling) content='🔒 Đã khóa lựa chọn · Đang lắc xúc xắc…';
  else {
    if(r.phase==='open') content='⏱️ Khóa lựa chọn <t:'+Math.ceil(r.endAt/1000)+':R> · Mỗi người chọn một lần.';
    components.push(selector(prefix));
    buttons.push(button(prefix+'tai','Tài',1),button(prefix+'xiu','Xỉu',4));
  }
  components.push(row(...buttons,button(prefix+'personal','Ví của tôi'),button(prefix+'rank','Top'),button(prefix+'rules','Luật')));
  return { content,allowedMentions:{parse:[]},components,
    embeds:[new EmbedBuilder().setColor(0xaf63fc).setImage('attachment://'+name)],
    files:[{attachment:rolling?gif:await art.render(s,now,balance),name}] };
}
function url(gid,r) { return 'https://discord.com/channels/'+gid+'/'+r.channelId+'/'+r.messageId; }

module.exports={payload,button,row,url,gif,selector};
