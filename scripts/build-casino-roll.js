// Dựng trước 25 khung hình 3D. VPS chỉ dùng tệp GIF có sẵn.
// blender -b --factory-startup -noaudio -P scripts/casino-bowl.py -a -- /tmp/raptor-bowl
// node scripts/build-casino-roll.js /tmp/raptor-bowl
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const dir=path.join(__dirname,'../assets/casino');
const tau=Math.PI*2;
const W=640,H=340;
const left=108,top=84,w=424,h=248;
const frames=25;

function glow(c,x,y,r,color) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);g.addColorStop(1,'#10052500');
  c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
}
function skyline(city,logo) {
  const canvas=createCanvas(W,H), c=canvas.getContext('2d');
  c.fillStyle='#0d0a23';c.fillRect(0,0,W,H);
  c.save();c.filter='blur(2px)';c.drawImage(city,-5,-5,W+10,H+10);c.restore();
  c.fillStyle='#0a061dcc';c.fillRect(0,0,W,H);
  glow(c,163,204,169,'#0a71e184');
  glow(c,480,189,180,'#ce06677d');
  glow(c,318,187,180,'#311076bb');
  // Tái sử dụng riêng tiêu đề TÀI XỈU. Không đưa số phiên hoặc mặt xúc xắc vào ảnh.
  const title=createCanvas(352,84), t=title.getContext('2d');
  t.drawImage(logo,225,48,426,105,0,0,352,84);
  t.globalCompositeOperation='destination-in';
  for(const g of [t.createLinearGradient(0,0,0,84),t.createLinearGradient(0,0,352,0)]) {
    for(const [n,v] of [[0,0],[.08,1],[.9,1],[1,0]])g.addColorStop(n,'rgba(0,0,0,'+v+')');
    t.fillStyle=g;t.fillRect(0,0,352,84);
  }
  c.save();c.globalCompositeOperation='screen';c.drawImage(title,144,0);c.restore();
  // Vòng sáng trên mặt bàn và phản chiếu ở hai cạnh đĩa.
  for(const [r,y,alpha] of [[195,292,1],[215,294,.35]]) {
    const stroke=c.createLinearGradient(100,0,540,0);
    stroke.addColorStop(0,'#35edff');stroke.addColorStop(.5,'#b074ff');stroke.addColorStop(1,'#ff40b4');
    c.save();c.globalAlpha=alpha;c.strokeStyle=stroke;c.shadowColor='#d45fff';c.shadowBlur=10;
    c.lineWidth=2;c.beginPath();c.ellipse(320,y,r,36,0,0,tau);c.stroke();c.restore();
  }
  return canvas;
}

async function build(folder) {
  const bg=skyline(await loadImage(path.join(dir,'../music/tokyo.webp')),await loadImage(path.join(dir,'tokyo.webp')));
  const canvas=createCanvas(W,H),c=canvas.getContext('2d');
  const raw=[];
  for(let i=0;i<frames;i++){
    const bowl=await loadImage(path.join(folder,'bowl-'+String(i).padStart(4,'0')+'.png'));
    const t=tau*i/frames;
    c.drawImage(bg,0,0);
    c.save();c.translate(320+8*Math.sin(t*3),291);c.scale(1,.19);
    glow(c,0,0,183,'#040314ff');c.restore();
    // Đốm sáng di chuyển nhẹ, giữ nền ổn định.
    for(let j=0;j<24;j++){
      const a=t*.5+j*2.39996;
      const f=(i/frames+j*.618)%1;
      const x=320+(j%2?1:-1)*(132+58*Math.abs(Math.sin(j*14))+10*Math.sin(t+j));
      const y=270-162*f;
      c.save();c.globalAlpha=Math.sin(Math.PI*f);
      c.fillStyle=j%3?'#ffdca1':j%2?'#ff8bdf':'#61f7ff';
      c.translate(x,y);c.rotate(a);
      const size=j%3?1.4:2.5;
      c.fillRect(-size,-.65,2*size,1.3);c.fillRect(-.65,-size,1.3,2*size);c.restore();
    }
    c.imageSmoothingQuality='high';
    c.drawImage(bowl,left,top,w,h);
    raw.push(Buffer.from(c.getImageData(0,0,W,H).data.buffer));
  }
  // Dùng chung bảng màu cho cả vòng để ánh sáng ổn định, chỉ lưu các điểm ảnh thay đổi.
  execFileSync('ffmpeg',['-v','error','-y','-f','rawvideo','-s',W+'x'+H,'-pix_fmt','rgba','-r','25',
    '-i','pipe:0','-filter_complex','[0:v]split[f][p];[p]palettegen=reserve_transparent=1[pal];[f][pal]paletteuse=dither=none:diff_mode=rectangle',
    '-loop','0',path.join(dir,'rolling.gif')],{input:Buffer.concat(raw),stdio:['pipe','ignore','inherit']});
}
build(process.argv[2]||'/tmp/raptor-bowl').catch(e=>{console.error(e);process.exitCode=1;});
