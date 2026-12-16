const {durations,defaults,checkInValue,CURRENCIES}=require('../casino/game');

const html=`<section id="p-casino" class="card" style="display:none">
<h2>Tài Xỉu</h2>
<p class="mut" id="tx-status" role="status"></p>
<fieldset id="tx-settings" disabled>
<div class="grid">
<div><label for="tx-channelId">Kênh chơi chung</label><select id="tx-channelId"></select></div>
<div><label for="tx-placement">Vị trí bảng</label><select id="tx-placement">
<option value="sticky">Bám cuối kênh</option><option value="pin">Ghim tin nhắn</option><option value="normal">Giữ nguyên vị trí</option></select></div>
<div><label for="tx-seconds">Thời gian chọn</label><select id="tx-seconds">${durations.map(n=>'<option value="'+n+'">'+n+' giây</option>').join('')}</select></div>
<div><label for="tx-plays">Lượt mỗi ngày · 1–20</label><input id="tx-plays" type="number" min="1" max="20" value="20"></div>
<div><label for="tx-currency">Tiền tệ</label><select id="tx-currency">${CURRENCIES.map(c=>'<option value="'+c+'">'+c+'</option>').join('')}</select></div>
<div><label for="tx-enabled">Trạng thái</label><select id="tx-enabled"><option value="true">Bật trò chơi</option><option value="false">Tắt và gỡ bảng</option></select></div>
</div>
<p id="tx-note" class="mut"></p>
<section id="tx-checkin" aria-labelledby="tx-checkin-title">
<h3 id="tx-checkin-title">Điểm danh</h3>
<div class="grid">
<div><label for="tx-base">Số Coin mỗi lần</label><input id="tx-base" type="number" inputmode="numeric" min="1" step="1" required value="${defaults.base}"></div>
<div><label for="tx-checkInMinutes">Thời gian chờ (phút)</label><input id="tx-checkInMinutes" type="number" inputmode="numeric" min="1" step="1" required value="${defaults.checkInMinutes}"></div>
<div><label for="tx-checkInMode">Cách tính Coin</label><select id="tx-checkInMode"><option value="fixed">Cố định mỗi lần</option><option value="tiered">Giảm dần và thưởng chuỗi</option></select></div>
</div>
<p id="tx-income" class="mut" aria-live="polite"></p>
<button id="tx-save-checkin" type="button">Lưu điểm danh</button>
<span class="mut">Áp dụng ngay cho nút Điểm Danh và /diemdanh, giữ nguyên phiên đang chơi.</span>
</section>
<div id="casino-preview">
<div class="tx-demo"><b class="tx-title">🎲 Tài Xỉu · Phiên #42</b><p id="tx-hint"></p><img id="tx-image" alt="Bản mẫu bảng Tài Xỉu trên Discord">
<div id="tx-keys"></div></div>
<div><h3>Xem trước trong Discord</h3>
<label for="tx-phase">Trạng thái mẫu</label><select id="tx-phase"><option value="waiting">Chưa có người chọn</option><option value="open">Đang chọn</option><option value="rolling">Lắc xúc xắc</option><option value="result">Kết quả</option><option value="personal">Bảng cá nhân</option><option value="large">Chữ lớn</option></select>
<p class="mut">Bảng mẫu. Khi chọn cửa, bot cập nhật số giây và tổng Coin trong phần chữ, giữ nguyên ảnh. Bảng riêng theo dõi tối đa 5 phút, bấm Làm mới để tiếp tục. Sau 4 giây lắc và 6 giây hiện kết quả, bot tự mở phiên tiếp theo kể cả khi chưa có người chọn.</p>
<p><b id="tx-starting">Ví ban đầu · 5.000 Coin</b></p>
<p class="mut" id="tx-coin-note">/taixiu mở bảng cá nhân. /coin nhận thưởng từ 20 tin nhắn và 15 phút voice có bật XP thoại. Coin chỉ dùng trong server.</p>
<button id="tx-save">Lưu và đăng bảng</button>
<a id="tx-table" class="btn ghost" href="#" target="_blank" rel="noopener" hidden>Mở bàn lớn ↗</a><p id="tx-domain" class="mut" hidden>Đặt DASHBOARD_URL trong cấu hình bot để hiện nút Mở bàn lớn trên Discord.</p>
<a id="tx-jump" target="_blank" rel="noopener" hidden>Mở bảng hiện tại ↗</a></div></div>
</fieldset>
<div id="tx-admin" hidden><h3>Quà tặng và giveaway</h3>
<p class="mut" id="tx-gift-note">Chỉ chủ server và người có quyền Administrator được phát Coin. Không giới hạn số Coin mỗi lần hoặc mỗi ngày. Quà không tính vào xếp hạng Tài Xỉu.</p>
<div class="grid"><div><label for="tx-kind">Cách phát</label><select id="tx-kind"><option value="gift">Tặng trực tiếp</option><option value="self">Tặng cho mình</option><option value="draw">Giveaway ngẫu nhiên</option></select></div>
<div><label for="tx-amount">Coin mỗi người</label><input id="tx-amount" type="number" inputmode="numeric" min="1" step="1" required value="500"></div>
<div id="tx-to"><label for="tx-recipient">ID Discord của thành viên</label><input id="tx-recipient" inputmode="numeric" placeholder="Dán ID người nhận"></div>
<div hidden id="tx-draw-channel"><label for="tx-destination">Kênh giveaway</label><select id="tx-destination"></select></div>
<div hidden id="tx-draw-count"><label for="tx-count">Số người trúng</label><input id="tx-count" type="number" min="1" max="20" value="1"></div>
<div hidden id="tx-draw-duration"><label for="tx-duration">Thời lượng</label><select id="tx-duration"><option value="5">5 phút</option><option value="10" selected>10 phút</option><option value="30">30 phút</option><option value="60">1 giờ</option></select></div></div>
<div id="tx-award-preview"></div><button id="tx-award">Tặng Coin</button>
<details><summary>Giao dịch hôm nay · 6 lần gần nhất</summary><div id="tx-log"></div></details></div>
<p class="mut" id="tx-footer-note">Trong Discord, dùng /tangcoin hoặc /giveaway coin. Coin ảo không mua bán và không quy đổi.</p>
</section>`;
function mount($,G,api,toast,checkInValue) {
  const base='/dashboard/api/guilds/'+G+'/casino';
  const el=k=>$('tx-'+k),val=k=>el(k).value,num=k=>Number(val(k));
  const cur=()=>val('currency')||'Coin';
  const fmt=n=>n.toLocaleString('vi-VN')+' '+cur();
  const checkInSettings=()=>({base:num('base'),checkInMinutes:num('checkInMinutes'),checkInMode:val('checkInMode')});
  function validCheckIn() {
    return ['base','checkInMinutes'].every(key=>el(key).reportValidity());
  }
  function preview() {
    const phase=val('phase'),large=phase==='large',priv=phase==='personal'||large;
    const url=base+'/preview?phase='+phase+'&seconds='+num('seconds')+'&currency='+encodeURIComponent(cur());
    el('image').hidden=large;
    if(!large && el('image').getAttribute('src')!==url) el('image').src=url;
    const waiting=phase==='waiting',rolling=phase==='rolling',result=phase==='result';
    const hint=rolling?'Đã khóa lựa chọn · Đang lắc xúc xắc…\n🎲 Mở bát sau 4 giây':result?'3 + 5 + 4 = 12 · Tài thắng':
      '⏱️ Còn '+num('seconds')+' giây';
    el('hint').classList.toggle('tx-big',large);
    el('hint').textContent=[hint,waiting?'Tài · 0 '+cur()+' · 0 người':'Tài · 700 '+cur()+' · 2 người',
      waiting?'Xỉu · 0 '+cur()+' · 0 người':'Xỉu · 1.000 '+cur()+' · 1 người',
      large?'Lịch sử từ cũ đến mới\nXỉu → Tài → Bộ ba → Xỉu → Xỉu → Tài':'',
      priv?'Ví của bạn · 5.000 '+cur()+'\n'+num('plays')+' lượt còn lại · Chỉ bạn nhìn thấy':
        (waiting||phase==='open'?'Chọn cửa hoặc số '+cur()+', rồi xác nhận trong cửa sổ bật lên.':'')].filter(Boolean).join('\n');
    const links=el('domain').hidden?['Mở bàn lớn ↗']:[];
    const rows=priv?[[large?'Xem ảnh':'Chữ lớn','Làm mới','Lịch sử'],[...links,'Ví & nhiệm vụ','Điểm Danh']]:
      [[...(result||rolling?[]:['Tài','Xỉu']),'Ví của tôi','Lịch sử'],[...links,'Điểm Danh','Thống kê','Top','Luật']];
    if(!result&&!rolling) rows.unshift(['Chọn số '+cur()+' hoặc Tất tay ▾']);
    el('keys').replaceChildren(...rows.map(keys=>{
      const line=document.createElement('div');
      for(const k of keys) {
        const span=document.createElement('span');
        span.textContent=k;
        if(k.endsWith('▾')) span.className='tx-select';
        if(k==='Tài'||k==='Điểm Danh') span.className='tx-green';
        if(k==='Xỉu') span.className='tx-red';
        line.append(span);
      }
      return line;
    }));
    const placement=val('placement');
    el('note').textContent={sticky:'Khi có tin chat mới, bot chuyển bảng xuống cuối kênh tối đa một lần mỗi 30 giây và dọn bảng cũ.',pin:'Bot cần quyền Ghim tin nhắn. Thành viên mở danh sách tin ghim để tìm bảng.',normal:'Bảng giữ nguyên tại tin đã đăng. Dùng /taixiu để tìm lại. Discord có thể hạn chế cập nhật giây với tin trên một giờ.'}[placement]+
      (placement==='normal'?'':' Khi tin gần tròn một giờ, bot đổi bảng lúc hiện kết quả. Link đến tin nhắn sẽ thay đổi.');
    const {base:b,checkInMinutes:minutes,checkInMode:mode}=checkInSettings();
    el('income').textContent=![b,minutes].every(n=>Number.isSafeInteger(n)&&n>0)
      ?'Nhập số '+cur()+' và số phút là số nguyên dương.'
      :'Mỗi '+minutes+' phút nhận một lần. '+(mode==='fixed'
        ?'Mỗi lần nhận đúng '+fmt(b)+', không cộng thưởng chuỗi.'
        :'Lượt 1–4 nhận '+fmt(b)+', lượt 5–8 nhận '+fmt(checkInValue(b,4))+', từ lượt 9 nhận '+fmt(checkInValue(b,8))+
          '. Lượt đầu ngày được cộng tối đa 60 '+cur()+' theo chuỗi.');
    el('save').textContent=val('enabled')==='true'?'Lưu và đăng bảng':'Tắt và gỡ bảng';
    for(const [key,name] of [['base','Số '+cur()+' mỗi lần'],['checkInMode','Cách tính '+cur()],['amount',cur()+' mỗi người']]){
      document.querySelector('label[for="tx-'+key+'"]').textContent=name;
    }
    el('starting').textContent='Ví ban đầu · 5.000 '+cur();
    el('coin-note').textContent='/taixiu mở bảng cá nhân. /coin nhận thưởng từ 20 tin nhắn và 15 phút voice có bật XP thoại. '+cur()+' chỉ dùng trong server.';
    el('gift-note').textContent='Chỉ chủ server và người có quyền Administrator được phát '+cur()+'. Không giới hạn số '+cur()+' mỗi lần hoặc mỗi ngày. Quà không tính vào xếp hạng Tài Xỉu.';
    el('footer-note').textContent='Trong Discord, dùng /tangcoin hoặc /giveaway coin. '+cur()+' ảo không mua bán và không quy đổi.';
  }
  function giftPreview() {
    const draw=val('kind')==='draw',self=val('kind')==='self';
    for(const key of ['channel','count','duration']) el('draw-'+key).hidden=!draw;
    el('to').hidden=draw||self;
    el('award').textContent=draw?'Đăng giveaway':self?'Tự tặng '+cur():'Tặng '+cur();
    if(!Number.isSafeInteger(num('amount')) || num('amount')<1) {
      el('award-preview').textContent='Nhập số '+cur()+' nguyên dương trong phạm vi lưu trữ.';
      return false;
    }
    if(draw && (!Number.isInteger(num('count')) || num('count')<1 || num('count')>20)) {
      el('award-preview').textContent='Chọn từ 1 đến 20 người trúng.';
      return false;
    }
    el('award-preview').textContent=draw?
      '🎁 Giveaway '+cur()+' · '+num('count')+' giải × '+fmt(num('amount'))+' · '+num('duration')+' phút tại '+(el('destination').selectedOptions[0]?.textContent||'')+' · Tổng '+fmt(BigInt(num('count'))*BigInt(num('amount'))):
      '🎁 Tặng '+fmt(num('amount'))+' cho '+(self?'chính bạn':val('recipient').trim()||'thành viên được chọn');
    return true;
  }
  function showGifts(d) {
    el('admin').hidden=!d.admin;
    el('log').replaceChildren(...(d.activity||[]).map(t=>{
      const p=document.createElement('p');
      p.textContent=new Date(t.at).toLocaleTimeString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+' · '+t.host+' → '+(t.recipient||'Giveaway '+t.id)+' · '+fmt(BigInt(t.count)*BigInt(t.amount));
      return p;
    }));
  }
  function link(href) {
    el('table').hidden=el('jump').hidden=!href;
    el('table').href='/taixiu/'+G;
    if(href) el('jump').href=href;
  }
  let loaded=false;
  async function load() {
    if(loaded) {
      try { const d=await api('GET',base);showGifts(d);link(d.link); }
      catch(e) {toast(e.message);}
      return;
    }
    el('status').textContent='Đang tải cài đặt…';
    try {
      const d=await api('GET',base);
      if(!d.config) throw new Error('Chưa tải được cài đặt.');
      for(const key of ['channelId','destination']) el(key).replaceChildren(new Option('Chọn kênh',''),...d.channels.map(c=>new Option('#'+c.name,c.id)));
      for(const key of ['enabled','placement','channelId','seconds','base','checkInMinutes','checkInMode','plays','currency']) el(key).value=String(d.config[key]);
      el('destination').value=d.config.channelId;
      el('domain').hidden=!!d.hasTableLink;
      link(d.link);showGifts(d);preview();giftPreview();
      el('status').textContent='Để đổi kênh hoặc đăng lại bảng, hãy đợi phiên đang chơi kết thúc.';
      el('settings').disabled=false;loaded=true;
    } catch(e) { el('status').textContent=e.message; }
  }
  el('settings').addEventListener('input',()=>{preview();giftPreview();});
  el('admin').addEventListener('input',giftPreview);
  el('save-checkin').onclick=async()=>{
    if(!validCheckIn()) return;
    const settings=checkInSettings();
    el('settings').disabled=true;
    try {
      await api('POST',base+'/checkin',settings);
      toast('Đã lưu cài đặt điểm danh.');
    } catch(e) { toast(e.message); } finally { el('settings').disabled=false; }
  };
  el('save').onclick=async()=>{
    if(!validCheckIn()) return;
    const cfg={enabled:val('enabled')==='true',channelId:val('channelId'),placement:val('placement'),seconds:num('seconds'),plays:num('plays'),currency:val('currency'),...checkInSettings()};
    if(cfg.enabled && !cfg.channelId) return toast('Chọn kênh chơi chung.');
    if(!confirm(cfg.enabled?'Đăng bảng mới tại '+el('channelId').selectedOptions[0].textContent+' và gỡ bảng cũ nếu có?':'Tắt Tài Xỉu và gỡ bảng hiện tại?')) return;
    el('settings').disabled=true;
    try {
      const result=await api('POST',base,cfg);link(result.link);
      toast(cfg.enabled?'Đã đăng bảng.':'Đã tắt Tài Xỉu.');
    } catch(e) { toast(e.message); } finally { el('settings').disabled=false; }
  };
  el('award').onclick=async()=>{
    if(!giftPreview()) return;
    if(!confirm(el('award-preview').textContent+'?')) return;
    el('award').disabled=true;
    try {
      const body={type:val('kind'),amount:num('amount'),recipient:val('kind')==='gift'?val('recipient').trim():undefined,count:num('count'),duration:num('duration'),channelId:val('destination'),requestId:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)};
      await api('POST',base+'/prize',body);
      toast(body.type==='draw'?'Đã đăng giveaway.':body.type==='self'?'Đã cộng '+fmt(body.amount)+' vào ví của bạn.':'Đã tặng '+fmt(body.amount)+'.');
      el('recipient').value='';giftPreview();
      showGifts(await api('GET',base));
    } catch(e) { toast(e.message); } finally { el('award').disabled=false; }
  };
  return {load};
}
module.exports={html,script:'const casinoUI=('+mount.toString()+')($,G,api,toast,'+checkInValue.toString()+');'};
