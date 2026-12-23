const ops=require('./operationsView');
const chooser = require('./chooser');
const navigation = require('./navigation');
const overview = require('./overview');
const { shell,esc,normalize,icon } = require('./web');
const frontPage = require('./landing');
let cmdCount = 0;
function setCmdCount(n) { if (Number.isFinite(n) && n>0) cmdCount=n; }
function inviteUrl(gid) {
  const config = require('../config');
  if (!config.clientId) return null;
  const url = new URL('https://discord.com/oauth2/authorize');
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('permissions', '8');
  url.searchParams.set('scope', 'bot applications.commands');
  if (gid) {
    url.searchParams.set('guild_id', gid);
    url.searchParams.set('disable_guild_select', 'true');
  }
  return url.href;
}

function landing(invite = inviteUrl()) { return frontPage(invite,cmdCount); }

function login() {
  return landing(null);
}

function home(user, guilds) {
  return shell('Chọn server', chooser.html(user, guilds)+`<div class="owner-tools"><details id="bot-profile" class="card" style="display:none;margin-bottom:14px"><summary>🤖 Hồ sơ bot</summary><div style="display:flex;gap:12px;align-items:center;margin-bottom:10px"><img id="bp-avatar" alt="" style="width:56px;height:56px;border-radius:50%;background:#22242b;object-fit:cover"><div><b id="bp-name"></b><br><span class="mut" id="bp-tag"></span></div></div><div><label>Tên bot trên Discord</label><input id="bp-username" maxlength="32"></div><div><label>Link ảnh đại diện mới (https — để trống = giữ ảnh cũ)</label><input id="bp-avatar-url" type="url" placeholder="https://..."></div><div><label>Hoặc tải ảnh từ máy lên (PNG/JPG/GIF/WebP, tối đa 8MB — nếu chọn file thì file được ưu tiên hơn link)</label><input type="file" id="bp-avatar-file" accept="image/*"></div><button id="bp-save">Lưu hồ sơ bot</button><p class="mut">Chỉ chủ bot mới thấy mục này. Tên/ảnh áp dụng cho bot ở MỌI server. Discord giới hạn số lần đổi trong giờ — đừng đổi liên tục.</p></details><details id="owner-grants" class="card" style="display:none;margin-bottom:14px"><summary>🔑 Cấp quyền đổi biệt danh bot</summary><p class="mut">Quyền đi theo NGƯỜI: nhập ID Discord của admin được cấp — chỉ đúng tài khoản đó mới đặt được biệt danh cho bot (trong trang server → mục Tên bot), admin khác cùng server không đổi được. Cách lấy ID: trong Discord bật Cài đặt → Nâng cao → Chế độ nhà phát triển, rồi chuột phải vào người dùng → Sao chép ID người dùng. Thu hồi = người đó mất quyền ngay.</p><div class="row"><input id="og-userid" placeholder="ID Discord của người được cấp (17–20 số)" style="flex:1"><input id="og-note" placeholder="Ghi chú: ai / server nào..." style="flex:1"></div><div class="row"><button id="og-create" style="margin:0">Cấp quyền</button></div><div id="og-list" style="margin-top:10px"></div></details><details id="music-diag" class="card" style="display:none;margin-bottom:14px"><summary>🩺 Lỗi nhạc gần đây</summary><div id="md-list"><p class="mut">Đang tải...</p></div><p class="mut">Chỉ chủ bot mới thấy mục này. Bot ghi lỗi phát nhạc xuống máy chủ (bền qua restart) vì Console Botkeep không giữ log runtime — mở mục này sau khi có bài lỗi để xem nguyên nhân.</p></details></div></main>`, `<script>${chooser.script}
function ogRender(list){
  var el=document.getElementById('og-list'); if(!el)return;
  if(!list.length){el.innerHTML='<p class=mut>Chưa cấp quyền cho ai.</p>';return}
  el.innerHTML=list.map(function(g){
    var when=new Date(g.createdAt).toLocaleDateString('vi-VN');
    var note=String(g.note||'').replace(/</g,'&lt;');
    return '<div class=row style="padding:6px 0;border-bottom:1px solid #e8eaee"><span style="flex:1">👤 <b>'+g.userId+'</b> <span class=mut>'+note+' • cấp '+when+'</span></span><button class=ghost data-u="'+g.userId+'" style="margin:0;padding:4px 10px">Thu hồi</button></div>';
  }).join('');
  el.querySelectorAll('button[data-u]').forEach(function(b){b.onclick=async()=>{if(!confirm('Thu hồi quyền đổi biệt danh của user '+b.dataset.u+'?'))return;try{await fetch('/dashboard/api/owner/grants/'+b.dataset.u,{method:'DELETE'});toast('Đã thu hồi quyền');ogLoad()}catch(e){toast('Lỗi thu hồi')}}});
}
function ogLoad(){fetch('/dashboard/api/owner/grants').then(r=>{if(!r.ok)throw 0;return r.json()}).then(list=>{var c=document.getElementById('owner-grants');if(c)c.style.display='';ogRender(list)}).catch(()=>{})}
ogLoad();
var ogBtn=document.getElementById('og-create');
if(ogBtn)ogBtn.onclick=async()=>{try{var r=await fetch('/dashboard/api/owner/grants',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:document.getElementById('og-userid').value,note:document.getElementById('og-note').value})});var j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||('HTTP '+r.status));document.getElementById('og-userid').value='';document.getElementById('og-note').value='';toast('Đã cấp quyền cho user '+j.userId);ogLoad()}catch(e){toast('Lỗi: '+e.message)}};
</script><script>
fetch('/dashboard/api/bot/profile').then(r=>r.json()).then(d=>{
  if(!d||!d.canEdit)return;
  var card=document.getElementById('bot-profile'); if(!card)return;
  card.style.display='';
  document.getElementById('bp-avatar').src=d.avatarUrl||'';
  document.getElementById('bp-name').textContent=d.username||'';
  document.getElementById('bp-tag').textContent=d.tag||'';
  document.getElementById('bp-username').value=d.username||'';
  var fileEl=document.getElementById('bp-avatar-file');
  var avatar=document.getElementById('bp-avatar'),avatarLink=document.getElementById('bp-avatar-url');
  var localImage=null,savedAvatar=d.avatarUrl||'';
  avatar.referrerPolicy='no-referrer';
  function previewAvatar(){
    if(localImage){URL.revokeObjectURL(localImage);localImage=null}
    var file=fileEl?.files?.[0],link=avatarLink.value.trim();
    if(file)localImage=URL.createObjectURL(file);
    avatar.src=localImage || (link.startsWith('https://')?link:savedAvatar);
  }
  if(fileEl)fileEl.onchange=previewAvatar;
  avatarLink.addEventListener('input',previewAvatar);
  document.getElementById('bp-username').oninput=e=>document.getElementById('bp-name').textContent=e.target.value || d.username;
  document.getElementById('bp-save').onclick=async()=>{
    try{
      var changed=[];
      var file=fileEl&&fileEl.files&&fileEl.files[0];
      if(file){
        if(file.size>8*1024*1024)throw new Error('Ảnh quá lớn (tối đa 8MB)');
        var ra=await fetch('/dashboard/api/bot/avatar',{method:'PUT',headers:{'Content-Type':file.type||'application/octet-stream'},body:file});
        var ja=await ra.json().catch(()=>({}));
        if(!ra.ok)throw new Error(ja.error||('HTTP '+ra.status));
        changed.push('ảnh đại diện');
        if(ja.avatarUrl){savedAvatar=ja.avatarUrl;avatar.src=ja.avatarUrl;}
        fileEl.value='';
      }
      var body={username:document.getElementById('bp-username').value,avatarUrl:file?'':document.getElementById('bp-avatar-url').value};
      var r=await fetch('/dashboard/api/bot/profile',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      var j=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(j.error||('HTTP '+r.status));
      if(j.changed&&j.changed.length)changed=changed.concat(j.changed);
      if(j.avatarUrl)savedAvatar=j.avatarUrl;
      else if(body.avatarUrl.startsWith('https://'))savedAvatar=body.avatarUrl;
      document.getElementById('bp-name').textContent=j.username||'';
      document.getElementById('bp-tag').textContent=j.tag||'';
      document.getElementById('bp-avatar-url').value='';previewAvatar();
      toast(changed.length?('Đã đổi '+changed.join(' + ')+' của bot'):'Không có gì thay đổi');
    }catch(e){toast('Lỗi: '+e.message)}
  };
}).catch(()=>{});
</script><script>
function mdRender(list){
  var el=document.getElementById('md-list'); if(!el)return;
  if(!list.length){el.innerHTML='<p class=mut>Chưa có lỗi nào được ghi.</p>';return}
  el.innerHTML=list.map(function(e){
    var when=new Date(e.ts).toLocaleString('vi-VN');
    var title=String(e.title||'(không rõ bài)').replace(/</g,'&lt;');
    var detail=String(e.detail||'').replace(/</g,'&lt;');
    return '<div style="padding:6px 0;border-bottom:1px solid #e8eaee"><b>'+title+'</b> <span class=mut>'+when+' • '+e.type+'</span>'+(detail?('<br><span class=mut>'+detail+'</span>'):'')+'</div>';
  }).join('');
}
fetch('/dashboard/api/owner/music-diag').then(r=>{if(!r.ok)throw 0;return r.json()}).then(list=>{var c=document.getElementById('music-diag');if(c)c.style.display='';mdRender(list)}).catch(()=>{});
</script>`,chooser.styles);
}

function guild(gid, user) {
  return shell('Quản lý server', `${navigation.html(gid,user)}
<main id="main">${require('./studio').style}
<div class="pagehead" hidden><a id="page-server" href="/dashboard"></a><h1></h1><p></p></div>
<div id="p-nick" class="card" style="display:none"><h2>🏷️ Tên bot trong server này</h2>
<p class="mut">Đây là <b>biệt danh</b> của bot riêng trong server này — tên gốc <b id="nk-username">RAPTOR</b> và các server khác không đổi. Quyền đổi biệt danh do chủ bot cấp theo từng tài khoản Discord: chỉ người được cấp mới đổi được.</p>
<div id="nk-state" class="mut">Đang tải...</div>
<div id="nk-locked" style="display:none"><p class="mut">🔒 Tài khoản của bạn chưa được cấp quyền. Gửi ID Discord của bạn cho chủ bot để được cấp quyền — ID của bạn: <b id="nk-myid"></b> (bấm vào để copy).</p></div>
<div id="nk-form" style="display:none"><label>Biệt danh của bot trong server này</label><div class="row"><input id="nk-name" maxlength="32" style="flex:1"><button id="nk-save" style="margin:0">Lưu biệt danh</button></div><button class="ghost" id="nk-reset">Gỡ biệt danh (về tên gốc)</button><p class="mut">Nếu lưu báo thiếu quyền: cấp quyền "Change Nickname" cho role của bot trong Cài đặt server → Roles.</p></div>
</div>
<div id="p-w" class="card"><h2>Tin nhắn chào mừng</h2>
<div class="grid"><div><label>Kênh chào mừng</label><select id="w-channel"></select></div><div><label>Tiêu đề (VD: By RAPTOR)</label><input id="w-title" maxlength="100" placeholder="Để trống = theo tên server"></div>
</div><div class="grid"><div><label>Kênh chọn role ✅</label><select id="w-role"></select></div><div><label>Kênh luật</label><select id="w-rules"></select></div>
<div><label>Kênh thông báo 🔊</label><select id="w-ann"></select></div><div><label>Kênh chat 💬</label><select id="w-chat"></select></div>
</div><div class="grid"><div><label>Logo góc phải · link ảnh</label><input id="w-image" placeholder="Để trống = logo RAPTOR"></div><div><label>Màu viền</label><input id="w-color" type="color" value="#ff4d9d" style="height:40px;padding:2px"></div>
<div><label>Ảnh lớn phía dưới · link ảnh</label><input id="w-banner" placeholder="https://..."></div><div><label>Gạch cầu vồng 🌈</label><select id="w-rainbow"><option value="1">Bật</option><option value="0">Tắt</option></select></div>
<div><label>Cảm xúc (cách nhau bằng dấu phẩy)</label><input id="w-reactions" placeholder="🔥,✅"></div><div><label>Role khi vào server</label><select id="w-autorole"></select></div></div>
<div><label>Lời chào (để trống để dùng mẫu có sẵn)</label><textarea id="w-desc" maxlength="2000" placeholder="➔ Chào mừng {member} đã tham gia {server}..."></textarea></div>
<div class="grid"><div><label>Ảnh card chào mừng tự vẽ</label><select id="w-card"><option value="1">Bật</option><option value="0">Tắt</option></select></div><div><label>Gửi tin chào qua DM nữa</label><select id="w-dm"><option value="0">Tắt</option><option value="1">Bật</option></select></div></div>
<div><label>Role cấp khi bấm nút đồng ý luật (trống = không có nút)</label><select id="w-accept"></select></div>
<div><label>Nút link dưới tin chào (<span id="w-bcount">0</span>/4 — chữ + link https)</label><div id="w-btns"></div></div>
<div class="grid"><div><label>Chữ nút mới</label><input id="w-btn-label" maxlength="80"></div><div><label>Link https</label><input id="w-btn-url" placeholder="https://..."></div></div>
<div><button class="ghost" id="w-btn-add" style="margin-top:0">+ Thêm nút</button></div>
<button id="w-save">Lưu</button><button class="ghost" id="w-test">Gửi thử lên Discord</button>
</div>
<div id="p-l" class="card" style="display:none"><h2>Bảng xếp hạng</h2>
<div class="grid"><div><label>Kênh đăng BXH</label><select id="l-channel"></select></div><div><label>Top mấy</label><input id="l-limit" type="number" min="3" max="25" value="10"></div></div>
<button id="l-save">Lưu và cập nhật BXH</button><button class="ghost" id="l-refresh">Cập nhật ngay</button><p class="mut">Bot tự sửa tin BXH mỗi 10 phút.</p></div>
<div id="p-x" class="card" style="display:none"><h2>Level / XP</h2>
<div class="grid"><div><label for="x-on">Hệ thống cấp độ</label><select id="x-on"><option value="0">Tắt</option><option value="1">Bật</option></select></div>
<div><label for="x-channel">Kênh thông báo lên cấp</label><select id="x-channel"><option value="">Không gửi thông báo</option></select></div></div>
<p class="mut">Mặc định tắt cả XP chat và XP thoại. Khi bật, bot chỉ báo lên cấp trong kênh đã chọn.</p>
<div class="grid"><div><label>XP mỗi tin (tối thiểu)</label><input id="x-min" type="number" min="1" max="100" value="15"></div><div><label>XP mỗi tin (tối đa)</label><input id="x-max" type="number" min="1" max="100" value="25"></div>
<div><label>Chống spam: mỗi bao nhiêu giây mới tính XP</label><input id="x-cd" type="number" min="0" max="3600" value="60"></div><div><label for="x-msg">Thông báo khi lên cấp</label><select id="x-msg"><option value="1">Bật</option><option value="0">Tắt</option></select></div>
<div><label>XP thoại</label><select id="x-vc-on"><option value="1">Bật</option><option value="0">Tắt</option></select></div><div><label>XP mỗi phút ở kênh voice</label><input id="x-vc-xp" type="number" min="0" max="1000" value="10"></div></div>
<h3>Role thưởng theo cấp</h3><p class="mut">Đạt mốc level thì tự nhận role. Tối đa 25 mốc.</p><div id="x-roles"></div>
<div class="row"><input id="x-role-lv" type="number" min="1" max="999" placeholder="Cấp" aria-label="Cấp nhận thưởng" style="max-width:105px"><select id="x-role-role" aria-label="Vai trò thưởng"></select><button class="ghost" id="x-role-add" style="margin:0">Thêm mốc</button></div>
<button id="x-save">Lưu</button></div>
<div id="p-m" class="card" style="display:none"><h2>Kiểm duyệt & Log</h2>
<div><label>Từ cấm (cách nhau dấu phẩy) — bot tự xóa tin chứa từ này</label><input id="m-words" placeholder="vd: dm, cc, xxx"></div>
<div><label>Kênh log (xóa/sửa tin, vào/ra, voice, ticket...)</label><select id="m-log"></select></div>
<button id="m-save">Lưu</button></div>
<div id="p-t" class="card" style="display:none"><h2>Ticket (chi tiết)</h2>
<div class="grid"><div><label>Category chứa kênh ticket</label><select id="k-cat"></select></div><div><label>Role staff (xem mọi ticket)</label><select id="k-staff"></select></div></div>
<div><label>Logo góc phải · link ảnh</label><input id="k-img" placeholder="Để trống = không có ảnh"></div>
<div><label>Tiêu đề bảng panel</label><input id="k-title" maxlength="100" placeholder="🎫 Bạn cần hỗ trợ - hãy mở ticket!"></div>
<div><label>Nội dung bảng panel</label><textarea id="k-desc" maxlength="2000" placeholder="Để trống = mẫu mặc định"></textarea></div>
<div class="grid"><div><label>Nút Nhận ticket</label><select id="k-claim"><option value="1">Hiện</option><option value="0">Ẩn</option></select></div><div><label>Nút Lịch sử</label><select id="k-trans"><option value="1">Hiện</option><option value="0">Ẩn</option></select></div></div>
<div class="grid"><div><label>Đánh giá sao khi đóng</label><select id="k-rate"><option value="1">Bật</option><option value="0">Tắt</option></select></div><div><label>Tự xóa kênh sau khi đóng (giây, 0–600)</label><input id="k-delay" type="number" min="0" max="600" value="5"></div></div>
<div class="grid"><div><label>Chế độ đóng</label><select id="k-mode"><option value="delete">Xóa kênh</option><option value="archive">Lưu trữ (mở lại được)</option></select></div><div><label>Category lưu trữ</label><select id="k-arch"></select></div></div>
<div class="grid"><div><label>Tự đóng khi im lặng (giờ, 0 = tắt)</label><input id="k-auto" type="number" min="0" max="720" value="0"></div><div><label>Priority mặc định</label><select id="k-prio"><option value="low">🟢 Low</option><option value="medium">🟡 Medium</option><option value="high">🔴 High</option><option value="urgent">⛔ Urgent</option></select></div></div>
<div><label>Blacklist chặn tạo ticket (<span id="k-blcount">0</span>)</label><div id="k-bl"></div></div>
<div class="grid"><div><label>ID user cần chặn</label><input id="k-bl-id" placeholder="123..."></div><div><label>Lý do</label><input id="k-bl-why" maxlength="300"></div></div>
<div><button class="ghost" id="k-bladd" style="margin-top:0">+ Chặn</button> <button class="ghost" id="k-stats">📊 Xem thống kê</button></div>
<div id="k-statsout" class="mut"></div>
<div><label>Các loại ticket (<span id="k-count">0</span>/10)</label><div id="k-types"></div></div>
<div class="grid"><div><label>Tên loại mới</label><input id="k-add-label" maxlength="25"></div><div><label>Mô tả ngắn</label><input id="k-add-desc" maxlength="100"></div></div>
<div class="grid"><div><label>Emoji</label><input id="k-add-emoji" maxlength="50" placeholder="🎫"></div><div><label>&nbsp;</label><button class="ghost" id="k-add" style="margin-top:0">+ Thêm loại</button></div></div>
<button id="k-save">Lưu</button><p class="mut">Áp dụng cho ticket mở mới và bảng panel gửi mới (dùng <b>/ticket setup</b> trong Discord).</p>
</div>
<div id="p-a" class="card" style="display:none"><h2>Bảng thông báo</h2>
<div><label>Kênh đăng bảng</label><select id="a-channel"></select></div>
<div><label>Tiêu đề</label><input id="a-title" placeholder="📢 THÔNG BÁO"></div>
<div><label>Nội dung (biến {server} {members} — nhiều tin thì tách nhau bằng 1 dòng --- )</label><textarea id="a-text" maxlength="2000" placeholder="Server sẽ bảo trì lúc 22:00&#10;---&#10;Nhớ đọc luật trước khi chat"></textarea></div>
<div><label>Xoay tin mỗi mấy phút (0 = tĩnh, chỉ hiện tin đầu)</label><input id="a-min" type="number" min="0" max="1440" value="0"></div>
<div><label>Màu viền</label><input id="a-color" type="color" value="#5865f2" style="height:40px;padding:2px"></div>
<button id="a-save">Lưu và đăng bảng</button><button class="ghost" id="a-test">Đăng lại tin đầu</button>
</div>
<div id="p-s" class="card" style="display:none"><h2>Trạng thái server</h2>
<p class="mut">Bảng embed tự sửa tin 24/24 trong kênh text: tổng thành viên · đang online · offline · số bot · đang voice.</p>
<div><label>Kênh text chứa bảng (để trống = chưa bật)</label><select id="s-board-ch"></select></div>
<div><label>Chu kỳ cập nhật (giây, 30–3600; mặc định 60)</label><input id="s-board-int" type="number" min="30" max="3600" step="10"></div>
<div id="s-board-state" class="mut" style="margin:8px 0"></div>
<button class="ghost" id="s-board-post">📌 Đăng / cập nhật bảng ngay</button><button class="ghost" id="s-board-off">Tắt bảng (xóa tin)</button><p class="mut">Bảng hiển thị: tổng thành viên · đang online · offline · số bot · đang voice. Tin bị xóa thì bot tự đăng lại. Người ẩn trạng thái (invisible) tính là offline.</p></div>
<div id="p-r" class="card" style="display:none">${require('./roleEditor').html}
<details><summary>Role theo link mời</summary>
<p class="mut">Thành viên vào server bằng link mời nào thì tự nhận role tương ứng. Xem số lượt mời bằng lệnh <b>/invites</b>.</p>
<label class="chk"><input type="checkbox" id="inv-on"> Bật role theo link mời</label>
<div id="inv-rules"></div>
<button class="ghost" id="inv-add">+ Thêm quy tắc</button>
<div><label>Các link mời hiện có của server</label><div id="inv-list" class="mut">Đang tải...</div></div>
<div><label>Top người mời</label><div id="inv-stats" class="mut">Chưa có dữ liệu.</div></div>
<button id="inv-save">Lưu role theo link mời</button>
</details>
<details><summary>Cấp role tạm thời</summary><div><label>Cấp role tạm thời (tự gỡ khi hết hạn)</label></div>
<div class="grid"><div><label>User ID</label><input id="r-tmp-user" placeholder="123..."></div><div><label>Role</label><select id="r-tmp-role"></select></div></div>
<div class="grid"><div><label>Thời gian (VD: 30m, 2h, 1d)</label><input id="r-tmp-dur" placeholder="2h"></div><div><label>&nbsp;</label><button class="ghost" id="r-tmp-add" style="margin-top:0">Cấp tạm</button></div></div>
<div id="r-tmp-list" class="mut"></div>
</details></div>
<div id="p-g" class="card" style="display:none"><h2>Tin nhắn tạm biệt</h2>
<div><label id="lb-g">Kênh gửi tin tạm biệt</label><select id="g-channel"></select></div>
<div><label>Tiêu đề</label><input id="g-title" maxlength="100" placeholder="👋 Tạm biệt"></div>
<div><label>Nội dung (biến {user} {tag} {server} {members})</label><textarea id="g-text" maxlength="2000" placeholder="👋 {user} vừa rời {server}. Hẹn gặp lại!"></textarea></div>
<div><label>Ảnh (trống = avatar người rời)</label><input id="g-image" placeholder="https://..."></div>
<div><label>Màu viền</label><input id="g-color" type="color" value="#ed4245" style="height:40px;padding:2px"></div>
<button id="g-save">Lưu</button><button class="ghost" id="g-test">Gửi thử lên Discord</button>
</div>
<div id="p-o" class="card" style="display:none"><h2>Nhật ký hoạt động</h2>
<div><label>Kênh nhận log</label><select id="o-channel"></select></div>
<div><label>Không thấy kênh? Dán ID kênh (chuột phải kênh → Sao chép ID)</label><input id="o-logid" placeholder="123..."></div>
<div><label>Bật/tắt từng loại</label><div id="o-types" class="grid"></div></div>
<button id="o-save">Lưu</button><p class="mut">Log nào tắt thì bot bỏ qua luôn, khỏi spam.</p></div>
${require('./musicView').html}
<div id="p-ai" class="card" style="display:none"><h2>Trò chuyện với RAPTOR</h2>
${ops.html}
<label class="chk"><input type="checkbox" id="ai-on"> Bật AI Chat</label>
<p class="mut">Trò chuyện miễn phí · 0 Coin mỗi tin. Trong kênh đã chọn, RAPTOR trả lời mà không cần tag. Ở kênh khác, bot im lặng.</p>
<div class="grid">
<div><label for="ai-channel">Kênh trò chuyện</label><select id="ai-channel"></select></div>
<div><label for="ai-provider">Nguồn trả lời</label><select id="ai-provider"><option value="local">Trên VPS · Không phí API</option></select></div>
</div>
<p class="mut" id="ai-keystate" role="status"></p>
<p class="mut" id="ai-progress" hidden role="status"></p>
<div id="ai-compare-box" hidden>
<p class="mut">Thử lần lượt Qwen3 1.7B và 4B Instruct. Tải thêm tối đa 3,86 GB. RAPTOR sẽ dùng 1.7B nếu đang chạy 0.6B và bản mới vượt qua kiểm tra.</p>
<button id="ai-compare" type="button">Thử 1.7B và 4B</button>
</div>
<div id="ai-switch" hidden>
<label for="ai-size">Mô hình dùng chung trên VPS</label>
<select id="ai-size"></select>
<p class="mut">1.7B ưu tiên tốc độ. 4B có thể trả lời kỹ hơn nhưng mất nhiều thời gian hơn. Đổi mô hình áp dụng cho mọi server dùng AI cục bộ.</p>
<button id="ai-apply" type="button">Đổi mô hình</button>
</div>
<div id="ai-setup" hidden>
<p class="mut">Cài Qwen3 0.6B cho các server dùng AI trên VPS. Tải một lần khoảng 547 MB, dùng khoảng 0,8–1 GB RAM khi trả lời. Mô hình nhỏ có thể trả lời sai.</p>
<button id="ai-install" type="button">Cài Qwen trên VPS</button>
</div>
<div id="ai-bridgestate" class="mut" hidden></div>
<div id="ai-model-box" hidden><label for="ai-model">Mô hình Gemini</label><input id="ai-model" maxlength="60" placeholder="Mặc định của chủ bot"></div>
<h3>Hội thoại</h3>
<div><label for="ai-tone">Cách trò chuyện</label><select id="ai-tone"><option value="friendly">Thân thiện</option><option value="playful">Hài hước</option><option value="formal">Chuyên nghiệp</option></select></div>
<label class="chk"><input type="checkbox" id="ai-memory" checked> Ghi nhớ riêng từng người trong kênh</label>
<p class="mut">Sau 30 phút im lặng, bot quên ngữ cảnh. Nhắn “quên mình đi” để xóa sớm. Tin nhắn trên Discord vẫn được giữ.</p>
<label class="chk"><input type="checkbox" id="ai-actions" checked> Điều khiển RAPTOR bằng tin nhắn</label>
<p class="mut">Thử “Mở nhạc Sơn Tùng đi”, “Hôm nay tôi điểm danh chưa?” hoặc “Ai đang đứng đầu bảng xếp hạng?”. Số dư chỉ hiện cho người hỏi sau khi bấm nút.</p>
<div><label for="ai-persona">Hướng dẫn riêng cho mô hình</label><textarea id="ai-persona" rows="3" maxlength="1000" placeholder="Ví dụ, xưng mình, gọi thành viên là bạn và trả lời ngắn gọn."></textarea></div>
<button id="ai-save">Lưu AI Chat</button></div>
<div id="p-v" class="card" style="display:none"><h2>Giveaway mặc định</h2>
<div><label>Kênh đăng giveaway mặc định</label><select id="v-channel"></select></div>
<div class="grid"><div><label>Số người thắng mặc định</label><input id="v-winners" type="number" min="1" max="20" value="1"></div><div><label>Thời gian mặc định (VD: 10m, 1h, 1d)</label><input id="v-duration" value="10m"></div></div>
<button id="v-save">Lưu</button><p class="mut">Lệnh <b>/giveaway start</b> dùng mặc định ở đây. Để phát Coin tự động, xem mục <b>Tài Xỉu</b> hoặc dùng <b>/giveaway coin</b>.</p></div>
${overview.html}
<div id="p-mod" class="card" style="display:none"><h2>Thao tác kiểm duyệt</h2>
<div class="grid"><div><label>Hành động</label><select id="md-act"><option value="warn">⚠️ Warn</option><option value="timeout">⏳ Timeout</option><option value="kick">👢 Kick</option><option value="ban">🔨 Ban</option><option value="unban">♻️ Unban (dùng ID)</option></select></div><div><label>User ID</label><input id="md-user" placeholder="123..."></div></div>
<div class="grid"><div><label>Lý do</label><input id="md-reason" maxlength="400" placeholder="Không có lý do"></div><div><label>Số phút (chỉ timeout)</label><input id="md-mins" type="number" min="1" max="40320" value="10"></div></div>
<button id="md-go">Thực hiện</button>
<div><label>Tra warns của user</label></div>
<div class="grid"><div><label>User ID</label><input id="md-wuser" placeholder="123..."></div><div><label>&nbsp;</label><button class="ghost" id="md-wgo" style="margin-top:0">Xem warns</button></div></div>
<div id="md-warns" class="mut"></div></div>
<div id="p-am" class="card" style="display:none"><h2>AutoMod — lọc tự động</h2>
<label class="chk"><input type="checkbox" id="am-words" checked> Lọc từ cấm (danh sách ở trang Kiểm duyệt)</label>
<label class="chk"><input type="checkbox" id="am-invites"> Chặn link invite Discord</label>
<label class="chk"><input type="checkbox" id="am-links"> Chặn mọi link http(s)</label>
<label class="chk"><input type="checkbox" id="am-spam"> Chống spam (nhắn quá nhanh)</label>
<label class="chk"><input type="checkbox" id="am-caps"> Chặn viết hoa quá mức (CAPS)</label>
<label class="chk"><input type="checkbox" id="am-mentions"> Chặn tag quá nhiều người</label>
<label class="chk"><input type="checkbox" id="am-whole"> Từ cấm phải khớp nguyên từ (tránh bắt nhầm chữ dính nhau)</label>
<div class="grid"><div><label>Spam: tối đa mấy tin</label><input id="am-count" type="number" min="2" max="20" value="5"></div><div><label>Spam: trong mấy giây</label><input id="am-secs" type="number" min="2" max="60" value="5"></div></div>
<div class="grid"><div><label>CAPS: % chữ hoa tối thiểu</label><input id="am-caps-pct" type="number" min="30" max="100" value="70"></div><div><label>CAPS: tin dài ít nhất (ký tự)</label><input id="am-caps-len" type="number" min="4" max="200" value="10"></div></div>
<div class="grid"><div><label>Tag tối đa mấy người / tin</label><input id="am-mention-count" type="number" min="2" max="50" value="5"></div><div><label>Timeout mấy phút (khi phạt timeout)</label><input id="am-mins" type="number" min="1" max="40320" value="10"></div></div>

<div class="grid">
<div><label>Từ cấm</label><select id="am-act-words"><option value="delete">Chỉ xóa tin</option><option value="warn">Xóa + warn</option><option value="timeout">Xóa + timeout</option><option value="kick">Xóa + kick</option><option value="ban">Xóa + ban</option></select></div>
<div><label>Invite</label><select id="am-act-invites"><option value="delete">Chỉ xóa tin</option><option value="warn">Xóa + warn</option><option value="timeout">Xóa + timeout</option><option value="kick">Xóa + kick</option><option value="ban">Xóa + ban</option></select></div>
<div><label>Link</label><select id="am-act-links"><option value="delete">Chỉ xóa tin</option><option value="warn">Xóa + warn</option><option value="timeout">Xóa + timeout</option><option value="kick">Xóa + kick</option><option value="ban">Xóa + ban</option></select></div>
<div><label>Spam</label><select id="am-act-spam"><option value="delete">Chỉ xóa tin</option><option value="warn">Xóa + warn</option><option value="timeout">Xóa + timeout</option><option value="kick">Xóa + kick</option><option value="ban">Xóa + ban</option></select></div>
<div><label>CAPS</label><select id="am-act-caps"><option value="delete">Chỉ xóa tin</option><option value="warn">Xóa + warn</option><option value="timeout">Xóa + timeout</option><option value="kick">Xóa + kick</option><option value="ban">Xóa + ban</option></select></div>
<div><label>Tag nhiều</label><select id="am-act-mentions"><option value="delete">Chỉ xóa tin</option><option value="warn">Xóa + warn</option><option value="timeout">Xóa + timeout</option><option value="kick">Xóa + kick</option><option value="ban">Xóa + ban</option></select></div></div>
<div class="grid"><div><label>URL được phép (mỗi dòng 1 mẫu, VD youtube.com)</label><textarea id="am-url-wl" rows="3"></textarea></div><div><label>URL bị chặn (mỗi dòng 1 mẫu)</label><textarea id="am-url-bl" rows="3"></textarea></div></div>
<div class="grid"><div><label>Kênh chỉ đăng ảnh/video</label><select id="am-imgch" multiple></select></div><div><label>Kênh chỉ đăng link YouTube</label><select id="am-ytch" multiple></select></div></div>
<div class="grid"><div><label>Kênh bỏ qua (giữ Ctrl để chọn nhiều)</label><select id="am-xch" multiple></select></div><div><label>Role bỏ qua</label><select id="am-xr" multiple></select></div></div>
<h3>🛡️ Anti-Raid</h3>
<label class="chk"><input type="checkbox" id="ar-on"> Bật Anti-Raid (xử lý loạt tài khoản mới vào ồ ạt)</label>
<div class="grid"><div><label>Tuổi tài khoản bị nghi ngờ</label><select id="ar-age"><option value="7">≤ 1 tuần</option><option value="30">≤ 1 tháng</option><option value="90">≤ 3 tháng</option><option value="0">Mọi tuổi</option></select></div><div><label>Số người vào để kích hoạt</label><input id="ar-count" type="number" min="3" max="100" value="5"></div></div>
<div class="grid"><div><label>Trong vòng mấy giây</label><input id="ar-secs" type="number" min="5" max="600" value="30"></div><div><label>Hành động</label><select id="ar-act"><option value="timeout">Timeout</option><option value="kick">Kick</option><option value="ban">Ban</option></select></div></div>
<div class="grid"><div><label>Timeout mấy phút (nếu chọn Timeout)</label><input id="ar-mins" type="number" min="1" max="40320" value="60"></div></div>
<button id="am-save">Lưu</button></div>
<div id="p-cmd" class="card" style="display:none">
  <div class="command-tools">
    <div class="search">${icon('search')}<input id="cmd-search" type="search" aria-label="Tìm lệnh" placeholder="Tên lệnh hoặc mô tả…"></div>
    <button id="cmd-save" disabled>Lưu</button>
  </div>
  <p id="cmd-result" aria-live="polite" class="mut"></p><div id="cmd-list"></div>
</div>
<div id="p-voice" class="card" style="display:none"><h2>Phòng thoại tạm</h2>
<p class="mut">Chọn 1 kênh voice làm <b>kênh tạo phòng</b>: thành viên nào vào kênh đó sẽ được bot tạo 1 phòng voice riêng rồi kéo sang, kèm bảng điều khiển ngay trong phòng (khóa phòng, đổi tên, giới hạn người, cho phép/đá người, nhận phòng khi chủ rời). Phòng tự xóa khi mọi người rời hết.</p>
<label class="chk"><input type="checkbox" id="tv-on"> Bật kênh voice tạm</label>
<div class="grid"><div><label>Kênh tạo phòng (vào kênh này = tạo phòng)</label><select id="tv-gen"></select></div><div><label>Chuyên mục chứa phòng tạm</label><select id="tv-cat"></select></div></div>
<div class="grid"><div><label>Mẫu tên phòng ({user} = tên người tạo)</label><input id="tv-name" placeholder="🎧 Phòng của {user}"></div><div><label>Giới hạn người mặc định (0 = không giới hạn)</label><input id="tv-limit" type="number" min="0" max="99" value="0"></div></div>
<div style="max-width:280px"><label>Số phòng tối đa mỗi người tạo cùng lúc</label><input id="tv-max" type="number" min="1" max="10" value="1"></div>
<button id="tv-save" type="button">Lưu cấu hình voice tạm</button></div>
${require('./casinoView').html}
${require('./liengView').html}
<div id="p-shop" class="card" style="display:none"><h2>Cửa hàng role</h2>
<p class="mut">Thành viên xem hàng bằng <b>/shop list</b> và mua bằng <b>/shop buy</b>. Coin kiếm được qua <b>/diemdanh</b>, nhiệm vụ và hoạt động trong server.</p>
<div id="shop-items"></div>
<button class="ghost" id="shop-add">+ Thêm mặt hàng</button><br>
<button id="shop-save">Lưu cửa hàng</button>
<hr style="border:0;border-top:1px solid var(--line);margin:22px 0">
<h3>Hộp quà ngẫu nhiên</h3>
<p class="mut">Thành viên gõ <b>/gacha open</b> để mở hộp. Đặt giá mở, thêm các phần quà và trọng số (số càng lớn càng dễ trúng; tỉ lệ % tự chia theo trọng số). Quà có thể kèm role được gán tự động.</p>
<div style="max-width:260px"><label>Giá mở 1 hộp (Coin)</label><input id="gc-cost" type="number" min="1" value="100"></div>
<div id="gc-prizes" style="margin-top:10px"></div>
<button class="ghost" id="gc-add" type="button">+ Thêm phần quà</button><br>
<button id="gc-save" type="button">Lưu hộp gacha</button></div>
<div id="p-embed" class="card" style="display:none"><h2>Trình tạo Embed</h2>
<p class="mut">Soạn tin nhắn embed đẹp như thông báo sự kiện rồi gửi thẳng vào kênh — có xem trước trực tiếp và lưu mẫu dùng lại.</p>
<div class="grid"><div><label>Kênh gửi</label><select id="e-ch"></select></div><div><label>Màu viền</label><input id="e-color" type="color" value="#e0322d" style="height:40px;padding:2px"></div></div>
<div><label>Tiêu đề</label><input id="e-title" maxlength="256" placeholder="🎉 Sự kiện cuối tuần"></div>
<div><label>Nội dung</label><textarea id="e-desc" rows="5" maxlength="4000" placeholder="Mô tả chi tiết..."></textarea></div>
<div class="grid"><div><label>Ảnh lớn (URL)</label><input id="e-image" placeholder="https://..."></div><div><label>Ảnh nhỏ góc phải (URL)</label><input id="e-thumb" placeholder="https://..."></div></div>
<div class="grid"><div><label>Dòng cuối (footer)</label><input id="e-footer" maxlength="200"></div><div><label>Chữ trên nút bấm (trống = không có nút)</label><input id="e-btnlabel" maxlength="80"></div></div>
<div><label>Link của nút bấm</label><input id="e-btnurl" placeholder="https://..."></div>
<div class="grid"><div><label>Mẫu đã lưu</label><select id="e-tpl"></select></div><div><label>Tên mẫu mới</label><input id="e-tplname" maxlength="60" placeholder="VD: Thông báo sự kiện"></div></div>
<button id="e-send">Gửi lên Discord</button><button class="ghost" id="e-savetpl">Lưu thành mẫu</button><button class="ghost" id="e-deltpl">Xóa mẫu đang chọn</button></div>
<div id="p-set" class="card" style="display:none"><section id="p-basics"><h2>Cài đặt chung</h2>
<div class="grid"><div><label>Ngôn ngữ</label><select id="s-lang"><option value="vi">Tiếng Việt</option><option value="en">English (đang dịch dần)</option></select></div><div><label>Prefix (dự trữ — bot hiện dùng lệnh slash)</label><input id="s-prefix" maxlength="5" value="!"></div></div>
<h3>⭐ Starboard</h3>
<label class="chk"><input type="checkbox" id="sb-on"> Bật Starboard (tin đạt đủ sao sẽ đăng vào kênh nổi bật)</label>
<div class="grid"><div><label>Kênh starboard</label><select id="sb-ch"></select></div><div><label>Emoji tính sao</label><input id="sb-emoji" maxlength="10" value="⭐"></div></div>
<div class="grid"><div><label>Số sao tối thiểu</label><input id="sb-th" type="number" min="1" max="50" value="3"></div></div>
<div><label>Múi giờ hiển thị ngày giờ</label><select id="s-tz"><option value="Asia/Ho_Chi_Minh">Việt Nam (GMT+7)</option><option value="Asia/Tokyo">Nhật Bản (GMT+9)</option><option value="Asia/Bangkok">Bangkok (GMT+7)</option><option value="Asia/Singapore">Singapore (GMT+8)</option><option value="UTC">UTC</option><option value="America/New_York">New York</option><option value="Europe/London">London</option></select></div>
<button id="set-save">Lưu</button>
</section><section id="p-backup" hidden>
<h3>Sao lưu cấu hình server</h3>
<p class="mut">Xuất toàn bộ cài đặt (chung, chào mừng, tạm biệt, bảng xếp hạng, nhật ký, shop, link mời, mẫu embed) thành 1 file JSON. Nhập lại để khôi phục hoặc chép sang server khác — thao tác nhập sẽ ghi đè cài đặt hiện tại của các mục có trong file.</p>
<button class="ghost" id="cfg-export" type="button">⬇ Xuất cấu hình (.json)</button>
<input type="file" id="cfg-file" accept=".json,application/json" style="display:block;margin-top:12px">
<button class="ghost" id="cfg-import" type="button">⬆ Nhập cấu hình từ file đã chọn</button>
</section><section id="p-social" hidden>
<h3>Thông báo video TikTok mới</h3>
<p class="mut">Bot kiểm tra mỗi 10 phút — có video mới là đăng vào kênh đã chọn kèm đường link. Nguồn mặc định là kênh TikTok <b>@phimhayplus38</b> qua RSSHub (dịch vụ trung gian, đôi lúc chập chờn thì bot tự thử lại lần sau, không ảnh hưởng các tính năng khác).</p>
<label class="chk"><input type="checkbox" id="sf-on"> Bật thông báo video mới</label>
<div class="grid"><div><label>Kênh đăng thông báo</label><select id="sf-ch"></select></div><div><label>Đường dẫn nguồn tin (RSS)</label><input id="sf-url" placeholder="https://rsshub.app/tiktok/user/phimhayplus38"></div></div>
<button class="ghost" id="sf-save" type="button">Lưu thông báo video</button>
</section><section id="p-filter" hidden>
<h3>Lọc link lừa đảo</h3>
<p class="mut">Tự xóa tin nhắn chứa link giả mạo Discord / Steam / Nitro (kiểu dliscord.com, discord-nitro.xyz...) và cảnh cáo người gửi. Người có quyền Quản lý tin nhắn được miễn. Domain hợp lệ như discord.com, youtube.com không bao giờ bị chặn.</p>
<label class="chk"><input type="checkbox" id="scf-on"> Bật lọc link lừa đảo</label>
<div><label>Domain chặn thêm (mỗi dòng 1 domain)</label><textarea id="scf-domains" rows="3" placeholder="vidu-lua-dao.com"></textarea></div>
<button class="ghost" id="scf-save" type="button">Lưu bộ lọc link</button></section></div></main></div></div>`, `<script>
const G='${esc(gid)}';
const $=id=>document.getElementById(id);
const foldText=${normalize};
document.getElementById('t-ov').onclick=e=>{t('t-ov',['p-ov'])};
document.getElementById('t-mod').onclick=e=>{t('t-mod',['p-mod','p-m'])};
document.getElementById('t-am').onclick=e=>{t('t-am',['p-am'])};
document.getElementById('t-o').onclick=e=>{t('t-o',['p-o'])};
document.getElementById('t-w').onclick=e=>{t('t-w',['p-w'])};
document.getElementById('t-g').onclick=e=>{t('t-g',['p-g'])};
document.getElementById('t-x').onclick=e=>{t('t-x',['p-x','p-l'])};
document.getElementById('t-v').onclick=e=>{t('t-v',['p-v'])};
document.getElementById('t-voice').onclick=e=>{t('t-voice',['p-voice']);loadVoice()};
document.getElementById('t-t').onclick=e=>{t('t-t',['p-t'])};
document.getElementById('t-r').onclick=e=>{t('t-r',['p-r'])};
document.getElementById('t-u').onclick=e=>{t('t-u',['p-u']);musicTab.load()};
document.getElementById('t-s').onclick=e=>{t('t-s',['p-s','p-a'])};
document.getElementById('t-cmd').onclick=e=>{t('t-cmd',['p-cmd']);loadCmds()};
document.getElementById('t-lieng').onclick=()=>{t('t-lieng',['p-lieng']);liengUI.load()};
document.getElementById('t-casino').onclick=()=>{t('t-casino',['p-casino']);casinoUI.load()};
document.getElementById('t-shop').onclick=e=>{t('t-shop',['p-shop']);loadShop()};
document.getElementById('t-ai').onclick=e=>{t('t-ai',['p-ai'])};
document.getElementById('t-nick').onclick=e=>{t('t-nick',['p-nick']);loadNick()};
document.getElementById('t-embed').onclick=e=>{t('t-embed',['p-embed']);loadEmbedPanel()};
document.getElementById('t-set').onclick=e=>{t('t-set',['p-set']);loadMiscSettings()};
t('t-ov',['p-ov']);
function t(tab,pages){if(!Array.isArray(pages))pages=[pages];document.querySelectorAll('.nav').forEach(x=>x.classList.remove('on'));document.getElementById(tab).classList.add('on');['p-ov','p-mod','p-am','p-w','p-l','p-x','p-m','p-t','p-a','p-s','p-r','p-g','p-o','p-u','p-v','p-cmd','p-set','p-casino','p-lieng','p-shop','p-embed','p-voice','p-ai','p-nick'].forEach(p=>document.getElementById(p).style.display='none');pages.forEach(p=>document.getElementById(p).style.display='block');document.dispatchEvent(new Event('raptor-nav'))}
function opt(sel,list,cur,allowEmpty){const s=$(sel);s.innerHTML=(allowEmpty&&!list.some(o=>o.id==='')?'<option value="">— không dùng —</option>':'')+list.map(o=>'<option value="'+o.id+'"'+(o.lock?' disabled':'')+'>'+o.name.replace(/</g,'&lt;')+(o.lock?' 🔒':'')+'</option>').join('');if(cur)s.value=cur;mkSearch(s)}
let META=null;
async function api(m,url,body){
  if(m==='PUT'||(m==='POST'&&url.includes('/embed/')))body=studio.withStyle(url,body);
  const r=await fetch(url,{method:m,headers:{'Content-Type':'application/json',...(url.includes('/music/')?{'X-Raptor-Action':'music'}:url.includes('/casino')?{'X-Raptor-Action':'casino'}:{})},body:body?JSON.stringify(body):undefined});const t=await r.text();let d;try{d=JSON.parse(t)}catch{d=null}if(d===null)throw new Error('Phiên đăng nhập đã hết hạn — hãy tải lại trang và đăng nhập lại');if(!r.ok)throw new Error(d.error||('Lỗi '+r.status));if(m==='GET')studio.restore(url,d);
  if(m==='PUT' && url.endsWith('/music/settings'))studio.markMusicSaved(body.musicLook);
  if(m==='PUT' && url==='/dashboard/api/guilds/'+G+'/settings')overviewUI.sync(body);
  return d;
}
(async()=>{
  try{
    META=await api('GET','/dashboard/api/guilds/'+G+'/meta');
    $('page-server').textContent=$('srv-chip').textContent=META.guild?.name||'Server '+G;
    try{document.getElementById('lb-g').textContent='Kênh gửi tin tạm biệt (tìm thấy '+(META.channels||[]).length+' kênh)'}catch(e){}
    const chs=META.channels, txt=[{id:'',name:'— không dùng —'}].concat(chs);CHS=txt;
    const fill=(id,v)=>opt(id,txt,v,true);
    const [w,l]=await Promise.all([api('GET','/dashboard/api/guilds/'+G+'/welcome'),api('GET','/dashboard/api/guilds/'+G+'/leaderboard')]);
    fill('w-channel',w.channelId);$('w-title').value=w.title||'';fill('w-role',w.roleChannelId);fill('w-rules',w.rulesChannelId);fill('w-ann',w.announceChannelId);fill('w-chat',w.chatChannelId);
    $('w-image').value=w.imageUrl||'';if(w.color)$('w-color').value=w.color;$('w-reactions').value=(w.reactions||[]).join(',');
    $('w-banner').value=w.bannerUrl||'';$('w-rainbow').value=w.bannerRainbow===false?'0':'1';$('w-desc').value=w.welcomeText||'';
    $('w-card').value=w.cardEnabled===false?'0':'1';$('w-dm').value=w.dmEnabled?'1':'0';
    opt('w-accept',[{id:'',name:'— không có nút —'}].concat(META.roles),w.acceptRoleId,true);
    WBTS=(w.welcomeButtons||[]).map(b=>({label:b.label||'',url:b.url||''}));renderWBtns();
    opt('w-autorole',[{id:'',name:'— không dùng —'}].concat(META.roles),w.autoRoleId,true);
    opt('l-channel',txt,l.channelId,true);$('l-limit').value=l.limit||10;
    studio.saved('w');studio.saved('l');
    const st=await api('GET','/dashboard/api/guilds/'+G+'/settings');
    $('x-min').value=st.xpMin??15;$('x-max').value=st.xpMax??25;$('x-cd').value=st.xpCooldownSec??60;$('x-msg').value=st.levelUpMessage===false?'0':'1';$('x-on').value=st.levelEnabled===true?'1':'0';
    const levelChannels=chs.filter(c=>(c.type===0||c.type===5)&&!c.lock);
    opt('x-channel',[{id:'',name:'Không gửi thông báo'},...levelChannels],st.levelUpChannelId||'');
    $('x-vc-on').value=st.voiceXpEnabled===false?'0':'1';$('x-vc-xp').value=st.voiceXpPerMin??10;LROLES=(st.levelRoles||[]).map(r=>({level:r.level,roleId:r.roleId}));opt('x-role-role',META.roles);renderLroles();
    $('m-words').value=(st.bannedWords||'');opt('m-log',txt,st.logChannelId,true);
    opt('k-cat',[{id:'',name:'— tạo ở đầu server —'}].concat(META.categories||[]),st.ticketCategoryId,true);
    opt('k-staff',[{id:'',name:'— chỉ admin + chủ ticket —'}].concat(META.roles),st.ticketStaffRoleId,true);
    $('k-img').value=st.ticketPanelImageUrl||'';
    $('k-title').value=st.panelTitle||'';$('k-desc').value=st.panelDescription||'';
    $('k-claim').value=st.showClaim===false?'0':'1';$('k-trans').value=st.showTranscript===false?'0':'1';
    $('k-rate').value=st.showRating===false?'0':'1';$('k-delay').value=st.closeDelaySec??5;
    $('k-mode').value=st.closeMode==='archive'?'archive':'delete';
    opt('k-arch',[{id:'',name:'— chưa đặt —'}].concat(META.categories||[]),st.archiveCategoryId,true);
    $('k-auto').value=st.autoCloseHours||0;$('k-prio').value=st.defaultPriority||'medium';
    try{
      const bl=await api('GET','/dashboard/api/guilds/'+G+'/tickets/blacklist');
      $('k-blcount').textContent=bl.length;
      $('k-bl').innerHTML=bl.length?bl.map(e=>'<div class=row style="padding:6px 0;border-bottom:1px solid #e8eaee"><span style="flex:1">&lt;@'+e.userId+'&gt; <span class=mut>'+String(e.reason||'').replace(/</g,'&lt;')+'</span></span><button class=ghost data-u="'+e.userId+'" style="margin:0;padding:4px 10px">Gỡ</button></div>').join(''):'<p class=mut>Trống.</p>';
      document.querySelectorAll('#k-bl button').forEach(b=>b.onclick=async()=>{await api('DELETE','/dashboard/api/guilds/'+G+'/tickets/blacklist/'+b.dataset.u);toast('Đã gỡ chặn');document.getElementById('t-t').click()});
    }catch(e){}
    KTYPES=(st.ticketTypes||[]).map(t=>({label:t.label||'',description:t.description||'',emoji:t.emoji||''}));renderTypes();
    opt('v-channel',txt,st.giveawayChannelId,true);$('v-winners').value=st.giveawayWinners||1;$('v-duration').value=st.giveawayDuration||'10m';
    musicTab.init(st, META.roles || [], META.channels || []);
    const an=await api('GET','/dashboard/api/guilds/'+G+'/announce');
    opt('a-channel',txt,an.channelId,true);$('a-title').value=an.title||'';$('a-text').value=an.text||'';studio.announcePage(an.idx || 0);$('a-min').value=an.intervalMin||0;if(an.color)$('a-color').value=an.color;
    studio.saved('a');
    const ss=await api('GET','/dashboard/api/guilds/'+G+'/stats');
    opt('s-board-ch',[{id:'',name:'— chưa bật —'}].concat(txt),ss.boardChannelId,true);$('s-board-int').value=ss.boardIntervalSec||60;$('s-board-state').textContent=ss.boardChannelId?('Đang bật · chu kỳ '+(ss.boardIntervalSec||60)+' giây'+(ss.boardMessageId?' · đã có tin bảng':' · chưa đăng tin')):'Đang tắt — chọn kênh rồi bấm Đăng.';
    opt('r-tmp-role',META.roles);loadTmp();
    try {
      await roleEditor.refresh();
      if (!$('r-board').value) {
        const legacy=await api('GET','/dashboard/api/guilds/'+G+'/roles');
        if(legacy.items?.length)$('r-import-wrap').style.display='block';
      }
    } catch(e) { toast('Chưa tải được bảng role. '+e.message); }
    const aic=await api('GET','/dashboard/api/guilds/'+G+'/aichat');
    $('ai-on').checked=!!aic.enabled;
    const aiChannels=[{id:'',name:'Chỉ khi được tag @RAPTOR'},...levelChannels];
    if(aic.channelId && !levelChannels.some(c=>c.id===aic.channelId))aiChannels.push({id:aic.channelId,name:'Kênh cũ không khả dụng · Hãy chọn lại',lock:true});
    opt('ai-channel',aiChannels,aic.channelId||'');
    $('ai-model').value=st.aiChatCfg?.model||'';
    $('ai-persona').value=st.aiChatCfg?.persona||'';
    $('ai-memory').checked=aic.memory!==false;
    $('ai-actions').checked=aic.actions!==false;
    $('ai-tone').value=aic.tone||'friendly';
    const provider=$('ai-provider');
    if(aic.external){
      provider.add(new Option('Gemini · API bên ngoài','gemini'));
      provider.add(new Option('Muse · Cầu nối AI','bridge'));
    }
    provider.value=aic.external && aic.provider?aic.provider:'local';
    function updateSource(){
      const local=provider.value==='local', bridge=provider.value==='bridge';
      $('ai-model-box').hidden=local;
      $('ai-bridgestate').hidden=!bridge;
      $('ai-setup').hidden=!local || !aic.local?.canInstall;
      const info=aic.local||{};
      const pending=info.pending;
      const progress={checking:'Đang kiểm tra',downloading:'Đang tải',starting:'Đang khởi động',testing:'Đang thử trả lời với'};
      const reasons={memory:'RAM khả dụng chưa đủ',memory_capacity:'Ubuntu nhận ít RAM hơn mức cần thiết',memory_unknown:'không đọc được RAM khả dụng',disk:'thiếu dung lượng đĩa',download_error:'tải thất bại',checksum:'tệp không hợp lệ',invalid_reply:'sai câu thử',timeout:'quá thời gian chờ'};
      const failures=Object.entries(info.checks||{}).filter(([,v])=>v.phase!=='passed').map(([name,v])=>name+' ('+(reasons[v.phase]||'không qua kiểm tra')+')');
      $('ai-progress').hidden=!local || (!pending && !failures.length);
      $('ai-progress').textContent=pending?(progress[pending.phase]||'Đang chuẩn bị')+' '+pending.model+'…':'Chưa chạy được '+failures.join(', ')+'.';
      $('ai-compare-box').hidden=!local || !info.canCompare || !!pending;
      $('ai-compare').disabled=!!pending;
      $('ai-switch').hidden=!local || !info.canSelect || !!pending;
      if(info.canSelect && info.choices?.length && !pending){
        $('ai-size').replaceChildren(...info.choices.map(name=>new Option(name+(name===info.model?' · đang dùng':''),name)));
        $('ai-size').value=info.model;
        $('ai-apply').disabled=true;
      }
      $('ai-keystate').textContent=local?
        (aic.local?.ready?(aic.local.engine||'Ollama')+' · '+aic.local.model+' đang sẵn sàng trên VPS.':aic.local?.note||'Chế độ cơ bản · Dùng được lệnh, hội thoại ngắn và tra cứu server.'):
        (aic.keySet?'Gemini đã có khóa.':'Gemini chưa có khóa.')+' Dịch vụ ngoài có thể tính phí chủ bot.';
      if(local && info.storage?.mode==='4b-only'){
        const cleanup={clean:'Chỉ giữ Qwen3 4B Instruct.',cleaning:'Đang dọn các bản cũ.',incomplete:'Còn tệp cũ chưa thể xóa an toàn.',save_error:'Chưa lưu được lựa chọn. Giữ nguyên các tệp cũ.',kept:'4B chưa sẵn sàng. Không xóa tệp cũ.'};
        if(cleanup[info.storage.phase])$('ai-keystate').textContent+=' '+cleanup[info.storage.phase];
      }
      if(bridge)$('ai-bridgestate').textContent=aic.bridge?.secretSet?'Đang chờ '+aic.bridge.pending+' tin. Sau 4 phút, Gemini dự phòng nếu có khóa.':'Chưa bật cầu nối. RAPTOR sẽ dùng chế độ trên VPS.';
    }
    provider.addEventListener('change',updateSource);updateSource();
    function watchModel(){
      if(!aic.local?.pending && !['checking','downloading','starting','testing'].includes(aic.local?.phase))return;
      setTimeout(async()=>{
        try {
          const state=await api('GET','/dashboard/api/guilds/'+G+'/aichat');
          aic.local=state.local;
          updateSource();
          watchModel();
        }catch{toast('Tải lại trang để xem trạng thái Qwen.')}
      },5000);
    }
    watchModel();
    if(aic.local?.canMonitor)(${ops.mount})(async()=>{
      const state=await api('GET','/dashboard/api/guilds/'+G+'/aichat');
      aic.local=state.local;
      updateSource();
    });
    $('ai-compare').onclick=async()=>{
      if(!confirm('Tải tối đa 3,86 GB để thử cả hai mô hình và nâng từ 0.6B lên 1.7B nếu đạt?'))return;
      $('ai-compare').disabled=true;
      try{
        const state=await api('PUT','/dashboard/api/owner/ai',{confirm:'compare-1.7b-4b'});
        aic.local=state.local;
        updateSource();
        watchModel();
      }catch(e){toast(e.message);$('ai-compare').disabled=false;}
    };
    $('ai-size').onchange=()=>{$('ai-apply').disabled=$('ai-size').value===aic.local?.model;};
    $('ai-apply').onclick=async()=>{
      const name=$('ai-size').value;
      if(!confirm('Dùng '+name+' cho mọi server đang dùng AI trên VPS?'))return;
      $('ai-apply').disabled=true;
      try{
        const state=await api('PUT','/dashboard/api/owner/ai',{select:name});
        aic.local={...state.local,canSelect:true};
        updateSource();
        watchModel();
      }catch(e){toast(e.message);$('ai-apply').disabled=false;}
    };
    $('ai-install').onclick=async()=>{
      if(!confirm('Tải khoảng 547 MB và chạy Qwen3 0.6B trên VPS cho các server dùng AI cục bộ?'))return;
      $('ai-install').disabled=true;
      try{
        const state=await api('PUT','/dashboard/api/owner/ai',{confirm:'qwen3:0.6b'});
        aic.local=state.local;
        updateSource();
        watchModel();
      }catch(e){toast(e.message);$('ai-install').disabled=false;}
    };
    loadInvites().catch(()=>{});
    const gb=await api('GET','/dashboard/api/guilds/'+G+'/goodbye');
    opt('g-channel',txt,gb.channelId,true);$('g-title').value=gb.title||'';$('g-text').value=gb.text||'';$('g-image').value=gb.imageUrl||'';if(gb.color)$('g-color').value=gb.color;
    studio.saved('g');
    const lg=await api('GET','/dashboard/api/guilds/'+G+'/logs');
    opt('o-channel',txt,lg.channelId,true);
    $('o-types').innerHTML=lg.types.map(([k,l])=>'<label style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="checkbox" data-k="'+k+'" style="width:auto"'+(lg.toggles[k]!==false?' checked':'')+'> '+l.replace(/</g,'&lt;')+'</label>').join('');
    $('s-lang').value=st.language||'vi';$('s-prefix').value=st.prefix||'!';if(st.timezone)$('s-tz').value=st.timezone;
    const sb=st.starboard||{};$('sb-on').checked=!!sb.enabled;opt('sb-ch',txt,sb.channelId,true);$('sb-emoji').value=sb.emoji||'⭐';$('sb-th').value=sb.threshold||3;
    const am=st.automod||{};
    $('am-words').checked=am.words!==false;$('am-invites').checked=!!am.invites;$('am-links').checked=!!am.links;$('am-spam').checked=!!am.spam;
    $('am-caps').checked=!!am.caps;$('am-mentions').checked=!!am.mentions;$('am-whole').checked=!!am.wholeWord;
    $('am-count').value=am.spamCount||5;$('am-secs').value=am.spamSecs||5;$('am-mins').value=am.timeoutMin||10;
    $('am-caps-pct').value=am.capsPercent||70;$('am-caps-len').value=am.capsMinLen||10;$('am-mention-count').value=am.mentionCount||5;
    for(const r of ['words','invites','links','spam','caps','mentions'])$('am-act-'+r).value=(am.actions&&am.actions[r])||am.action||'delete';
    $('am-url-wl').value=(am.urlWhitelist||[]).join('\\n');$('am-url-bl').value=(am.urlBlacklist||[]).join('\\n');
    optMulti('am-imgch',txt,am.onlyImageChannels||[]);optMulti('am-ytch',txt,am.onlyYoutubeChannels||[]);
    optMulti('am-xch',txt,am.exemptChannels||[]);optMulti('am-xr',META.roles,am.exemptRoles||[]);
    const ar=st.antiraid||{};$('ar-on').checked=!!ar.enabled;$('ar-age').value=String(ar.ageDays??7);$('ar-count').value=ar.count||5;$('ar-secs').value=ar.windowSecs||30;$('ar-act').value=ar.action||'timeout';$('ar-mins').value=ar.timeoutMin||60;
    overviewUI.initialized();
    studio.ready();
  }catch(e){toast('Lỗi tải: '+e.message+' (bot phải đã vào server và bạn là admin)')}
})();
$('w-save').onclick=async()=>{try{const snapshot=studio.snapshot('w');await api('PUT','/dashboard/api/guilds/'+G+'/welcome',{channelId:$('w-channel').value||null,title:$('w-title').value||null,roleChannelId:$('w-role').value||null,rulesChannelId:$('w-rules').value||null,announceChannelId:$('w-ann').value||null,chatChannelId:$('w-chat').value||null,imageUrl:$('w-image').value||null,color:$('w-color').value||null,reactions:$('w-reactions').value,autoRoleId:$('w-autorole').value||null,bannerUrl:$('w-banner').value||null,bannerRainbow:$('w-rainbow').value==='1',welcomeText:$('w-desc').value||null,cardEnabled:$('w-card').value==='1',dmEnabled:$('w-dm').value==='1',acceptRoleId:$('w-accept').value||null,welcomeButtons:WBTS});studio.saved('w',snapshot);toast('Đã lưu lời chào.')}catch(e){toast('Lỗi: '+e.message)}};
$('w-test').onclick=async()=>{if(!studio.checkSaved('w'))return;try{const d=await api('POST','/dashboard/api/guilds/'+G+'/welcome/test');toast('Đã gửi thử! Mở Discord xem');if(d.url)window.open(d.url,'_blank')}catch(e){toast('Lỗi: '+e.message+' (cần setup kênh trước)')}};
$('l-save').onclick=async()=>{try{const snapshot=studio.snapshot('l');const result=await api('PUT','/dashboard/api/guilds/'+G+'/leaderboard',{channelId:$('l-channel').value||null,limit:parseInt($('l-limit').value||'10',10)});studio.saved('l',snapshot);toast(result.posted?'Đã cập nhật bảng xếp hạng.':result.settings?.channelId?'Đã lưu. Kiểm tra hệ thống cấp độ đã bật và bot có quyền gửi tin.':'Đã lưu, chưa chọn kênh đăng.')}catch(e){toast('Lỗi: '+e.message)}};
$('l-refresh').onclick=async()=>{if(!studio.checkSaved('l'))return;try{await api('POST','/dashboard/api/guilds/'+G+'/leaderboard/refresh');toast('Đã cập nhật BXH')}catch(e){toast('Lỗi: '+e.message+' (cần setup kênh trước)')}};
const sectionSettings={
x:()=>({xpMin:parseInt($('x-min').value||'15',10),xpMax:parseInt($('x-max').value||'25',10),xpCooldownSec:parseInt($('x-cd').value||'60',10),levelUpMessage:$('x-msg').value==='1',levelUpChannelId:$('x-channel').value||null,levelEnabled:$('x-on').value==='1',voiceXpEnabled:$('x-vc-on').value==='1',voiceXpPerMin:parseInt($('x-vc-xp').value||'10',10),levelRoles:LROLES}),
m:()=>({bannedWords:$('m-words').value,logChannelId:$('m-log').value||null}),
k:()=>({ticketCategoryId:$('k-cat').value||null,ticketStaffRoleId:$('k-staff').value||null,ticketPanelImageUrl:$('k-img').value||null,panelTitle:$('k-title').value||null,panelDescription:$('k-desc').value||null,showClaim:$('k-claim').value==='1',showTranscript:$('k-trans').value==='1',showRating:$('k-rate').value==='1',closeDelaySec:parseInt($('k-delay').value||'5',10),closeMode:$('k-mode').value,archiveCategoryId:$('k-arch').value||null,autoCloseHours:parseInt($('k-auto').value||'0',10),defaultPriority:$('k-prio').value,ticketTypes:KTYPES}),
v:()=>({giveawayChannelId:$('v-channel').value||null,giveawayWinners:parseInt($('v-winners').value||'1',10),giveawayDuration:$('v-duration').value||null})
};
for(const [key,read] of Object.entries(sectionSettings)) {
  $(key+'-save').onclick=async()=>{try{await api('PUT','/dashboard/api/guilds/'+G+'/settings',read());toast('Đã lưu mục này.')}catch(e){toast(e.message)}};
}
$('a-save').onclick=async()=>{try{const snapshot=studio.snapshot('a');const result=await api('PUT','/dashboard/api/guilds/'+G+'/announce',{idx:studio.currentPage(),channelId:$('a-channel').value||null,title:$('a-title').value||null,text:$('a-text').value,intervalMin:parseInt($('a-min').value||'0',10),color:$('a-color').value||null});studio.saved('a',snapshot);toast(result.posted?'Đã cập nhật bảng tin trên Discord.':'Đã lưu. Chưa đăng được, hãy kiểm tra nội dung, kênh và quyền của bot.')}catch(e){toast('Lỗi: '+e.message)}};
$('a-test').onclick=async()=>{if(!studio.checkSaved('a'))return;try{const d=await api('POST','/dashboard/api/guilds/'+G+'/announce/test');toast('Đã đăng bảng! Mở Discord xem');if(d.url)window.open(d.url,'_blank')}catch(e){toast('Lỗi: '+e.message+' (cần setup kênh + nội dung trước)')}};
$('s-board-post').onclick=async()=>{try{const ch=$('s-board-ch').value;if(!ch){toast('Hãy chọn kênh text chứa bảng trước');return}let iv=parseInt($('s-board-int').value,10);if(!(iv>=30))iv=60;if(iv>3600)iv=3600;await api('PUT','/dashboard/api/guilds/'+G+'/stats',{boardChannelId:ch,boardIntervalSec:iv});const d=await api('POST','/dashboard/api/guilds/'+G+'/stats/board/post');$('s-board-state').textContent='Đang bật · chu kỳ '+iv+' giây · đã có tin bảng';toast('Đã đăng bảng trạng thái')}catch(e){toast('Lỗi: '+e.message)}};
$('s-board-off').onclick=async()=>{try{await api('POST','/dashboard/api/guilds/'+G+'/stats/board/off');$('s-board-state').textContent='Đang tắt';$('s-board-ch').value='';studio.ready();toast('Đã tắt bảng trạng thái')}catch(e){toast('Lỗi: '+e.message)}};
$('ai-save').onclick=async()=>{
  try{
    await api('PUT','/dashboard/api/guilds/'+G+'/aichat',{
      enabled:$('ai-on').checked,channelId:$('ai-channel').value||null,provider:$('ai-provider').value,
      model:$('ai-model').value||null,persona:$('ai-persona').value||null,
      tone:$('ai-tone').value,memory:$('ai-memory').checked,actions:$('ai-actions').checked,
    });
    toast('Đã lưu AI Chat');
  }catch(e){toast('Lỗi lưu AI Chat. '+e.message)}
};
async function loadNick(){try{const d=await api('GET','/dashboard/api/guilds/'+G+'/botnick');$('nk-username').textContent=d.username||'RAPTOR';const cur=d.nickname?('Biệt danh hiện tại: <b>'+String(d.nickname).replace(/</g,'&lt;')+'</b>'):('Đang dùng tên gốc: <b>'+String(d.username||'').replace(/</g,'&lt;')+'</b>');$('nk-state').innerHTML=cur+(d.isOwner?' • Bạn là chủ bot — toàn quyền.':(d.granted?' • Bạn đã được chủ bot cấp quyền đổi biệt danh ✅':' • Tài khoản của bạn chưa được cấp quyền 🔒'));$('nk-locked').style.display=d.canEdit?'none':'block';if(d.myId)$('nk-myid').textContent=d.myId;$('nk-form').style.display=d.canEdit?'block':'none';if(d.canEdit)$('nk-name').value=d.nickname||''}catch(e){$('nk-state').textContent='Lỗi tải: '+e.message}}
$('nk-myid').onclick=()=>{try{navigator.clipboard.writeText($('nk-myid').textContent);toast('Đã copy ID của bạn')}catch(e){}};
$('nk-save').onclick=async()=>{try{const d=await api('PUT','/dashboard/api/guilds/'+G+'/botnick',{nickname:$('nk-name').value});toast(d.nickname?('Đã đặt biệt danh: '+d.nickname):'Đã gỡ biệt danh');loadNick()}catch(e){toast('Lỗi: '+e.message)}};
$('nk-reset').onclick=async()=>{try{await api('PUT','/dashboard/api/guilds/'+G+'/botnick',{nickname:null});toast('Đã gỡ biệt danh');loadNick()}catch(e){toast('Lỗi: '+e.message)}};
let CHS=[{id:'',name:'— không dùng —'}];
let KTYPES=[];
let LROLES=[];
function renderLroles(){$('x-roles').innerHTML=LROLES.length?LROLES.slice().sort((a,b)=>a.level-b.level).map((r)=>{const i=LROLES.indexOf(r);return '<div class=row style="padding:6px 0;border-bottom:1px solid #e8eaee"><span style="flex:1">Level <b>'+r.level+'</b> → <b>'+rName(r.roleId).replace(/</g,'&lt;')+'</b></span><button class=ghost data-n="'+i+'" style="margin:0;padding:4px 10px">Xóa</button></div>'}).join(''):'<p class=mut>Chưa có mốc nào.</p>';document.querySelectorAll('#x-roles button').forEach(b=>b.onclick=()=>{LROLES.splice(parseInt(b.dataset.n,10),1);renderLroles()})}
let WBTS=[];
function renderWBtns(){$('w-bcount').textContent=WBTS.length;$('w-btns').innerHTML=WBTS.length?WBTS.map((b,n)=>'<div class=row style="padding:6px 0;border-bottom:1px solid #e8eaee"><span style="flex:1">'+(n+1)+'. <b>'+String(b.label||'').replace(/</g,'&lt;')+'</b> <span class=mut>'+String(b.url||'').replace(/</g,'&lt;')+'</span></span><button class=ghost data-n="'+n+'" style="margin:0;padding:4px 10px">Xóa</button></div>').join(''):'<p class=mut>Chưa có nút nào.</p>';document.querySelectorAll('#w-btns button').forEach(x=>x.onclick=()=>{WBTS.splice(parseInt(x.dataset.n,10),1);renderWBtns()})}
$('w-btn-add').onclick=()=>{const l=$('w-btn-label').value.trim(),u=$('w-btn-url').value.trim();if(!l||!/^https?:\\/\\//i.test(u))return toast('Nhập chữ + link https');if(WBTS.length>=4)return toast('Tối đa 4 nút');WBTS.push({label:l.slice(0,80),url:u});$('w-btn-label').value='';$('w-btn-url').value='';renderWBtns()};
function renderTypes(){$('k-count').textContent=KTYPES.length;$('k-types').innerHTML=KTYPES.length?KTYPES.map((t,n)=>'<div class=row style="padding:6px 0;border-bottom:1px solid #e8eaee"><span style="flex:1">'+(n+1)+'. '+(t.emoji||'')+' <b>'+String(t.label||'').replace(/</g,'&lt;')+'</b> <span class=mut>'+String(t.description||'').replace(/</g,'&lt;')+'</span></span><button class=ghost data-n="'+n+'" style="margin:0;padding:4px 10px">Xóa</button></div>').join(''):'<p class=mut>Trống = dùng 4 loại mặc định.</p>';document.querySelectorAll('#k-types button').forEach(b=>b.onclick=()=>{KTYPES.splice(parseInt(b.dataset.n,10),1);renderTypes()})}
$('x-role-add').onclick=()=>{const lv=parseInt($('x-role-lv').value||'0',10),rid=$('x-role-role').value;if(!lv||lv<1)return toast('Nhập level hợp lệ');if(!rid)return toast('Chọn role đã');if(LROLES.length>=25)return toast('Tối đa 25 mốc');if(LROLES.some(r=>r.level===lv))return toast('Đã có mốc level này');LROLES.push({level:lv,roleId:rid});$('x-role-lv').value='';renderLroles()};
$('k-add').onclick=()=>{const l=$('k-add-label').value.trim();if(!l)return toast('Nhập tên loại');if(KTYPES.length>=10)return toast('Tối đa 10 loại');KTYPES.push({label:l.slice(0,25),description:$('k-add-desc').value.slice(0,100),emoji:$('k-add-emoji').value||'🎫'});$('k-add-label').value='';$('k-add-desc').value='';$('k-add-emoji').value='';renderTypes()};
$('k-bladd').onclick=async()=>{const id=$('k-bl-id').value.trim();if(!id)return toast('Nhập ID user');try{await api('POST','/dashboard/api/guilds/'+G+'/tickets/blacklist',{userId:id,reason:$('k-bl-why').value});$('k-bl-id').value='';$('k-bl-why').value='';toast('Đã chặn');document.getElementById('t-t').click()}catch(e){toast('Lỗi: '+e.message)}};
$('k-stats').onclick=async()=>{try{const s=await api('GET','/dashboard/api/guilds/'+G+'/tickets/stats');$('k-statsout').innerHTML='Đang mở: <b>'+s.open+'</b> • Đã đóng: <b>'+s.closedTotal+'</b> • TB: '+(s.avgMin!==null?'~'+s.avgMin+' phút':'?')+' • Đánh giá: '+(s.ratingAvg?s.ratingAvg+'⭐ ('+s.ratingCount+')':'chưa có')+'<br>Theo loại: '+Object.entries(s.byType).map(([k,v])=>k+': <b>'+v+'</b>').join(' • ')+'<br>Top staff:<br>'+(s.staff.map(x=>'• <b>'+String(x.tag).replace(/</g,'&lt;')+'</b> — nhận '+x.claimed+', đóng '+x.closed).join('<br>')||'—')}catch(e){toast('Lỗi: '+e.message)}};
function rName(id){const r=(META.roles||[]).find(x=>x.id===id);return r?r.name:id}
async function loadTmp(){try{const l=await api('GET','/dashboard/api/guilds/'+G+'/temproles');$('r-tmp-list').innerHTML=l.length?l.map(e=>'<div class=row style="padding:6px 0;border-bottom:1px solid #e8eaee"><span style="flex:1">&lt;@'+e.userId+'&gt; — <b>'+rName(e.roleId).replace(/</g,'&lt;')+'</b> <span class=mut>hết hạn <t:'+Math.floor(e.expiresAt/1000)+':R></span></span><button class=ghost data-u="'+e.userId+'" data-r="'+e.roleId+'" style="margin:0;padding:4px 10px">Gỡ</button></div>').join(''):'<p class=mut>Không có role tạm nào.</p>';document.querySelectorAll('#r-tmp-list button').forEach(x=>x.onclick=async()=>{await api('DELETE','/dashboard/api/guilds/'+G+'/temproles?userId='+x.dataset.u+'&roleId='+x.dataset.r);loadTmp()})}catch(e){}}
$('r-tmp-add').onclick=async()=>{try{await api('POST','/dashboard/api/guilds/'+G+'/temproles',{userId:$('r-tmp-user').value.trim(),roleId:$('r-tmp-role').value,duration:$('r-tmp-dur').value});$('r-tmp-user').value='';$('r-tmp-dur').value='';toast('Đã cấp role tạm');loadTmp()}catch(e){toast('Lỗi: '+e.message+' (kiểm tra ID user, quyền bot, thời gian VD: 2h)')}};
$('g-save').onclick=async()=>{try{const snapshot=studio.snapshot('g');await api('PUT','/dashboard/api/guilds/'+G+'/goodbye',{channelId:$('g-channel').value||null,title:$('g-title').value||null,text:$('g-text').value,imageUrl:$('g-image').value||null,color:$('g-color').value||null});studio.saved('g',snapshot);toast('Đã lưu tin tạm biệt')}catch(e){toast('Lỗi: '+e.message)}};
$('g-test').onclick=async()=>{if(!studio.checkSaved('g'))return;try{const d=await api('POST','/dashboard/api/guilds/'+G+'/goodbye/test');toast('Đã gửi thử! Mở Discord xem');if(d.url)window.open(d.url,'_blank')}catch(e){toast('Lỗi: '+e.message+' (cần setup kênh trước)')}};
$('o-save').onclick=async()=>{try{const tg={};document.querySelectorAll('#o-types input').forEach(c=>tg[c.dataset.k]=c.checked);const id=$('o-logid').value.trim()||$('o-channel').value||null;await api('PUT','/dashboard/api/guilds/'+G+'/logs',{channelId:id,toggles:tg});if($('o-logid').value.trim() && [...$('o-channel').options].some(o=>o.value===id)){$('o-channel').value=id;$('o-logid').value='';studio.ready()}toast('Đã lưu cấu hình log')}catch(e){toast('Lỗi: '+e.message)}};
function optMulti(sel,list,cur){const s=$(sel);const set=new Set(cur||[]);s.innerHTML=list.map(o=>'<option value="'+o.id+'"'+(set.has(o.id)?' selected':'')+'>'+o.name.replace(/</g,'&lt;')+'</option>').join('');mkSearch(s)}
function selVals(sel){return Array.from($(sel).selectedOptions).map(o=>o.value)}
function mkSearch(s){
  if(!s)return;
  if(!s._filter && s.options.length<9)return;
  if(s._filter){s._filter.hidden=s.options.length<9;s._filter.value='';s._all=Array.from(s.options);applyFilter(s);return}
  const inp=document.createElement('input');inp.placeholder='Tìm theo tên…';inp.title='Lọc danh sách theo tên';inp.style.marginBottom='4px';
  inp.addEventListener('input',()=>applyFilter(s));
  s.parentNode.insertBefore(inp,s);s._filter=inp;s._all=Array.from(s.options);applyFilter(s);
}
function applyFilter(s){
  const inp=s._filter;if(!inp)return;
  const q=foldText(inp.value);
  const all=s._all||Array.from(s.options);s._all=all;
  const keepSet=new Set();
  if(s.multiple){for(const o of Array.from(s.selectedOptions))keepSet.add(o.value)}
  else{try{if(s.value)keepSet.add(s.value)}catch(e){}}
  s.innerHTML='';
  for(const o of all){if(!q||!o.value||keepSet.has(o.value)||foldText(o.text).indexOf(q)>=0)s.appendChild(o)}
  for(const o of Array.from(s.options)){if(keepSet.has(o.value))o.selected=true}
  if(!s.multiple){try{const vs=Array.from(keepSet);if(vs.length&&[...s.options].some(o=>o.value===vs[0]))s.value=vs[0]}catch(e){}}
}
const X=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const roleOpts=sel=>'<option value="">— Chọn role —</option>'+(META.roles||[]).map(r=>'<option value="'+r.id+'"'+(String(r.id)===String(sel)?' selected':'')+'>'+X(r.name)+'</option>').join('');
// ===== Role theo link mời =====
function addInvRule(code,roleId){const div=document.createElement('div');div.className='inv-rule';div.innerHTML='<div class="grid"><div><label>Mã link mời (phần sau discord.gg/)</label><input class="inv-code" value="'+X(code||'')+'" placeholder="abc123"></div><div><label>Role được nhận</label><select class="inv-role">'+roleOpts(roleId||'')+'</select></div></div><button class="ghost inv-del" type="button">Xóa quy tắc</button>';div.querySelector('.inv-del').onclick=()=>div.remove();$('inv-rules').appendChild(div)}
async function loadInvites(){try{const d=await api('GET','/dashboard/api/guilds/'+G+'/invites');$('inv-on').checked=!!(d.cfg&&d.cfg.enabled);$('inv-rules').innerHTML='';((d.cfg&&d.cfg.rules)||[]).forEach(r=>addInvRule(r.code,r.roleId));$('inv-list').innerHTML=(d.invites&&d.invites.length)?d.invites.map(i=>'<div>discord.gg/<b>'+X(i.code)+'</b> — '+(i.uses||0)+' lượt dùng'+(i.inviter?' · tạo bởi '+X(i.inviter):'')+'</div>').join(''):'Chưa đọc được link mời nào (bot cần quyền Quản lý server để xem link mời).';$('inv-stats').innerHTML=(d.stats&&d.stats.length)?d.stats.map(s=>'<div><b>'+X(s.name)+'</b> — '+s.total+' lượt mời</div>').join(''):'Chưa có dữ liệu.'}catch(e){}}
$('inv-add').onclick=()=>addInvRule('','');
$('inv-save').onclick=async()=>{const rules=[...document.querySelectorAll('.inv-rule')].map(r=>({code:r.querySelector('.inv-code').value.trim(),roleId:r.querySelector('.inv-role').value})).filter(r=>r.code&&r.roleId);try{await api('PUT','/dashboard/api/guilds/'+G+'/invites',{enabled:$('inv-on').checked,rules});toast('Đã lưu role theo link mời ('+rules.length+' quy tắc)')}catch(e){toast('Lỗi: '+e.message)}};
// ===== Shop Coin =====
function addShopItem(it){it=it||{};const div=document.createElement('div');div.className='shop-item';div.innerHTML='<div class="grid"><div><label>Mã mặt hàng (dùng trong /shop buy)</label><input class="sh-id" value="'+X(it.id||'')+'" placeholder="vip1"></div><div><label>Tên hiển thị</label><input class="sh-name" value="'+X(it.name||'')+'" placeholder="Role VIP"></div></div><div class="grid"><div><label>Giá (Coin)</label><input class="sh-price" type="number" min="1" value="'+(it.price||100)+'"></div><div><label>Role nhận được</label><select class="sh-role">'+roleOpts(it.roleId||'')+'</select></div></div><div><label>Mô tả (tuỳ chọn)</label><input class="sh-desc" value="'+X(it.desc||'')+'"></div><button class="ghost sh-del" type="button">Xóa mặt hàng</button><hr style="border:0;border-top:1px solid rgba(255,255,255,.06);margin:14px 0">';div.querySelector('.sh-del').onclick=()=>div.remove();$('shop-items').appendChild(div)}
async function loadShop(){try{const d=await api('GET','/dashboard/api/guilds/'+G+'/shop');const box=$('shop-items');box.innerHTML='';(d.items||[]).forEach(addShopItem);if(!(d.items||[]).length)box.innerHTML='<p class="mut">Chưa có mặt hàng nào — bấm “+ Thêm mặt hàng” để bắt đầu.</p>'}catch(e){}loadGacha().catch(()=>{})}
$('shop-add').onclick=()=>{const b=$('shop-items');if(b.querySelector('.mut'))b.innerHTML='';addShopItem({})};
$('shop-save').onclick=async()=>{const items=[...document.querySelectorAll('.shop-item')].map(r=>({id:r.querySelector('.sh-id').value.trim(),name:r.querySelector('.sh-name').value.trim(),price:parseInt(r.querySelector('.sh-price').value||'0',10),roleId:r.querySelector('.sh-role').value||null,desc:r.querySelector('.sh-desc').value.trim()})).filter(x=>x.name);try{await api('PUT','/dashboard/api/guilds/'+G+'/shop',{items});toast('Đã lưu cửa hàng ('+items.length+' mặt hàng)')}catch(e){toast('Lỗi: '+e.message)}};
// ===== Trình tạo Embed =====
let ETPL=[];
function embedFormData(){return{title:$('e-title').value,description:$('e-desc').value,color:$('e-color').value,image:$('e-image').value,thumbnail:$('e-thumb').value,footer:$('e-footer').value,btnLabel:$('e-btnlabel').value,btnUrl:$('e-btnurl').value}}
function embedFill(d){d=d||{};$('e-title').value=d.title||'';$('e-desc').value=d.description||'';$('e-color').value=/^#[0-9a-fA-F]{6}$/.test(d.color||'')?d.color:'#e0322d';$('e-image').value=d.image||'';$('e-thumb').value=d.thumbnail||'';$('e-footer').value=d.footer||'';$('e-btnlabel').value=d.btnLabel||'';$('e-btnurl').value=d.btnUrl||'';document.dispatchEvent(new Event('raptor-preview'))}
function renderTpl(){$('e-tpl').innerHTML=ETPL.length?ETPL.map((t,i)=>'<option value="'+i+'">'+X(t.name)+'</option>').join(''):'<option value="">— Chưa có mẫu —</option>'}
async function loadEmbedPanel(){try{if(!$('e-ch').options.length)opt('e-ch',(META.channels||[]).filter(c=>c.type===0||c.type===5),null,true)}catch(e){}document.dispatchEvent(new Event('raptor-preview'));try{const d=await api('GET','/dashboard/api/guilds/'+G+'/embed/templates');ETPL=d.templates||[];renderTpl()}catch(e){}}
$('e-tpl').onchange=()=>{const t=ETPL[parseInt($('e-tpl').value,10)];if(t)embedFill(t.data)};
$('e-savetpl').onclick=async()=>{const name=$('e-tplname').value.trim();if(!name)return toast('Nhập tên mẫu trước');try{const d=await api('POST','/dashboard/api/guilds/'+G+'/embed/templates',{name,data:embedFormData()});ETPL=d.templates||ETPL;renderTpl();$('e-tplname').value='';toast('Đã lưu mẫu')}catch(e){toast('Lỗi: '+e.message)}};
$('e-deltpl').onclick=async()=>{const t=ETPL[parseInt($('e-tpl').value,10)];if(!t)return toast('Chưa có mẫu để xóa');if(!confirm('Xóa mẫu này?'))return;try{const d=await api('POST','/dashboard/api/guilds/'+G+'/embed/templates/delete',{name:t.name});ETPL=d.templates||[];renderTpl();toast('Đã xóa mẫu')}catch(e){toast('Lỗi: '+e.message)}};
$('e-send').onclick=async()=>{const ch=$('e-ch').value;if(!ch)return toast('Chọn kênh gửi trước');try{await api('POST','/dashboard/api/guilds/'+G+'/embed/send',{channelId:ch,embed:embedFormData()});toast('Đã gửi embed vào kênh đã chọn')}catch(e){toast('Lỗi: '+e.message)}};
// ===== Sao lưu cấu hình =====
$('cfg-export').onclick=async()=>{try{const r=await fetch('/dashboard/api/guilds/'+G+'/config/export');if(!r.ok)throw new Error('HTTP '+r.status);const blob=await r.blob();const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='raptor-config-'+G+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);toast('Đã tải file cấu hình')}catch(e){toast('Lỗi xuất: '+e.message)}};
/* ===== Voice tạm (kiểu VoiceMaster) ===== */
async function loadVoice(){if($('tv-gen').dataset.ready)return;try{const d=await api('GET','/dashboard/api/guilds/'+G+'/tempvoice');$('tv-on').checked=!!d.enabled;opt('tv-gen',[{id:'',name:'— chọn kênh voice —'}].concat(META.voice||[]),d.generatorId,true);opt('tv-cat',[{id:'',name:'— cùng chuyên mục với kênh tạo phòng —'}].concat(META.categories||[]),d.categoryId,true);$('tv-name').value=d.nameTpl||'🎧 Phòng của {user}';$('tv-limit').value=d.defaultLimit||0;$('tv-max').value=d.maxPerUser||1;$('tv-gen').dataset.ready='1';studio.ready()}catch(e){}}
$('tv-save').onclick=async()=>{try{await api('PUT','/dashboard/api/guilds/'+G+'/tempvoice',{enabled:$('tv-on').checked,generatorId:$('tv-gen').value||null,categoryId:$('tv-cat').value||null,nameTpl:$('tv-name').value.trim(),defaultLimit:parseInt($('tv-limit').value,10)||0,maxPerUser:Math.max(1,parseInt($('tv-max').value,10)||1)});toast('Đã lưu cấu hình voice tạm')}catch(e){toast('Lỗi khi lưu: '+e.message)}};
/* ===== Đợt 3: hộp gacha + thông báo video + lọc link lừa đảo + nút restart ===== */
function addGachaPrize(p){p=p||{};const div=document.createElement('div');div.className='gc-prize';div.innerHTML='<div class="grid"><div><label>Tên phần quà</label><input class="gc-name" placeholder="VD: Role VIP 7 ngày" value="'+X(p.name||'')+'"></div><div><label>Role tặng kèm (tùy chọn)</label><select class="gc-role">'+roleOpts(p.roleId||'')+'</select></div><div><label>Trọng số (số càng lớn càng dễ trúng)</label><input class="gc-weight" type="number" min="1" max="1000" value="'+(p.weight||10)+'"></div></div><button class="ghost gc-del" type="button">Xóa phần quà</button>';div.querySelector('.gc-del').onclick=()=>div.remove();$('gc-prizes').appendChild(div)}
async function loadGacha(){try{const d=await api('GET','/dashboard/api/guilds/'+G+'/gacha');$('gc-cost').value=d.cost||100;const box=$('gc-prizes');box.innerHTML='';(d.prizes||[]).forEach(addGachaPrize);if(!(d.prizes||[]).length)box.innerHTML='<p class="mut">Chưa có phần quà nào — bấm “+ Thêm phần quà” để bắt đầu.</p>'}catch(e){}}
$('gc-add').onclick=()=>{const b=$('gc-prizes');if(b.querySelector('.mut'))b.innerHTML='';addGachaPrize({})};
$('gc-save').onclick=async()=>{try{const prizes=[...document.querySelectorAll('.gc-prize')].map(d=>({name:d.querySelector('.gc-name').value.trim(),roleId:d.querySelector('.gc-role').value||null,weight:Math.max(1,parseInt(d.querySelector('.gc-weight').value,10)||10)})).filter(p=>p.name);await api('PUT','/dashboard/api/guilds/'+G+'/gacha',{cost:Math.max(1,parseInt($('gc-cost').value,10)||100),prizes});toast('Đã lưu hộp gacha ('+prizes.length+' phần quà)')}catch(e){toast('Lỗi khi lưu: '+e.message)}};
async function loadSocialFeed(){if($('sf-ch').dataset.ready)return;try{const d=await api('GET','/dashboard/api/guilds/'+G+'/socialfeed');$('sf-on').checked=!!d.enabled;$('sf-url').value=d.feedUrl||'';opt('sf-ch',CHS,d.channelId,true);$('sf-ch').dataset.ready='1';studio.ready()}catch(e){}}
async function loadScam(){if($('scf-on').dataset.ready)return;try{const d=await api('GET','/dashboard/api/guilds/'+G+'/scamfilter');$('scf-on').checked=d.enabled!==false;$('scf-domains').value=(d.extraDomains||[]).join(String.fromCharCode(10));$('scf-on').dataset.ready='1';studio.ready()}catch(e){}}
function loadMiscSettings(){loadSocialFeed().catch(()=>{});loadScam().catch(()=>{})}
$('sf-save').onclick=async()=>{try{await api('PUT','/dashboard/api/guilds/'+G+'/socialfeed',{enabled:$('sf-on').checked,feedUrl:$('sf-url').value.trim(),channelId:$('sf-ch').value||null});toast('Đã lưu thông báo video mới')}catch(e){toast('Lỗi khi lưu: '+e.message)}};
$('scf-save').onclick=async()=>{try{const domains=$('scf-domains').value.split(String.fromCharCode(10)).map(s=>s.trim()).filter(Boolean);await api('PUT','/dashboard/api/guilds/'+G+'/scamfilter',{enabled:$('scf-on').checked,extraDomains:domains});toast('Đã lưu bộ lọc link lừa đảo')}catch(e){toast('Lỗi khi lưu: '+e.message)}};
$('ov-restart').onclick=async()=>{if(!confirm('Khởi động lại bot ngay? Bot sẽ offline khoảng vài chục giây rồi tự chạy lại.'))return;try{const d=await api('POST','/dashboard/api/guilds/'+G+'/bot/restart',{});toast(d.ok?'Đã gửi yêu cầu — bot sẽ khởi động lại trong giây lát':'Lỗi: '+(d.error||'?'))}catch(e){toast(e.message)}};
$('cfg-import').onclick=async()=>{const f=$('cfg-file').files&&$('cfg-file').files[0];if(!f)return toast('Chọn file .json đã xuất trước');if(!confirm('Nhập cấu hình sẽ GHI ĐÈ cài đặt hiện tại của các mục có trong file. Tiếp tục?'))return;try{const data=JSON.parse(await f.text());const d=await api('POST','/dashboard/api/guilds/'+G+'/config/import',{data});toast('Đã nhập xong: '+((d.done||[]).join(', ')||'—'))}catch(e){toast('Lỗi nhập: '+e.message)}};
${overview.script}
$('md-go').onclick=async()=>{try{await api('POST','/dashboard/api/guilds/'+G+'/mod',{action:$('md-act').value,userId:$('md-user').value.trim(),reason:$('md-reason').value,minutes:parseInt($('md-mins').value||'10',10)});$('md-user').value='';toast('Đã thực hiện')}catch(e){toast('Lỗi: '+e.message+' (kiểm tra ID, quyền bot)')}};
$('md-wgo').onclick=async()=>{try{const l=await api('GET','/dashboard/api/guilds/'+G+'/warns?userId='+encodeURIComponent($('md-wuser').value.trim()));$('md-warns').innerHTML=l.length?l.map((w,i)=>'<b>'+(i+1)+'.</b> '+String(w.reason||'').replace(/</g,'&lt;')+' <span class=mut>— '+(w.byTag||'').replace(/</g,'&lt;')+'</span>').join('<br>'):'Chưa có warn nào.'}catch(e){toast('Lỗi: '+e.message)}};
$('am-save').onclick=async()=>{try{const lines=id=>$(id).value.split(/\\n/).map(x=>x.trim()).filter(Boolean);await api('PUT','/dashboard/api/guilds/'+G+'/settings',{automod:{words:$('am-words').checked,wholeWord:$('am-whole').checked,invites:$('am-invites').checked,links:$('am-links').checked,spam:$('am-spam').checked,spamCount:parseInt($('am-count').value||'5',10),spamSecs:parseInt($('am-secs').value||'5',10),caps:$('am-caps').checked,capsPercent:parseInt($('am-caps-pct').value||'70',10),capsMinLen:parseInt($('am-caps-len').value||'10',10),mentions:$('am-mentions').checked,mentionCount:parseInt($('am-mention-count').value||'5',10),actions:{words:$('am-act-words').value,invites:$('am-act-invites').value,links:$('am-act-links').value,spam:$('am-act-spam').value,caps:$('am-act-caps').value,mentions:$('am-act-mentions').value},timeoutMin:parseInt($('am-mins').value||'10',10),urlWhitelist:lines('am-url-wl'),urlBlacklist:lines('am-url-bl'),onlyImageChannels:selVals('am-imgch'),onlyYoutubeChannels:selVals('am-ytch'),exemptChannels:selVals('am-xch'),exemptRoles:selVals('am-xr')},antiraid:{enabled:$('ar-on').checked,ageDays:parseInt($('ar-age').value||'7',10),count:parseInt($('ar-count').value||'5',10),windowSecs:parseInt($('ar-secs').value||'30',10),action:$('ar-act').value,timeoutMin:parseInt($('ar-mins').value||'60',10)}});toast('Đã lưu AutoMod + Anti-Raid (áp dụng ngay)')}catch(e){toast('Lỗi: '+e.message)}};
function filterCommands(){
  if($('cmd-list').dataset.loaded!=='ready')return;
  const query=foldText($('cmd-search').value);
  let count=0;
  for(const group of $('cmd-list').children){
    const items=[...group.querySelectorAll('label')];
    for(const row of items){
      row.hidden=!foldText(group.firstChild.textContent+' '+row.textContent).includes(query);
      if(!row.hidden)count++;
    }
    group.hidden=items.every(row=>row.hidden);
  }
  $('cmd-result').textContent=count?count+' lệnh phù hợp':'Không có lệnh phù hợp.';
}
$('cmd-search').oninput=filterCommands;
async function loadCmds(){
  const list=$('cmd-list');
  if(list.dataset.loaded)return;
  list.dataset.loaded='loading';
  $('cmd-result').textContent='Đang tải danh sách lệnh…';
  try{
    const data=await api('GET','/dashboard/api/guilds/'+G+'/commands');
    const groups=new Map();
    for(const cmd of data){
      if(!groups.has(cmd.group)){
        const group=document.createElement('section');
        const title=document.createElement('h2');
        title.textContent=cmd.group||'Khác';
        group.append(title);
        groups.set(cmd.group,group);
      }
      const row=document.createElement('label');
      row.innerHTML='<input type="checkbox"> <b></b> <span class="mut"></span>';
      row.firstChild.dataset.n=cmd.name;
      row.firstChild.checked=cmd.enabled;
      row.querySelector('b').textContent='/'+cmd.name;
      row.querySelector('span').textContent=cmd.description||'';
      groups.get(cmd.group).append(row);
    }
    list.replaceChildren(...groups.values());
    list.dataset.loaded='ready';
    filterCommands();
    $('cmd-save').disabled=!data.length;
  }catch{
    delete list.dataset.loaded;
    $('cmd-result').innerHTML='Không tải được danh sách lệnh. <button class="ghost">Thử lại</button>';
    $('cmd-result').querySelector('button').onclick=loadCmds;
  }
}
$('cmd-save').onclick=async()=>{
  if($('cmd-save').disabled)return;
  $('cmd-save').disabled=true;
  try{
    const disabled=[...document.querySelectorAll('#cmd-list input:not(:checked)')].map(c=>c.dataset.n);
    await api('PUT','/dashboard/api/guilds/'+G+'/commands',{disabled});
    toast('Đã lưu. Các thay đổi có hiệu lực từ lệnh tiếp theo.');
  }catch(e){toast('Lỗi: '+e.message)}
  finally{$('cmd-save').disabled=false;}
};
$('set-save').onclick=async()=>{try{await api('PUT','/dashboard/api/guilds/'+G+'/settings',{language:$('s-lang').value,timezone:$('s-tz').value,prefix:$('s-prefix').value||'!',starboard:{enabled:$('sb-on').checked,channelId:$('sb-ch').value||null,emoji:$('sb-emoji').value||'⭐',threshold:parseInt($('sb-th').value||'3',10)}});toast('Đã lưu')}catch(e){toast('Lỗi: '+e.message)}};
${require('./roleEditor').script}
${require('./musicView').script}
${require('./studio').script}
${require('./casinoView').script}
${require('./liengView').script}
${navigation.script}
overviewUI.load();
</script>`,navigation.styles+ops.styles);
}

module.exports = { login, home, guild, landing, inviteUrl, setCmdCount };
