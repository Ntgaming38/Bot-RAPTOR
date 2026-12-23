const { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require('discord.js');
const config=require('../config');
const game=require('./game');
const art=require('./art');
function row(...buttons) { return new ActionRowBuilder().addComponents(...buttons); }
function button(id,label,style=2) { return new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style); }
function transferButton(currency = game.DEFAULT_CURRENCY) { return button('pay:open','Chuyển ' + currency,ButtonStyle.Primary); }
function dailyButton() { return button('coin:daily','Điểm Danh',ButtonStyle.Success); }
function selector(prefix,ref='',side='',currency=game.DEFAULT_CURRENCY) {
  const options=game.amounts.map(a=>({label:game.coins(a,currency),value:String(a)}));
  options.push({label:'Nhập số '+currency,value:'custom'},{label:'Tất tay',value:'all',description:'Dùng toàn bộ số dư sau khi xác nhận'});
  const suffix=ref?':'+ref+':'+side:'';
  return row(new StringSelectMenuBuilder().setCustomId(prefix+'amount'+suffix).setPlaceholder('Chọn số '+currency+' hoặc Tất tay').addOptions(options));
}
// Liên kết dùng chung chỉ chứa ID server. Người chơi đăng nhập bằng Discord.
function tableLink(gid,cfg=config,table='taixiu') {
  if(!['taixiu','lieng'].includes(table)) return null;
  if(!cfg.keepAlive || !cfg.clientId || !cfg.clientSecret || !/^\d{1,20}$/.test(gid)) return null;
  try {
    const u=new URL(cfg.dashboardUrl);
    if(u.protocol!=='https:' || u.username || u.password || u.search || u.hash ||
        !['/','/dashboard','/dashboard/'].includes(u.pathname)) return null;
    const href=u.origin+'/'+table+'/'+gid;
    if(href.length>512) return null;
    return new ButtonBuilder().setLabel('Mở bàn lớn').setStyle(5).setURL(href);
  } catch { return null; }
}
function secondsLeft(r,now) {
  return Number.isFinite(r.endAt)?Math.max(0,Math.ceil((r.endAt-now)/1000)):0;
}
function status(s,now) {
  const r=s.round;
  const currency=s.config?.currency || game.DEFAULT_CURRENCY;
  if(r.phase==='result') {
    const total=r.dice.reduce((a,b)=>a+b,0);
    return r.dice.join(' + ')+' = '+total+' · '+(r.result==='draw'?'Bộ ba, hoàn '+currency:game.label[r.result]+' thắng')+
      (r.nextAt?'\nPhiên tiếp theo <t:'+Math.ceil(r.nextAt/1000)+':R>':'');
  }
  if(r.phase==='rolling') {
    const locked='Đã khóa lựa chọn · Đang lắc xúc xắc…';
    if(!Number.isSafeInteger(r.revealAt) || r.revealAt<=0) return locked;
    return locked+'\n🎲 Mở bát <t:'+Math.ceil(r.revealAt/1000)+':R>';
  }
  if(r.phase==='open') {
    const left=secondsLeft(r,now);
    if(!left) return '🔒 0 giây · Đã khóa lựa chọn';
    return '⏱️ Còn '+left+' giây';
  }
  return 'Đang mở phiên…';
}

// Dùng chữ Discord cho thông tin chính, kể cả khi thành viên ẩn ảnh.
function summary(s,now,large=false) {
  const r=s.round, totals=game.tally(r), currency=s.config?.currency || game.DEFAULT_CURRENCY;
  const lines=['# 🎲 Tài Xỉu · Phiên #'+r.id, '## '+status(s,now)];
  for(const side of ['tai','xiu']) {
    const {count,total}=totals[side];
    const title=game.label[side]+' · '+game.coins(total,currency);
    lines.push(large?'# '+title+'\n## '+count+' người':'**'+title+'** · '+count+' người');
  }
  if(large) {
    const history=s.history.slice(0,10).reverse().map(h=>game.label[h.result]);
    lines.push('## Lịch sử từ cũ đến mới', '## '+(history.join(' → ')||'Chưa có kết quả'));
  }
  return lines.join('\n');
}
async function display(s,now,balance,large=false) {
  // Xóa embed từ bảng 1.0.26 khi sửa tin cũ. Gửi tệp ảnh ngang trực tiếp.
  const body={content:summary(s,now,large),allowedMentions:{parse:[]},embeds:[],files:[],components:[]};
  if(!large) {
    // Không đính kèm mô tả ảnh. Trạng thái và tổng Coin đã có trong nội dung tin.
    body.files.push({attachment:await art.render(s,now,balance),
      name:s.round.phase==='rolling'?'rolling.gif':s.round.phase==='open'?'raptor.gif':'raptor.webp'});
  }
  return body;
}
function caption(s,now) {
  const text=summary(s,now);
  if(s.round.phase!=='open'||now>=s.round.endAt) return text;
  return text+
    '\nChọn cửa hoặc số '+(s.config?.currency || game.DEFAULT_CURRENCY)+', rồi xác nhận trong cửa sổ bật lên.';
}
async function payload(s,now=Date.now(),gid) {
  const r=s.round, prefix='tx:'+r.id+':';
  const body=await display(s,now);
  const actions=[];
  body.content=caption(s,now);
  if(r.phase==='open' && now<r.endAt) {
    body.components.push(selector(prefix,'','',s.config?.currency || game.DEFAULT_CURRENCY));
    actions.push(button(prefix+'tai','Tài',3),button(prefix+'xiu','Xỉu',4));
  }
  const link=tableLink(gid);
  body.components.push(row(...actions,button(prefix+'personal','Ví của tôi'),button(prefix+'history','Lịch sử'),transferButton(s.config?.currency)),
    row(...[link,dailyButton(),button(prefix+'stats','Thống kê'),button(prefix+'rank','Top'),button(prefix+'rules','Luật')].filter(Boolean)));
  return body;
}
function url(gid,r) { return 'https://discord.com/channels/'+gid+'/'+r.channelId+'/'+r.messageId; }

module.exports={payload,caption,display,summary,secondsLeft,tableLink,button,dailyButton,transferButton,row,url,selector};
