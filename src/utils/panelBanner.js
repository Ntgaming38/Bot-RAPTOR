// Ba dải ảnh C3. Chỉ giữ phần tĩnh, không lưu số dư vào bộ nhớ đệm.
const { createCanvas, GlobalFonts, Path2D, loadImage } = require('@napi-rs/canvas');
const { join } = require('node:path');
for (const face of ['Inter', 'InterBold']) {
  GlobalFonts.registerFromPath(join(__dirname, '../../assets/music', face + '.ttf'), face);
}

const width = 352, height = 65;
function background(kind) {
  const canvas = createCanvas(width * 2, height * 2);
  const g = canvas.getContext('2d');
  g.scale(2, 2);
  let seed=56;
  const r=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const white='#f9f8fa';
  const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h);};
  function box(x,y,w,h,r,c,l,lw=1){g.beginPath();g.roundRect(x,y,w,h,r);if(c){g.fillStyle=c;g.fill()}if(l){g.strokeStyle=l;g.lineWidth=lw;g.stroke()}}
  function path(str,color,s,w=1){const p=new Path2D(str);if(color){g.fillStyle=color;g.fill(p)}if(s){g.strokeStyle=s;g.lineWidth=w;g.stroke(p)}}
  function circ(x,y,r,c){g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=c;g.fill()}
  function line(x,y,a,b,c,t=1){g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.strokeStyle=c;g.lineWidth=t;g.stroke()}
  function grad(x,y,x1,y1,...stops){let t=g.createLinearGradient(x,y,x1,y1);stops.forEach((c,i)=>t.addColorStop(i/(stops.length-1),c));return t}
  function text(s,x,y,size,c=white,f='InterBold',align='left',ls=0){g.save();g.fillStyle=c;g.font=size+'px '+f;g.textAlign=align;g.textBaseline='middle';g.letterSpacing=ls+'px';g.fillText(s,x,y);g.restore()}
  function gleam(x,y,sz,c){g.save();g.translate(x,y);g.scale(sz,sz);path('M-1 0 Q0 -.045 0 -1 Q.05 0 1 0 Q0 .045 0 1 Q-.05 0 -1 0',c);g.restore()}
  const cyan='#55efff',ice='#aaf7ff';
  function halo(x,y,w,c){const h=g.createRadialGradient(x,y,0,x,y,w);h.addColorStop(0,c);h.addColorStop(1,c.slice(0,7)+'00');circ(x,y,w,h)}
  function arc(x,y,w,a,b,c,t=1){g.strokeStyle=c;g.lineWidth=t;g.beginPath();g.arc(x,y,w,a,b);g.stroke()}
  function glow(c,n,fn){g.save();g.shadowColor=c;g.shadowBlur=n*2;fn();g.restore()}
  function art(){
   const a=cyan, c='#008fff';seed=71;
   g.save();g.beginPath();g.roundRect(0,0,448,180,12);g.clip();
   rect(0,0,448,180,grad(0,0,448,140,'#070c1c','#061e35','#070a18'));
   halo(332,74,184,c+'c0');halo(245,205,160,'#451FFF86');
   for(let i=0;i<448;i+=15)line(i,0,i,180,a+'18',.4);
   for(let i=0;i<180;i+=15)line(0,i,448,i,a+'18',.4);
   for(let i=0;i<190;i++){let x=r()*448,y=r()*180;circ(x,y,r()*.77,a+'77');if(i%16===0)gleam(x,y,2,a)}
   for(let i=0;i<24;i++){
     let x=160+r()*330,y=r()*185;line(x,y,x+65,y-31,grad(x,y,x+65,y-31,a+'00',a+'8b'),.45+r()*.7)
   }
   const px=327,py=87;
   for(let i=0;i<4;i++)arc(px,py,79+i*6,0,Math.PI*2,a+'66',.54);
   for(let i=0;i<100;i++){
    let an=i*Math.PI/50;arc(px,py,88,an,an+.01,a+'aa',i%5?2:5);
   }
   for(let i=0;i<6;i++){
    let an=i*1.05+.08;
    glow(c,6,()=>arc(px,py,82,an,an+.57,a,1.6));
   }
   terminal();
   g.restore()
  }
  function terminal(){
   g.save();g.translate(328,81);
   halo(8,-10,113,'#00c6ffb0');
   g.save();g.transform(1,-.155,0,1,0,0);
   // Two lasercut translucent layers behind the shell
   for(let i=2;i>0;i--){
    let x=-71+10*i,y=-48-7*i;
    box(x,y,142,99,13,grad(x,y,x+50,y+107,'#167bbdaa','#14379a80','#140f5277'),i===2?'#378dea':'#64eeff',1.1);
    line(x+115,y,x+127,y,'#affaff',1.5);
   }
   const rim=grad(-30,-54,22,63,'#afffff','#3197e5','#1a5db4','#0a2e89','#0057b3','#47caff');
   for(let i=8;i>=0;i--)box(-71+i,-49+i*.54,142,100,13,rim,i===8?'#80dcff':'#ffffff00');
   box(-71,-49,142,100,13,grad(-63,-48,65,52,'#e9ffff','#00bdff','#1852ae','#7cefff'),'#afffff',1.1);
   box(-68.8,-46.8,137.6,95.6,11,grad(-64,-50,23,66,'#257bba','#0c3779','#060f36','#112464'),'#0da1ee',1);
   g.save();g.beginPath();g.roundRect(-68,-46,136,94,10);g.clip();
   rect(-68,-46,136,20,grad(-56,-42,63,-35,'#43c0f57a','#2869bc99','#2961c47c'));
   line(-68,-26,68,-26,'#78dcffba',.85);
   for(let i=0;i<3;i++)glow('#00edff',3,()=>circ(-56+i*10,-36,2.75,['#ceffff','#5cf3fd','#4ba1f7'][i]));
   for(let i=0;i<3;i++)line(44+5*i,-33,47+5*i,-39,'#8dcaf3',1.55);
   for(let i=-22;i<50;i+=4)line(-68,i,68,i,'#5cb7fd15',.5);
   path('M-82 -56L6 -56L-39 59L-72 64Z',grad(-68,-30,-24,15,'#c4ffff37','#2088cd10'));
   halo(-12,9,60,'#00bcff42');
   g.lineCap='round';g.lineJoin='round';
   const prompt='M-35 -7L-13 10L-35 27 M2 27H33';
   path(prompt,null,'#0365d4',11);
   glow('#00d7ff',9,()=>path(prompt,null,'#17eaff',9));
   path(prompt,null,grad(-32,-8,0,31,'#f3ffff','#c1fcff','#6ffaff'),6.1);
   g.restore();gleam(-51,-49,9,'#ecffff');gleam(68,36,7,'#9affff');
   g.restore();
   // Orbiting code fragments
   for(const [x,y,sc] of [[-76,-15,1],[73,21,.81]]){
    g.save();g.translate(x,y);g.scale(sc,sc);g.transform(1,-.17,0,1,0,0);
    box(-22,-14,44,28,6,grad(-20,-14,19,13,'#163e72','#071738'),'#49c6ff',.85);
    for(let i=0;i<3;i++)box(-15,-7+i*6,[13,24,18][i],2,1,i===1?'#53e6ff':'#778dff');
    box(1,-7,12,2,1,ice);g.restore();
   }
   gleam(-86,24,6,ice);gleam(87,-42,6,ice);g.restore()
  }

  function coin(x,y,s){
   g.save();g.translate(x,y);g.rotate(.33);g.scale(s*.83,s);
   halo(0,0,90,'#fd9b246f')
   for(let i=10;i>=0;i--){
    const c=grad(0,-42,0,42,'#fff8a1','#875023','#df8924','#76401a','#d48719','#ffec86');
    circ(i,0,41,c);
   }
   for(let j=.06;j<3.09;j+=.074)line(Math.sin(j)*41,-Math.cos(j)*41,Math.sin(j)*41+9,-Math.cos(j)*41,'#5520077f',1.2);
   circ(0,0,41,grad(-22,-42,14,42,'#e89130','#ffed81','#d67a12','#fff998','#ea8f0f'))
   arc(0,0,40,0,7,'#ffeb9c',1.1);arc(0,0,35,0,7,'#864818',2.5);
   arc(0,1,34.7,0,7,'#fff891',1.65);circ(0,0,31.5,grad(-5,-30,10,28,'#b75d0a','#ffbc29','#ffec87','#cb6a08'))
   for(let j=0;j<64;j++)line(37*Math.cos(j*Math.PI/32),37*Math.sin(j*Math.PI/32),39*Math.cos(j*Math.PI/32),39*Math.sin(j*Math.PI/32),'#984e148b',1)
   g.transform(1,0,-.13,1,0,0);
   for(let i=3;i>=0;i--)text('R',i*.6,i+1,47,i?'#9b4506':'#fff6ad','InterBold','center')
   gleam(-27,-27,14,'#ffffff');gleam(29,24,9,'#ffffbf');g.restore()
  }
  if (kind === 'wallet') {
    rect(0,0,width,height,grad(0,0,width,height,'#25170c','#55300e','#2c1709'));
    for(let i=0;i<11;i++) arc(width*.87,height*.87,height*.85+i*7,0,7,'#f3c35728',.6);
    for(let i=0;i<50;i++) circ(width*(.46+r()*.55),r()*height,r()*.9,'#ffe086bb');
    coin(width-height*2,height*.72,height*.008);
    coin(width-height*1.15,height*.5,height*.0108);
    gleam(width-16,10,7,'#ffdc88');
    text('Ví của tôi',14,23,19,white,'InterBold','left',-.32);
  } else {
    rect(0,0,width,height,'#071a30');
    g.save();
    const scale = height / 180;
    g.translate(width - 448 * scale, 0);
    g.scale(scale, scale);
    art();
    g.restore();
    rect(0,0,width,height,grad(174,0,246,0,'#071a30','#071a30e8','#071a3000'));
    text('Hướng dẫn lệnh',14,23,19,white,'InterBold','left',-.32);
    text('Xem cách dùng và ví dụ',14,48,13,ice,'Inter');
  }
  return canvas;
}

async function entertainmentBanner() {
  const image = await loadImage(join(__dirname, '../../assets/music/sakura.webp'));
  const canvas = createCanvas(width * 2, height * 2);
  const g = canvas.getContext('2d');
  g.scale(2, 2);
  const crop = image.width * height / width;
  g.drawImage(image, 0, (image.height - crop) * .43, image.width, crop, 0, 0, width, height);
  const shade = g.createLinearGradient(0, 0, width * .83, 0);
  shade.addColorStop(0, '#311123');
  shade.addColorStop(.33, '#311123ee');
  shade.addColorStop(.67, '#311123bd');
  shade.addColorStop(1, '#31112300');
  g.fillStyle = shade;
  g.fillRect(0, 0, width, height);
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.font = '19px InterBold';
  g.fillText('Giải trí', 14, 23);
  g.fillStyle = '#ffc5e1';
  g.font = '13px Inter';
  g.fillText('Chọn hoạt động để bắt đầu', 14, 48);
  return canvas.encode('png');
}

let guideImage, funImage, walletBase;
async function banners(balance) {
  guideImage ??= background('guide').toBuffer('image/png');
  funImage ??= entertainmentBanner().catch(error => {
    funImage = null;
    throw error;
  });
  walletBase ??= background('wallet');
  const canvas = createCanvas(width * 2, height * 2);
  const g = canvas.getContext('2d');
  g.drawImage(walletBase, 0, 0);
  g.scale(2, 2);
  g.fillStyle = '#ffda88';
  g.font = '14px InterBold';
  g.textBaseline = 'middle';
  g.fillText(balance, 14, 48, 188);
  return { guide: guideImage, entertainment: await funImage, wallet: await canvas.encode('png') };
}

module.exports = { banners };
