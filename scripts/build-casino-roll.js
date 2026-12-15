// Tạo trước hoạt ảnh để bot không phải mã hóa GIF giữa phiên.
const {createCanvas,GifEncoder,loadImage}=require('@napi-rs/canvas');
const {dir,face,fontSetup,text}=require('../src/casino/art');
const path=require('node:path');
const fs=require('node:fs');
const tau=Math.PI*2;
function cube(c,x,y,t,offset,color) {
  const a=t+offset, b=t*2+offset;
  function project([x,y,z]) {
    const p=x*Math.cos(a)+z*Math.sin(a), q=-x*Math.sin(a)+z*Math.cos(a);
    return [p,y*Math.cos(b)-q*Math.sin(b),y*Math.sin(b)+q*Math.cos(b)];
  }
  const axes=[[1,0,0],[0,1,0],[0,0,1]].map(project);
  c.save();c.translate(x,y);c.rotate(.24*Math.sin(t+offset));
  for(let i=0;i<3;i++) {
    const n=axes[i],u=axes[(i+1)%3],v=axes[(i+2)%3];
    if(Math.abs(n[2])<.001)continue;
    const sign=Math.sign(n[2]);
    c.save();
    c.transform(u[0],u[1],v[0],v[1],n[0]*38*sign,n[1]*38*sign);
    c.shadowColor=color;c.shadowBlur=6;
    face(c,sign>0?i+1:6-i,77,color);
    c.restore();
  }
  c.restore();
}
async function build() {
  fontSetup();
  const w=480,h=255,canvas=createCanvas(w,h),c=canvas.getContext('2d');
  const art=await loadImage(path.join(dir,'../music/tokyo.webp'));
  const out=createCanvas(384,204), frame=out.getContext('2d');
  const enc=new GifEncoder(out.width,out.height,{ repeat:0,quality:10 });
  for(let i=0;i<24;i++) {
    const t=tau*i/24;
    c.save();c.filter='blur(3px)';c.drawImage(art,0,0,w,h);c.restore();
    c.fillStyle='#090522dd';c.fillRect(0,0,w,h);
    text(c,'RAPTOR    /    TOKYO NEON',240,22,13,'#83eeff');
    for(let k=0;k<3;k++) {
      const x=90+150*k, phase=t*2+k*2;
      const height=1-Math.pow(2*((phase/tau)%1)-1,2);
      c.fillStyle='#020119aa';c.beginPath();c.ellipse(x,190,44-13*height,9,0,0,tau);c.fill();
      cube(c,x,143-46*height,t,k*1.2,['#37dfff','#d9aeff','#ff67d0'][k]);
    }
    text(c,'ĐANG LẮC XÚC XẮC',240,228,21);
    frame.drawImage(canvas,0,0,out.width,out.height);
    const top=i?23:0, height=i?148:out.height;
    enc.addFrame(new Uint8Array(frame.getImageData(0,top,out.width,height).data.buffer),out.width,height,{top,delay:60});
  }
  fs.writeFileSync(path.join(dir,'rolling.gif'),enc.finish());
}
build().catch(e=>{console.error(e);process.exitCode=1;});
