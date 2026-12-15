const { createCanvas, GlobalFonts, loadImage } = require('@napi-rs/canvas');
const path = require('node:path');
const { label, tally, coins } = require('./game');
const dir = path.join(__dirname, '../../assets/casino');
let background;
const cyan = '#50eaff', pink = '#ff50cc', gold = '#ffda68';
const pips = [[],[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]];
function fontSetup() {
  for (const font of ['InterBold','Barlow']) GlobalFonts.registerFromPath(path.join(dir,'../music',font+'.ttf'),'TX'+font);
}
function text(c, str, x, y, size, color = 'white', align = 'center', title = false, width = 850) {
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.font = (title?'italic ':'')+'bold '+size+'px TX'+(title?'Barlow':'InterBold');
  c.fillText(str,x,y,width);
}
function box(c,x,y,w,h,r,fill,line) {
  c.beginPath();
  c.roundRect(x,y,w,h,r);
  c.fillStyle=fill;
  c.fill();
  if (line) { c.lineWidth=3; c.strokeStyle=line; c.stroke(); }
}
function face(c,n,edge,color) {
  const g=c.createLinearGradient(-edge/2,-edge/2,edge/2,edge/2);
  g.addColorStop(0,'#6636bf');g.addColorStop(.5,'#160837');g.addColorStop(1,'#9b2dad');
  box(c,-edge/2,-edge/2,edge,edge,edge*.16,g,color);
  c.fillStyle='#fffbff';
  for(const i of pips[n]) {
    c.beginPath();
    c.arc((i%3-1)*edge*.28,(Math.floor(i/3)-1)*edge*.28,edge*.085,0,Math.PI*2);
    c.fill();
  }
}
// Giữ chữ quan trọng đủ lớn khi Discord thu cả bảng về chiều ngang của kênh.
const W=1200, H=600;
function backdrop(c,art) {
  c.fillStyle='#100a20'; c.fillRect(0,0,W,H);
  c.drawImage(art,0,150,884,378,0,0,W,502);
  c.fillStyle='#0a061bbd';c.fillRect(0,0,W,502);
  // Chỉ dùng phần tiêu đề và xúc xắc, loại bỏ số phiên nằm sẵn trên nền.
  c.drawImage(art,0,56,884,472,202,17,796,425);
  const vignette=c.createLinearGradient(0,0,W,0);
  for(const [stop,color] of [[0,'#003861a8'],[.26,'#0d0b28ed'],[.37,'#12092800'],[.63,'#12092800'],[.74,'#1d0825ed'],[1,'#640848a8']])
    vignette.addColorStop(stop,color);
  c.fillStyle=vignette;c.fillRect(0,0,W,500);
  const shade=c.createLinearGradient(0,275,0,449);
  shade.addColorStop(0,'#0e0a2100');shade.addColorStop(.62,'#0e0a21ef');shade.addColorStop(1,'#0e0a21');
  c.fillStyle=shade;c.fillRect(0,275,W,225);
}
function sideCard(c,side,t,won) {
  const tai=side==='tai', x=tai?24:824, center=x+176;
  const color=won?gold:tai?cyan:pink;
  const panel=c.createLinearGradient(x,34,x,451);
  panel.addColorStop(0,tai?'#083a58ee':'#600e50ee');
  panel.addColorStop(.64,tai?'#08152dfc':'#240d27fc');
  panel.addColorStop(1,'#0f0c23fa');
  c.save();c.shadowColor=color;c.shadowBlur=20;
  box(c,x,29,352,422,34,panel,color);c.restore();
  text(c,label[side].toUpperCase(),center,115,116,color,'center',true);
  box(c,center-125,187,250,3,1,tai?'#4edfff66':'#ff6cd666');
  // Ghi nguyên số trong tin Discord. Tách đơn vị khi số dài để tránh ép chữ.
  const amount=t.total.toLocaleString('vi-VN');
  text(c,amount,center,252,76,'white','center',false,322);
  text(c,'XU',center,313,42,color);
  text(c,t.count+' người',center,390,53,'#faf7ff','center',false,314);
}
function middle(c,r,seconds,now,showTimer) {
  if(r.phase==='result') {
    box(c,391,18,418,438,24,'#10091eea');
    const draw=r.result==='draw';
    text(c,draw?'BỘ BA':label[r.result].toUpperCase()+' THẮNG',600,85,69,gold,'center',true,391);
    r.dice.forEach((n,i)=>{
      c.save();c.translate(466+i*134,213);
      c.shadowColor=i===0?cyan:pink;c.shadowBlur=13;
      face(c,n,117,[cyan,'#ce9aff',pink][i]);c.restore();
    });
    const sum=r.dice.reduce((a,b)=>a+b,0);
    text(c,draw?'HOÀN XU':sum+' ĐIỂM',600,365,75,'white','center',false,382);
    return;
  }
  if(!showTimer) {
    // Bảng chung dùng đồng hồ chữ để không phải thay tệp ảnh mỗi giây.
    text(c,'ĐANG MỞ',600,379,82,cyan,'center',true,389);
    return;
  }
  const left=r.phase==='open'?Math.max(0,Math.ceil((r.endAt-now)/1000)):seconds;
  const time=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');
  text(c,time,600,368,102,left<=5?gold:'white','center',false,390);
  const bar=c.createLinearGradient(418,0,782,0);
  bar.addColorStop(0,cyan);bar.addColorStop(1,pink);
  box(c,418,434,364,14,7,'#403453');
  if(left)box(c,418,434,364*Math.min(1,left/seconds),14,7,bar);
}
function footer(c,s,balance) {
  box(c,0,483,W,117,0,'#09081a');
  box(c,0,483,W,3,0,'#43366a');
  box(c,24,507,200,72,24,'#2d2053');
  text(c,'#'+String(s.round.id).padStart(3,'0'),124,543,48,'#f4eaff','center',false,177);
  if(balance!=null) {
    text(c,'Ví của bạn',260,544,47,'#eeeaff','left');
    text(c,coins(balance),1165,543,67,gold,'right',false,623);
    return;
  }
  for(let i=0;i<10;i++) {
    const v=s.history[9-i]?.result, color=v==='tai'?cyan:v==='xiu'?pink:v?gold:'#49425e';
    const x=296+i*93;
    box(c,x-36,507,72,72,36,v==='tai'?'#093349':v==='xiu'?'#440e3d':'#161327',color);
    text(c,v?label[v][0]:'·',x,544,48,v?color:'#8e84af');
  }
}
async function render(s,now=Date.now(),balance) {
  if(!background) {
    fontSetup();
    background=loadImage(path.join(dir,'tokyo.webp')).catch(e=>{background=null;throw e;});
  }
  const art=await background, totals=tally(s.round);
  const canvas=createCanvas(W,H), c=canvas.getContext('2d');
  backdrop(c,art);
  for(const side of ['tai','xiu']) sideCard(c,side,totals[side],s.round.result===side);
  const showTimer=balance!=null && (totals.tai.count>0 || totals.xiu.count>0);
  middle(c,s.round,s.config.seconds,now,showTimer);
  footer(c,s,balance);
  return canvas.encode('webp',90);
}
module.exports = { render, dir, face, fontSetup, text };
