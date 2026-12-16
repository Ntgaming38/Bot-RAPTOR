// Chỉ đọc hai loại GIF nội bộ do FFmpeg và @napi-rs/canvas tạo.
// Mỗi pha chỉ mã hóa lại khung đầu. Các khung sau đã nén sẵn,
// chỉ cập nhật vùng bát đĩa và giữ nguyên hai cửa cùng lịch sử.
const fs=require('node:fs');
const path=require('node:path');
const {GifEncoder,loadImage}=require('@napi-rs/canvas');
const file=path.join(__dirname,'../../assets/casino/rolling.gif');
const {left,top}=require('./scene').motion;
const delay={open:8,rolling:4}; // Đơn vị 1/100 giây.
let motion;

function paletteSize(flags) {
  return flags&128 ? 3*(2<<(flags&7)) : 0;
}
function frames(gif) {
  const result=[];
  let pos=13+paletteSize(gif[10]),control;
  while(pos<gif.length && gif[pos]!==0x3b) {
    if(gif[pos]===0x21) {
      if(gif[pos+1]===0xf9) control=pos;
      pos+=2;
    } else if(gif[pos]===0x2c && control!==undefined) {
      result.push({control,image:pos});
      pos+=11+paletteSize(gif[pos+9]); // Mô tả, bảng màu cục bộ và mã LZW.
      control=undefined;
    } else throw new Error('Khối GIF Tài Xỉu không hợp lệ');
    while(gif[pos]) pos+=1+gif[pos];
    pos++;
  }
  if(!result.length || gif[pos]!==0x3b) throw new Error('Ảnh Tài Xỉu thiếu khung');
  return result;
}

function prepare() {
  if(motion) return motion;
  const fast=fs.readFileSync(file);
  const list=frames(fast);
  if(list.length<2) throw new Error('Thiếu hoạt ảnh bát đĩa');
  const slow=Buffer.from(fast);
  for(const {control} of list) slow.writeUInt16LE(delay.open,control+4);
  function tail(data) {
    const buf=Buffer.from(data);
    for(const {image} of list.slice(1)) {
      buf.writeUInt16LE(left+buf.readUInt16LE(image+1),image+1);
      buf.writeUInt16LE(top+buf.readUInt16LE(image+3),image+3);
    }
    return buf.subarray(list[1].control);
  }
  motion={slow,fast,header:fast.subarray(0,list[0].control),open:tail(slow),rolling:tail(fast)};
  return motion;
}

function forWeb(rolling) {
  const {fast,slow}=prepare();
  return rolling?fast:slow;
}
function poster() { return loadImage(prepare().fast); }
function board(canvas,phase) {
  const parts=prepare();
  const {width,height}=canvas;
  const enc=new GifEncoder(width,height,{repeat:0,quality:16});
  const {data}=canvas.getContext('2d').getImageData(0,0,width,height);
  enc.addFrame(new Uint8Array(data.buffer),width,height,{delay:delay[phase]*10});
  const first=enc.finish();
  const [{control,image}]=frames(first);
  // Khung đầu có bảng màu riêng. Các khung sau dùng bảng màu của GIF gốc.
  if(!(first[image+9]&128)) throw new Error('Khung đầu GIF thiếu bảng màu riêng');
  const header=Buffer.from(parts.header);
  header.writeUInt16LE(width,6);
  header.writeUInt16LE(height,8);
  return Buffer.concat([header,first.subarray(control,-1),parts[phase]]);
}

module.exports={left,top,poster,board,forWeb,frames};
