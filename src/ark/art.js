'use strict';
const {createCanvas,GlobalFonts,loadImage}=require('@napi-rs/canvas');
const path=require('node:path');
const {MAPS,idle}=require('./service');
let art;
async function renderBoard(v,selected){
  if(!art){
    const root=path.join(__dirname,'../../assets');
    for(const font of ['InterBold','Barlow','Inter'])GlobalFonts.registerFromPath(path.join(root,'music',font+'.ttf'),'Ark'+font);
    art=loadImage(path.join(root,'ark/panorama.webp'));
  }
  const img=await art;
  const canvas=createCanvas(1080,960),c=canvas.getContext('2d');
  const white='#f5faff',muted='#b9c6d4',turq='#52ecf0';
  const text=(value,x,y,size,color=white,font='InterBold',limit=1000)=>{
    c.fillStyle=color;c.font=`${size}px Ark${font}`;c.fillText(String(value),x,y,limit);
  };
  const rect=(x,y,w,h,r,fill,stroke)=>{
    c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();
    if(stroke){c.lineWidth=2;c.strokeStyle=stroke;c.stroke();}
  };
  const line=(x,y,w,h,color='#3b4759')=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  const dot=(x,y,r,color)=>{c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();};
  line(0,0,1080,960,'#0c121a');
  c.drawImage(img,0,0,1536,542,0,0,1080,382);
  const grad=c.createLinearGradient(0,0,890,0);
  grad.addColorStop(0,'#031224d9');grad.addColorStop(.77,'#0715240b');
  line(0,0,1080,382,grad);
  const fade=c.createLinearGradient(0,280,0,383);
  fade.addColorStop(0,'#0c121a00');fade.addColorStop(1,'#0c121a');
  line(0,280,1080,104,fade);
  text('ARK ASA',42,207,125,white,'Barlow',486);
  text('M A N A G E R',50,265,45,turq);
  const number=x=>x==null?'—':x.toLocaleString('vi-VN',{maximumFractionDigits:1});
  Object.entries(MAPS).forEach(([id,title],i)=>{
    const y=355+i*176,m=v.maps.find(row=>row.id===id),on=m?.state==='online';
    const word=!v.fresh?'Mất kết nối':!m?'Chưa cài':on?'Đang chạy':idle(m)?'Đã dừng':m.state==='running'?'Chờ RCON':'Kiểm tra';
    const active=selected===id;
    rect(19,y,1042,162,17,active?'#0b3036':'#18202c',active?'#24dad7':'#2b3745');
    c.save();rect(34,y+13,337,136,10,'#132932');c.clip();
    c.drawImage(img,i?769:1,i?586:600,765,309,34,y+13,337,136);
    if(!m)line(34,y+13,337,136,'#09162770');
    c.restore();
    text(title,397,y+67,45);
    dot(414,y+100,9,muted);dot(434,y+101,7,muted);
    rect(401,y+113,25,13,6,muted);rect(429,y+112,13,12,5,muted);
    text((m?.players?.length??(idle(m)?0:'—'))+'/'+(m?.max||'—')+' người chơi',460,y+125,33,muted,'Inter',290);
    const color=on?'#79f7a3':m&&!idle(m)?'#ffc772':muted;
    dot(801,y+80,11,color);text(word,829,y+93,35,color,'InterBold',210);
  });
  line(32,723,1016,2);
  const m=v.metrics||{};
  const groups=[['CPU',number(m.cpu)+'%'],['RAM',number(m.ram)+' / '+number(m.ramTotal)+' GB'],['Ổ đĩa',number(m.disk)+' / '+number(m.diskTotal)+' GB']];
  groups.forEach(([title,str],i)=>{
    const x=[58,348,710][i];
    if(i)line(x-38,751,2,94);
    const color=i===2?'#ffd072':turq;
    c.strokeStyle=color;c.lineWidth=3;
    if(!i){
      rect(x,754,31,31,5,'#0c121a',color);rect(x+7,761,17,17,2,'#0c121a',color);
      for(let j=5;j<=26;j+=7){line(x+j,749,2,5,color);line(x+j,786,2,5,color);line(x-5,754+j,5,2,color);line(x+31,754+j,5,2,color);}
    }else if(i===1){
      rect(x,757,40,23,3,'#0c121a',color);
      for(let j=6;j<36;j+=8){line(x+j,763,3,10,color);line(x+j,782,3,4,color);}
    }else{
      for(let j=0;j<3;j++){c.beginPath();c.ellipse(x+18,756+11*j,18,7,0,0,Math.PI*(j?1:2));c.stroke();}
      line(x-1,756,3,22,color);line(x+35,756,3,22,color);
    }
    text(title,x+54,783,33,muted,'Inter');
    text(v.fresh?str:'—',x,841,42,white,'InterBold',308);
  });
  line(32,871,1016,2);
  c.strokeStyle=muted;c.lineWidth=3;c.beginPath();c.arc(65,914,14,0,Math.PI*2);c.stroke();
  line(64,905,3,10,muted);line(64,913,9,3,muted);
  text(v.busy?'Đang xử lý yêu cầu…':v.fresh?'Cập nhật mỗi 30 giây':v.paired?'Đang chờ VPS ARK':'Chưa ghép nối VPS',96,925,30,muted,'Inter',720);
  const at=v.at?new Date(v.at).toLocaleTimeString('vi-VN',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit'})+' JST':'RAPTOR';
  text(at,865,924,28,muted,'Inter',187);
  return canvas.encode('jpeg',88);
}
module.exports={renderBoard};
