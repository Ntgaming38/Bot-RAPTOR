const {icon,brand,switchTheme,normalize,esc,version,css} = require('./web');
const groups=[
  ['', {ov:'Tổng quan',u:'Phòng nhạc',embed:'Soạn tin nhắn'}],
  ['Cộng đồng',{w:'Chào mừng',g:'Tạm biệt',r:'Vai trò',x:'Cấp độ',v:'Giveaway',casino:'Tài Xỉu',lieng:'Liêng',shop:'Cửa hàng',voice:'Phòng thoại tạm',ai:'Trò chuyện AI'}],
  ['Quản trị',{t:'Ticket hỗ trợ',s:'Trạng thái & tin tức',mod:'Kiểm duyệt',am:'AutoMod',o:'Nhật ký'}],
  ['Hệ thống',{cmd:'Quản lý lệnh',nick:'Tên hiển thị',set:'Cài đặt'}],
];

function html(gid,user) {
  const name=esc(user?.username||'RAPTOR');
  const avatar=user?.avatar?`<img alt="" src="https://cdn.discordapp.com/avatars/${esc(user.id)}/${esc(user.avatar)}.png?size=64">`:icon('discord');
  return `<div class="layout studio" id="layout">
    <div class="scrim" id="scrim"></div>
    <div id="sidewrap"><aside class="side" id="side" aria-label="Điều hướng">
      <div class="side-title">${brand}<button id="close-side" class="square" aria-label="Đóng menu">${icon('close')}</button></div>
      <nav aria-label="Danh mục">
        ${groups.map(([title,items])=>(title?`<div class="glabel">${title}</div>`:'')+
          Object.entries(items).map(([key,label])=>`<button class="nav${key==='ov'?' on':''}" id="t-${key}" aria-label="${label}">${icon(key)}<span>${label}</span></button>`).join('')
        ).join('')}
        <a class="nav" href="/dashboard" title="Đổi server" aria-label="Đổi server">${icon('swap')}<span>Đổi server</span></a>
      </nav>
      <div class="account"><span class="avatar">${avatar}</span><div><b>${name}</b><small>RAPTOR v${version}</small></div><a href="/dashboard/logout" aria-label="Đăng xuất" title="Đăng xuất">${icon('logout')}</a></div>
    </aside></div>
    <div class="mainwrap">
      <header class="topbar">
        <button class="square" id="mbar-btn" aria-controls="side" aria-expanded="false" aria-label="Mở menu">${icon('menu')}</button>
        <button class="square" id="rail-btn" aria-controls="side" aria-label="Thu gọn menu">${icon('menu')}</button>
        <a href="/dashboard" class="server-link" title="Đổi server"><span id="srv-chip">Chọn server</span>${icon('swap')}</a>
        <div class="jump">
          <div class="search">${icon('search')}<input id="nav-search" role="combobox" aria-expanded="false" aria-controls="jump-list" aria-autocomplete="list" aria-label="Tìm chức năng" placeholder="Tìm chức năng…" autocomplete="off"><kbd>Ctrl K</kbd></div>
          <div id="jump-list" role="listbox" aria-label="Chức năng" hidden></div>
        </div>
        ${switchTheme}
        <a class="btn ghost open-discord" href="https://discord.com/channels/${esc(gid)}" target="_blank" rel="noopener" aria-label="Mở Discord">${icon('discord')}<span>Mở Discord</span></a>
      </header>`;
}

function mount($,normalize) {
  const layout=$('layout'), opener=$('mbar-btn'), rail=$('rail-btn'), search=$('nav-search'), list=$('jump-list');
  const links=[...document.querySelectorAll('.side button.nav')];
  function setRail(compact) {
    layout.classList.toggle('rail',compact);
    rail.setAttribute('aria-expanded',!compact);
    rail.setAttribute('aria-label',compact?'Mở rộng menu':'Thu gọn menu');
  }
  try{setRail(localStorage.getItem('raptor-rail')==='1');}catch{}
  rail.onclick=()=>{
    setRail(!layout.classList.contains('rail'));
    try{localStorage.setItem('raptor-rail',layout.classList.contains('rail')?'1':'0');}catch{}
  };
  function drawer(open) {
    layout.classList.toggle('opened',open);
    layout.querySelector('.mainwrap').inert=open;
    opener.setAttribute('aria-expanded',open);
    (open?$('close-side'):opener).focus();
  }
  opener.onclick=()=>drawer(true);
  $('close-side').onclick=$('scrim').onclick=()=>drawer(false);
  window.addEventListener('resize',()=>{if(innerWidth>900&&layout.classList.contains('opened'))drawer(false);});
  let pos=-1;
  function hide() {
    search.setAttribute('aria-expanded','false');
    search.removeAttribute('aria-activedescendant');
    list.hidden=true;
  }
  function highlight(index) {
    pos=index;
    for (const opt of list.querySelectorAll('[role=option]')) opt.setAttribute('aria-selected',opt===list.children[pos]);
    const current=list.children[pos];
    if(current) {
      search.setAttribute('aria-activedescendant',current.id);
      current.scrollIntoView?.({block:'nearest'});
    }
  }
  function results() {
    list.replaceChildren();
    const query=normalize(search.value);
    const matches=links.filter(link=>normalize(link.textContent+' '+link.dataset.keywords).includes(query));
    for(const link of matches){
      const option=document.createElement('button');
      option.id='jump-'+link.id;
      option.setAttribute('role','option');
      option.tabIndex=-1;
      option.innerHTML=link.innerHTML;
      option.onclick=()=>{link.click();search.blur();};
      list.append(option);
    }
    if(!matches.length)list.innerHTML='<p class="mut">Không tìm thấy chức năng.</p>';
    search.setAttribute('aria-expanded','true');
    list.hidden=false;
    highlight(matches.length?0:-1);
  }
  search.onfocus=search.oninput=results;
  search.onkeydown=e=>{
    if(list.hidden)return;
    if(e.key==='Enter'&&pos>=0){e.preventDefault();list.children[pos].click();}
    if(['ArrowDown','ArrowUp'].includes(e.key)&&pos>=0){
      e.preventDefault();
      highlight((pos+(e.key==='ArrowDown'?1:-1)+list.children.length)%list.children.length);
    }
  };
  for(const event of ['pointerdown','focusin'])document.addEventListener(event,e=>{
    if(!e.target.closest('.jump'))hide();
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){
      if(layout.classList.contains('opened'))drawer(false);
      hide();search.blur();
    }
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
      e.preventDefault();
      if(layout.classList.contains('opened'))drawer(false);
      search.focus();search.select();
    }
  });
  function mark(){
    for(const link of links)link.setAttribute('aria-current',link.classList.contains('on')?'page':'false');
  }
  mark();
  document.addEventListener('raptor-nav',()=>{
    mark();
    if(layout.classList.contains('opened'))drawer(false);
    hide();search.value='';
    document.documentElement.scrollTop=0;
  });
}

module.exports={html,script:`(${mount})($,${normalize});`,styles:css('dashboard')};
