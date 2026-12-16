// Neon Terminal B2.1. Chỉ giữ lớp nền tĩnh, không lưu số dư hay tên người dùng.
const { createCanvas, GlobalFonts, Path2D } = require('@napi-rs/canvas');
const { join } = require('node:path');
for (const face of ['Inter', 'InterBold']) {
  GlobalFonts.registerFromPath(join(__dirname, '../../assets/music', face + '.ttf'), face);
}

let background;
function drawBackground(g) {
  g.scale(2, 2);
  let seed=56;
  const r=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const white='#f9f8fa',yellow='#ffcf79';
  const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h);};
  function box(x,y,w,h,r,c,l,lw=1){g.beginPath();g.roundRect(x,y,w,h,r);if(c){g.fillStyle=c;g.fill()}if(l){g.strokeStyle=l;g.lineWidth=lw;g.stroke()}}
  function path(str,color,s,w=1){const p=new Path2D(str);if(color){g.fillStyle=color;g.fill(p)}if(s){g.strokeStyle=s;g.lineWidth=w;g.stroke(p)}}
  function circ(x,y,r,c){g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=c;g.fill()}
  function line(x,y,a,b,c,t=1){g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.strokeStyle=c;g.lineWidth=t;g.stroke()}
  function grad(x,y,x1,y1,...stops){let t=g.createLinearGradient(x,y,x1,y1);stops.forEach((c,i)=>t.addColorStop(i/(stops.length-1),c));return t}
  function text(s,x,y,size,c=white,f='InterBold',align='left',ls=0){g.save();g.fillStyle=c;g.font=size+'px '+f;g.textAlign=align;g.textBaseline='middle';g.letterSpacing=ls+'px';g.fillText(s,x,y);g.restore()}
  function gleam(x,y,sz,c){g.save();g.translate(x,y);g.scale(sz,sz);path('M-1 0 Q0 -.045 0 -1 Q.05 0 1 0 Q0 .045 0 1 Q-.05 0 -1 0',c);g.restore()}
  const cyan='#55efff',ice='#aaf7ff',violet='#ba9aff';
  function halo(x,y,w,c){const h=g.createRadialGradient(x,y,0,x,y,w);h.addColorStop(0,c);h.addColorStop(1,c.slice(0,7)+'00');circ(x,y,w,h)}
  function arc(x,y,w,a,b,c,t=1){g.strokeStyle=c;g.lineWidth=t;g.beginPath();g.arc(x,y,w,a,b);g.stroke()}
  function glow(c,n,fn){g.save();g.shadowColor=c;g.shadowBlur=n*2;fn();g.restore()}
  function plate(d,a,b,l,w=.7){
   const p=new Path2D(d);let [x,y,x2,y2]=p.getBounds();
   path(d,grad(x,y,x+(x2-x)*.27,y2,a,b),l,w);
  }
  function studio(){
   g.save();g.translate(331,92);g.rotate(-.21);
   const ring=(x,y,rx,ry,a,c,t=1)=>{g.beginPath();g.ellipse(x,y,rx,ry,a,0,2*Math.PI);if(t===0){g.fillStyle=c;g.fill()}else{g.strokeStyle=c;g.lineWidth=t;g.stroke()}};
   const b=grad(-65,-59,66,-15,'#7245ff','#e8c5ff','#632ed7','#80aaff','#e8d2ff');
   // headband
   for(let j=0;j<4;j++){
     const u=j*3;g.save();g.translate(-u,u/3);
     path('M-63 24C-75 -98 75 -98 63 24',null,j===0?b:j===3?'#372786':'#180c4b',15);
     g.restore();
   }
   path('M-81 20C-90 -106 60 -106 62 6',null,b,2);
   path('M-71 22C-83 -98 64 -98 53 22',null,'#150d32',4);
   glow('#9451ff',6,()=>path('M-78 -12C-61 -84 31 -87 53 -25',null,'#eed2ff',1.4));
   for(const side of [-1,1]){
    g.save();g.scale(side,1);g.translate(54,30);g.rotate(.37);
    const k=side===1?1:-1;
    for(let i=-13;i<9;i++)ring(i,0,20,38,0,grad(-10,-36,18,35,'#5956af','#171136','#30176e','#0b0822'),0);
    ring(-13,0,19,37,0,'#7968dd');
    for(let i=0;i<8;i++)ring(-14+i*.9,0,19,37,0,'#090d264a',.65);
    if(side===1){
      ring(10,0,22,34,0,b,0);ring(13,0,21,33,0,'#140d37',0);
      ring(17,0,19,30,0,grad(2,-35,42,12,'#af8bff','#382a8e','#16113e'),0);
      ring(17,0,19,30,0,'#b49afe',1);
      glow('#b66bff',5,()=>ring(18,0,15,24,0,'#e6caff',1.8));
      ring(20,0,11,18,0,'#130e32',0);
      for(let j=-1;j<2;j++)line(19+j*4,-8,21+j*4,8,'#cac3ff',2)
    }else{ring(-13,0,16,26,0,'#0c0722',0);ring(-13,0,16,26,0,'#a575ff',1.5)}
    g.restore()
   }
   g.restore();
   for(let i=0;i<11;i++){
    const h=[3,9,16,8,23,12,6,17,11,6,3][i];
    glow('#bc67ff',4,()=>box(311+5*i,97-h,2.8,h*2,1.3,i<6?cyan:'#e1c6ff'));
   }
  }
  function art(help){
   const a=help?violet:cyan, c=help?'#8943ff':'#008fff';seed=71;
   g.save();g.beginPath();g.roundRect(0,0,448,180,12);g.clip();
   rect(0,0,448,180,grad(0,0,448,140,'#070c1c',help?'#19103d':'#061e35','#070a18'));
   halo(332,74,184,c+'c0');halo(245,205,160,'#451FFF86');
   for(let i=0;i<448;i+=15)line(i,0,i,180,a+'18',.4);
   for(let i=0;i<180;i+=15)line(0,i,448,i,a+'18',.4);
   for(let i=0;i<190;i++){let x=r()*448,y=r()*180;circ(x,y,r()*.77,a+'77');if(i%16===0)gleam(x,y,2,a)}
   for(let i=0;i<24;i++){
     let x=160+r()*330,y=r()*185;line(x,y,x+65,y-31,grad(x,y,x+65,y-31,a+'00',a+'8b'),.45+r()*.7)
   }
   const px=help?331:327,py=help?91:87;
   for(let i=0;i<4;i++)arc(px,py,79+i*6,0,Math.PI*2,a+'66',.54);
   for(let i=0;i<100;i++){
    let an=i*Math.PI/50;arc(px,py,88,an,an+.01,a+'aa',i%5?2:5);
   }
   for(let i=0;i<6;i++){
    let an=i*1.05+.08;
    glow(c,6,()=>arc(px,py,82,an,an+.57,a,1.6));
   }
   if(help)studio();else terminal();
   g.restore()
  }
  function both(){
   g.save();
   box(0,0,448,343,14,grad(0,0,448,30,'#07172a','#0a0e20','#17102c'));
   g.beginPath();g.roundRect(0,0,448,343,14);g.clip();
   for(let i=0;i<3;i++)path('M'+(17+i*7)+' 34l5 -15l5 -2l-5 15Z',cyan);
   text('RAPTOR',49,26,14,white,'InterBold','left',2.5);

   for(let i=0;i<2;i++){
    const a=i?violet:cyan, x=i*224;
    g.save();
    g.translate(x,52);g.beginPath();g.rect(0,0,224,291);g.clip();
    rect(0,0,224,291,i?'#130f29':'#09162a');
    halo(110,115,180,i?'#45268682':'#063f6977');
    g.save();
    g.translate(i?-183:-181,-3);
    g.scale(.89,.89);
    if(i)g.translate(0,-2);
    art(!!i);
    g.restore();
    rect(0,90,224,80,grad(0,90,0,158,...(i?['#15102b00','#15102b9a','#16112e']:['#0a182b00','#0a182b90','#0a1b31'])));
    text(i?'Panel giải trí':'Lệnh của bot',112,141,21,white,'InterBold','center',-.55);
    line(16,166,208,166,a+'44');
    for(let j=0;j<3;j++){
     let y=191+j*36;
     if(i) {
      g.save();
      g.translate(21,y-9);
      g.scale(.75,.75);
      g.lineJoin=g.lineCap='round';
      const icon=[
        'M10 6a6 6 0 1 1 0 12a6 6 0 1 1 0 -12 M15 5a6 6 0 1 1 1 13 M10 10v4',
        'M3 6l2 2 4 -4 M12 6h9 M3 15l2 2 4 -4 M12 15h9 M12 20h6',
        'M4 5h16v16H4Z M4 10h16 M8 3v4 M16 3v4 M8 15l3 3 5 -5'
      ][j];
      path(icon,null,[yellow,violet,'#7ef7cb'][j],2);
      g.restore();
     }
    }
    g.restore()
   }
   line(224,52,224,343,grad(0,52,0,343,'#479dff73','#aeacffc9','#a78ffb35'));
   line(0,52,448,52,grad(0,0,448,0,'#52ddff88','#5381f6','#a689ff8a'));
   g.restore();box(.5,.5,447,342,14,null,grad(0,0,448,0,'#399ad580','#736af159','#b388ff73'),.9);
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
  both();
}

async function banner(profile) {
  if (!background) {
    const base = createCanvas(896, 686);
    drawBackground(base.getContext('2d'));
    background = base;
  }
  const canvas = createCanvas(896, 686);
  const g = canvas.getContext('2d');
  g.drawImage(background, 0, 0);
  g.scale(2, 2);
  g.textBaseline = 'middle';
  function fit(value, x, y, width, color, right = false, font = 'InterBold') {
    g.fillStyle = color;
    g.textAlign = right ? 'right' : 'left';
    g.font = '17px ' + font;
    const size = Math.min(17, 17 * width / Math.max(g.measureText(value).width, 1));
    g.font = Math.max(12, size) + 'px ' + font;
    if (g.measureText(value).width > width && y === 26) {
      const chars = Array.from(value);
      while (chars.length && g.measureText(chars.join('') + '…').width > width) chars.pop();
      value = chars.join('') + '…';
    }
    g.fillText(value, x, y, width);
  }
  fit('Chào, ' + profile.name + '!', 429, 26, 265, '#f9f8fa', true);
  profile.examples.forEach(([command, label], j) => {
    fit('/' + command, 18, 243 + j * 36, 86, '#aaf7ff');
    fit(label, 206, 243 + j * 36, 96, '#d4e0f0', true, 'Inter');
  });
  [profile.balance, profile.quests, profile.checkin].forEach((value, j) =>
    fit(value, 275, 243 + j * 36, 158, ['#ffcf79', '#e1d5ff', '#7ef7cb'][j]));
  return canvas.encode('png');
}
module.exports = { banner };
