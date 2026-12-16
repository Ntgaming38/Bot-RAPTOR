const {createCanvas,GlobalFonts,loadImage}=require('@napi-rs/canvas');
const path=require('node:path');
const bowl=require('./bowl');
const {label,coins}=require('./game');
const dir=path.join(__dirname,'../../assets/casino');
const W=1200,H=600, ink='#123e39', gold='#c59245', cream='#fff5df';
const colors={tai:'#006459',xiu:'#b52f25',draw:'#94621c'};
const pips=[[],[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]];
let background;
function fontSetup() {
  for(const font of ['InterBold','Lora']) GlobalFonts.registerFromPath(path.join(dir,'../music',font+'.ttf'),'TX'+font);
}
function text(c,str,x,y,size,color,width,serif=false) {
  c.fillStyle=color;
  c.textAlign='center';
  c.textBaseline='alphabetic';
  c.font='bold '+size+'px TX'+(serif?'Lora':'InterBold');
  // Căn giữa theo nét chữ thật, kể cả dấu hỏi trên chữ XỈU.
  const m=c.measureText(str);
  c.fillText(str,x,y+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2,width);
}
function circle(c,x,y,r,fill,line,weight=2) {
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);
  c.fillStyle=fill;c.fill();
  if(line) {c.strokeStyle=line;c.lineWidth=weight;c.stroke();}
}
function trim(c,x,y,span) {
  for(const sign of [-1,1]){
    c.save();c.translate(x,y);c.scale(sign,1);
    c.fillStyle=gold;
    c.beginPath();c.moveTo(0,0);c.lineTo(10,-6);c.lineTo(20,0);c.lineTo(10,6);c.fill();
    c.fillRect(20,-1,span,2);c.restore();
  }
}
function face(c,n,x) {
  c.save();c.translate(x,186);
  const g=c.createLinearGradient(-61,-61,61,61);
  g.addColorStop(0,'white');g.addColorStop(.64,'#fffaf0');g.addColorStop(1,'#f8ddb0');
  c.beginPath();c.roundRect(-61,-61,122,122,22);
  c.shadowColor='#50280547';c.shadowOffsetY=10;c.shadowBlur=12;
  c.fillStyle=g;c.fill();
  c.shadowColor='transparent';c.lineWidth=3;c.strokeStyle='#ba8a49';c.stroke();
  for(const i of pips[n]) {
    const x=(i%3-1)*34,y=(Math.floor(i/3)-1)*34;
    circle(c,x,y,n===1?21:11,n===1||n===4?colors.xiu:'#142d37');
  }
  c.restore();
}
function middle(c,r) {
  const result=r.phase==='result';
  const draw=r.result==='draw';
  let status=r.phase==='rolling'?'ĐANG LẮC':'ĐANG MỞ';
  let tint=r.phase==='rolling'?'#8e5024':ink;
  if(result) {
    r.dice.forEach((n,i)=>face(c,n,456+144*i));
    text(c,r.dice.reduce((a,b)=>a+b,0)+' ĐIỂM',600,308,54,ink,365);
    status=draw?'BỘ BA · HOÀN XU':label[r.result].toUpperCase()+' THẮNG';
    tint=colors[r.result];
  }
  const w=draw&&result?536:414;
  c.beginPath();c.roundRect(600-w/2,354,w,89,45);
  c.fillStyle=tint;c.fill();c.strokeStyle=gold;c.lineWidth=3;c.stroke();
  text(c,status,600,398,53,cream,w-52);
}
function footer(c,s,balance) {
  c.fillStyle='#0c3332';c.fillRect(0,463,W,137);
  c.fillStyle='#dbaf64';c.fillRect(0,462,W,4);
  if(balance!=null) {
    text(c,'Ví của bạn',321,531,49,cream,312);
    text(c,coins(balance),823,531,66,'#ffdb89',632);
    return;
  }
  // Chừa lề cho nhãn mô tả ảnh ở góc trái trên Discord di động.
  c.save();c.translate(91,531);c.strokeStyle='#ebcb8c';c.lineWidth=6;c.lineCap='round';
  c.beginPath();c.arc(0,0,31,Math.PI*1.08,Math.PI*2.82);c.stroke();
  c.beginPath();c.moveTo(-40,-22);c.lineTo(-31,-5);c.lineTo(-14,-14);
  c.moveTo(0,-16);c.lineTo(0,0);c.lineTo(13,8);c.stroke();c.restore();
  c.fillStyle='#dfc68c73';c.fillRect(159,500,2,62);
  // Lịch sử đi từ trái sang phải. Vòng viền vàng chỉ kết quả mới nhất.
  for(let i=0;i<10;i++) {
    const v=s.history[9-i]?.result,x=232+i*99;
    if(v && i===9) circle(c,x,531,48,ink,'#ffda85',4);
    circle(c,x,531,40,v?colors[v]:'#194342',v?'#f8e4b9':'#4f7471',2);
    text(c,v?label[v][0]:'·',x,531,50,v?cream:'#70928e',68);
  }
}
function backdrop(paper,poster) {
  const canvas=createCanvas(W,H),c=canvas.getContext('2d');
  c.drawImage(paper,0,0);
  if(poster) {
    // Chỉ vùng bát ở giữa chuyển động. Hai bên giữ nguyên nền giấy.
    c.drawImage(poster,100,70,440,270,bowl.left+100,bowl.top+70,440,270);
  }
  for(const side of ['tai','xiu']) {
    const x=side==='tai'?213:987;
    text(c,label[side].toUpperCase(),x,227,155,colors[side],305,true);
    trim(c,x,331,82);
  }
  return canvas;
}
async function render(s,now=Date.now(),balance) {
  if(!background) {
    fontSetup();
    background=Promise.all([loadImage(path.join(dir,'ink.webp')),bowl.poster()])
      .then(([paper,poster])=>({play:backdrop(paper,poster),result:backdrop(paper)}))
      .catch(e=>{background=null;throw e;});
  }
  const layers=await background,r=s.round;
  const canvas=createCanvas(W,H),c=canvas.getContext('2d');
  c.drawImage(r.phase==='result'?layers.result:layers.play,0,0);
  const title='PHIÊN #'+r.id;
  text(c,title,600,45,44,ink,370);
  const offset=Math.min(185,c.measureText(title).width/2)+62;
  trim(c,600-offset,45,24);trim(c,600+offset,45,24);
  middle(c,r);
  footer(c,s,r.phase==='open'?null:balance);
  if(r.phase==='open'||r.phase==='rolling') return bowl.board(canvas,r.phase);
  return canvas.encode('webp',90);
}
module.exports={render,dir};
