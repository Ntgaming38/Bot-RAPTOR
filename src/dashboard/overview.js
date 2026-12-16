const {icon,esc} = require('./web');
const metrics=[['members','w','Thành viên'],['channels','hash','Kênh'],['roles','shield','Vai trò'],['openTickets','t','Ticket mở']];
const shortcuts={u:'Phòng nhạc',w:'Chào mừng',r:'Vai trò',embed:'Soạn tin',t:'Hỗ trợ',mod:'Kiểm duyệt',v:'Giveaway',o:'Nhật ký'};
const toggles=[
  ['leveling','Hệ thống XP','x-on','Tính điểm và cấp độ thành viên'],
  ['voicexp','XP phòng thoại','x-vc-on','Chỉ cộng khi đã bật Hệ thống XP'],
  ['starboard','Tin nổi bật','sb-on','Đưa tin đủ sao lên Starboard'],
  ['antiraid','Anti-Raid','ar-on','Chặn tài khoản mới vào ồ ạt'],
];
const activityIcons=Object.fromEntries(Object.entries({join:'w',leave:'g',level:'x',ticket:'t',giveaway:'v',shop:'shop',poll:'s',info:'o'}).map(([type,key])=>[type,icon(key)]));
const html=`<div id="p-ov">
  <section class="server-hero">
    <div class="kicker">${icon('server')} TỔNG QUAN SERVER</div>
    <h1 id="ov-name">Đang tải…</h1>
    <div class="live"><span id="ov-ready" aria-live="polite">Đang kiểm tra</span><span id="ov-ping"></span><span id="ov-time"></span></div>
    <button class="square" id="ov-refresh" aria-label="Cập nhật tổng quan" title="Cập nhật tổng quan">${icon('refresh')}</button>
  </section>
  <p role="alert" id="ov-error" hidden></p>
  <section id="ov-body" aria-label="Thống kê">
    ${metrics.map(([id,key,label])=>`<div class="metric"><span>${icon(key)}</span><div><b id="ov-${id}">—</b>${label}</div></div>`).join('')}
  </section>
  <section class="fast">
    <h2>Truy cập nhanh</h2>
    <div id="ov-links">${Object.entries(shortcuts).map(([id,name])=>`<button data-t="t-${id}">${icon(id)}${name}</button>`).join('')}</div>
  </section>
  <div class="overview-grid">
    <section class="panel"><h2>${icon('pulse')} Hoạt động gần đây</h2><div id="ov-activity"></div></section>
    <section class="panel"><h2>${icon('bolt')} Bật tắt nhanh</h2>
      <div id="ov-toggles">${toggles.map(([key,label,,note])=>`<button role="switch" aria-checked="false" id="ov-${key}" disabled><span>${label}<small>${note}</small></span><i></i></button>`).join('')}</div>
      <p class="mut" id="ov-hint">Các thay đổi ở đây có hiệu lực ngay.</p>
    </section>
    <section class="panel"><h2>${icon('x')} Top 5 thành viên</h2><div id="ov-top"></div></section>
    <section class="panel"><h2>${icon('server')} Thông tin bot</h2>
      <div id="ov-status"></div>
      <details id="ov-perms"><summary>Quyền của bot</summary><div></div></details>
      <button class="ghost" id="ov-restart">${icon('refresh')} Khởi động lại bot</button>
    </section>
  </div>
</div>`;

function mount($,api,gid,esc,toggles,icons) {
  const url='/dashboard/api/guilds/'+gid+'/overview';
  const permissions={Administrator:'Quản trị viên',ManageGuild:'Quản lý server',ManageRoles:'Quản lý vai trò',
    ManageChannels:'Quản lý kênh',ViewChannel:'Xem kênh',SendMessages:'Gửi tin',ManageMessages:'Quản lý tin',
    KickMembers:'Đuổi thành viên',BanMembers:'Cấm thành viên',ModerateMembers:'Hạn chế thành viên',
    ViewAuditLog:'Xem nhật ký',Connect:'Kết nối',Speak:'Nói'};
  const refresh=$('ov-refresh');
  const buttons=Array.from($('ov-toggles').children);
  let loading=false, saving=false, available=false, initialized=false;
  function busy(){
    refresh.disabled=loading||saving;
    for(const btn of buttons)btn.disabled=!initialized||!available||loading||saving;
  }
  function update(state) {
    for(const [key] of toggles){
      if(typeof state?.[key]==='boolean')$('ov-'+key).setAttribute('aria-checked',state[key]);
    }
  }
  function sync(settings){
    update({leveling:settings.levelEnabled,voicexp:settings.voiceXpEnabled,
      starboard:settings.starboard?.enabled,antiraid:settings.antiraid?.enabled});
  }
  for(const [key,label,field] of toggles){
    const btn=$('ov-'+key);
    btn.onclick=async()=>{
      if(btn.disabled)return;
      const value=btn.getAttribute('aria-checked')!=='true';
      saving=true;
      busy();
      try {
        const result=await api('POST',url+'/toggles',{key,value});
        const enabled=result.toggles?.[key]??value;
        update({[key]:enabled});
        const input=$(field);
        if(input.type==='checkbox')input.checked=enabled;
        else input.value=enabled?'1':'0';
        input.dispatchEvent(new Event('change',{bubbles:true}));
        toast((enabled?'Đã bật ':'Đã tắt ')+label);
      }catch{toast('Không lưu được thay đổi. Vui lòng thử lại.');}
      finally{saving=false;busy();}
    };
  }
  function ago(ts) {
    const min=Math.max(0,Math.floor((Date.now()-ts)/60000));
    if(!min)return 'Vừa xong';
    if(min<60)return min+' phút trước';
    if(min<1440)return Math.floor(min/60)+' giờ trước';
    return Math.floor(min/1440)+' ngày trước';
  }
  function display(d) {
    const bot=d.bot||{};
    const time=new Date().toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
    $('page-server').textContent=$('srv-chip').textContent=$('ov-name').textContent=d.guild?.name||'Server '+gid;
    $('ov-ready').dataset.state=bot.ready?'ready':'waiting';
    $('ov-ready').textContent=bot.ready?'Bot trực tuyến':bot.ready===false?'Bot chưa sẵn sàng':'Chưa rõ trạng thái';
    $('ov-ping').textContent=bot.ready&&bot.ping>=0?bot.ping+' ms':'';
    $('ov-time').textContent='Cập nhật lúc '+time;
    for(const key of ['members','channels','roles','openTickets'])$('ov-'+key).textContent=d[key]?.toLocaleString('vi-VN')??'—';
    $('ov-activity').innerHTML=(d.activity||[]).map(item=>`<div class="event"><span>${Object.hasOwn(icons,item.type)?icons[item.type]:icons.info}</span><p>${esc(item.text)}</p><time>${ago(item.ts)}</time></div>`).join('')||'<p class="mut">Khi có thành viên mới, lên cấp hoặc mở ticket, sự kiện sẽ xuất hiện tại đây.</p>';
    $('ov-top').innerHTML=(d.top||[]).map((u,i)=>`<div class="rank">
      <small>${i+1}</small>${u.avatar?`<img src="${esc(u.avatar)}" alt="">`:`<span>${esc(u.name?.slice(0,1))}</span>`}
      <div><b>${esc(u.name)}</b><progress max="100" value="${Number(u.pct)||0}"></progress></div>
      <small>Cấp ${esc(u.level)}</small></div>`).join('')||'<p class="mut">Chưa có thành viên nhận XP.</p>';
    const hours=Math.floor(bot.uptime/3600000);
    const up=hours>=24?Math.floor(hours/24)+' ngày '+hours%24+' giờ':hours+' giờ '+Math.floor(bot.uptime%3600000/60000)+' phút';
    const rows=[['Bot',bot.tag],['Thời gian chạy',bot.uptime!=null?up:null],['Bộ nhớ',bot.memMB!=null?bot.memMB+' MB':null],
      ['Server đang phục vụ',bot.guilds],['Bảng vai trò',d.boards]];
    $('ov-status').innerHTML=rows.map(([label,value])=>`<p>${label}<b>${esc(value??'—')}</b></p>`).join('');
    $('ov-perms').querySelector('div').innerHTML=Object.entries(d.botPerms||{}).map(([name,ok])=>`<span class="${ok?'has':'missing'}">${ok?'✓':'–'} ${esc(permissions[name]||name)}</span>`).join('')||'Chưa đọc được quyền.';
    available=!!d.toggles;
    $('ov-hint').textContent=available?'Các thay đổi ở đây có hiệu lực ngay.':'Chưa đọc được cài đặt. Hãy thử cập nhật lại.';
    update(d.toggles);
  }
  async function load() {
    if(loading||saving)return;
    loading=true;busy();
    $('ov-error').hidden=true;
    try {
      const data=await api('GET',url);
      display(data);
      studio.overview(data);
    }catch{
      available=false;
      $('ov-ready').dataset.state='waiting';
      $('ov-ready').textContent='Chưa xác định';
      $('ov-ping').textContent='';
      $('ov-name').textContent=$('srv-chip').textContent;
      $('ov-error').textContent='Không cập nhật được tổng quan. Nhấn nút làm mới để thử lại.';
      $('ov-error').hidden=false;
    }finally{loading=false;busy();}
  }
  refresh.onclick=load;
  for(const link of $('ov-links').children)link.onclick=()=>$(link.dataset.t).click();
  return {load,sync,initialized(){initialized=true;busy();}};
}
module.exports={html,script:`const overviewUI=(${mount})($,api,G,${esc},${JSON.stringify(toggles)},${JSON.stringify(activityIcons)});`};
