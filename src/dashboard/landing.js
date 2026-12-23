const {shell,brand,icon,css,version,esc}=require('./web');
const styles=css('landing');
const scenes=[
  ['arcade','Tokyo Arcade'],['rain','Tokyo Rain'],['tokyo','Shibuya'],['sakura','Anime Sakura'],['gaming','RAPTOR Gaming']
];
const features=[
  ['u','Phòng nhạc','Gửi tên bài hát hoặc đường dẫn vào kênh nhạc. Cả phòng có thể xem hàng chờ, bỏ phiếu qua bài và lưu bài yêu thích.','/play','/queue','/help'],
  ['w','Chào mừng','Chọn kênh đón thành viên, chèn tên và số thứ tự tự động, thêm logo, ảnh lớn và các nút liên kết.','/welcome','/goodbye'],
  ['r','Chọn vai trò','Tạo bảng tự chọn theo trò chơi, sở thích hoặc nhóm nhận tin. Đặt giới hạn và ghi chú cho từng vai trò.','/rolepanel create','/rolepanel add'],
  ['t','Hỗ trợ','Mở kênh riêng giữa thành viên và nhóm hỗ trợ. Phân loại yêu cầu, nhận xử lý và xem đánh giá sau khi đóng.','/ticket setup'],
  ['shield','Kiểm duyệt','Đặt bộ lọc tin nhắn, chặn link đáng ngờ và theo dõi sự kiện trong kênh nhật ký của ban quản trị.','/warn','/timeout'],
  ['x','Cộng đồng','Tặng XP khi trò chuyện hoặc vào phòng thoại. Đặt vai trò thưởng theo cấp độ và tổ chức giveaway.','/rank','/giveaway start']
];

function landing(invite,count) {
  const cta=invite ? `<a class="btn add" href="${esc(invite)}" target="_blank" rel="noopener">${icon('discord')}Thêm vào Discord</a>` : '';
  return shell('RAPTOR · Bot Discord',`<header class="front-nav"><div class="band">
    ${brand}<nav><a href="#features">Tính năng</a><a href="#themes">Giao diện</a><a href="#start">Hướng dẫn</a></nav>
    <a class="btn ghost" href="/dashboard/login">Đăng nhập ${icon('open')}</a>
  </div></header>
  <main>
    <section class="scene" data-scene="arcade" aria-label="Giới thiệu RAPTOR">
      <div class="city"></div>
      <div class="band">
        <div class="intro">
          <span class="edition"><i></i> DISCORD BOT <b>/</b> V${version}</span>
          <h1>RAPTOR<span aria-hidden="true"></span></h1>
          <h2>Một bot cho cả server Discord.</h2>
          <p>Phát nhạc cùng bạn bè, đón thành viên mới và quản lý cộng đồng game của bạn từ một bảng điều khiển.</p>
          <div class="actions">${cta}<a class="btn ghost" href="/dashboard?open=1">Mở Dashboard ${icon('arrow')}</a></div>
        </div>
        <div class="scene-controls">
          <span id="scene-name" aria-live="polite">Tokyo Arcade</span>
          <button type="button" class="square" id="back" aria-label="Giao diện trước">${icon('left')}</button>
          <button type="button" class="square" id="next" aria-label="Giao diện tiếp theo">${icon('right')}</button>
        </div>
      </div>
    </section>
    <div class="band scene-list" id="themes" role="group" aria-label="Đổi hình nền trang giới thiệu">
      ${scenes.map(([id,name],i)=>`<button type="button" data-bg="${id}" aria-pressed="${i===0}"><img alt="" loading="lazy" decoding="async" src="/dashboard/music-art/${id}?size=thumb"><span>${name}</span></button>`).join('')}
    </div>
    <section class="band explore" id="features">
      <div class="sect-title"><h2>Tính năng nổi bật</h2><span>${count?count+' lệnh Discord　·　':''}19 bản xem trước</span></div>
      <div class="features">
        ${features.map(([id,title,desc,...cmd])=>`<article><h3>${icon(id)}${title}</h3><p>${desc}</p><div>${cmd.map(c=>`<code>${c}</code>`).join('')}</div></article>`).join('')}
      </div>
    </section>
    <section class="band begin" id="start">
      <h2>Bắt đầu với RAPTOR</h2>
      <ol><li>Đăng nhập Discord bằng tài khoản có quyền Quản lý máy chủ.</li>
      <li>Chọn server, mời RAPTOR nếu bot chưa có mặt.</li>
      <li>Chọn chức năng, kiểm tra bản xem trước rồi lưu hoặc đăng vào kênh.</li></ol>
      <a class="btn" href="/dashboard?open=1">Chọn server ${icon('arrow')}</a>
    </section>
  </main>
  <footer class="band">${brand}<a href="#features">Tính năng</a><a href="/dashboard?open=1">Dashboard</a></footer>`,
  `<script>
  const scene=document.querySelector('.scene'),options=[...document.querySelectorAll('[data-bg]')];
  let active=0;
  function selectScene(n){
    active=(n+options.length)%options.length;
    const button=options[active];
    scene.dataset.scene=button.dataset.bg;
    const small=window.matchMedia?.('(max-width:760px)').matches;
    scene.querySelector('.city').style.backgroundImage='url(/dashboard/music-art/'+button.dataset.bg+(small?'?size=mobile':'')+')';
    document.getElementById('scene-name').textContent=button.textContent;
    options.forEach((el,i)=>el.setAttribute('aria-pressed',String(i===active)));
    const list=document.getElementById('themes');
    if(list.scrollWidth>list.clientWidth)list.scrollLeft=button.offsetLeft-(list.clientWidth-button.offsetWidth)/2;
  }
  options.forEach((el,i)=>el.onclick=()=>selectScene(i));
  document.getElementById('back').onclick=()=>selectScene(active-1);
  document.getElementById('next').onclick=()=>selectScene(active+1);
  </script>`,styles,'landing');
}
module.exports=landing;
