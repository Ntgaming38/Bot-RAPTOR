// Tokyo Arcade. Chụp trạng thái trước khi tải ảnh để tiêu đề, tiến độ và
// các nút vẫn chỉ cùng một bài nếu bài kế tiếp bắt đầu trong lúc vẽ.
const { QueueRepeatMode } = require('discord-player');
const { trackTitle, upcomingOf } = require('./helpers');

const cyan = '#73f7fe', pink = '#fc78c7';
const idle = 'Hôm nay nghe gì?';
const hint = 'Vào voice rồi bấm Tìm bài để nhập tên hoặc link.';
const mode = {
  [QueueRepeatMode.TRACK]: 'Lặp bài',
  [QueueRepeatMode.QUEUE]: 'Lặp hàng chờ',
  [QueueRepeatMode.AUTOPLAY]: 'Tự phát',
};
function clean(value, limit = 180) {
  return String(value ?? '').replace(/\s+/g,' ').trim().slice(0,limit);
}
function snapshot(q) {
  const current = q?.currentTrack;
  if (!current) return { active:false, description:idle + ' ' + hint };
  const t = current.bridgedTrack || current;
  const ts = q.node.getTimestamp?.();
  const title = clean(trackTitle(t)) || 'Bài hát';
  const author = clean(t.author,80) || 'Chưa rõ nghệ sĩ';
  const paused = q.node.isPaused();
  const status = paused ? 'TẠM DỪNG' : 'ĐANG PHÁT';
  const elapsed = ts?.current?.label || '00:00';
  const total = ts?.total?.value ? ts.total.label : t.durationMS && t.duration ? t.duration : 'LIVE';
  const progress = Math.min(100,Math.max(0,Number(ts?.progress) || 0)) / 100;
  const who = current.requestedBy;
  const people = [...(q.channel?.members?.values() || [])].filter(m => !m.user.bot && !m.voice?.deaf).length;
  const listeners = [clean(who?.displayName || who?.username,32), people + ' người nghe'].filter(Boolean).join('  ·  ');
  const waiting = upcomingOf(q);
  const repeats = q.repeatMode === QueueRepeatMode.TRACK ||
    (q.repeatMode === QueueRepeatMode.QUEUE && !waiting.length);
  const next = repeats ? title : waiting.length ? clean(trackTitle(waiting[0])) : 'Chưa có bài';
  const info = [Math.round(q.node.volume ?? 0) + '%', waiting.length + ' bài chờ', mode[q.repeatMode] || 'Tắt lặp'].join('   ·   ');
  const description = [status + ' · ' + title, author + ' · ' + listeners, elapsed + ' / ' + total,
    'Tiếp theo · ' + next, info].join('\n');
  return { active:true, title, author, paused, status, elapsed, total, progress, listeners, next, info, description };
}

async function draw(createCanvas, art, frame) {
  const canvas = createCanvas(1000, frame.active ? 656 : 554);
  const c = canvas.getContext('2d');
  c.scale(2,2);
  c.imageSmoothingQuality = 'high';
  const text = (value,x,y,size,max,color='#fafaff',bold=false) => {
    c.font = size + 'px "' + (bold ? 'InterBold' : 'Inter') + '", sans-serif';
    const chars = Array.from(value);
    if (c.measureText(value).width > max) {
      while (chars.length && c.measureText(chars.join('') + '…').width > max) chars.pop();
      value = chars.join('') + '…';
    }
    c.fillStyle = color;
    c.fillText(value,x,y);
  };
  function rect(x,y,w,h,r,color) {
    c.beginPath(); c.roundRect(x,y,w,h,r); c.fillStyle=color; c.fill();
  }
  function picture(x,y,w,h,side) {
    c.save(); c.beginPath(); c.roundRect(x,y,w,h,13); c.clip();
    c.drawImage(art,art.width-side,0,side,art.height,x,y,w,h);
    c.restore();
  }
  // Giữ độ tương phản cho cả người dùng Discord ở chế độ sáng.
  rect(0,0,500,canvas.height/2,13,'#232329');
  if (!frame.active) {
    picture(0,0,500,167,art.width);
    text(idle,4,211,27,490,'#fafaff',true);
    text(hint,4,250,19,490,'#d5d6dd');
  } else {
    const gradient = c.createLinearGradient(0,0,500,239);
    gradient.addColorStop(0,'#291438'); gradient.addColorStop(.62,'#101532'); gradient.addColorStop(1,'#0a2235');
    rect(0,0,500,239,14,gradient);
    rect(14,15,152,152,15,'#b596ff');
    picture(16,17,148,148,art.height);
    [6,14,18,10,15].forEach((height,i) => {
      const h = frame.paused ? 4 : height;
      rect(185+i*5,32-h/2,3,h,1.5,cyan);
    });
    text(frame.status,218,38,16,263,cyan,true);
    text(frame.title,185,83,27,302,'#fafaff',true);
    text(frame.author,185,116,19,300,'#d6daf3');
    text(frame.listeners,185,149,16,300,'#b8bada');
    const wave = c.createLinearGradient(80,0,420,0);
    wave.addColorStop(0,pink); wave.addColorStop(.6,'#aea0fe'); wave.addColorStop(1,cyan);
    for (let i=0;i<87;i++) {
      const h = 4 + Math.abs(Math.cos(9.5*i)*Math.sin(.27*i))*18 + Math.abs(Math.sin(i*.764))*9;
      rect(81+i*3.9,200-h/2,2.9,h,1.35,i/87<frame.progress ? wave : '#535471');
    }
    text(frame.elapsed,10,206,14,68,'#ffffff',true);
    c.textAlign='right';
    text(frame.total,490,206,14,68,'#ffffff',true);
    c.textAlign='left';
    text('Tiếp theo',4,280,18,100,'#cfd0da');
    text(frame.next,112,280,19,385,'#ffffff',true);
    text(frame.info,4,319,18,490,'#d5d6dd');
  }
  return canvas.encode('webp',86);
}
module.exports = { snapshot, draw };
