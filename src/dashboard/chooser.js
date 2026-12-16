const ops=require('./operationsView');
const {brand,icon,switchTheme,esc,normalize,css} = require('./web');

function html(user) {
  return `<header class="chooser-header"><div>${brand}
    <span class="viewer">${esc(user.username)}</span>${switchTheme}
    <a class="btn ghost" href="/dashboard/logout" aria-label="Đăng xuất">${icon('logout')}<span>Đăng xuất</span></a>
  </div></header>
  <main class="chooser">
    <div class="chooser-banner"><small>RAPTOR　 /　 DASHBOARD</small>
      <h1>Chọn server</h1><p>Đây là các server bạn có quyền quản lý trên Discord.</p>
    </div>
    ${ops.html}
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
    <section id="list" aria-live="polite"><p class="mut">Đang tải server…</p></section>`;
}

function mount(normalize,icons,mountOps) {
  const list=document.getElementById('list'), search=document.getElementById('guild-search');
  const filters=[...document.querySelectorAll('[data-filter]')];
  const owner=document.getElementById('bot-guilds'), rows=document.getElementById('bot-guild-list');
  const find=document.getElementById('bot-guild-search'),refresh=document.getElementById('bot-guild-refresh');
  const total=document.getElementById('bot-guilds-count');
  let guilds=[], selected='all', joined=[];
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
  function draw() {
    list.replaceChildren();
    const query=normalize(search.value);
    const results=guilds.filter(g=>normalize(g.name).includes(query));
    const matches=(g,key)=>key==='all'||(key==='in')===!!g.bot;
    filters.forEach(btn=>{
      btn.setAttribute('aria-pressed',btn.dataset.filter===selected);
      btn.querySelector('small').textContent=results.filter(g=>matches(g,btn.dataset.filter)).length;
    });
    for(const g of results.filter(g=>matches(g,selected))) {
      const link=document.createElement('a');
      link.className='srv card'+(g.bot?' joined':'');
      link.innerHTML=`<div class="server-icon"></div><div class="server-name"><b></b><p class="mut"></p></div>
        <span class="action">${g.bot?icons.manage:icons.invite}</span>`;
      const avatar=link.querySelector('.server-icon');
      avatar.textContent=g.name.slice(0,2).toUpperCase();
      if(g.icon){
        const img=new Image();
        img.alt='';
        img.onload=()=>avatar.replaceChildren(img);
        img.src='https://cdn.discordapp.com/icons/'+g.id+'/'+g.icon+'.png?size=128';
      }
      link.querySelector('b').textContent=g.name;
      link.querySelector('p').textContent=g.bot?'Đã có RAPTOR':'Chưa mời bot';
      if(g.bot) link.href='/dashboard/'+encodeURIComponent(g.id);
      else if(g.inviteUrl) {
        link.href=g.inviteUrl;
        link.target='_blank';
        link.rel='noopener';
        link.onclick=()=>window.addEventListener('focus',load,{once:true});
      }
      else link.querySelector('.action').textContent='Chưa có link mời';
      list.append(link);
    }
    if(!list.children.length) list.innerHTML='<p class="mut">'+(guilds.length?'Không có server phù hợp. Thử đổi bộ lọc hoặc từ khóa.':'Bạn chưa có quyền quản lý server nào.')+'</p>';
  }
  async function load() {
    try {
      const res=await fetch('/dashboard/api/me');
      if(res.status===401) {location.assign('/dashboard');return;}
      if(!res.ok) throw Error();
      const data=await res.json();
      guilds=data.guilds;
      owner.hidden=!data.bot?.canListGuilds;
      if(!owner.hidden){loadJoined();mountOps();}
      draw();
      search.oninput=draw;
      filters.forEach(btn=>btn.onclick=()=>{selected=btn.dataset.filter;draw();});
    }catch{
      list.innerHTML='<p>Không tải được danh sách server. <button>Thử lại</button></p>';
      list.querySelector('button').onclick=load;
    }
  }
  load();
}

const actions={manage:'Quản lý '+icon('arrow'),invite:'Mời bot '+icon('plus')};
module.exports={html,styles:css('chooser')+ops.styles,script:`(${mount})(${normalize},${JSON.stringify(actions)},${ops.mount});`};
