const path = require('node:path');
const dir = path.join(__dirname, '../../assets/music');
const cache = new Map();
const keys = ['galaxy', 'gaming', 'tokyo', 'sakura', 'rain', 'arcade'];
const themes=[
 {name:'Galaxy Neon',color:'#b599ff',highlight:'#61efff',base:'#13102e',font:'SpaceGrotesk',tint:'#d8dcff',size:35},
 {name:'RAPTOR Gaming',color:'#ff525c',highlight:'#ff733b',base:'#1f070d',font:'Barlow',tint:'#ffd5d2',size:44},
 {name:'Tokyo Night',color:'#50e1ff',highlight:'#ff6098',base:'#021222',font:'InterBold',tint:'#a6eaf9',size:32},
 {name:'Anime Sakura',color:'#ffa5c4',highlight:'#ffe3af',base:'#33112a',font:'Lora',tint:'#ffdae3',size:34},
];

themes.push({ ...themes[2], name: 'Tokyo Rain', color: '#64e7f7', highlight: '#ffcd63' });
themes.push({ name:'Tokyo Arcade', color:'#73f7fe' });
const labels = ['01','02','03','04','03b','05'];
const choices = keys.map((value, i) => ({ value, name: labels[i] + ' · ' + themes[i].name }));
function style(key) { return themes[keys.indexOf(key)] || themes[0]; }
let ready = false;
async function image(key, queue, frame) {
  const { GlobalFonts, loadImage, createCanvas } = require('@napi-rs/canvas');
  if (!ready) {
    for (const name of ['Inter', 'InterBold', 'SpaceGrotesk', 'Lora', 'Barlow']) {
      GlobalFonts.registerFromPath(path.join(dir, name + '.ttf'), name);
    }
    ready = true;
  }
  if (!keys.includes(key)) key = 'galaxy';
  if (!cache.has(key)) cache.set(key, loadImage(path.join(dir, key + '.webp')).catch(e => { cache.delete(key); throw e; }));
  const art = await cache.get(key);
  if (key === 'arcade') {
    const arcade = require('./arcade');
    return arcade.draw(createCanvas, art, frame || arcade.snapshot(queue));
  }
  const canvas = createCanvas(1020, 432);
  const c = canvas.getContext('2d');
  c.scale(1.5, 1.5);
  c.translate(-20, -73);
  const track = queue?.currentTrack?.bridgedTrack || queue?.currentTrack;
  const time = track && queue.node.getTimestamp();
  const p = Math.min(1, Math.max(0, (time?.progress || 0) / 100));
  const t = style(key), k = key === 'rain' ? 2 : keys.indexOf(key);
  const st = { playing: !!track && !queue.node.isPaused(), off: !track, rain: key === 'rain' };
  const ink = '#f8f9ff';
 function box(x,y,w,h,r,color,stroke=null){c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill();if(stroke){c.lineWidth=1;c.strokeStyle=stroke;c.stroke();}}
 function dot(x,y,r,col){c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();}
 function font(f,z){c.font=z+'px "'+f+'", sans-serif';}
 function txt(str,x,y,z=16,col=ink,f='InterBold',align='left',max=670){
  font(f,z);c.textAlign=align;c.fillStyle=col;c.fillText(str,x,y,max);
 }
 function grad(x,y,a,b,colors){let g=c.createLinearGradient(x,y,a,b);for(const [at,color] of colors)g.addColorStop(at,color);return g}

  c.save(); c.beginPath(); c.roundRect(20,73,680,288,13); c.clip();
  c.drawImage(art, 20, k < 2 ? 49 : st.rain ? 35 : 72, 680, k < 2 || st.rain ? 338 : 290);
 box(20,73,680,288,0,grad(20,73,685,73,[[0,t.base+'e9'],[.39,t.base+'95'],[.67,t.base+'06'],[1,t.base+'07']]));
 box(20,73,680,288,0,grad(20,73,20,361,[[0,'#00000008'],[.55,'#00000000'],[.94,'#050612d3'],[1,'#080911dc']]));
 if(k>=2){
   box(20,73,680,288,0,grad(20,73,700,73,[[0,'#00000000'],[.37,t.base+'99'],[.58,t.base+'00'],[1,t.base+'00']]));
   box(20,245,680,116,0,grad(20,245,20,361,[[0,'#05081200'],[.65,'#05081269'],[1,'#05081217']]));
 }
 const left=47;
 if(k===1){
   c.save();c.transform(1,0,-.25,1,0,0);box(357,96,9,19,0,'#ff2b41');box(371,96,5,19,0,'#ff2b4166');c.restore();
 }
 for(let j=0;j<5;j++){
   let h=st.playing?[9,17,12,20,7][j]:4;
   box(left+j*5,110-h/2,3,h,1.5,t.color);
 }
 txt(st.off?'SẴN SÀNG':st.playing?'ĐANG PHÁT':'TẠM DỪNG',left+35,115,14,t.color,'InterBold');

  const raw = String(track?.cleanTitle || track?.title || 'RAPTOR Music').replace(/\s+/g, ' ').trim().slice(0, 180);
  font(t.font, t.size);
  const lines = [];
  let rest = Array.from(k === 1 ? raw.toUpperCase() : raw);
  const width = k === 2 ? 300 : 345;
  while (rest.length && lines.length < 2) {
    let count = rest.length;
    while (count > 1 && c.measureText(rest.slice(0, count).join('')).width > width) count--;
    if (count < rest.length && !lines.length) {
      const space = rest.slice(0, count + 1).lastIndexOf(' ');
      if (space > count / 2) count = space;
    }
    const line = rest.splice(0, count).join('').trim();
    while (rest[0] === ' ') rest.shift();
    lines.push(line + (lines.length && rest.length ? '…' : ''));
  }
  c.save(); c.shadowColor='#060819ad'; c.shadowBlur=8;
  lines.forEach((line, j) => txt(line, left, (lines.length === 1 ? 190 : 166) + j * (k === 1 ? 44 : 41),
    t.size, k === 3 ? '#fff2ee' : ink, t.font, 'left', width));
  c.restore();
  txt(String(track?.author || (track ? 'Chưa rõ nghệ sĩ' : t.name)).slice(0, 40), left, 245, 19, t.tint, k === 3 ? 'Lora' : 'Inter', 'left', 340);
  const y=315,x=left,rx=673,bx=x+67,bw=rx-67-bx;
  txt(time?.current?.label || '00:00', x,y+5.5,15.5,ink,'InterBold','left',60);
  txt(time?.total?.value ? time.total.label : track ? 'LIVE' : '00:00', rx,y+5.5,15.5,ink,'InterBold','right',60);
 const wave=grad(bx,0,bx+bw,0,[[0,t.color],[.42,t.highlight],[1,t.color]]);
 if(k===0) {
  let n=k===0?119:85;
  for(let j=0;j<n;j++){
   const h=4+Math.abs(Math.sin(.62*j+.1)*Math.sin(.141*j+.5)*24)+Math.abs(Math.sin(j*4.2)*10);
   const w=k===0?2.9:4.1;
   box(bx+j*bw/n,y-h/2,w,h,k===0?1.5:0.8,j/n<=p?wave:'#eaebf28a');
  }
 }else if(k===1){
  c.save(); c.translate(bx,y); c.transform(1,0,-.32,1,0,0);
  for(let j=0;j<61;j++)box(j*bw/61,-5,bw/61-2.3,10,.7,j/61<=p?wave:'#d0ced36c');
  c.restore();
 }else if(k===2){
  const count=91;
  const lights=grad(bx,0,bx+bw,0,[[0,t.color],[.37,t.highlight],[.78,t.color],[1,t.highlight]]);
  for(let j=0;j<count;j++){
    const amp=3+Math.abs(Math.sin(j*.328)*Math.cos(j*1.1))*20+Math.abs(Math.cos(j*.237))*9;
    const lit=j/count<=p;
    const top=st.rain?y-amp*.46:y+7-amp;
    box(bx+j*bw/count,top,3.1,amp,1.2,lit?lights:'#effaff8f');
    if(!st.rain)box(bx+j*bw/count,y+10,3.1,Math.max(1,amp*.18),1,lit?'#84e3ff66':'#effaff46');
  }
 }else{
  const q=bx+bw*p;
  box(bx,y-2,bw,4,2,'#ffecf88a');if(p>0)box(bx,y-2,bw*p,4,2,wave);
  c.save();c.translate(q,y);c.shadowBlur=11;c.shadowColor='#ff6299';
  for(let j=0;j<5;j++){
    c.rotate(2*Math.PI/5);c.beginPath();c.moveTo(0,1);
    c.bezierCurveTo(-8,-5,-5.5,-13,0,-9);c.bezierCurveTo(5.5,-13,8,-5,0,1);c.fillStyle='#ffd5ed';c.fill();
  }
  dot(0,0,3.2,'#e3668b');dot(0,0,1.5,'#fff5d4');c.restore();
 }
 c.restore();

  return canvas.encode('webp', 86);
}

async function decorate(payload, i, q, musicTheme, frame) {
  if (!i.appPermissions?.has(require('discord.js').PermissionFlagsBits.AttachFiles)) return;
  try {
    const attachment = await image(musicTheme, q, frame);
    const color = frame && !frame.active ? '#fc78c7' : style(musicTheme).color;
    payload.embeds[0].setImage('attachment://raptor.webp').setColor(color);
    payload.files = [{ attachment, name:'raptor.webp', description:frame?.description }];
  } catch { /* Bảng chữ vẫn điều khiển được khi thiếu thư viện ảnh. */ }
}
module.exports = { image, decorate, choices, style };
