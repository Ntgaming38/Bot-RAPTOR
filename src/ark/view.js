'use strict';
const {shell,brand,switchTheme,css,icon,esc}=require('../dashboard/web');
const {ACTIONS,ERRORS}=require('./service');

function render(role) {
  const owner=role==='owner';
  const body=`<header class="ark-nav"><div><a href="/dashboard" aria-label="Chọn server">‹</a>${brand}
      ${switchTheme}<a class="btn ghost" href="/dashboard/logout" aria-label="Đăng xuất">${icon('logout')}</a></div></header>
    <main class="ark">
      <div class="ark-path"><a href="/dashboard">Chọn server</a><span> / </span> Quản lý máy chủ ARK</div>
      <div class="ark-layout">
        <section class="ark-panel">
          <div class="ark-hero"><small>RAPTOR　 /　 ${owner?'CHỦ MÁY CHỦ':'CHỈ XEM'}</small><h1>ARK ASA</h1><b>MANAGER</b></div>
          <div class="ark-data"><div id="ark-maps" aria-label="Bản đồ"><p>Đang lấy trạng thái…</p></div>
            <div class="ark-meters" id="ark-meters"></div>
            <div class="ark-time"><span id="ark-time" role="status"></span><button id="ark-reload" title="Làm mới" aria-label="Làm mới">${icon('refresh')}</button></div>
          </div>
        </section>
        <div class="ark-aside">
          <section class="ark-card" id="ark-controls" hidden>
            <div class="ark-row"><h2 id="ark-name">Bản đồ</h2><span id="ark-state"></span></div>
            <div id="ark-actions"></div>
            <div class="ark-toolbar">
              <button data-tab="players">Người chơi</button><button data-tab="mods">Mod</button><button data-tab="info">Cài đặt</button>
            </div>
            <div id="ark-info"></div>
          </section>
          <p id="ark-note" role="status" hidden></p>
          ${owner?`<section class="ark-card">
            <details id="ark-connect"><summary>Kết nối VPS ARK <small id="ark-link"></small></summary>
            <p>Trên VPS ARK, kết nối cùng mạng Tailscale với RAPTOR. Trong ARK ASA Manager, mở <b>Giám sát → Ghép nối RAPTOR</b> và dán mã dùng một lần.</p>
            <div class="ark-row"><button id="ark-pair">Tạo mã ghép nối</button><button id="ark-revoke" class="ghost">Ngắt kết nối</button></div>
            <div id="ark-codebox" hidden><p>Mã hết hạn sau 5 phút. Chỉ dán vào máy chủ ARK của bạn. Ghép nối thành công sẽ thay kết nối cũ.</p>
            <input id="ark-code" readonly aria-label="Mã ghép nối" autocomplete="off" type="password"><button id="ark-copy">Sao chép mã</button></div>
            <p>Gõ <b>/ark panel</b> trong kênh Discord bạn muốn đặt bảng. Mọi người trong kênh có thể xem bảng. Chỉ bạn điều khiển được.</p>
            </details>
          </section>
          <section class="ark-card">
            <details id="ark-grants"><summary>Quyền xem Dashboard</summary>
            <p>Quản trị viên của server Discord này được xem. Cấp thêm quyền xem cho thành viên bằng Discord User ID. Chỉ chủ máy chủ được điều khiển.</p>
            <form id="ark-grant"><input id="ark-id" type="text" autocomplete="off" inputmode="numeric" required maxlength="20" pattern="[1-9][0-9]{16,19}" placeholder="Discord User ID" aria-label="Discord User ID"><button>Cấp quyền</button></form>
            <div id="ark-members"></div></details>
          </section>
          <section class="ark-card"><details open><summary>Nhật ký thao tác</summary><div id="ark-log"></div></details></section>`:
          '<p class="ark-card">Bạn được xem thông tin ARK. Chỉ chủ máy chủ có thể điều khiển và cấp quyền.</p>'}
        </div>
      </div>
      <dialog id="ark-confirm"><h2>Xác nhận thao tác</h2><p></p><form method="dialog"><button class="ghost" value="cancel">Hủy</button><button value="yes">Xác nhận</button></form></dialog>
    </main>`;
  return shell('Quản lý máy chủ ARK',body,`<script>(${mount})(${owner},${JSON.stringify(ACTIONS)},${JSON.stringify(ERRORS)})</script>`,css('ark'));
}

function mount(owner,labels,errors){
  const el=id=>document.getElementById('ark-'+id);
  const safe=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clock=t=>new Date(t).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const n=x=>x==null?'—':x.toLocaleString('vi-VN',{maximumFractionDigits:1});
  const nick=m=>m?.state==='online'?'Đang chạy':['running','restarting'].includes(m?.state)?'Chờ RCON':['exited','absent','dead','created'].includes(m?.state)?'Đã dừng':'Cần kiểm tra';
  const tell=x=>{el('note').textContent=x;el('note').hidden=!x;};
  let value={},selected='',tab='players',polling=false,sending=false,first=true,codeTimer;
  const current=()=>value.maps?.find(m=>m.id===selected);
  async function api(name,data){
    const res=await fetch('/dashboard/api/ark/'+name,{method:data?'POST':'GET',cache:'no-store',headers:data?{'Content-Type':'application/json','X-Raptor-Ark':'1'}:{},
      body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(12000)});
    if([401,403].includes(res.status)){
      document.querySelector('.ark').replaceChildren();
      location.replace('/dashboard');
      throw Error('Đã đóng phiên quản lý.');
    }
    const json=await res.json();
    if(!res.ok)throw Error(json.error||'Yêu cầu thất bại.');
    return json;
  }
  function draw(){
    const {maps=[],metrics={},fresh,busy,paired,at}=value;
    if(!current())selected=(maps.find(m=>m.state==='online')||maps[0])?.id||'';
    el('maps').innerHTML=maps.map(m=>`<button class="ark-map" data-map="${m.id}" aria-pressed="${m.id===selected}">
        <i class="${m.id==='ark-ragnarok'?'volcano':'island'}"></i>
        <span><strong>${m.name}</strong><small>${m.players?.length??(nick(m)==='Đã dừng'?0:'—')}/${m.max||'—'} người chơi</small></span>
        <em class="${m.state==='online'?'active':''}">● ${nick(m)}</em></button>`).join('') ||
      `<div class="ark-empty"><b>${!paired?'Chưa ghép nối VPS ARK':!fresh?'Đang chờ kết nối VPS ARK':'Chưa có hồ sơ map'}</b>
       <p>${fresh?'Kiểm tra hồ sơ The Island và Ragnarok trong ARK ASA Manager.':owner?'Mở mục Kết nối VPS ARK để kiểm tra hoặc ghép nối.':'Liên hệ chủ máy chủ để kiểm tra kết nối.'}</p></div>`;
    const meters=[['CPU','cpu',100],['RAM','ram',metrics.ramTotal],['Ổ đĩa','disk',metrics.diskTotal]];
    el('meters').innerHTML=fresh?meters.map(([title,key,total])=>{
      const ratio=total&&metrics[key]!=null?Math.min(100,100*metrics[key]/total):0;
      return `<div><small>${title}</small><b>${n(metrics[key])}${key==='cpu'?'%':'<span> / '+n(total)+' GB</span>'}</b>
        <i><u style="width:${ratio}%;background:${ratio>85?'#ffb85f':'#5bdad0'}"></u></i></div>`;
    }).join(''):'';
    el('time').textContent=busy?'Đang xử lý yêu cầu…':(at?'Lần đo gần nhất · '+clock(at):'Chưa có số liệu')+'　·　30 giây';
    const m=current();
    el('controls').hidden=!m;
    if(m){
      el('name').textContent=m.name;
      el('state').textContent=nick(m);
      const other=maps.find(x=>x.id!==selected);
      const active=m.state==='online',empty=active&&m.players?.length===0;
      const button=(key,ok,style='')=>`<button class="${style}" data-action="${key}" ${!ok||busy||sending?'disabled':''}>${labels[key]}</button>`;
      el('actions').innerHTML=owner?button('save',active,'green')+button('backup',true,'slate')+
        button('switch',empty&&nick(other)==='Đã dừng')+(nick(m)==='Đã dừng'?button('start',!other||nick(other)==='Đã dừng','green'):button('restart',empty,'slate')+button('stop',empty,'red'))+
        (m.players?.length?'<small>Đợi người chơi thoát trước khi dừng, khởi động lại hoặc đổi map.</small>':''):'';
      document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(tab===b.dataset.tab)));
      if(tab==='players')el('info').innerHTML=m.players?.length?m.players.map(x=>`<p>${safe(x)}</p>`).join(''):
        (m.players?'Chưa có người chơi.':'Chưa có dữ liệu người chơi từ RCON.');
      if(tab==='mods')el('info').innerHTML=m.mods.map(x=>`<div class="ark-row"><b>Mod ${x.id}</b>
        ${owner?`<button data-mod="${x.id}" ${busy||sending?'disabled':''}>${x.enabled?'Tắt':'Bật'}</button>`:x.enabled?'Bật':'Tắt'}</div>`).join('')||'Không có mod.';
      if(tab==='info')el('info').innerHTML=`${m.pve?'PvE':'PvP'}　·　Steam ${safe(m.build||'—')}　·　Auto Manager ${m.auto?'bật':'tắt'}<p>Sao lưu gần nhất · ${m.backup?new Date(m.backup).toLocaleString('vi-VN'):'—'}</p>`;
    }
    if(!owner)return;
    if(first)el('connect').open=!paired;
    first=false;
    el('link').textContent=fresh?'Đã kết nối':paired?'Chờ VPS':'Chưa ghép nối';
    el('revoke').disabled=busy||!paired;
    el('pair').disabled=!!busy;
    el('members').innerHTML=value.grants.map(id=>`<div class="ark-row"><span>${safe(id)}</span><button class="ghost" data-remove="${safe(id)}">Thu hồi</button></div>`).join('');
    el('log').innerHTML=value.history.map(h=>`<div class="ark-record"><b>${safe(labels[h.action])} · ${h.map==='ark-ragnarok'?'Ragnarok':'The Island'}</b>
       <small>${clock(h.at)} · ${h.origin==='web'?'Web':'Discord'} · ${safe(h.error?errors[h.error]:({done:'Hoàn tất',queued:'Chờ VPS',running:'Đang chạy'})[h.status])}</small></div>`).join('')||'<p>Chưa có thao tác.</p>';
  }
  async function refresh(){
    if(polling||el('confirm').open)return;
    polling=true;
    try{
      const data=await api('status');
      if(owner!==(data.role==='owner')){location.replace('/dashboard');return;}
      if(value.busy&&!data.busy)tell('');
      value=data;draw();
    }catch{value={maps:[],grants:[],history:[]};draw();tell('Không thể tải trạng thái. Hãy kiểm tra lại kết nối.');}
    finally{polling=false;}
  }
  function ask(text){
    const box=el('confirm');
    box.querySelector('p').textContent=text;
    box.returnValue='';
    return new Promise(done=>{box.onclose=()=>done(box.returnValue==='yes');box.showModal();});
  }
  function hideCode(){el('codebox').hidden=true;el('code').value='';}
  document.querySelector('.ark').addEventListener('click',async e=>{
    const b=e.target.closest('button');
    if(!b||b.closest('dialog')||b.closest('#ark-grant')||sending)return;
    if(b.dataset.map){selected=b.dataset.map;draw();return;}
    if(b.dataset.tab){tab=b.dataset.tab;draw();return;}
    if(b===el('reload'))return refresh();
    if(!owner)return;
    sending=true;
    try{
      if(b===el('copy')){
        try{await navigator.clipboard.writeText(el('code').value);b.textContent='Đã sao chép';}
        catch{el('code').type='text';el('code').select();}
        return;
      }
      if(b===el('pair')){
        const data=await api('pair',{});
        el('code').type='password';el('code').value=data.code;el('codebox').hidden=false;el('copy').textContent='Sao chép mã';
        clearTimeout(codeTimer);codeTimer=setTimeout(hideCode,data.seconds*1000);return;
      }
      if(b===el('revoke')&&await ask('Ngắt liên kết với VPS ARK? Game vẫn tiếp tục chạy.')){
        await api('disconnect',{});hideCode();tell('Đã ngắt kết nối.');
      }
      if(b.dataset.remove&&await ask('Thu hồi quyền của ID '+b.dataset.remove+'?')){
        await api('access',{id:b.dataset.remove,allow:false});tell('Đã thu hồi quyền cấp theo ID.');
      }
      if(b.dataset.action||b.dataset.mod){
        const m=current(),action=b.dataset.action||'toggle';
        const q={action,map:m.id};
        if(action==='switch')q.target=value.maps.find(x=>x.id!==m.id).id;
        if(action==='toggle'){q.modId=b.dataset.mod;q.enabled=!m.mods.find(x=>x.id===q.modId).enabled;}
        let r=await api('action',q);
        if(r.confirm){
          const title=action==='switch'?m.name+' → '+value.maps.find(x=>x.id===q.target).name:
           action==='toggle'?(q.enabled?'Bật':'Tắt')+' mod '+q.modId+' · '+m.name+'. Tự sao lưu trước khi đổi, áp dụng sau khi khởi động lại.':labels[action]+' · '+m.name;
          if(!await ask(title))return;
          r=await api('action',{...q,confirm:r.confirm});
        }
        tell('Đã xếp yêu cầu. Theo dõi kết quả trong Nhật ký thao tác.');
      }
      await refresh();
    }catch(err){tell(err.message);}
    finally{sending=false;draw();}
  });
  el('grant')?.addEventListener('submit',async e=>{
    e.preventDefault();
    if(sending)return;
    sending=true;
    try{
      await api('access',{id:el('id').value.trim(),allow:true});
      el('id').value='';tell('Đã cấp quyền xem.');await refresh();
    }catch(err){tell(err.message);}
    finally{sending=false;draw();}
  });
  const tick=async()=>{if(!document.hidden)await refresh();setTimeout(tick,value.busy?4000:30000);};
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  tick();
}

function setupPage(choices){
  const html=`<header class="ark-nav"><div><a href="/dashboard" aria-label="Chọn server">‹</a>${brand}${switchTheme}</div></header>
    <main class="ark"><div class="ark-path"><a href="/dashboard">Chọn server</a><span> / </span> Quản lý máy chủ ARK</div>
    <section class="ark-card ark-setup"><h2>Chọn server Discord của bạn</h2>
      <p>Quyền điều khiển ARK gắn với tài khoản của bạn và duy nhất một server. Chỉ bạn dùng được lệnh và nút điều khiển.</p>
      <label for="ark-server">Server bạn sở hữu</label>
      <select id="ark-server">${choices.map(g=>`<option value="${g.id}">${esc(g.name)} · ${g.id}</option>`).join('')}</select>
      <p>Admin của server này và thành viên bạn cấp ID chỉ được xem Dashboard. Sau khi xác nhận, muốn đổi server bạn cần sửa cấu hình trên VPS RAPTOR.</p>
      <button id="ark-bind">Xác nhận server</button><p role="status" id="ark-setup-result"></p>
    </section></main>`;
  return shell('Quản lý máy chủ ARK',html,`<script>(${setupClient})();</script>`,css('ark'));
}
function setupClient(){
  const button=document.getElementById('ark-bind'), list=document.getElementById('ark-server');
  button.onclick=async()=>{
    if(!confirm('Chỉ cho phép tài khoản của bạn quản lý ARK tại '+list.selectedOptions[0].textContent+'?'))return;
    button.disabled=true;
    try{
      const res=await fetch('/dashboard/api/ark/setup',{method:'POST',headers:{'Content-Type':'application/json','X-Raptor-Ark':'1'},
        body:JSON.stringify({guild:list.value})});
      if(!res.ok)throw Error();
      if(!(await res.json()).registered)alert('Đã lưu server. RAPTOR chưa đăng ký được /ark. Kiểm tra quyền cài lệnh Discord.');
      location.reload();
    }catch{
      document.getElementById('ark-setup-result').textContent='Không xác nhận được quyền sở hữu. Tải lại trang để kiểm tra.';
      button.disabled=false;
    }
  };
}

module.exports={render,setupPage};
