const ops=require('./operationsView');
const {brand,icon,switchTheme,esc,normalize,css} = require('./web');

// Dùng chung khi mở trang và khi làm mới trong nền.
function cards(guilds, icons, escape) {
  return guilds.map(g=>{
    const id=encodeURIComponent(g.id), name=g.name||g.id;
    const state=g.bot===true?'in':g.bot===false?'out':'pending';
    const image=g.icon?`<img loading="lazy" decoding="async" alt="" src="https://cdn.discordapp.com/icons/${id}/${encodeURIComponent(g.icon)}.png?size=128">`:'';
    let href='', action='Chờ kết nối', status='Đang kết nối Discord';
    if(state==='in'){
      href=`href="/dashboard/${id}"`;
      action=icons.manage;
      status='Đã có RAPTOR';
    }else if(state==='out'){
      status='Chưa mời bot';
      action='Chưa có link mời';
      if(g.inviteUrl?.startsWith('https://discord.com/oauth2/authorize?')){
        href=`href="${escape(g.inviteUrl)}" target="_blank" rel="noopener"`;
        action=icons.invite;
      }
    }
    return `<a class="srv card${state==='in'?' joined':''}" data-state="${state}" ${href}>
      <div class="server-icon">${escape(name.slice(0,2).toUpperCase())}${image}</div>
      <div class="server-name"><b>${escape(name)}</b><p class="mut">${status}</p></div>
      <span class="action">${action}</span></a>`;
  }).join('');
}

function html(user, guilds, arkRole) {
  return `<header class="chooser-header"><div>${brand}
    <span class="viewer">${esc(user.username)}</span>${switchTheme}
    <a class="btn ghost" href="/dashboard/logout" aria-label="Đăng xuất">${icon('logout')}<span>Đăng xuất</span></a>
  </div></header>
  <main class="chooser">
    <div class="chooser-banner"><small>RAPTOR　 /　 DASHBOARD</small>
      <h1>Chọn server</h1><p>Đây là các server bạn có quyền quản lý trên Discord.</p>
    </div>
    ${ops.html}
    ${arkRole ? `<a class="ark-entry" href="/dashboard/ark">
      <span class="ark-mark" aria-hidden="true">A</span>
      <span><strong>Quản lý máy chủ ARK</strong><small>ARK ASA Manager · ${arkRole==='owner'?'Chủ máy chủ':arkRole==='setup'?'Chọn server của bạn':'Chỉ xem'}</small></span>
      <span aria-hidden="true">→</span></a>` : ''}
    <details id="bot-guilds" class="card" hidden>
      <summary>${icon('server')} Server RAPTOR đang tham gia <span id="bot-guilds-count"></span></summary>
      <p class="mut">Chỉ chủ bot xem được danh sách này. Quyền quản lý từng server do Discord cấp.</p>
      <div class="row"><div class="search">${icon('search')}<input type="search" id="bot-guild-search" placeholder="Tên hoặc ID" aria-label="Tìm server RAPTOR đang tham gia"></div>
      <button class="ghost" id="bot-guild-refresh">${icon('refresh')} Làm mới</button></div>
      <ul id="bot-guild-list" aria-live="polite"></ul>
    </details>
    <div class="filters">
      <div class="filter-group" aria-label="Trạng thái bot" role="group">
      ${[['all','Tất cả'],['in','Đã có bot'],['out','Chưa mời']].map(([id,label])=>`<button data-filter="${id}" aria-pressed="${id==='all'}">${label}<small></small></button>`).join('')}
      </div>
      <div class="search">${icon('search')}<input id="guild-search" type="search" aria-label="Tìm server" placeholder="Tìm server…"></div>
    </div>
    <section id="list" aria-live="polite">${guilds?cards(guilds,actions,esc):'<p class="mut">Đang tải server…</p>'}</section>
    <p id="guild-notice" hidden><span class="mut"></span> <button class="ghost">Thử lại</button></p>`;
}

function mount(normalize,icons,mountOps,cards,escape) {
  const list=document.getElementById('list'), search=document.getElementById('guild-search');
  const filters=[...document.querySelectorAll('[data-filter]')];
  const owner=document.getElementById('bot-guilds'), rows=document.getElementById('bot-guild-list');
  const find=document.getElementById('bot-guild-search'),refresh=document.getElementById('bot-guild-refresh');
  const total=document.getElementById('bot-guilds-count');
  let selected='all', joined=[];
  function drawJoined(){
    const q=normalize(find.value.trim());
    const matched=joined.filter(g=>normalize(g.name).includes(q)||g.id.includes(q));
    rows.replaceChildren();
    for(const g of matched) {
      const li=document.createElement('li'), name=document.createElement('b'), id=document.createElement('code');
      name.textContent=g.name;
      id.textContent=g.id;
      li.append(name,id);
      rows.append(li);
    }
    if(!matched.length) rows.textContent=joined.length?'Không có kết quả phù hợp.':'RAPTOR chưa tham gia server nào.';
  }
  async function loadJoined(){
    refresh.disabled=true;
    find.disabled=true;
    total.textContent='…';
    rows.textContent='Đang tải…';
    joined=[];
    try {
      const r=await fetch('/dashboard/api/owner/guilds',{cache:'no-store'});
      if(r.status===401||r.status===403){owner.hidden=true;total.textContent='';rows.replaceChildren();return;}
      if(!r.ok)throw Error();
      joined=(await r.json()).guilds;
      total.textContent=String(joined.length);
      find.disabled=false;
      drawJoined();
    }catch{
      total.textContent='—';
      rows.textContent='Chưa lấy được danh sách. Bấm Làm mới khi bot online.';
    }finally{refresh.disabled=false;}
  }
  refresh.onclick=loadJoined;
  find.oninput=drawJoined;
  const notice=document.getElementById('guild-notice'), retry=notice.querySelector('button');
  const empty=document.createElement('p');
  empty.className='mut';
  let links=[];
  function warn(message){
    notice.querySelector('span').textContent=message;
    notice.hidden=false;
  }
  function draw(){
    const query=normalize(search.value);
    const results=links.filter(link=>normalize(link.querySelector('b').textContent).includes(query));
    const matches=(link,key)=>key==='all'||link.dataset.state===key;
    filters.forEach(btn=>{
      btn.setAttribute('aria-pressed',btn.dataset.filter===selected);
      btn.querySelector('small').textContent=results.filter(link=>matches(link,btn.dataset.filter)).length;
    });
    const visible=results.filter(link=>matches(link,selected));
    empty.textContent=links.length?'Không có server phù hợp. Thử đổi bộ lọc hoặc từ khóa.':'Bạn chưa có quyền quản lý server nào.';
    if(!visible.length)list.replaceChildren(empty);
    else if(visible.length!==list.children.length||visible.some((link,i)=>list.children[i]!==link))list.replaceChildren(...visible);
  }
  function bind(){
    links=[...list.querySelectorAll('.srv')];
    for(const img of list.querySelectorAll('img')){
      img.onload=()=>img.classList.add('loaded');
      if(img.complete&&img.naturalWidth)img.onload();
    }
    for(const link of links){
      if(link.target==='_blank')link.onclick=()=>window.addEventListener('focus',load,{once:true});
    }
    draw();
    if(links.some(link=>link.dataset.state==='pending'))warn('RAPTOR đang kết nối Discord.');
  }
  async function load(){
    if(retry.disabled)return;
    retry.disabled=true;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),8000);
    try {
      const res=await fetch('/dashboard/api/me',{signal:controller.signal,cache:'no-store'});
      if(res.status===401){location.assign('/dashboard');return;}
      if(!res.ok)throw Error();
      const data=await res.json();
      if(!Array.isArray(data.guilds))throw Error();
      notice.hidden=true;
      const next=document.createElement('template');
      next.innerHTML=cards(data.guilds,icons,escape);
      if(next.innerHTML!==initial){
        initial=next.innerHTML;
        list.replaceChildren(next.content);
        bind();
      }else if(links.some(link=>link.dataset.state==='pending'))warn('RAPTOR đang kết nối Discord.');
      const showOwner=!!data.bot?.canListGuilds;
      if(showOwner&&owner.hidden){loadJoined();mountOps();}
      owner.hidden=!showOwner;
    }catch{
      if(!links.length&&initial===null)list.replaceChildren();
      warn('Chưa cập nhật được danh sách server.');
    }finally{
      clearTimeout(timer);
      retry.disabled=false;
    }
  }
  let initial=list.firstElementChild?.matches('p')?null:list.innerHTML;
  search.oninput=draw;
  filters.forEach(btn=>btn.onclick=()=>{selected=btn.dataset.filter;draw();});
  retry.onclick=load;
  if(initial!==null)bind();
  load();
}

const actions={manage:'Quản lý '+icon('arrow'),invite:'Mời bot '+icon('plus')};
module.exports={html,styles:css('chooser')+ops.styles,script:`(${mount})(${normalize},${JSON.stringify(actions)},${ops.mount},${cards},${esc});`};
