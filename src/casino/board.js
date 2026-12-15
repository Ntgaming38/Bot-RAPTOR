const { ActionRowBuilder, ButtonBuilder, StringSelectMenuBuilder } = require('discord.js');
const config=require('../config');
const game=require('./game');
const art=require('./art');
function row(...buttons) { return new ActionRowBuilder().addComponents(...buttons); }
function button(id,label,style=2) { return new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style); }
function selector(prefix,ref='',side='') {
  const options=game.amounts.map(a=>({label:game.coins(a),value:String(a)}));
  options.push({label:'Nhập số xu',value:'custom'},{label:'Tất tay',value:'all',description:'Dùng toàn bộ số dư sau khi xác nhận'});
  const suffix=ref?':'+ref+':'+side:'';
  return row(new StringSelectMenuBuilder().setCustomId(prefix+'amount'+suffix).setPlaceholder('Chọn số xu hoặc Tất tay').addOptions(options));
}
// Liên kết dùng chung chỉ chứa ID server. Người chơi đăng nhập bằng Discord.
function tableLink(gid,cfg=config) {
  if(!cfg.keepAlive || !cfg.clientId || !cfg.clientSecret || !/^\d{1,20}$/.test(gid)) return null;
  try {
    const u=new URL(cfg.dashboardUrl);
    if(u.protocol!=='https:' || u.username || u.password || u.search || u.hash ||
        !['/','/dashboard','/dashboard/'].includes(u.pathname)) return null;
    const href=u.origin+'/taixiu/'+gid;
    if(href.length>512) return null;
    return new ButtonBuilder().setLabel('Mở bàn lớn').setStyle(5).setURL(href);
  } catch { return null; }
}
function secondsLeft(r,now) { return Math.max(0,Math.ceil((r.endAt-now)/1000)); }
function status(s,now,live) {
  const r=s.round;
  if(r.phase==='result') {
    const total=r.dice.reduce((a,b)=>a+b,0);
    return r.dice.join(' + ')+' = '+total+' · '+(r.result==='draw'?'Bộ ba, hoàn xu':game.label[r.result]+' thắng')+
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
    if(live) return (left<=5?'🔴':'⏱️')+' Còn '+left+' giây';
    // Ví và Chữ lớn là tin riêng được cập nhật khi bấm Làm mới.
    return 'Khi cập nhật còn '+left+' giây · Khóa lúc <t:'+Math.ceil(r.endAt/1000)+':T>';
  }
  return 'Đang mở phiên…';
}

// Dùng chữ Discord cho thông tin chính, kể cả khi thành viên ẩn ảnh.
function summary(s,now,large=false,live=false) {
  const r=s.round, totals=game.tally(r);
  const lines=['# 🎲 Tài Xỉu · Phiên #'+r.id, (live || large || r.phase==='result' || r.phase==='open'?'## ':'### ')+status(s,now,live)];
  for(const side of ['tai','xiu']) {
    const {count,total}=totals[side];
    const title=game.label[side]+' · '+game.coins(total);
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
    const rolling=s.round.phase==='rolling';
    const history=s.history.slice(0,10).reverse().map(h=>game.label[h.result]).join(', ');
    const alt=s.round.phase==='open' && now<s.round.endAt?'Đang nhận lựa chọn':
      status(s,now).replace(/<t:\d+:R>/,'sắp tới');
    body.files.push({attachment:await art.render(s,now,balance),
      name:rolling?'rolling.gif':s.round.phase==='open'?'raptor.gif':'raptor.webp',
      description:'Tài Xỉu · Phiên #'+s.round.id+(rolling||s.round.phase==='open'?' · Bát úp trên đĩa đang lắc':'')+' · '+alt+
        (history?'. Từ cũ đến mới · '+history:'')});
  }
  return body;
}
function caption(s,now) {
  const text=summary(s,now,false,true);
  if(s.round.phase!=='open'||now>=s.round.endAt) return text;
  return text+
    '\nChọn cửa hoặc số xu, rồi xác nhận trong cửa sổ bật lên.';
}
async function payload(s,now=Date.now(),gid) {
  const r=s.round, prefix='tx:'+r.id+':';
  const body=await display(s,now);
  const actions=[];
  body.content=caption(s,now);
  if(r.phase==='open' && now<r.endAt) {
    body.components.push(selector(prefix));
    actions.push(button(prefix+'tai','Tài',1),button(prefix+'xiu','Xỉu',4));
  }
  const link=tableLink(gid);
  body.components.push(row(...actions,button(prefix+'personal','Ví của tôi'),button(prefix+'history','Lịch sử')),
    row(...[link,button(prefix+'large','Chữ lớn'),button(prefix+'stats','Thống kê'),button(prefix+'rank','Top'),button(prefix+'rules','Luật')].filter(Boolean)));
  return body;
}
function url(gid,r) { return 'https://discord.com/channels/'+gid+'/'+r.channelId+'/'+r.messageId; }

module.exports={payload,caption,secondsLeft,display,tableLink,button,row,url,selector};
