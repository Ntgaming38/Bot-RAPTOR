const fs=require('node:fs');
const path=require('node:path');
const roles=require('../utils/roleView');
const welcome=require('../utils/welcome');
const templates={
  welcome:welcome.DEFAULT_WELCOME,goodbye:require('../utils/goodbyeSettings').DEFAULT_TEXT,
  ticket:require('../utils/tickets').PANEL_DESC_DEFAULT,themes:roles.themes,
};

function mountStudio($,templates,describe,ordinal,validImage,appearance,previews,previewCard) {
  const main=$('main');
  const guides={
    ov:['Tổng quan','Theo dõi hoạt động, quyền và tình trạng kết nối của bot. Các công tắc nhanh có hiệu lực ngay.'],
    w:['Chào mừng','Soạn lời chào, chọn kênh nhận và xem tin mẫu với tên của bạn.'],
    g:['Tạm biệt','Tùy chỉnh lời chào khi một thành viên rời server.'],
    r:['Vai trò','Quản lý bảng chọn role, quy tắc theo link mời và role tạm thời.'],
    t:['Hỗ trợ','Thiết lập bảng mở ticket, nhóm hỗ trợ và quy trình đóng yêu cầu.'],
    mod:['Kiểm duyệt','Kiểm tra đúng người trước khi thực hiện. Cấu hình từ cấm và kênh ghi log ở mục bên cạnh.'],
    am:['AutoMod','Chọn bộ lọc, hình phạt và ngoại lệ. Anti-Raid xử lý nhiều tài khoản mới vào cùng lúc.'],
    o:['Nhật ký','Chọn sự kiện cần theo dõi và một kênh riêng cho đội ngũ quản trị.'],
    x:['Cấp độ','Đặt cách tính XP, mốc thưởng, kênh báo lên cấp và bảng xếp hạng.'],
    v:['Giveaway','Đặt giá trị mặc định cho lần tổ chức tiếp theo bằng /giveaway start.'],
    voice:['Phòng thoại tạm','Thành viên vào kênh tạo phòng sẽ nhận một phòng riêng với bảng điều khiển.'],
    lieng:['Liêng','Chọn kênh riêng, mức cược và chế độ chơi cùng BOT.'],
    casino:['Tài Xỉu','Thiết lập bảng chơi chung, mức thưởng điểm danh và quà tặng trong server.'],
    shop:['Cửa hàng','Quản lý mặt hàng, số Coin và trọng số phần quà.'],
    ai:['Trò chuyện AI','Chọn nhà cung cấp, kênh trò chuyện và cách RAPTOR trả lời.'],
    nick:['Tên hiển thị','Thay đổi biệt danh của RAPTOR riêng trong server này.'],
    u:['Phòng nhạc','Quản lý phát nhạc và thư viện. Mở Thiết lập để xem trước bảng trong Discord.'],
    embed:['Soạn tin nhắn','Tạo tin nhắn có ảnh và nút liên kết. Bạn có thể lưu làm mẫu để dùng lại.'],
    s:['Trạng thái và thông báo','Đăng một bảng tự cập nhật hoặc soạn nhiều bản tin luân phiên.'],
    cmd:['Quản lý lệnh','Tắt lệnh để chặn sử dụng trong server. Discord vẫn có thể hiển thị tên lệnh.'],
    set:['Cài đặt','Tùy chỉnh server, chọn kênh nổi bật, quản lý bản sao lưu và nguồn video.'],
  };
  const synonyms={lieng:'liêng lieng bài BOT RAPTOR VIP',casino:'taixiu casino xu coin điểm danh diemdanh tangcoin giveaway',w:'welcome wellcome lời chào',g:'goodbye good bye tạm biệt',r:'role phân quyền',
    am:'anti raid antiraid bộ lọc kiểm duyệt tự động',s:'thông báo trạng thái',x:'xp level xếp hạng',set:'video tiktok sao lưu lọc link starboard',
    embed:'tin nhắn ảnh logo',u:'music âm nhạc',o:'log',t:'hỗ trợ ticket'};
  for(const [id,[name]] of Object.entries(guides)) {
    const link=$('t-'+id);
    link.dataset.keywords=name+' '+(synonyms[id]||'');
    link.title=name;
  }
  const tabs={
    set:[['basics','Chung và Starboard'],['social','Video mới'],['filter','Lọc link'],['backup','Sao lưu']],
    mod:[['mod','Thao tác nhanh'],['m','Từ cấm và log']],
    x:[['x','XP và role thưởng'],['l','Bảng xếp hạng']],s:[['s','Trạng thái'],['a','Thông báo']]};
  const bar=document.createElement('div');bar.className='switch-row';
  main.querySelector('.pagehead').after(bar);
  function navigate() {
    const active=document.querySelector('.side .nav.on')?.id?.slice(2) || 'ov';
    main.querySelector('.pagehead').hidden=active==='ov';
    const [title,note]=guides[active] || guides.ov;
    main.querySelector('.pagehead h1').textContent=title;
    main.querySelector('.pagehead p').textContent=note;
    bar.replaceChildren();
    bar.hidden=!tabs[active];
    for (const [id,name] of tabs[active] || []) {
      const btn=document.createElement('button');
      btn.textContent=name;btn.setAttribute('aria-controls','p-'+id);
      btn.onclick=()=>{
        for(const [other] of tabs[active]){
          const panel=$('p-'+other);
          if(active==='set')panel.hidden=other!==id;
          else panel.style.display=other===id?'block':'none';
        }
        for(const child of bar.children)child.setAttribute('aria-pressed',String(child===btn));
        render();
      };
      bar.append(btn);
    }
    if(bar.firstChild)bar.firstChild.onclick();
    else render();
  }
  // Di chuyển cả nhóm nhập liệu, giữ nguyên id và các hàm xử lý của từng chức năng.
  function fold(first,last,title) {
    if(!first || !last || first.parentNode!==last.parentNode)return;
    const list=[...first.parentNode.children];
    const range=list.slice(list.indexOf(first),list.indexOf(last)+1);
    const d=document.createElement('details'),s=document.createElement('summary');
    s.textContent=title;first.before(d);d.append(s,...range);
  }
  const row=id=>$(id).closest('.grid') || $(id).parentElement;
  fold(row('w-role'),row('w-rules'),'Kênh gợi ý trong lời chào');
  fold(row('w-rainbow'),row('w-autorole'),'Dải màu, cảm xúc và role tự động');
  fold(row('w-card'),row('w-btn-add'),'Thẻ chào mừng, tin riêng và các nút liên kết');
  fold(row('k-claim'),row('k-prio'),'Nhận ticket, đánh giá và đóng tự động');
  fold(row('k-bl'),$('k-statsout'),'Danh sách chặn và thống kê hỗ trợ');
  fold(row('k-types'),row('k-add-emoji'),'Tùy chỉnh loại yêu cầu hỗ trợ');
  fold(row('am-url-wl'),row('am-xr'),'Đường dẫn, kênh và role ngoại lệ');
  fold($('ar-on').parentElement,row('ar-mins'),'Ngưỡng phát hiện và xử lý Anti-Raid');
  fold(row('am-act-words'),row('am-act-mentions'),'Chọn hình phạt theo từng quy tắc');
  for(const label of main.querySelectorAll('label')) {
    const el=label.nextElementSibling;
    if(!label.htmlFor && el?.matches('input[id],textarea[id],select[id]'))label.htmlFor=el.id;
  }
  for(const [key,tip] of Object.entries({
    'w-desc':'Bấm để chèn tên người mới, server hoặc kênh. {count} cho số thứ tự như 186th, {membercount} cho số 186.',
    'g-text':'Dùng {user} cho người rời và {members} cho số thành viên còn lại.',
    'a-text':'Tách hai bản tin bằng một dòng chỉ có --- rồi dùng Trước và Sau để xem từng tin.',
    'e-btnurl':'Dán link HTTP hoặc HTTPS. Nút chỉ xuất hiện khi có cả nhãn và link.',
    'md-user':'Dùng ID người dùng Discord, không nhập tên hiển thị.',
    'k-desc':'Để trống để dùng hướng dẫn mặc định của RAPTOR.',
    'o-logid':'Chỉ cần nhập ID nếu không tìm thấy kênh trong danh sách.',
    'v-duration':'Ví dụ 30m, 2h hoặc 1d. Thời gian tối đa là 30 ngày.',
    'tv-name':'{user} sẽ được thay bằng tên thành viên tạo phòng.',
  })) {
    const small=document.createElement('small');
    small.className='doc-note';small.textContent=tip;small.id=key+'-help';
    $(key).after(small);$(key).setAttribute('aria-describedby',small.id);
  }
  const tokens={
    'w-desc':['member','server','membercount','role','rules','announce','chat','tag','created','count'],
    'g-text':['user','username','server','members','tag','created'],
    'a-text':['server','members'],
    'r-desc':['roles','server','members'],
  };
  for(const [id,keys] of Object.entries(tokens)){
    const area=$(id), shortcuts=document.createElement('div');
    shortcuts.className='shortcuts';
    for(const key of keys){
      const button=document.createElement('button');
      button.className='ghost';button.type='button';
      button.textContent='{'+key+'}';
      button.title='Chèn '+button.textContent+' vào nội dung';
      button.onclick=()=>{
        const text=button.textContent;
        if(area.maxLength>0 && area.value.length+text.length+area.selectionStart-area.selectionEnd>area.maxLength){
          toast('Nội dung đã chạm giới hạn ký tự.');return;
        }
        area.setRangeText(text,area.selectionStart,area.selectionEnd,'end');
        area.focus();
        area.dispatchEvent(new Event('input',{bubbles:true}));
      };
      shortcuts.append(button);
    }
    if(area.parentNode.tagName==='LABEL')area.parentNode.after(shortcuts);
    else area.after(shortcuts);
  }
  let slide=0,ov;
  const ctx={gid:G,meta:()=>META,links:()=>WBTS,board:roleEditor.draft,tickets:()=>KTYPES,music:musicTab.current,
    embed:embedFormData,slide:()=>slide,overview:()=>ov};
  const {messages,role,selected,ch,val,yes}=previews($,ctx,templates,describe,ordinal);
  const place=(anchor,element)=>{
    const target=$(anchor);
    (anchor==='mx-setup' ? $('u-save') : target).before(element);
  };
  const looks=appearance($,validImage,place);
  const cards=[];
  for(const [anchor,read] of Object.entries(messages)){
    const key=anchor.split('-')[0], card=previewCard(key,validImage,n=>{slide=n;render();});
    looks.mount(key,anchor);
    place(anchor,card.box);
    cards.push({key,read,card});
  }
  const count=selector=>main.querySelectorAll(selector).length;
  const impacts={
    'md-go':()=>[selected('md-act'),val('md-user')||'Chưa chọn thành viên',val('md-act')==='timeout'?val('md-mins')+' phút':'',val('md-reason')].filter(Boolean).join(' · '),
    'm-save':()=>val('m-words').split(/[,\n]/).filter(s=>s.trim()).length+' từ bị chặn · Kênh log dự phòng '+ch('m-log'),
    'am-save':()=>count('#p-am input:checked')+' tùy chọn đang bật · Anti-Raid '+(yes('ar-on')?val('ar-count')+' tài khoản trong '+val('ar-secs')+' giây':'tắt'),
    'cmd-save':()=>count('#cmd-list input:checked')+' lệnh bật · '+count('#cmd-list input:not(:checked)')+' lệnh tắt',
    'inv-save':()=>yes('inv-on')?count('.inv-rule')+' quy tắc chọn role theo mã mời.':'Tắt cấp role theo mã mời.',
    'r-tmp-add':()=>[val('r-tmp-user')||'Nhập ID',selected('r-tmp-role'),val('r-tmp-dur')||'Chưa chọn thời gian'].join(' · '),
    'shop-save':()=>[...main.querySelectorAll('.shop-item')].map(it=>[it.querySelector('.sh-name').value,it.querySelector('.sh-price').value+' Coin'].join(' · ')).join(' / ')||'Cửa hàng trống.',
    'gc-save':()=>val('gc-cost')+' Coin mỗi lần mở · '+count('.gc-prize')+' phần quà.',
    'nk-save':()=>val('nk-name')||$('nk-username').textContent||'RAPTOR',
    'u-save':()=>[selected('u-theme'),val('u-dj')?role(val('u-dj')):'Mọi người',yes('u-vote')?'Bỏ phiếu':'',yes('u-stay')?'Voice 24/7':''].filter(Boolean).join(' · '),
  };
  const notes=[];
  for(const [id,read] of Object.entries(impacts)) {
    const el=document.createElement('div');el.className='impact';
    const label=document.createElement('b');label.textContent='Khi áp dụng   ·   ';
    const text=document.createElement('span');el.append(label,text);
    if(id==='nk-save' || id==='cmd-save')$(id).parentElement.after(el);
    else if(id==='r-tmp-add')$(id).closest('.grid').before(el);
    else $(id).before(el);
    notes.push({el,text,read});
  }
  function visible(el) {
    for(let p=el;p && p!==main;p=p.parentElement){
      if(p.hidden || p.style.display==='none' || (p.id==='r-editor' && p.disabled))return false;
    }
    return true;
  }
  function render() {
    for(const {key,read,card} of cards){
      if(!visible(card.box))continue;
      const data=read(), look=looks.read(key);
      if(look.logo)data.thumb=look.logo;
      if(look.banner)data[key==='mx'?'cover':'image']=look.banner;
      if(look.color)data.color=look.color;
      if(look.footer)data.footer=look.footer;
      data.plain=['x','ai','sf','am','scf'].includes(key) && !Object.keys(look).length;
      card.render(data);
    }
    for(const {el,text,read} of notes)if(visible(el))text.textContent=read();
  }
  const savedState=new Map();
  function snapshot(key) {
    const fields=[...$('p-'+key).querySelectorAll('input[id],select[id],textarea[id]')];
    const values=fields.map(el=>el.type==='checkbox'?el.checked:el.value);
    return {key:JSON.stringify([values,key==='w'?WBTS:[]]),channel:ch(key+'-channel')};
  }
  function saved(key,state=snapshot(key)) { savedState.set(key,state); }
  function checkSaved(key) {
    const was=savedState.get(key);
    if(!was){toast('Đang tải cấu hình. Hãy thử lại sau.');return false;}
    if(snapshot(key).key===was.key)return true;
    return confirm('Bạn đang chỉnh bản nháp. Tiếp tục sẽ dùng bản đã lưu tại '+was.channel+'. Muốn dùng bản xem trước, hãy hủy rồi lưu trước.');
  }
  let queued=false;
  function refresh(){
    if(queued)return;
    queued=true;queueMicrotask(()=>{queued=false;render();});
  }
  for (const event of ['input','change','click','raptor-preview'])document.addEventListener(event,e=>{
    if(event==='input' && e.target.id==='a-text')slide=0;
    refresh();
  });
  document.addEventListener('raptor-nav',navigate);
  const observer=new MutationObserver(refresh);
  for (const id of ['cmd-list','r-items','invite-rules','inv-rules','shop-items','gc-prizes','w-btns','k-types','tv-gen','sf-ch','nk-state','o-types']){
    if($(id))observer.observe($(id),{childList:true,subtree:true});
  }
  navigate();
  function checkBoard() {
    if(looks.musicChanged() || (musicTab.current()?.musicTheme || 'galaxy')!==$('u-theme').value){
      throw Error('Hãy lưu cài đặt nhạc trước để bảng dùng đúng giao diện đang xem.');
    }
  }
  return {currentPage:()=>slide,announcePage:index=>{slide=index;},checkBoard,markMusicSaved:looks.markMusicSaved,ready:render,restore:looks.restore,withStyle:looks.withStyle,overview:data=>{ov=data;render();},snapshot,saved,checkSaved};
}
const functions=[roles.describe,welcome.ordinal,require('../utils/messageStyle').validImage,
  require('./appearance'),require('./previews'),require('./previewCard')];
module.exports={
  style:'<style>'+fs.readFileSync(path.join(__dirname,'studio.css'),'utf8')+'</style>',
  script:'const studio=('+mountStudio.toString()+')($,'+JSON.stringify(templates).replaceAll('<','\\u003c')+','+
    functions.map(fn=>fn.toString()).join(',')+');',
};
