// HTML tĩnh. Tên bài, vai trò, kênh và sự cố chỉ đi qua textContent.
const { choices } = require('../music/art');
const { version } = require('../../package.json');
const sections = require('./musicSections');
const css = `
#p-u{--ice:#8befee;--violet:#b5a2ff;--mut:#b6b9d2;--ink:#fbfbff;background:radial-gradient(ellipse at 88% 0,#322157,transparent 42%),#101020;color:var(--ink);border-color:#38334f;padding:clamp(13px,2vw,26px);min-width:0}
#p-u :is(h2,h3,label,button){color:var(--ink)}
#p-u :is(input,select){color:#f6f7ff;background:#19192d;border:1px solid #403f59;min-width:0;max-width:100%;color-scheme:dark}
#p-u .zone{margin-top:18px;border-top:1px solid #ffffff24;padding-top:16px}
#p-u .cap{font-size:11px;letter-spacing:.16em;font-weight:800;color:var(--ice)}
#p-u h2{font-size:24px;margin:6px 0 16px}
#p-u h3{font-size:17px;margin:4px 0 10px}
#p-u small{font-size:12px;color:var(--mut)}
#p-u button{margin:0;padding:10px 13px;border:1px solid #ffffff21;background:#2b2943;box-shadow:none;line-height:1.3}
#p-u button:hover:enabled{background:#484065}
#p-u button:focus-visible{outline:2px solid var(--ice)}
#p-u :is(#u-toggle,#u-save){background:#7950e3}
#p-u #u-stop{color:#ffadb9;background:#3a2137}
#p-u .line{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
#p-u .split{justify-content:space-between}
#p-u .hero{position:relative;isolation:isolate;overflow:hidden;min-height:214px;border-radius:17px;margin-bottom:14px;background:#171428;padding:22px;display:flex;flex-direction:column;justify-content:center;align-items:start}
#p-u .hero:before{content:'';position:absolute;z-index:-1;inset:0;background:linear-gradient(90deg,#07071dee 0%,#08091cb8 44%,#06071712 92%),linear-gradient(0deg,#09091dcc,transparent 36%),var(--cover) center/cover}
#u-track{font-size:clamp(21px,2.2vw,32px);line-height:1.18;max-width:75%;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin:13px 0 7px;overflow-wrap:anywhere}
#p-u #u-artist{color:#e2dafa;max-width:80%;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
#p-u #u-bar{width:100%;accent-color:#a897ff;height:7px;margin:18px 0 5px}
#p-u #u-vol{width:102px;margin:0;padding:0;accent-color:var(--violet)}
#p-u #u-queue{max-height:315px;overflow:auto;display:grid;gap:5px;margin:10px 0 0;padding:0;list-style:none}
#u-queue li{display:flex;align-items:center;gap:9px;padding:10px 12px;border-radius:11px;border:1px solid transparent;background:#ffffff08;cursor:grab}
#u-queue li.over{border-color:var(--ice);background:#334058}
#u-queue span{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:14px}
#p-u #u-queue button{padding:5px 10px}
#p-u .dash-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
#p-u .opts{padding:14px 0;gap:8px 18px}
#p-u label{margin:0;font-size:13px;font-weight:500}
#p-u label :is(select,input:not([type=checkbox])){margin-top:6px}
#p-u input[type=checkbox]{width:auto;accent-color:#9a76ff}
#p-u .stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:12px}
#p-u .stats>div{padding:13px;border-radius:13px;background:#ffffff08;border:1px solid #ffffff15}
#p-u .stats b{display:block;margin:4px 0;font-size:20px}
#p-u .stats canvas{display:block;width:100%;height:56px}
#p-u .report{display:grid;gap:5px;font-size:13px;max-height:200px;overflow:auto}
#p-u .report div{padding:8px 10px;background:#ffffff07;border-radius:9px;overflow-wrap:anywhere}
#p-u .report small{display:block;margin:5px 0}
#p-u #u-sync{font-size:12px;color:var(--ice)}
#p-u[data-theme=arcade]{--ice:#73f7fe;--violet:#fc78c7;background:radial-gradient(ellipse at 90% 0,#10354a,transparent 42%),#111125}
#p-u[data-theme=arcade] .hero{padding:0;background:none;min-height:0}
#p-u[data-theme=arcade] .hero:before{position:relative;inset:auto;width:100%;aspect-ratio:3/1;border-radius:14px;background:var(--cover) center/cover}
#p-u[data-theme=arcade] #u-track{max-width:100%}
#p-u[data-theme=arcade] #u-artist{max-width:100%;white-space:normal;overflow-wrap:anywhere}
#p-u[data-theme=arcade] .hero.idle :is(#u-room,#u-bar,#u-time){display:none}
#p-u[data-theme=arcade] .hero:not(.idle){display:grid;grid-template-columns:clamp(78px,21%,155px) minmax(0,1fr);gap:6px 4%;align-items:center;background:linear-gradient(130deg,#291438,#101532 63%,#0a2235);padding:clamp(12px,2vw,24px)}
#p-u[data-theme=arcade] .hero:not(.idle):before{grid-row:1/4;aspect-ratio:1;border:2px solid #b596ff;background-position:right center}
#p-u[data-theme=arcade] .hero:not(.idle) #u-track{margin:0}
#p-u[data-theme=arcade] #u-room{overflow-wrap:anywhere}
#p-u[data-theme=arcade] :is(#u-bar,#u-time,#u-next){grid-column:1/-1}
#p-u[data-theme=arcade] #u-bar{accent-color:var(--violet);margin:10px 0 0}
#p-u #u-next{font-size:14px;color:var(--ice);white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
#p-u #u-search{background:#167052}
#p-u #u-search:hover{background:#208965}
#p-u[data-theme=arcade] #u-controls{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));width:100%;gap:6px}
#p-u[data-theme=arcade] #u-controls button{padding:10px 3px;font-size:clamp(12px,2.7vw,15px)}
#p-u[data-theme=arcade] #u-previous{grid-row:2}
@media(max-width:640px){#p-u .dash-grid{grid-template-columns:1fr}#p-u .stats{gap:5px}#p-u .stats>div{padding:7px}#p-u .stats b{font-size:14px}#p-u .hero{min-height:180px;padding:15px}#p-u .stats small{font-size:10px}#p-u button{padding:9px}}
`;
const html = `<style>${css}${sections.css}</style>
<section id="p-u" class="card" style="display:none">
<div class="line split"><span class="cap">RAPTOR &nbsp; / &nbsp; v${version}</span><span id="u-sync" role="status">Đang tải…</span></div>
<h2>Phòng nhạc</h2>
<div class="hero idle" id="u-hero">
  <span class="cap" id="u-room"></span><strong id="u-track">Sẵn sàng</strong>
  <span id="u-artist">Vào voice, mở Tìm bài & AI DJ để yêu cầu nhạc.</span>
  <progress id="u-bar" max="100" value="0" aria-label="Tiến trình"></progress><small id="u-time"></small>
  <span id="u-next" hidden></span>
</div>
<div class="line split">
  <div class="line" id="u-controls">
    <button id="u-previous">⏮ Trước</button><button id="u-toggle">Tạm dừng</button><button id="u-skip">Tiếp ⏭</button>
    <button id="u-search" hidden>Tìm bài</button><button id="u-radio" hidden>Radio</button><button id="u-playlist" hidden>Playlist</button>
    <button id="u-stop" title="Xóa hàng chờ và rời voice">Ngắt voice</button></div>
  <div class="line" id="u-volume"><label for="u-vol">Âm lượng</label><input id="u-vol" type="range" min="0" max="100"><output id="u-percent" for="u-vol"></output></div>
</div>
${sections.nav}
<div id="mx-play" class="music-pane">
<div class="zone"><div class="line split"><h3 id="u-count">Tiếp theo</h3>
<div class="line"><button id="mx-shuffle">Trộn bài</button><button id="mx-clear" class="del">Xóa hàng chờ</button></div></div><small id="u-hint"></small><ol id="u-queue"></ol></div>
${sections.play}</div>
<div id="mx-find" class="music-pane" hidden>${sections.find}</div>
<div id="mx-library" class="music-pane" hidden>${sections.library}</div>
<div id="mx-rank" class="music-pane" hidden>${sections.rank}</div>
<div id="mx-config" class="music-pane" hidden>
<div class="zone"><h3>Thiết lập phòng</h3>
<small class="explain">Chọn giao diện để xem thử, rồi lưu để đổi trên Discord. Khi có vai trò DJ, thành viên thường cần bỏ phiếu để qua bài.</small>
<div class="dash-grid">
  <label>Giao diện<select id="u-theme">${choices.map(c => '<option value="'+c.value+'">'+c.name+'</option>').join('')}</select></label>
  <label>Vai trò DJ<select id="u-dj"></select></label>
  <label>Âm lượng mặc định (%)<input id="u-defvol" type="number" min="0" max="100" placeholder="100"></label>
  <label>Bài chờ mỗi người (0 để tắt)<input id="u-limit" type="number" min="0" max="50" required></label>
</div>
<div class="line opts">
  <label><input id="u-dup" type="checkbox"> Chặn trùng bài</label>
  <label><input id="u-vote" type="checkbox"> Bỏ phiếu qua bài</label>
  <label><input id="u-stay" type="checkbox"> Voice 24/7</label>
</div>
<small class="explain">Chặn trùng từ chối yêu cầu lặp lại bài đang phát hoặc đã chờ. DJ và quản trị viên được miễn chặn trùng và giới hạn bài. Voice 24/7 giữ bot trong phòng khi hết bài, vẫn cho phép ngắt và hẹn giờ.</small>
</div>${sections.config}</div>
<div id="mx-health" class="music-pane" hidden>${sections.health}
<div class="zone"><div class="line split"><h3>Trạng thái bot</h3><small>Mẫu 5 giây · CPU theo một lõi</small></div>
<div class="stats">${['CPU','RAM','Ping'].map((name,n) => '<div><small>'+name+'</small><b id="u-stat'+n+'">—</b><canvas width="430" height="110" id="u-chart'+n+'" aria-label="'+name+'"></canvas></div>').join('')}</div></div>
<div class="zone dash-grid"><div><h3>Dịch vụ</h3><div id="u-services" class="report"></div></div>
<div><h3>Sự cố gần đây</h3><div id="u-errors" class="report"></div></div></div>
</div></section>`;

// Các hàm dưới chạy bên trong trang quản trị, dùng cùng phiên OAuth và API với các tab khác.
function musicView($, api, toast, G, connectMusic) {
  const root = '/dashboard/api/guilds/' + G + '/music';
  const samples = [[],[],[]];
  let state, moving = null, changing = false, loading = false, epoch = 0, lastSample = 0;
  const text = (id, value) => { $('u-' + id).textContent = value; };
  let themeDirty = false;
  function cover(m = state) {
    const theme = $('u-theme').value;
    const arcade = theme === 'arcade', idle = !m?.playing;
    const hero = $('u-hero');
    $('p-u').dataset.theme = theme;
    hero.style.setProperty('--cover', 'url("/dashboard/music-art/' + theme + '")');
    hero.classList.toggle('idle',idle);
    for (const id of ['previous','toggle','skip','volume']) $('u-'+id).hidden = arcade && idle;
    $('u-stop').hidden = arcade && !m?.version;
    $('u-search').hidden = !arcade;
    $('u-radio').hidden = $('u-playlist').hidden = !arcade || !idle;
    text('search', idle ? '🔎 Tìm bài' : '＋ Thêm bài');
    text('toggle', m?.paused ? (arcade ? '▶ Phát tiếp' : '▶ Tiếp tục') : 'Ⅱ Tạm dừng');
    text('track', m?.current?.title || (arcade ? 'Hôm nay nghe gì?' : 'Sẵn sàng'));
    text('artist', idle ? (arcade ? 'Vào voice rồi bấm Tìm bài để nhập tên hoặc link.' :
      'Vào voice, mở Tìm bài & AI DJ để yêu cầu nhạc.') : m.current.author || 'Chưa rõ nghệ sĩ');
    $('u-next').hidden = !arcade || idle;
    if (arcade && !idle) {
      const repeats = m.loop === 'track' || (m.loop === 'queue' && !m.queue.length);
      const next = repeats ? m.current : m.queue[0];
      const mode = { track:'Lặp bài', queue:'Lặp hàng chờ', autoplay:'Tự phát' }[m.loop] || 'Tắt lặp';
      text('next', mode + '  ·  Tiếp theo  ' + (next?.title || 'Chưa có bài'));
      $('u-next').title = $('u-next').textContent;
    }
  }
  const tools = connectMusic($, api, root, load, () => state, () => studio.checkBoard());
  function init(st, roles, channels = []) {
    tools.init(channels,st);
    themeDirty = false;
    $('u-theme').value = st.musicTheme || 'galaxy';
    $('u-dj').replaceChildren(new Option('Mọi người',''), ...roles.map(role => new Option(role.name, role.id)));
    if (st.musicDjRoleId && !roles.some(r => r.id === st.musicDjRoleId)) {
      $('u-dj').add(new Option('Vai trò đã xóa · chọn lại', st.musicDjRoleId));
    }
    $('u-dj').value = st.musicDjRoleId || '';
    $('u-limit').value = st.musicMemberLimit ?? 5;
    $('u-defvol').value = st.musicDefaultVolume ?? '';
    $('u-dup').checked = st.musicPreventDuplicates !== false;
    $('u-stay').checked = !!st.musicStay;
    $('u-vote').checked = !!st.musicVote;
    $('u-save').disabled = false;
    cover();
  }
  function report(health) {
    if (Date.now() - lastSample >= 4000) {
      lastSample = Date.now();
      [health.cpu,health.ram,health.ping].forEach((v,n) => {
        const data = samples[n], color = ['#a996ff','#67e6d6','#ff98bb'][n];
        data.push(Math.max(0,v));
        if (data.length > 60) data.shift();
        text('stat'+n, v < 0 ? '—' : v + ['%', ' MB',' ms'][n]);
        const c = $('u-chart'+n).getContext('2d');
        const max = Math.max(...data, n === 0 ? 100 : 1);
        c.clearRect(0,0,430,110);
        c.beginPath();
        data.forEach((point,i) => c.lineTo(4 + 422 * i / Math.max(10,data.length-1), 102 - 94 * point / max));
        if (data.length === 1) c.lineTo(7,102 - 94 * data[0] / max);
        c.strokeStyle = color; c.lineWidth = 4; c.lineCap = 'round'; c.stroke();
        c.fillStyle = color; c.fillRect(0,100,430,1);
      });
    }
    const row = (value, advice) => {
      const el = document.createElement('div');
      el.textContent = value;
      if (advice) { const hint = document.createElement('small'); hint.textContent = advice; el.append(hint); }
      return el;
    };
    $('u-services').replaceChildren(...health.services.map(s => row(s)));
    const errors = health.errors.map(e => row(new Date(e.at).toLocaleTimeString('vi-VN') + ' · ' + e.text, e.advice));
    $('u-errors').replaceChildren(...(errors.length ? errors : [row('Chưa ghi nhận lỗi.')]));
  }
  function showQueue(m) {
    const list = $('u-queue');
    text('count','Tiếp theo · ' + m.queueCount + ' bài');
    text('hint', m.queueCount ? 'Kéo thả hoặc dùng mũi tên để đổi thứ tự.' + (m.queueCount > 100 ? ' Hiện 100 bài đầu.' : '') : 'Hàng chờ trống.');
    list.replaceChildren(...m.queue.map((song,n) => {
      const item = document.createElement('li'), title = document.createElement('span');
      title.textContent = (n+1) + '   ·   ' + song.title;
      title.title = song.title;
      item.draggable = true;
      item.append(title);
      item.ondragstart = e => { moving = n; e.dataTransfer.setData('text/plain', String(n)); };
      item.ondragend = () => { moving = null; item.classList.remove('over'); };
      item.ondragover = e => { if (moving !== null) { e.preventDefault(); item.classList.add('over'); } };
      item.ondragleave = () => item.classList.remove('over');
      item.ondrop = e => {
        e.preventDefault();
        item.classList.remove('over');
        const from = moving;
        moving = null;
        if (from !== null && from !== n) act('move', { from, to: n });
      };
      for (const delta of [-1,1]) {
        const b = document.createElement('button'), to = n+delta;
        b.textContent = delta < 0 ? '↑' : '↓';
        b.setAttribute('aria-label', 'Đưa bài ' + (n+1) + (delta < 0 ? ' lên' : ' xuống'));
        b.disabled = to < 0 || to >= m.queue.length;
        b.onclick = () => act('move', { from:n, to });
        item.append(b);
      }
      const remove = document.createElement('button');
      remove.textContent = 'Gỡ';
      remove.setAttribute('aria-label','Gỡ bài ' + (n+1) + ' khỏi hàng chờ');
      remove.onclick = () => tools.remove(n);
      item.append(remove);
      return item;
    }));
  }
  async function load() {
    if (loading || changing || moving !== null || document.hidden || $('p-u').style.display === 'none') return;
    const ticket = epoch;
    loading = true;
    try {
      const m = await api('GET',root);
      if (ticket !== epoch || moving !== null) return;
      text('room', (m.paused ? 'TẠM DỪNG' : m.playing ? 'ĐANG PHÁT' : 'RAPTOR MUSIC') + (m.voice ? '  /  ' + m.voice : ''));
      if (!themeDirty && m.musicTheme && document.activeElement !== $('u-theme')) $('u-theme').value = m.musicTheme;
      cover(m);
      text('time', m.playing ? (m.position || '00:00') + '  /  ' + (m.current.duration || 'LIVE') : '');
      $('u-bar').value = m.progress || 0;
      for (const name of ['toggle','previous','skip','vol']) $('u-'+name).disabled = !m.playing;
      $('u-stop').disabled = !m.version;
      if (document.activeElement !== $('u-vol')) {
        $('u-vol').value = m.volume ?? 0;
        text('percent',(m.volume ?? 0) + '%');
      }
      if (state?.version !== m.version) showQueue(m);
      state = m;
      tools.update(m);
      $('p-u').dispatchEvent(new Event('raptor-preview',{bubbles:true}));
      report(m.health);
      text('sync','● ' + new Date().toLocaleTimeString('vi-VN'));
    } catch { text('sync','Mất kết nối · đang thử lại'); }
    finally { loading = false; if (ticket !== epoch && !changing) load(); }
  }
  async function act(action, body = {}) {
    if (changing || !state && action !== 'settings') return;
    changing = true;
    epoch++;
    try {
      const config = action === 'settings';
      await api(config ? 'PUT' : 'POST',root+'/'+action,config ? body : { ...body, version: state.version });
      if (config) {
        themeDirty = $('u-theme').value !== body.musicTheme;
        toast('Đã lưu cài đặt nhạc.');
      }
    } catch (e) { toast(e.message); }
    finally { changing = false; await load(); }
  }
  $('u-theme').onchange = () => { themeDirty = true; cover(); };
  function jump(pane, field) {
    $('p-u').querySelector('[data-pane="' + pane + '"]').click();
    $('mx-'+field).focus();
  }
  $('u-search').onclick = () => jump('find','query');
  $('u-radio').onclick = () => jump('find','genre');
  $('u-playlist').onclick = () => {
    $('mx-kind').value = 'playlist';
    jump('library','kind');
  };
  $('u-toggle').onclick = () => act(state?.paused ? 'resume' : 'pause');
  $('u-skip').onclick = () => act('skip');
  $('u-previous').onclick = () => act('previous');
  $('u-stop').onclick = () => { if (confirm('Xóa hàng chờ và ngắt kết nối voice?')) act('stop'); };
  $('u-vol').oninput = e => text('percent', e.target.value + '%');
  $('u-vol').onchange = e => act('volume',{ volume:Number(e.target.value) });
  $('u-save').onclick = () => {
    if (!$('u-defvol').reportValidity() || !$('u-limit').reportValidity()) return;
    act('settings', {
      musicTheme: $('u-theme').value, musicDjRoleId: $('u-dj').value || null, musicMemberLimit: Number($('u-limit').value),
      musicDefaultVolume: $('u-defvol').value === '' ? null : Number($('u-defvol').value),
      musicPreventDuplicates: $('u-dup').checked, musicStay: $('u-stay').checked, musicVote: $('u-vote').checked,
    });
  };
  setInterval(load,5000);
  return { init, load, current:() => state };
}
module.exports = { html, script: 'const musicTab = (' + musicView.toString() + ')($,api,toast,G,' + require('./musicClient').toString() + ');' };
