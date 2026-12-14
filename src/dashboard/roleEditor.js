const { themes } = require('../utils/roleView');

const html = `<section id="role-editor">
<h2>Bảng tự chọn role</h2>
<p class="mut">Tạo bảng theo trò chơi, sở thích hoặc nhóm thông báo. Thành viên có thể tự nhận và bỏ role.</p>
<div class="grid"><label>Bảng đang sửa<select id="r-board"></select></label>
<label>Tạo bảng mới<span class="row"><input id="r-new" maxlength="50" placeholder="Ví dụ · Nhóm chơi game"><button id="r-create" class="ghost">+ Tạo</button></span></label></div>
<div id="r-import-wrap" style="display:none"><button class="ghost" id="r-import">Nhập bảng cũ từ /roles</button></div>
<fieldset id="r-editor" disabled>
<div class="grid"><label>Kênh nhận bảng<select id="r-channel"></select></label>
<label>Kiểu chọn<select id="r-display"><option value="buttons">Nút bấm</option><option value="select">Menu chọn</option><option value="reactions">Thả cảm xúc</option></select></label></div>
<label>Giao diện</label>
<div class="role-themes">${themes.map(t=>`<label><input type="radio" name="r-theme" value="${t.value}"><span style="--art:${t.value === 'classic' ? 'linear-gradient(120deg,#445184,#282c44)' : 'url(/dashboard/music-art/'+t.value+')'}">${t.name}</span></label>`).join('')}</div>
<label>Tiêu đề<input id="r-title" maxlength="100" placeholder="Tự đặt theo tên bảng"></label>
<label>Giới thiệu<textarea rows="2" id="r-desc" maxlength="1000" placeholder="Có thể dùng {roles}, {server}, {members}"></textarea></label>
<label id="r-menu-field">Lời nhắc trong menu<input id="r-ph" maxlength="150" placeholder="Chọn role của bạn…"></label>
<details><summary>Điều kiện nhận role và trang trí</summary>
<div class="grid"><label>Role cần có trước<select id="r-req"></select></label><label>Giới hạn mỗi người (0 để bỏ giới hạn)<input id="r-max" type="number" min="0" max="25" value="0"></label></div>
<label class="chk"><input type="checkbox" id="r-excl"> Chỉ giữ một role trong bảng. Chọn mới sẽ thay role cũ.</label>
<div class="grid"><label>Dòng cuối<input id="r-footer" maxlength="100" placeholder="Tên server"></label><label>Ảnh góc phải<input id="r-thumb" type="url" placeholder="https://…"></label></div>
<label id="r-bar-field">Dải cầu vồng<select id="r-rainbow"><option value="1">Bật</option><option value="0">Tắt</option></select></label>
</details>
<h3>Danh sách role <small id="r-count"></small></h3>
<div id="r-items"></div>
<div class="grid"><label>Chọn role<select id="r-add-role"></select></label><label>Nhãn hiển thị<input id="r-add-label" maxlength="80" placeholder="Mặc định dùng tên role"></label></div>
<div class="grid"><label>Emoji<input id="r-add-emoji" maxlength="50" placeholder="🎮"></label><label>Ghi chú cho thành viên<input id="r-add-note" maxlength="100" placeholder="Ví dụ · Nhận lịch đấu cuối tuần"></label></div>
<button class="ghost" id="r-add">+ Thêm vào bảng</button>
<p class="mut" id="r-tips"></p>
<button id="r-save">Lưu và đăng bảng</button><button class="ghost" id="r-del">Xóa bảng</button>
<a id="r-link" hidden target="_blank" rel="noopener noreferrer">Mở trên Discord ↗</a>
</fieldset></section>`;

function editor($, api, toast, G, opt, meta) {
  const root='/dashboard/api/guilds/'+G+'/roleboards';
  let board, items=[], ticket=0;
  const el = id => $('r-'+id);
  const themes = [...$('role-editor').querySelectorAll('[name=r-theme]')];
  const theme = () => themes.find(t => t.checked)?.value || 'arcade';
  const display = () => el('display').value;
  const name = id => meta()?.roles?.find(r => r.id === id)?.name || id;
  const value = id => el(id).value.trim() || null;
  function draft() {
    return {name:board?.name || value('new') || 'Bảng mới', channelId:value('channel'), theme:theme(),
      title:value('title'),description:value('desc'),display:display(),items,exclusive:el('excl').checked,
      maxPicks:Number(el('max').value),requiredRoleId:value('req'),footer:value('footer'),
      thumbnailUrl:value('thumb'),placeholder:value('ph'),rainbowBar:el('rainbow').value==='1'};
  }
  function limit() { return display()==='reactions' ? 20 : 25; }
  function sync() {
    el('count').textContent = items.length + ' / ' + limit();
    el('menu-field').hidden = display() !== 'select';
    el('bar-field').hidden = theme() !== 'classic';
    el('max').disabled = el('excl').checked;
    el('tips').textContent = (display()==='reactions' ? 'Mỗi role cần một emoji khác nhau. ' : '') +
      'Bot cần quyền Quản lý vai trò và phải đứng trên các role trong bảng.';
    el('editor').dispatchEvent(new Event('raptor-preview',{bubbles:true}));
  }
  function draw() {
    const box=el('items');
    box.replaceChildren();
    items.forEach((it,n) => {
      const line=document.createElement('div');
      line.className='role-line';
      const title=document.createElement('strong');
      title.textContent=(n+1)+'. '+name(it.roleId);
      line.append(title);
      for(const [key,label,max] of [['emoji','Emoji',50],['label','Nhãn',80],['note','Ghi chú',100]]) {
        const input=document.createElement('input');
        input.value=it[key] || '';input.placeholder=label; input.maxLength=max;
        input.setAttribute('aria-label',label+' · '+name(it.roleId));
        input.oninput=()=>{it[key]=input.value.trim() || null;};
        line.append(input);
      }
      const actions=document.createElement('div');
      for(const [step,caption,label] of [[-1,'↑','Đưa lên'],[1,'↓','Đưa xuống'],[0,'Gỡ','Gỡ']]) {
        const button=document.createElement('button');
        button.className='ghost'; button.textContent=caption;
        button.disabled=n+step<0 || n+step>=items.length;
        button.setAttribute('aria-label',label+' '+name(it.roleId));
        button.onclick=()=>{items.splice(n,1);if(step)items.splice(n+step,0,it);draw();};
        actions.append(button);
      }
      line.append(actions);box.append(line);
    });
    sync();
  }
  function show(b) {
    board=b;
    $('role-editor').dispatchEvent(new CustomEvent('role-look',{detail:b?.look || {}}));
    el('editor').disabled=!b;
    el('link').hidden=true;
    const m=meta();
    const channels=m.channels.filter(c=>[0,5].includes(c.type));
    opt('r-channel',channels,b?.channelId,true);
    const roles=[...m.roles];
    if(b?.requiredRoleId && !roles.some(r=>r.id===b.requiredRoleId)) roles.push({id:b.requiredRoleId,name:'Role đã xóa · chọn lại'});
    opt('r-req',roles,b?.requiredRoleId,true);
    opt('r-add-role',m.roles.filter(r=>!r.managed),null,true);
    for(const [key,val] of Object.entries({title:b?.title,desc:b?.description,footer:b?.footer,
      thumb:b?.thumbnailUrl,ph:b?.placeholder,display:b?.display || 'buttons',max:b?.maxPicks || '0',
      rainbow:b?.rainbowBar===false?'0':'1','add-emoji':'','add-note':'','add-label':''})) el(key).value=val || '';
    el('excl').checked=!!b?.exclusive;
    for(const t of themes)t.checked=t.value===(b ? b.theme || 'classic' : 'arcade');
    items=(b?.items || []).map(i=>({roleId:i.roleId,emoji:i.emoji,label:i.label,note:i.note}));
    draw();
  }
  async function load(id) {
    const seq=++ticket;
    el('editor').disabled=true;
    try {
      const data=id ? await api('GET',root+'/'+id) : null;
      if(seq===ticket)show(data);
    }catch(err){if(seq===ticket)toast(err.message);}
  }
  async function refresh(preferred) {
    const rows=await api('GET',root);
    if(!Array.isArray(rows))return;
    const id=preferred || rows[0]?.id || '';
    el('board').replaceChildren(...rows.map(b=>new Option(b.name+' · '+b.itemCount+' role',b.id)));
    if(!id)el('board').add(new Option('Tạo bảng để bắt đầu',''));
    el('board').value=id;
    el('board').disabled=!id;
    await load(id);
  }
  el('board').onchange=()=>load(el('board').value);
  el('editor').addEventListener('change',sync);
  el('add').onclick=()=>{
    const roleId=value('add-role');
    if(!roleId)return toast('Hãy chọn role.');
    if(items.some(it=>it.roleId===roleId))return toast('Role đã có trong bảng.');
    if(items.length>=limit())return toast('Tối đa '+limit()+' role.');
    items.push({roleId,label:value('add-label') || name(roleId),emoji:value('add-emoji'),note:value('add-note')});
    for(const id of ['add-label','add-emoji','add-note'])el(id).value='';
    draw();
  };
  async function change(id,action) {
    if(el(id).disabled)return;
    for(const key of ['board','create','import','del','save'])el(key).disabled=true;
    try { await action(); }
    catch(err){toast(err.message);}
    finally {
      for(const key of ['create','import','del','save'])el(key).disabled=false;
      el('board').disabled=!el('board').value;
    }
  }
  el('create').onclick=()=>change('create',async()=>{
    const name=value('new');
    if(!name)return toast('Hãy nhập tên bảng.');
    const result=await api('POST',root,{name});
    el('new').value='';await refresh(result.board.id);toast('Đã tạo bảng trống. Chưa gửi tin vào Discord.');
  });
  el('import').onclick=()=>change('import',async()=>{
    const result=await api('POST',root+'/import',{});
    el('import-wrap').hidden=true;await refresh(result.id);
  });
  el('del').onclick=()=>change('del',async()=>{
    if(!board || !confirm('Xóa bảng và tin nhắn trên Discord? Role đã cấp vẫn được giữ.'))return;
    await api('DELETE',root+'/'+board.id);await refresh();toast('Đã xóa bảng.');
  });
  el('save').onclick=()=>change('save',async()=>{
    const data=draft();
    if(!board || !data.channelId || !items.length)return toast('Chọn kênh và thêm ít nhất một role.');
    if(!el('max').reportValidity() || !el('thumb').reportValidity())return;
    data.items=items.map(it=>({...it,label:it.label || name(it.roleId)}));
    const result=await api('PUT',root+'/'+board.id,data);
    const opt=el('board').selectedOptions[0];
    if(opt)opt.textContent=board.name+' · '+data.items.length+' role';
    if(result.url){el('link').href=result.url;el('link').hidden=false;}
    toast(result.posted?'Đã cập nhật bảng trên Discord.':'Đã lưu bảng.');
  });
  return {draft,refresh};
}

module.exports={html,script:'const roleEditor=('+editor.toString()+')($,api,toast,G,opt,()=>META);'};
