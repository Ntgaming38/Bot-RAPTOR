// Giữ các trường ảnh đã có để cấu hình cũ và lệnh slash dùng chung dữ liệu.
module.exports = function appearance($, validImage, place) {
  const native={
    w:{logo:'w-image',banner:'w-banner',color:'w-color'},
    g:{logo:'g-image',color:'g-color'},k:{logo:'k-img'},r:{logo:'r-thumb',footer:'r-footer'},
    a:{color:'a-color'},e:{logo:'e-thumb',banner:'e-image',color:'e-color',footer:'e-footer'},
  };
  const routes={welcome:'w',goodbye:'g',announce:'a',leaderboard:'l',stats:'s',logs:'o',tempvoice:'tv',socialfeed:'sf',aichat:'ai',scamfilter:'scf'};
  const settings={am:['automodLook','automod'],x:['levelLook','xpMin'],k:['ticketLook','ticketCategoryId'],v:['giveawayLook','giveawayWinners'],
    set:['starboardLook','starboard'],mx:['musicLook','musicTheme']};
  const fields={};
  function mount(key,anchor) {
    const group=document.createElement('details');
    group.className='design';group.open=['w','g','e','r','a'].includes(key);
    const head=document.createElement('summary');
    head.textContent='Logo, ảnh lớn và màu viền';
    const help=document.createElement('small');
    help.className='doc-note';
    help.textContent='Dán link trực tiếp đến ảnh PNG, JPG, WebP hoặc GIF. Để trống để dùng mặc định.'+
      (key==='w'?' Ảnh lớn thay thẻ chào mừng và dải cầu vồng. Logo chỉ áp dụng cho tin này.':'')+
      (key==='mx'?' Ảnh lớn nằm trên thẻ nhạc. Bấm Lưu cài đặt nhạc trước khi đặt bảng.':'')+
      (key==='r'?' Ảnh lớn thay hình nền của giao diện.':'')+
      (key==='set'?' Ảnh gốc của bài được bình chọn sẽ được ưu tiên.':'');
    const grid=document.createElement('div');grid.className='grid design-grid';
    group.append(head,help,grid);fields[key]={};
    const titles={logo:'Logo góc phải',banner:'Ảnh lớn',footer:'Dòng cuối',color:'Màu viền'};
    for (const [type,title] of Object.entries(titles)) {
      const id=native[key]?.[type], label=document.createElement('label');
      label.textContent=title;
      const input=id ? $(id) : document.createElement('input');
      if (id) {
        const old=input.parentElement, parent=old.parentElement;
        old.remove();
        if(parent.classList.contains('grid')&&!parent.childElementCount)parent.remove();
      } else {
        input.id=key+'-look-'+type;
        if(type==='color'){
          input.type='color';input.value='#8265ff';
          input.oninput=()=>{input.dataset.custom='yes';};
          const reset=document.createElement('button');reset.type='button';reset.className='ghost';
          reset.textContent='Mặc định';
          reset.onclick=()=>{input.dataset.custom='';input.value='#8265ff';group.dispatchEvent(new Event('raptor-preview',{bubbles:true}));};
          label.append(reset);
        }
        if(type==='footer')input.maxLength=150;
      }
      if(type==='logo'||type==='banner'){
        input.type='url';input.maxLength=1000;input.placeholder='https://…';input.autocomplete='off';
        input.spellcheck=false;
      }
      if(type==='footer')input.placeholder='Theo mẫu của bot';
      fields[key][type]=input;label.htmlFor=input.id;
      label.append(input);grid.append(label);
    }
    if(key==='w'){
      const preset=document.createElement('button');
      preset.type='button';preset.id='w-preset';preset.className='ghost';
      preset.textContent='Viền hồng + dải cầu vồng';
      preset.onclick=()=>{
        if($('w-banner').value && !confirm('Dùng dải cầu vồng sẽ xóa link ảnh lớn trong bản nháp. Tiếp tục?'))return;
        $('w-color').value='#ff009d';
        $('w-banner').value='';
        $('w-card').value='0';
        $('w-rainbow').value='1';
        if(!$('w-reactions').value.trim())$('w-reactions').value='🔥,✅';
      };
      group.append(preset);
    }
    place(anchor,group);
  }
  function restoreOne(key,data) {
    for(const [type,input] of Object.entries(fields[key])) {
      if(native[key]?.[type])continue;
      const value=data?.[type];
      input.value=value || (type==='color'?'#8265ff':'');
      if(type==='color')input.dataset.custom=value?'yes':'';
    }
  }
  let savedMusic;
  function markMusicSaved(style) {
    savedMusic=JSON.stringify(style || {});
  }
  function musicChanged() {
    return JSON.stringify(read('mx',true))!==savedMusic;
  }
  function restore(url,data) {
    const part=url.split('/').pop();
    if (Object.hasOwn(routes,part))restoreOne(routes[part],data?.look);
    if(part==='settings' && !url.endsWith('/music/settings')){
      for(const [key,[prop]] of Object.entries(settings))restoreOne(key,data?.[prop]);
      markMusicSaved(read('mx'));
    }
  }
  function read(key,check=false) {
    const data={};
    for(const [type,input] of Object.entries(fields[key]||{})) {
      const value=input.value.trim();
      if(type==='logo'||type==='banner'){
        const valid=validImage(value);
        input.setAttribute('aria-invalid',String(!valid));
        if(!valid && check){
          input.closest('details').open=true;input.focus();
          throw Error('Kiểm tra link ảnh. Hãy dùng địa chỉ bắt đầu bằng https:// hoặc http://');
        }
      }
      if(native[key]?.[type] || (type==='color'&&!input.dataset.custom))continue;
      if(value)data[type]=value;
    }
    return data;
  }
  function withStyle(url,body) {
    const path=url.split('/').pop();
    if(url.includes('/embed/'))read('e',true);
    else if(path==='settings'){
      for(const [key,[prop,field]] of Object.entries(settings))if(Object.hasOwn(body,field))body[prop]=read(key,true);
    }else if(url.includes('/roleboards/'))body.look=read('r',true);
    else if(Object.hasOwn(routes,path))body.look=read(routes[path],true);
    return body;
  }
  $('role-editor').addEventListener('role-look',e=>restoreOne('r',e.detail));
  return {mount,restore,withStyle,read,markMusicSaved,musicChanged};
};
