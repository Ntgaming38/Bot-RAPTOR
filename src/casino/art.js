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
function clock(c,r,seconds,now) {
  const open=r.phase==='open', result=r.phase==='result';
  const left=open?Math.max(0,Math.ceil((r.endAt-now)/1000)):seconds;
  const time=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');
  c.beginPath(); c.arc(442,623,85,0,Math.PI*2);
  c.fillStyle='#100e25';c.fill();c.lineWidth=12;c.strokeStyle='#393053';c.stroke();
  c.beginPath(); c.arc(442,623,85,-Math.PI/2,Math.PI*(2*(left/seconds)-.5));
  c.lineWidth=10;c.strokeStyle=result?gold:'#b85dfa';c.stroke();
  text(c,result?r.dice.reduce((a,b)=>a+b,0):time,442,618,result?57:41);
  text(c,result?'ĐIỂM':open?'CÒN LẠI':'CHỜ CHƠI',442,657,15,'#c9a8ff');
}
async function render(s,now=Date.now(),balance) {
  if (!background) {
    fontSetup();
    background=loadImage(path.join(dir,'tokyo.webp')).catch(e=>{background=null;throw e;});
  }
  const art=await background;
  const r=s.round, totals=tally(r);
  const canvas=createCanvas(884,860), c=canvas.getContext('2d');
  c.fillStyle='#151127'; c.fillRect(0,0,884,860);
  c.drawImage(art,0,0);
  box(c,660,5,219,53,18,'#100c22','#7853b9');
  text(c,'PHIÊN #'+String(r.id).padStart(4,'0'),770,32,24,'#fff','center',false,196);
  if (r.phase==='result') {
    c.fillStyle='#09071cde';c.fillRect(0,157,884,374);
    r.dice.forEach((n,i)=>{
      c.save(); c.translate(236+206*i,293);
      c.shadowColor=i===0?cyan:pink;c.shadowBlur=22;
      face(c,n,164,['#58e6ff','#c69aff','#ff71d8'][i]); c.restore();
    });
    text(c,r.result==='draw'?'BỘ BA  •  HOÀN XU':label[r.result].toUpperCase()+' THẮNG',442,446,55,gold);
    text(c,r.result==='draw'?'Tất cả thành viên được hoàn xu':totals[r.result].count+' người thắng',442,489,22);
  }
  const shade=c.createLinearGradient(0,481,0,549);
  shade.addColorStop(0,'#15112700');shade.addColorStop(1,'#151127');
  c.fillStyle=shade;c.fillRect(0,481,884,78);
  for (const [side,x,center,color] of [['tai',19,185,cyan],['xiu',458,700,pink]]) {
    const t=totals[side];
    c.save();c.shadowColor=color;c.shadowBlur=14;
    box(c,x,539,408,171,25,side==='tai'?'#0c223a':'#2f0a2e',color);c.restore();
    text(c,label[side].toUpperCase(),center,580,56,color,'center',true);
    text(c,t.count+' người',center,634,27);
    text(c,coins(t.total),center,680,28,gold,'center',false,260);
  }
  clock(c,r,s.config.seconds,now);
  text(c,'Lịch sử phiên',24,760,25,'#eee9ff','left');
  for(let i=0;i<10;i++){
    const v=s.history[9-i]?.result, color=v==='tai'?cyan:v==='xiu'?pink:v?gold:'#453957';
    const x=247+i*66;
    box(c,x-21,739,42,42,21,'#100e20',color);
    text(c,v?label[v][0]:'·',x,760,23,v?'#fff':'#665986');
  }
  box(c,14,807,856,2,1,'#413359');
  if(balance==null) text(c,'Xu ảo   /   Giải trí',24,833,20,'#e0cdff','left');
  else text(c,'Ví của bạn  •  '+coins(balance),24,833,25,gold,'left',false,475);
  text(c,'Chọn số xu hoặc Tất tay',858,833,20,'#d8d4ef','right');
  return canvas.encode('webp',85);
}
module.exports = { render, dir, face, fontSetup, text };
