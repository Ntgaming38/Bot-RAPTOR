// Dựng trước vòng lắc từ 25 khung hình Blender. VPS chỉ cần tệp GIF.
// blender -b --factory-startup -noaudio -P scripts/casino-bowl.py -a -- /tmp/raptor-bowl
// node scripts/build-casino-roll.js /tmp/raptor-bowl
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const dir=path.join(__dirname,'../assets/casino');
const W=640,H=340;

async function build(folder) {
  const canvas=createCanvas(W,H),c=canvas.getContext('2d');
  const raw=[];
  for(let i=0;i<25;i++){
    const bowl=await loadImage(path.join(folder,'bowl-'+String(i).padStart(4,'0')+'.png'));
    c.fillStyle='#fff5df';
    c.fillRect(0,0,W,H);
    // Vầng nắng nhạt phía sau bát. Giữ phần nền ở rìa trùng với mặt giấy.
    for(const [radius,color] of [[148,'#d8ad64'],[141,'#efcc86']]) {
      c.beginPath();c.arc(320,223,radius,Math.PI,2*Math.PI);
      c.lineWidth=2;c.strokeStyle=color;c.stroke();
    }
    const light=c.createLinearGradient(0,90,0,275);
    light.addColorStop(0,'#f4cf88');light.addColorStop(1,'#fff5df');
    c.fillStyle=light;c.beginPath();c.arc(320,223,133,Math.PI,2*Math.PI);c.fill();
    // Bóng đĩa trên mặt bàn.
    c.save();
    c.translate(320,307);c.scale(1,.138);
    const shadow=c.createRadialGradient(0,0,0,0,0,205);
    shadow.addColorStop(0,'#602906b0');shadow.addColorStop(.62,'#60290661');shadow.addColorStop(1,'#60290600');
    c.fillStyle=shadow;c.fillRect(-205,-205,410,410);c.restore();
    c.imageSmoothingQuality='high';
    c.drawImage(bowl,85,63,470,275);
    raw.push(Buffer.from(c.getImageData(0,0,W,H).data.buffer));
  }
  // Bảng màu chung, từ khung thứ hai chỉ lưu vùng thay đổi.
  execFileSync('ffmpeg',['-v','error','-y','-f','rawvideo','-s',W+'x'+H,'-pix_fmt','rgba','-r','25',
    '-i','pipe:0','-filter_complex','[0:v]split[f][p];[p]palettegen=max_colors=160:reserve_transparent=1[pal];[f][pal]paletteuse=dither=none:diff_mode=rectangle',
    '-loop','0',path.join(dir,'rolling.gif')],{input:Buffer.concat(raw),stdio:['pipe','ignore','inherit']});
}
build(process.argv[2]||'/tmp/raptor-bowl').catch(e=>{console.error(e);process.exitCode=1;});
