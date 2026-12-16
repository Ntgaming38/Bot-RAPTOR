// Dùng chung trên trang chọn server và trong mục AI. Chỉ gắn sau khi xác nhận chủ bot.
const html=`<section id="ops" hidden aria-label="Vận hành RAPTOR">
  <div id="ops-alert" role="status" hidden></div>
  <details><summary>Vận hành RAPTOR <span id="ops-badge">Đang kiểm tra…</span></summary>
  <div class="ops-body">
    <div id="ops-ai"></div>
    <div class="ops-grid">
      ${[['cpu','CPU toàn VPS'],['ram','RAM khả dụng'],['disk','Ổ đĩa trống'],['queue','Hàng chờ AI'],['time','Thời gian trả lời']].map(([key,label])=>
        '<div>'+label+'<strong id="ops-'+key+'">—</strong><small id="ops-'+key+'-note"></small></div>').join('')}
    </div>
    <div class="ops-actions"><button type="button" class="ghost" id="ops-restart" disabled>Khởi động lại AI</button>
    <span id="ops-feedback" role="status"></span></div>
    <strong id="ops-release"></strong>
    <div id="ops-check"></div>
    <ul id="ops-history"></ul>
  </div></details>
</section>`;
const styles=`
#ops{margin:0 0 18px;background:var(--paper);border:1px solid var(--line);border-radius:16px;overflow:hidden;color:var(--txt);font-size:14px}
#ops summary{cursor:pointer;padding:14px 16px;font-size:15px;font-weight:700;list-style:revert}
#ops-badge{font-size:13px;display:inline-block;background:var(--selected);color:var(--tone);padding:3px 10px;border-radius:14px;margin:2px}
#ops-alert{border-left:4px solid var(--pink);color:var(--pink);padding:12px 16px;background:var(--surface);font-weight:600;white-space:pre-line}
.ops-body{padding:0 16px 12px}
.ops-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,145px),1fr));gap:8px;margin:12px 0}
.ops-grid>div{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:10px;font-size:12px;color:var(--soft)}
.ops-grid strong{display:block;color:var(--txt);font-size:18px;font-variant-numeric:tabular-nums;margin:3px 0}
.ops-grid small,#ops-feedback,#ops-check,#ops-history{font-size:12px;color:var(--soft)}
.ops-actions{display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding-bottom:14px;border-bottom:1px solid var(--line);margin-bottom:12px}
#ops-history{list-style:none;padding:0;margin:8px 0 0}
#ops-history li{padding:5px 0;border-top:1px solid var(--line)}
#ops-history b{color:var(--glow)}
#ops-history .ops-error{color:var(--pink)}
@media(max-width:520px){.ops-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ops-grid>div:last-child{grid-column:1/-1}.ops-grid strong{font-size:16px}.ops-body{padding:0 10px 12px}#ops summary{padding:12px}}
`;

function mount(onChange){
  const root=document.getElementById('ops');
  if(!root || root.dataset.mounted)return;
  root.dataset.mounted='true';
  root.hidden=false;
  root.querySelector('details').open=!!onChange;
  const el=id=>document.getElementById('ops-'+id);
  const put=(id,text)=>{if(el(id).textContent!==text)el(id).textContent=text;};
  const date=t=>t?new Date(t).toLocaleString('vi-VN'):'chưa có dữ liệu';
  const space=m=>(m/1024).toLocaleString('vi-VN',{maximumFractionDigits:2})+' GiB';
  const time=ms=>ms==null?'—':(ms/1000).toLocaleString('vi-VN',{maximumFractionDigits:1})+' giây';
  const restart=el('restart');
  let busy=false,sending=false,last,interval;
  function render({system,work,ai,update:u,warnings}){
    const state=ai.ready?'Sẵn sàng':ai.retryAt?'Chờ thử lại':({checking:'Đang kiểm tra',starting:'Đang khởi động',testing:'Đang chạy thử',downloading:'Đang tải'})[ai.phase]||'Chưa sẵn sàng';
    put('badge','v'+u.current+' · AI '+state.toLowerCase());
    put('ai',(ai.model||'AI cục bộ')+' · '+state+(ai.retryAt?' lúc '+date(ai.retryAt):''));
    put('alert',warnings.join('\n'));
    el('alert').hidden=!warnings.length;
    put('cpu',system.cpu==null?'—':system.cpu+'%');
    put('cpu-note','Mức sử dụng hiện tại');
    for(const k of ['ram','disk']){
      const item=system[k];
      put(k,item?space(item.available):'—');
      put(k+'-note',item?'Tổng '+space(item.total):'Chưa đọc được');
    }
    put('queue',work.waiting+' đang chờ');
    put('queue-note',work.active+' đang xử lý');
    put('time',time(work.meanMs));
    put('time-note',work.samples?'TB '+work.samples+' lượt · Gần nhất '+time(work.lastMs):'Chưa có câu trả lời');
    restart.disabled=sending || !ai.canRestart;
    const states={current:'Đã đồng bộ',waiting:'Chờ cập nhật',blocked:'Tạm giữ bản cũ',installing:'Đang cài đặt',unknown:'Chưa xác định'};
    put('release','VPS '+u.current+' · GitHub '+(u.version||u.target||'—')+' · '+states[u.state]);
    put('check','Tự cập nhật '+(u.timer==null?'chưa rõ trạng thái':u.timer?'đang bật':'đang tắt')+'. GitHub theo lần tải gần nhất. Nhật ký lúc '+date(u.lastCheck)+'.');
    el('history').replaceChildren(...u.history.map(r=>{
      const row=document.createElement('li'),label=document.createElement('b');
      label.textContent=r.ok?'Đã cập nhật '+r.version:'Lỗi · '+r.reason;
      if(!r.ok)label.className='ops-error';
      row.append(label,' · '+date(r.at)+(r.revision?' · '+r.revision:''));
      return row;
    }));
  }
  async function refresh(){
    if(busy || sending || document.hidden)return;
    busy=true;
    try{
      const res=await fetch('/dashboard/api/owner/operations',{cache:'no-store'});
      if([401,403].includes(res.status)){root.hidden=true;clearInterval(interval);return;}
      if(!res.ok)throw Error();
      const data=await res.json();
      render(data);
      const now=[data.ai.model,data.ai.phase,data.ai.ready].join('/');
      if(onChange && last!==undefined && now!==last)await onChange();
      last=now;
    }catch{
      put('alert','Chưa lấy được số liệu mới. Đang thử lại…');
      el('alert').hidden=false;
      restart.disabled=true;
    }finally{busy=false;}
  }
  restart.onclick=async()=>{
    if(restart.disabled || !confirm('Khởi động lại AI trên VPS? Bot Discord vẫn hoạt động.'))return;
    sending=restart.disabled=true;
    put('feedback','Đang gửi yêu cầu…');
    try{
      const res=await fetch('/dashboard/api/owner/ai',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirm:'restart-ai'})});
      if(!res.ok)throw Error(res.status===409?'AI đang bận. Hãy thử lại sau.':'Chưa khởi động lại được AI.');
      put('feedback','Đã gửi yêu cầu. Trạng thái sẽ tự cập nhật.');
      last='';
    }catch(e){put('feedback',e.message);}
    finally{sending=false;refresh();setTimeout(refresh,4000);}
  };
  interval=setInterval(refresh,15000);
  document.addEventListener('visibilitychange',refresh);
  refresh();
}
module.exports={html,styles,mount};
