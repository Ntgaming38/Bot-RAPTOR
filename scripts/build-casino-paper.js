// Tạo một lần nền giấy dùng chung cho Discord và bàn web.
// node scripts/build-casino-paper.js
const {createCanvas,Path2D}=require('@napi-rs/canvas');
const fs=require('node:fs');
const path=require('node:path');

const W=1200,H=464,paper='#fff5df';
const canvas=createCanvas(W,H), c=canvas.getContext('2d');
let seed=42;
const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
function paint(d,color) {
  c.fillStyle=color;c.fill(new Path2D(d));
}
function oval(x,y,w,h,rotation,color) {
  c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,rotation,0,2*Math.PI);c.fill();
}

// Nhiều lớp núi tan dần vào sương. Giữ vùng giữa thoáng cho bát lắc.
function ridge(knots,ink,depth) {
  let y=knots[0],detail=0;
  const surface=[];
  for(let x=0;x<knots.length*40-40;x++){
    const k=Math.floor(x/40),f=x/40-k;
    detail=.86*detail+(random()-.5)*6;
    y=knots[k]*(1-f)+knots[k+1]*f+detail;
    surface.push(y);
  }
  c.save();
  c.beginPath();c.moveTo(0,H);
  for(let x=0;x<surface.length;x++) c.lineTo(x,surface[x]);
  c.lineTo(surface.length,H);c.closePath();c.clip();
  const g=c.createLinearGradient(0,Math.min(...knots),0,H);
  g.addColorStop(0,ink);g.addColorStop(1,paper);
  c.fillStyle=g;c.fillRect(0,0,W,H);
  for(let i=0;i<600;i++) {
    const x=Math.floor(random()*surface.length);
    oval(x,surface[x]+random()*98,random()*3,random()*49,.42,random()<.5?ink+'22':'#fff4db20');
  }
  if(depth) {
    c.strokeStyle='#cb994caa';c.lineWidth=1.4;c.beginPath();
    for(let x=0;x<surface.length;x+=2) c.lineTo(x,surface[x]+2);
    c.stroke();
  }
  c.restore();
}
function mountains(warm) {
  const palette=warm?['#f1c6a1','#e4a37e','#bc5842','#8b3328']:['#bdd3c7','#78afab','#337d79','#104c50'];
  ridge([217,253,304,315,338,321,340,363,349,376,401,430,478],palette[0]);
  ridge([280,315,299,347,360,386,363,393,414,405,465],palette[1]);
  ridge([312,350,368,389,377,423,433,459,476],palette[2],true);
  ridge([366,383,418,421,460,473],palette[3],true);
  for(let i=0;i<46;i++) oval(random()*375,380+random()*85,random()*82,random()*3,0,'#fff5df50');
  for(let i=0;i<220;i++) {
    const x=random()*425,y=260+x*.39+random()*160;
    c.fillStyle='#d19e4caa';c.fillRect(x,y,random()*4,random()*4);
  }
}
function blossom(x,y,r) {
  c.save();c.translate(x,y);c.rotate(random()*Math.PI);
  for(let i=0;i<5;i++){
    c.rotate(Math.PI*2/5);
    oval(0,-.55*r,.4*r,.58*r,0,i%2?'#bf412e':'#dc6951');
    oval(0,-.36*r,.22*r,.35*r,0,'#982c25');
    oval(0,-.44*r,.065*r,.065*r,0,'#fff4c8');
  }
  oval(0,0,.22*r,.22*r,0,'#efb85d');
  c.restore();
}
function flowers() {
  paint('M-5 12 Q40 37 79 35 L110 50 Q146 46 187 64 L235 57 L187 68 Q145 54 109 57 L78 44 L48 45 Q92 63 91 90 L150 117 L88 97 Q74 63 41 58 L-5 44Z','#622e21');
  paint('M-3 68 L35 99 L55 156 L91 186 L50 158 L31 108 L-3 84 Z M149 58 L178 32 L213 26 L174 36Z M97 96 L116 83 L149 84 L119 87Z','#683e29');
  for(const [x,y,r] of [[33,39,22],[70,50,13],[101,39,18],[87,74,12],[56,108,13],[36,146,18],[62,153,10],[124,94,16],[138,54,11],[173,42,12],[188,64,14],[215,53,9],[77,177,8],[106,105,6],[158,116,5]]) blossom(x,y,r);
  for(const [x,y] of [[246,88],[168,135],[243,48],[96,164],[43,223],[270,75],[51,201],[316,102]]) oval(x,y,4,8,random()*3,'#df8067');
}
function pine() {
  paint('M-4 120 Q59 55 123 75 L159 52 L238 44 L164 60 L127 88 Q40 76 -5 151Z M42 88 L86 43 L139 24 L90 51 L55 88Z M47 86 L98 97 L140 136 L88 102Z M126 77 L168 105 L220 100 L165 114Z M21 105 L18 162 L71 184 L26 158Z','#253f38');
  for(const [x,y,r] of [[13,67,74],[26,39,61],[95,41,57],[144,28,59],[45,148,51],[82,171,35],[119,120,42],[162,130,37],[171,57,41],[225,46,62],[223,94,50],[275,69,38]]){
    for(let i=0;i<66;i++){
      const angle=(.5+random())*Math.PI;
      const l=r*(.42+.56*random());
      const dx=Math.sin(angle)*l,dy=Math.cos(angle)*l*.48;
      c.strokeStyle=i%3?'#28534a':'#132f33';c.lineWidth=1.6;
      c.beginPath();c.moveTo(x,y);c.lineTo(x+dx,y+dy);c.stroke();
      oval(x+dx*.84,y+dy*.84,r*.19,r*.045,Math.atan2(dy,dx),['#174a42','#295c4b','#356858','#457667'][i%4]);
    }
  }
}
c.fillStyle=paper;c.fillRect(0,0,W,H);
for(const warm of [false,true]){
  c.save();
  if(warm){c.translate(W,0);c.scale(-1,1);}
  const wash=c.createLinearGradient(0,0,386,0);
  wash.addColorStop(0,warm?'#ffdab6':'#d0e4d7');wash.addColorStop(1,paper);
  c.fillStyle=wash;c.fillRect(0,0,386,H);
  mountains(warm);
  if(warm) flowers(); else pine();
  c.restore();
}
for(let i=0;i<63000;i++){
  const x=random()*W,y=random()*H;
  if(x>380 && x<820 && y<350) continue;
  c.fillStyle=random()>.5?'#95552214':'#ffffff32';
  c.fillRect(x,y,random()*3,random()*1.6);
}
fs.writeFileSync(path.join(__dirname,'../assets/casino/ink.webp'),canvas.toBuffer('image/webp',94));
