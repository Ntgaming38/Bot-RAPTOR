// Dựng trước vòng lắc từ 25 khung hình Blender. VPS chỉ cần tệp GIF.
// blender -b --factory-startup -noaudio -P scripts/casino-bowl.py -a -- /tmp/raptor-bowl
// node scripts/build-casino-roll.js /tmp/raptor-bowl
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {motion,background}=require('../src/casino/scene');
const dir=path.join(__dirname,'../assets/casino');
const {width:W,height:H,left,top}=motion;

async function build(folder) {
  const canvas=createCanvas(W,H),c=canvas.getContext('2d');
  const surface=await loadImage(path.join(dir,background));
  const raw=[];
  for(let i=0;i<25;i++){
    const bowl=await loadImage(path.join(folder,'bowl-'+String(i).padStart(4,'0')+'.png'));
    // Cùng màu sơn và vị trí với khung đầu để không lộ mép khi đĩa di chuyển.
    c.drawImage(surface,-left,-top);
    c.save();
    c.translate(320,303);c.scale(1,.148);
    const shadow=c.createRadialGradient(0,0,0,0,0,217);
    shadow.addColorStop(0,'#160202ea');shadow.addColorStop(.64,'#260204bb');shadow.addColorStop(1,'#26020400');
    c.fillStyle=shadow;c.fillRect(-217,-217,434,434);c.restore();
    c.imageSmoothingQuality='high';
    c.drawImage(bowl,85,61,470,275);
    raw.push(Buffer.from(c.getImageData(0,0,W,H).data.buffer));
  }
  // Bảng màu chung, từ khung thứ hai chỉ lưu vùng thay đổi.
  execFileSync('ffmpeg',['-v','error','-y','-f','rawvideo','-s',W+'x'+H,'-pix_fmt','rgba','-r','25',
    '-i','pipe:0','-filter_complex','[0:v]split[f][p];[p]palettegen=max_colors=192:reserve_transparent=1[pal];[f][pal]paletteuse=dither=none:diff_mode=rectangle',
    '-loop','0',path.join(dir,'rolling.gif')],{input:Buffer.concat(raw),stdio:['pipe','ignore','inherit']});
}
build(process.argv[2]||'/tmp/raptor-bowl').catch(e=>{console.error(e);process.exitCode=1;});
