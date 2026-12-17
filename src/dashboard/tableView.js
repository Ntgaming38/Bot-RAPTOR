const {shell,css,icon}=require('./web');
const {amounts}=require('../casino/game');

function side(name,title) {
  return `<button class="side ${name}" id="${name}" disabled>
    <span class="side-title">${title}</span>
    <span class="total" id="${name}-total">—</span>
    <span class="members">${icon('w')}<span id="${name}-count">—</span></span>
    <span class="pick" id="${name}-pick"></span>
  </button>`;
}

function html() {
  const body=`<main>
    <header>
      <div class="brand"><img src="/dashboard/logo.jpg" alt="RAPTOR"></div>
      <div class="place"><b id="guild"></b><span id="channel"></span></div>
      <div class="wallet"><span class="coin">R</span><b id="balance">— Coin</b><span id="left"></span></div>
      <button class="ghost" id="rules">Luật chơi</button>
      <button class="ghost" id="expand" aria-label="Toàn màn hình" title="Toàn màn hình"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/></svg></button>
    </header>
    <div class="meta"><span id="live" role="status">Đang kết nối…</span><a id="back" hidden>Về Discord ↗</a></div>
    <section class="arena" aria-label="Bàn chơi">
      <div class="crest"><b>RAPTOR</b><strong id="round">Tài Xỉu</strong></div>
      <div class="timer"><div id="clock">--:--</div><div class="bar"><div id="progress"></div></div></div>
      ${side('tai','Tài')}
      <div class="middle">
        <div id="art" aria-label="Tài Xỉu · Bát úp trên đĩa đang lắc" role="img"></div>
        <div id="faces" class="dice" hidden></div>
        <div id="phase">Đang tải phiên</div>
      </div>
      ${side('xiu','Xỉu')}
      <div id="trail" role="group" aria-label="10 phiên gần nhất, từ cũ đến mới"></div>
    </section>
    <section class="controls" id="controls" aria-label="Chọn mức Coin">
      <label for="amount" id="amount-label">Số Coin</label>
      <input id="amount" type="number" inputmode="numeric" min="1" step="1" value="100" disabled>
      <div id="presets">${amounts.map(n=>'<button data-value="'+n+'" disabled>'+n.toLocaleString('vi-VN')+'</button>').join('')}
        <button data-value="all" disabled>Tất tay</button></div>
    </section>
    <div id="notice" role="status">Chọn số Coin và bấm Tài hoặc Xỉu.</div>
    <div id="next" hidden></div>
    <section class="history"><div class="history-links"><button id="history" disabled>Lịch sử</button><button id="transfer" disabled>Chuyển Coin</button><button id="stats" class="ghost">Thống kê ↗</button></div><span id="last"></span></section>
    <footer id="table-footer">Coin ảo trong server · Không quy đổi</footer>
  </main>
  <dialog id="confirm" aria-labelledby="question">
    <h2 id="question"></h2><p id="detail"></p>
    <div class="row"><button class="ghost" id="cancel" autofocus>Hủy</button><button id="accept">Xác nhận</button></div>
  </dialog>
  <dialog id="transfer-dialog" aria-labelledby="transfer-title">
    <form id="transfer-form">
      <h2 id="transfer-title">Chuyển Coin</h2>
      <div id="transfer-fields">
        <p id="transfer-available"></p>
        <label>ID Discord của người nhận
          <input id="transfer-user" inputmode="numeric" autocomplete="off" placeholder="Dán ID thành viên trong server" maxlength="20" required>
        </label>
        <label id="transfer-label" for="transfer-amount">Số Coin</label>
        <input id="transfer-amount" inputmode="numeric" autocomplete="off" placeholder="Ví dụ 5000" maxlength="16" required>
      </div>
      <p id="transfer-detail" role="status"></p>
      <div class="row">
        <button type="button" class="ghost" id="transfer-cancel">Hủy</button>
        <button id="transfer-submit" type="submit">Xem lại</button>
      </div>
    </form>
  </dialog>
  <dialog id="ledger" aria-labelledby="ledger-title">
    <div class="ledger-header"><h2 id="ledger-title">Lịch sử phiên</h2><button class="ghost" id="ledger-close" aria-label="Đóng lịch sử">×</button></div>
    <select id="round-list" aria-label="Chọn phiên đã kết thúc"></select>
    <div id="ledger-empty" role="status"></div>
    <div id="ledger-detail">
      <div id="ledger-roll" aria-live="polite">
        <div class="dice" id="ledger-faces"></div>
        <strong id="ledger-outcome"></strong>
        <span id="ledger-score"></span>
        <span id="ledger-time"></span>
      </div>
      <div id="ledger-totals">
        <div class="tai">Tài<b id="ledger-tai"></b><span id="ledger-tai-count"></span></div>
        <div class="xiu">Xỉu<b id="ledger-xiu"></b><span id="ledger-xiu-count"></span></div>
      </div>
      <div id="ledger-mine"><b id="mine-title"></b><span id="mine-choice"></span><span id="mine-balance"></span></div>
    </div>
    <div class="ledger-nav">
      <button class="ghost" id="older">‹ Cũ hơn</button>
      <button id="newest">Mới nhất</button>
      <button class="ghost" id="newer">Mới hơn ›</button>
    </div>
  </dialog>
  <dialog id="report" aria-labelledby="stats-title">
    <h2 id="stats-title">Thống kê</h2>
    <div id="rates"></div><div id="matrix"></div>
    <p>Từ cũ đến mới · T là Tài, X là Xỉu, B là bộ ba.</p>
    <h3>10 lượt gần nhất của bạn</h3><div id="personal-history"></div>
    <button id="dismiss">Đóng</button>
  </dialog>
  <dialog id="guide" aria-labelledby="guide-title">
    <h2 id="guide-title">Luật Tài Xỉu</h2>
    <p id="guide-p1">Chọn số Coin, chọn cửa và xác nhận. Phiên chạy liên tục kể cả khi không có ai chọn. Sau 4 giây lắc và 6 giây hiện kết quả, phiên mới tự mở. Mỗi người chọn một lần trong phiên.</p>
    <p id="guide-p2">Xỉu từ 4 đến 10 điểm. Tài từ 11 đến 17 điểm. Ba viên cùng mặt thì cả hai bên được hoàn Coin.</p>
    <p id="guide-p3">Thắng nhận lại số đã đặt và lãi bằng số đó. Nếu thua khi tất tay, số dư sẽ về 0. Dùng /diemdanh <span id="claim-time"></span>trong Discord để nhận Coin.</p>
    <p>Bấm Lịch sử hoặc chọn một ô kết quả để xem chi tiết. Các ô xếp từ cũ đến mới. T là Tài, X là Xỉu và B là bộ ba.</p>
    <button id="close">Đã hiểu</button>
  </dialog>`;
  return shell('Tài Xỉu',body,'<script>('+mount.toString()+')()</script>',css('table'),'table-page');
}

function mount() {
  const $=id=>document.getElementById(id);
  const fmt=n=>n.toLocaleString('vi-VN')+' '+(state?.currency||'Coin');
  const cur=()=>state?.currency||'Coin';
  const label={tai:'Tài',xiu:'Xỉu',draw:'Bộ ba'};
  const presets=[...document.querySelectorAll('#presets button')];
  const base=location.pathname.replace(/\/$/,'');
  let state,deadline=0,connected=false,busy=false,fetching=false,queued=false;
  let pending,timer,stream,previousSecond,historyKey,visiblePhase,expiredRound;
  let resync=false;
  const target=d=>d.phase==='rolling'?d.revealAt:d.phase==='result'?d.nextAt:d.endAt;
  const remaining=()=>Math.max(0,deadline-performance.now());
  const available=()=>connected && !busy && state && !state.choice && state.left>0 &&
    state.phase==='open' && remaining()>0;
  const val=()=>$('amount').valueAsNumber;
  const valid=()=>Number.isSafeInteger(val()) && val()>0 && val()<=state.balance;
  function controls() {
    const can=available();
    $('tai').disabled=$('xiu').disabled=!can||!valid();
    $('amount').disabled=!can;
    for(const b of presets) {
      b.disabled=!can || (b.dataset.value==='all'?state.balance===0:Number(b.dataset.value)>state.balance);
      b.setAttribute('aria-pressed',String(b.dataset.value==='all'?val()===state?.balance:val()===Number(b.dataset.value)));
    }
    $('next').hidden=state?.phase!=='result';
    document.querySelector('.controls').hidden=state?.phase==='result';
    delete $('notice').dataset.outcome;
    if(!connected) return;
    let hint='Chọn số '+cur()+' rồi bấm Tài hoặc Xỉu để xác nhận.';
    if(state.phase==='result') {
      const {last,choice}=state;
      hint='Phiên đã kết thúc.';
      if(last?.id===state.ref.id) {
        const stake=choice?' · Đặt '+label[choice.side]+' '+fmt(choice.amount):'';
        const balance=last.balanceAfter!=null?'Số dư sau phiên '+fmt(last.balanceAfter):'Số dư '+fmt(state.balance);
        hint=[last.title+stake,last.detail,balance].filter(Boolean).join('\n');
        $('notice').dataset.outcome=last.net>0?'win':last.net<0?'loss':'draw';
      }
    }
    else if(state.phase==='rolling'||!remaining()) {
      hint='Đã khóa lựa chọn. Đang chờ kết quả…';
      const seconds=Math.ceil(remaining()/1000);
      if(state.phase==='rolling' && seconds) hint+=' Mở bát sau '+seconds+' giây.';
    }
    else if(state.choice) hint='Đã đặt '+label[state.choice.side]+' '+fmt(state.choice.amount)+' · Còn '+fmt(state.balance);
    else if(!state.left) hint='Bạn đã dùng hết lượt hôm nay.';
    else if(!state.balance) hint='Ví đã hết '+cur()+'. Dùng /diemdanh trong Discord.';
    else if(!valid()) hint='Nhập số nguyên từ 1 đến '+fmt(state.balance)+'.';
    $('notice').textContent=hint;
  }
  function clock() {
    if(!state) return;
    if(state.phase==='result') {
      const seconds=Math.ceil(remaining()/1000);
      if(previousSecond!==seconds) {
        previousSecond=seconds;
        $('next').textContent=seconds?'Phiên mới sau '+seconds+' giây':'Đang mở phiên mới…';
        if(!seconds) schedule(300);
      }
      return;
    }
    const rolling=state.phase==='rolling';
    if(!rolling && state.phase!=='open') return;
    const ms=remaining(),s=Math.ceil(ms/1000);
    const duration=rolling?4000:state.seconds*1000;
    $('progress').style.transform='scaleX('+Math.min(1,ms/duration)+')';
    if(s===previousSecond) return;
    previousSecond=s;
    if(rolling) {
      // Chỉ máy chủ công bố kết quả. Hết giờ thì đọc lại ngay, không tự mở bát.
      $('clock').textContent=s?String(s):'•••';
      controls();
      if(!s && deadline && connected) refresh();
      return;
    }
    $('clock').textContent=String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
    $('clock').classList.toggle('urgent',s<=5);
    if(s===0) {
      $('phase').textContent='Đã khóa lựa chọn';
      $('confirm').close();
      controls();
      if(expiredRound!==state.ref.id){expiredRound=state.ref.id;refresh();}
    }
  }
  function animate() {
    if(!document.hidden) clock();
    requestAnimationFrame(animate);
  }
  function drawDice(node,dice) {
    node.replaceChildren(...dice.map(n=>{
      const face=document.createElement('span');
      const pips=[[],[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]];
      for(let j=0;j<9;j++) {
        const dot=document.createElement('i');
        if(pips[n].includes(j)) dot.className='dot';
        face.append(dot);
      }
      face.setAttribute('aria-label',String(n));
      return face;
    }));
  }
  function render(d,offset) {
    // Neo một lần theo giờ máy chủ. Nhận thêm lượt cược hoặc phản hồi chậm không đặt lại đồng hồ.
    const until=target(d);
    if(resync || !connected || !state || state.ref.id!==d.ref.id || state.phase!==d.phase || target(state)!==until) {
      deadline=Number.isSafeInteger(until) && until>0?performance.now()+(until-d.now)-offset:0;
      previousSecond=undefined;
      resync=false;
    }
    state=d;connected=true;
    $('transfer').textContent='Chuyển '+cur();
    $('transfer').disabled=!d.canTransfer;
    $('transfer').hidden=d.canTransfer===false;
    $('amount-label').textContent='Số '+d.currency;
    $('controls').setAttribute('aria-label','Chọn mức '+d.currency);
    $('table-footer').textContent=d.currency+' ảo trong server · Không quy đổi';
    $('guide-p1').textContent='Chọn số '+d.currency+', chọn cửa và xác nhận. Phiên chạy liên tục kể cả khi không có ai chọn. Sau 4 giây lắc và 6 giây hiện kết quả, phiên mới tự mở. Mỗi người chọn một lần trong phiên.';
    $('guide-p2').textContent='Xỉu từ 4 đến 10 điểm. Tài từ 11 đến 17 điểm. Ba viên cùng mặt thì cả hai bên được hoàn '+d.currency+'.';
    $('guide-p3').innerHTML='Thắng nhận lại số đã đặt và lãi bằng số đó. Nếu thua khi tất tay, số dư sẽ về 0. Dùng /diemdanh <span id="claim-time"></span>trong Discord để nhận '+d.currency+'.';
    $('claim-time').textContent=d.checkInMinutes?'mỗi '+d.checkInMinutes+' phút ':'';
    const current=d.phase+'-'+d.ref.id;
    if(visiblePhase!==current) {
      visiblePhase=current;
      $('art').hidden=d.phase==='result';
      $('art').classList.toggle('rolling',d.phase==='rolling');
      $('faces').hidden=!d.result;
      if(d.result) drawDice($('faces'),d.result.dice);
    }
    if(pending && (!available() || d.balance!==pending.balance || d.ref.id!==pending.ref.id || d.ref.messageId!==pending.ref.messageId)) {
      $('confirm').close();
      pending=null;
      toast('Phiên hoặc số dư đã thay đổi. Vui lòng chọn lại.');
    }
    $('live').textContent='Trực tiếp';$('live').classList.add('online');
    $('back').href=d.link;$('back').hidden=false;
    $('guild').textContent=d.guild;$('channel').textContent='# '+d.channel;
    $('round').textContent='Phiên #'+String(d.ref.id).padStart(4,'0');
    $('balance').textContent=fmt(d.balance);
    $('left').textContent=d.left+' lượt còn lại';
    $('amount').max=d.balance;
    for(const side of ['tai','xiu']) {
      $(side+'-total').textContent=fmt(d.totals[side].total);
      $(side+'-count').textContent=d.totals[side].count+' người';
      $(side).classList.toggle('winner',d.result?.side===side);
      $(side+'-pick').textContent=d.result?(d.result.side===side?'Thắng':d.result.side==='draw'?'Hoàn '+cur():'Đã kết thúc'):
        d.choice?.side===side?'Đã chọn':d.phase==='rolling'?'Đã khóa':'';
    }
    $('phase').textContent=d.result?(d.result.side==='draw'?'Bộ ba · Hoàn '+cur():label[d.result.side]+' thắng'):
      d.phase==='open'?(remaining()>0?'Thời gian còn lại':'Đã khóa lựa chọn'):d.phase==='rolling'?'Đang lắc xúc xắc':'Đang mở phiên…';
    if(d.phase!=='open') $('clock').classList.remove('urgent');
    if(d.result) {
      $('progress').style.transform='scaleX(0)';
      $('clock').textContent=d.result.dice.reduce((a,b)=>a+b,0)+' điểm';
    }
    const key=JSON.stringify(d.history);
    if(historyKey!==key) {
      historyKey=key;
      $('history').disabled=false;
      if($('ledger').open) showRound(selectedRound);
      $('trail').replaceChildren(...Array.from({length:10},(_,k)=>{
        const h=d.history[k+d.history.length-10],chip=document.createElement(h?'button':'span');
        chip.textContent=h?label[h.result][0]:'·';
        if(h) {
          chip.className=h.result;
          chip.title='Phiên #'+h.id+' · '+label[h.result];
          chip.setAttribute('aria-label',chip.title);
          chip.onclick=()=>openHistory(h.id);
        }
        return chip;
      }));
    }
    $('last').textContent=d.last?'#'+d.last.id+' · '+d.last.title:'Chưa tham gia';
    if($('report').open) stats();
    controls();clock();
  }
  let selectedRound;
  function showRound(id) {
    // Phiên vừa kết thúc có thể đẩy một phiên cũ ra khỏi 50 mục. Giữ lựa chọn theo ID.
    const list=state.history;
    selectedRound=id??list.at(-1)?.id;
    const i=list.findIndex(h=>h.id===selectedRound), h=list[i];
    const select=$('round-list');
    select.replaceChildren(...list.slice().reverse().map(entry=>{
      const points=entry.dice?.length===3?' · '+entry.dice.reduce((a,b)=>a+b,0)+' điểm':'';
      return new Option('Phiên #'+entry.id+' · '+label[entry.result]+points,String(entry.id));
    }));
    select.hidden=!list.length;
    select.value=String(selectedRound);
    $('ledger-detail').hidden=!h;
    $('ledger-empty').hidden=!!h;
    $('older').disabled=i<=0;
    $('newer').disabled=i<0 || i===list.length-1;
    $('newest').disabled=!list.length || i===list.length-1;
    if(!h) {
      if(list.length) select.prepend(new Option('Chọn phiên khác','',true,true));
      $('ledger-empty').textContent=list.length?'Phiên này không còn trong lịch sử. Hãy chọn phiên khác.':'Chưa có phiên nào kết thúc.';
      return;
    }
    $('ledger-roll').className=h.result;
    $('ledger-time').textContent=h.settledAt?'Mở bát lúc '+new Date(h.settledAt).toLocaleString('vi-VN'):'';
    $('ledger-outcome').textContent=h.result==='draw'?'Bộ ba · Hoàn '+cur():label[h.result]+' thắng';
    drawDice($('ledger-faces'),h.dice||[]);
    $('ledger-score').textContent=h.dice?.length===3?h.dice.join(' + ')+' = '+h.dice.reduce((a,b)=>a+b,0)+' điểm':'Chưa lưu điểm';
    for(const side of ['tai','xiu']) {
      const t=h.totals?.[side];
      $('ledger-'+side).textContent=t?fmt(t.total):'—';
      $('ledger-'+side+'-count').textContent=t?t.count+' người':'Chưa lưu';
    }
    const mine=state.recent.find(entry=>entry.id===h.id);
    $('ledger-mine').dataset.outcome=mine?(mine.net>0?'win':mine.net<0?'loss':'draw'):'';
    $('mine-title').textContent=mine?mine.title:'Lượt của bạn';
    $('mine-choice').textContent=mine?'Đặt '+label[mine.side]+' · '+fmt(mine.amount):
      h.totals?'Bạn không tham gia phiên này.':'Không có dữ liệu cá nhân cho phiên cũ này.';
    $('mine-balance').textContent=mine?.balanceAfter!=null?'Số dư sau phiên '+fmt(mine.balanceAfter):'';
  }
  function openHistory(id) {
    if(!state) return;
    showRound(id);
    $('ledger').showModal();
  }
  function stepRound(delta) {
    const list=state.history;
    const entry=list[list.findIndex(h=>h.id===selectedRound)+delta];
    if(entry) showRound(entry.id);
  }
  const payment=$('transfer-dialog'), send=$('transfer-submit'), cancel=$('transfer-cancel');
  let ticket=null, sending=false;
  async function transferRequest(body) {
    const res=await fetch(base+'/action',{method:'POST',headers:{'Content-Type':'application/json','X-Raptor-Action':'casino'},
      body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
    const data=await res.json();
    if(!res.ok) throw new Error(data.error || 'Không thể chuyển lúc này.');
    return data;
  }
  $('transfer').onclick=()=>{
    if(!connected || !state?.canTransfer) return;
    ticket=null;
    $('transfer-form').reset();
    $('transfer-fields').hidden=false;
    $('transfer-available').textContent='Có thể chuyển tối đa '+fmt(state.balance)+'. Không mất phí.';
    $('transfer-title').textContent='Chuyển '+cur();
    $('transfer-label').textContent='Số '+cur();
    $('transfer-detail').textContent='';
    send.hidden=false;
    send.textContent='Xem lại';
    cancel.textContent='Hủy';
    payment.showModal();
  };
  payment.oncancel=e=>{e.preventDefault();if(!sending)cancel.click();};
  cancel.onclick=()=>{
    if(sending) return;
    if(ticket) transferRequest({action:'cancelTransfer',id:ticket.id}).catch(()=>{});
    ticket=null;
    payment.close();
  };
  $('transfer-form').onsubmit=async e=>{
    e.preventDefault();
    if(sending || send.hidden) return;
    const recipient=$('transfer-user').value.trim(), raw=$('transfer-amount').value.trim();
    const detail=$('transfer-detail');
    if(!ticket && (!/^[1-9]\d{0,19}$/.test(recipient) || !/^\d{1,16}$/.test(raw) || !Number.isSafeInteger(Number(raw)) || !Number(raw))) {
      detail.textContent='Nhập ID Discord và số tiền nguyên dương bằng chữ số.';
      return;
    }
    const confirm=!!ticket;
    sending=send.disabled=cancel.disabled=true;
    try {
      if(!confirm) {
        ticket=await transferRequest({action:'previewTransfer',recipient,amount:Number(raw)});
        $('transfer-fields').hidden=true;
        $('transfer-title').textContent='Chuyển '+ticket.amount.toLocaleString('vi-VN')+' '+ticket.label;
        detail.textContent='Người nhận · @'+ticket.username+' ('+ticket.recipient+')\nDự kiến còn '+ticket.remaining.toLocaleString('vi-VN')+' '+ticket.label+'.\nXác nhận trong 2 phút.';
        send.textContent='Xác nhận chuyển';
        return;
      }
      const tx=await transferRequest({action:'confirmTransfer',id:ticket.id});
      $('transfer-title').textContent='Chuyển thành công';
      detail.textContent='Đã chuyển '+tx.amount.toLocaleString('vi-VN')+' '+tx.label+' cho @'+ticket.username+'.\nVí còn '+tx.balance.toLocaleString('vi-VN')+' '+tx.label+'.';
    } catch(err) {
      if(confirm) $('transfer-title').textContent='Kiểm tra giao dịch';
      detail.textContent=err.name==='Error'?err.message:'Mất kết nối. Kiểm tra /coin trước khi thử lại.';
    } finally {
      sending=send.disabled=cancel.disabled=false;
      if(confirm) {
        ticket=null;
        send.hidden=true;
        cancel.textContent='Đóng';
        refresh();
      } else if(ticket) cancel.focus();
    }
  };
  $('history').onclick=()=>openHistory();
  $('round-list').onchange=()=>showRound(Number($('round-list').value));
  $('older').onclick=()=>stepRound(-1);
  $('newer').onclick=()=>stepRound(1);
  $('newest').onclick=()=>showRound();
  $('ledger-close').onclick=()=>$('ledger').close();
  function stats() {
    $('stats-title').textContent='Thống kê · '+state.history.length+' phiên gần nhất';
    $('rates').replaceChildren(...state.statistics.map(r=>{
      const cell=document.createElement('span');
      cell.className=r.side;
      cell.textContent=label[r.side]+' · '+r.count+' ('+r.percent+'%)';
      return cell;
    }));
    $('matrix').replaceChildren(...state.history.map(h=>{
      const chip=document.createElement('span');
      chip.className=h.result;chip.textContent=label[h.result][0];
      chip.title='#'+h.id+' · '+label[h.result]+' · '+(h.dice||[]).join(' + ');
      return chip;
    }));
    const list=$('personal-history');
    list.replaceChildren(...state.recent.slice(0,10).map(h=>{
      const el=document.createElement('div');
      el.textContent='#'+h.id+' · '+label[h.side]+' '+fmt(h.amount)+' · '+h.dice.join(' + ')+' → '+h.title+
        (h.balanceAfter!=null?' · Số dư sau phiên '+fmt(h.balanceAfter):'');
      return el;
    }));
    if(!state.recent.length) list.textContent='Chưa có lượt chơi.';
  }
  async function request(action) {
    const post=!!action;
    const start=performance.now();
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),6500);
    try {
      const response=await fetch(base+(post?'/action':'/state'),{method:post?'POST':'GET',
        headers:post?{'Content-Type':'application/json','X-Raptor-Action':'casino'}:{},
        body:post?JSON.stringify(action):undefined,signal:controller.signal,cache:'no-store'});
      const d=await response.json();
      if(!response.ok) throw new Error(d.error);
      render(d,Math.min(1000,(performance.now()-start)/2));
      if(!stream && window.EventSource && !document.hidden) {
        stream=new EventSource(base+'/events');
        let reconnecting=false;
        stream.onmessage=()=>{
          if(reconnecting) {resync=true;reconnecting=false;}
          refresh();
        };
        stream.onerror=()=>{reconnecting=true;schedule(1000);};
      }
    } catch(e) {
      connected=false;
      $('confirm').close();
      $('live').textContent='Mất đồng bộ';$('live').classList.remove('online');
      $('notice').textContent=e.name==='AbortError'||e instanceof TypeError?'Đang kết nối lại…':e.message;
      if(post) toast($('notice').textContent);
      controls();
    } finally { clearTimeout(timeout); }
  }
  function schedule(delay) {
    clearTimeout(timer);
    if(!document.hidden) timer=setTimeout(refresh,delay);
  }
  async function refresh() {
    if(fetching || busy){queued=true;return;}
    fetching=true;
    await request();
    fetching=false;
    // Có thể đọc trúng lúc máy chủ đang lưu kết quả, kể cả khi SSE vẫn kết nối.
    const awaitingResult=state?.phase==='rolling' && deadline && !remaining();
    const delay=queued?0:!connected?3000:awaitingResult?300:stream?.readyState===1?10000:1000;
    queued=false;
    schedule(delay);
  }
  async function submit(action) {
    if(busy || !connected) return;
    busy=true;controls();
    // Không để một phản hồi đọc cũ ghi đè kết quả vừa xác nhận.
    while(fetching) await new Promise(resolve=>setTimeout(resolve,30));
    await request(action);
    busy=false;
    controls();refresh();
  }
  function choose(side) {
    if(!available()||!valid()) return;
    const amount=val(),full=amount===state.balance;
    pending={ref:state.ref,amount,side,full,balance:state.balance};
    $('question').textContent='Xác nhận '+label[side]+' · '+fmt(amount);
    $('detail').textContent='Phiên #'+state.ref.id+' · '+(full?'Tất tay. Nếu thua, ví sẽ còn 0 '+cur()+'.':'Sau khi chọn còn '+fmt(state.balance-amount)+'.')+' Bạn chỉ được chọn một lần.';
    $('confirm').showModal();
  }
  $('tai').onclick=()=>choose('tai');
  $('xiu').onclick=()=>choose('xiu');
  $('confirm').onclose=()=>{pending=null;};
  $('cancel').onclick=()=>$('confirm').close();
  $('accept').onclick=()=>{
    const picked=pending;
    pending=null;$('confirm').close();
    if(picked && available()) submit({action:'choose',ref:picked.ref,side:picked.side,amount:picked.amount,full:picked.full});
  };
  $('stats').onclick=()=>{if(state){stats();$('report').showModal();}};
  $('dismiss').onclick=()=>$('report').close();
  $('rules').onclick=()=>$('guide').showModal();
  $('close').onclick=()=>$('guide').close();
  $('amount').oninput=controls;
  for(const b of presets)b.onclick=()=>{
    $('amount').value=b.dataset.value==='all'?state.balance:b.dataset.value;
    controls();
  };
  $('expand').hidden=!document.fullscreenEnabled;
  $('expand').onclick=async()=>{
    try {
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { toast('Trình duyệt chưa cho phép toàn màn hình.'); }
  };
  document.onfullscreenchange=()=>{$('expand').title=document.fullscreenElement?'Thoát toàn màn hình':'Toàn màn hình';};
  document.onvisibilitychange=()=>{
    if(document.hidden) {clearTimeout(timer);stream?.close();stream=null;}
    else { connected=false;controls();refresh(); }
  };
  window.addEventListener('online',refresh);
  refresh();animate();
}
module.exports={html};
