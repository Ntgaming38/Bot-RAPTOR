const {createCanvas,GlobalFonts,loadImage}=require('@napi-rs/canvas');
const path=require('node:path');
const bowl=require('./bowl');
const {label,coins,tally}=require('./game');
const {width:W,height:H,background}=require('./scene');
const dir=path.join(__dirname,'../../assets/casino');
const cream='#fff0cb', gold='#eac075', ink='#4b180e';
const colors={tai:'#124b32',xiu:'#841416',draw:'#83501e'};
const pips=[[],[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]];
let layers;
function fontSetup() {
  for(const font of ['InterBold','Lora']) GlobalFonts.registerFromPath(path.join(dir,'../music',font+'.ttf'),'TX'+font);
}
function text(c,str,x,y,size,color,width,serif=true) {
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
function trim(c,x,y,span,color) {
  c.fillStyle=color;
  for(const k of [-1,1]) {
    c.fillRect(x+k*16,y-1,k*span,2);
    c.beginPath();c.moveTo(x,y);c.lineTo(x+k*10,y-5);c.lineTo(x+k*20,y);c.lineTo(x+k*10,y+5);c.fill();
  }
}
function capsule(c,x,y,w,h,fill='#430807') {
  c.beginPath();c.roundRect(x-w/2,y-h/2,w,h,h/2);
  c.fillStyle=fill;c.fill();
  c.strokeStyle=gold;c.lineWidth=3;c.stroke();
}
// Góc lõm và hai đường viền mô phỏng thẻ ngà dát đồng của mẫu A1.1.
function plaque(c,x,y,w,h) {
  const r=29;
  c.beginPath();
  c.moveTo(x+r,y);c.lineTo(x+w-r,y);
  c.arc(x+w,y,r,Math.PI,Math.PI/2,true);c.lineTo(x+w,y+h-r);
  c.arc(x+w,y+h,r,-Math.PI/2,-Math.PI,true);c.lineTo(x+r,y+h);
  c.arc(x,y+h,r,0,-Math.PI/2,true);c.lineTo(x,y+r);
  c.arc(x,y,r,Math.PI/2,0,true);c.closePath();
}
function card(c,x,side,stats,currency) {
  const accent=colors[side];
  const paper=c.createLinearGradient(x-140,170,x+140,440);
  paper.addColorStop(0,'#e8bb7f');paper.addColorStop(.32,'#fff1ce');
  paper.addColorStop(.72,'#f4d7a5');paper.addColorStop(1,'#dca665');
  c.save();
  plaque(c,x-145,166,290,276);
  c.shadowColor='#260203ad';c.shadowBlur=14;c.shadowOffsetY=7;
  c.fillStyle=paper;c.fill();c.shadowColor='transparent';
  c.lineWidth=5;c.strokeStyle=gold;c.stroke();
  plaque(c,x-138,173,276,262);c.strokeStyle='#96522d';c.lineWidth=2;c.stroke();
  text(c,label[side].toUpperCase(),x,stats?242:284,stats?94:107,accent,249);
  trim(c,x,stats?301:361,87,'#904021');
  if(stats) {
    text(c,coins(stats.total,currency),x,344,46,ink,252);
    text(c,stats.count+' người',x,397,39,ink,244);
  }
  c.restore();
}
function face(c,n,x) {
  c.save();c.translate(x,256);
  const g=c.createLinearGradient(-61,-61,61,61);
  g.addColorStop(0,'white');g.addColorStop(.64,'#fffaf0');g.addColorStop(1,'#f8ddb0');
  c.beginPath();c.roundRect(-59,-59,118,118,22);
  c.shadowColor='#310200a0';c.shadowOffsetY=10;c.shadowBlur=12;
  c.fillStyle=g;c.fill();
  c.shadowColor='transparent';c.lineWidth=3;c.strokeStyle='#ba8a49';c.stroke();
  for(const i of pips[n]) {
    const dx=(i%3-1)*33,dy=(Math.floor(i/3)-1)*33;
    circle(c,dx,dy,n===1?21:11,n===1||n===4?'#b1261c':'#251d1b');
  }
  c.restore();
}
function header(c,r) {
  text(c,'RAPTOR',600,62,76,cream,381);
  capsule(c,600,133,338,56);
  text(c,'PHIÊN #'+r.id,600,131,36,cream,297);
  for(const x of [357,843]) trim(c,x,133,37,gold);
  const status=r.phase==='result'?'KẾT QUẢ':r.phase==='rolling'?'ĐANG LẮC':'ĐANG MỞ';
  capsule(c,976,81,244,60);
  text(c,status,976,79,34,cream,208);
}
function reveal(c,r,currency) {
  r.dice.forEach((n,i)=>face(c,n,464+136*i));
  text(c,r.dice.reduce((a,b)=>a+b,0)+' ĐIỂM',600,353,45,cream,365);
  const status=r.result==='draw'?'BỘ BA · HOÀN '+currency.toUpperCase():label[r.result].toUpperCase()+' THẮNG';
  capsule(c,600,424,408,70,colors[r.result]);
  text(c,status,600,421,41,cream,367);
}
function footer(c,s,balance) {
  if(balance!=null) {
    capsule(c,600,524,744,91);
    text(c,'Ví của bạn',392,524,40,cream,254);
    text(c,coins(balance,s.config?.currency),743,524,51,'#ffda88',400);
    return;
  }
  capsule(c,600,524,684,91,'#350606');
  // Lịch sử từ cũ đến mới, vòng vàng đánh dấu phiên mới nhất.
  for(let i=0;i<10;i++) {
    const v=s.history[9-i]?.result,x=312+i*64;
    if(v && i===9) circle(c,x,524,32,'#370706','#ffda85',3);
    const color=v==='tai'?'#167044':v==='xiu'?'#b6221b':'#8c5718';
    circle(c,x,524,25,v?color:'#541815',v?'#eed296':'#99603f',2);
    text(c,v?label[v][0]:'·',x,524,30,v?cream:'#d59f76',42,false);
  }
}
function backdrop(surface,poster) {
  const canvas=createCanvas(W,H),c=canvas.getContext('2d');
  c.drawImage(surface,0,0);
  if(poster) {
    // Chỉ chép vùng động. Hai thẻ và tiêu đề nằm ngoài vùng lắc.
    c.drawImage(poster,100,70,440,270,bowl.left+100,bowl.top+70,440,270);
  }
  return canvas;
}
async function render(s,now=Date.now(),balance) {
  if(!layers) {
    fontSetup();
    layers=Promise.all([loadImage(path.join(dir,background)),bowl.poster()])
      .then(([surface,poster])=>({play:backdrop(surface,poster),result:backdrop(surface)}))
      .catch(e=>{layers=null;throw e;});
  }
  const cached=await layers,r=s.round;
  const canvas=createCanvas(W,H),c=canvas.getContext('2d');
  c.drawImage(r.phase==='result'?cached.result:cached.play,0,0);
  header(c,r);
  // Không đóng băng tổng Coin vào GIF lúc đang nhận lựa chọn. Phần chữ cập nhật trực tiếp.
  const totals=r.phase==='rolling'||r.phase==='result'?tally(r):null;
  const currency=s.config?.currency || 'Coin';
  card(c,211,'tai',totals?.tai,currency);
  card(c,989,'xiu',totals?.xiu,currency);
  if(r.phase==='result') reveal(c,r,currency);
  footer(c,s,r.phase==='open'?null:balance);
  if(r.phase==='open'||r.phase==='rolling') return bowl.board(canvas,r.phase);
  return canvas.encode('webp',90);
}
module.exports={render,dir};
