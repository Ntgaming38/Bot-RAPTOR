'use strict';

const $=id=>document.getElementById(id);
const paths={
 expand:'M4 9V4h5M15 4h5v5M4 15v5h5M20 15v5h-5',
 exit:'M10 4H4v16h6M9 12h12M16 7l5 5-5 5',
 bot:'M12 3v4M8 13v1M16 13v1M2 12v3m20-3v3M7 7h10a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3Z',
 history:'M3 4v6h6M3.3 10a9 9 0 1 1 1.3 7M12 7v5l3 2',
 book:'M12 6c-3-2-7-2-10-1v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14',
 close:'M6 6l12 12M18 6 6 18',
 style:'m3 5 5-2a4 4 0 0 0 8 0l5 2 2 5-5 2v9H6v-9l-5-2z',
 eye:'M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 hide:'M3 3l18 18M6 6q-3 2-4 6 6 10 15 6M10 5q8-1 12 7l-2 3',
 back:'M4 10h11a5 5 0 0 1 0 10H9M9 5l-5 5 5 5',
 up:'m6 12 6-6 6 6m-12 6 6-6 6 6',
 call:'M4 12l5 5L20 6',
};
const icon=key=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(b=>b.insertAdjacentHTML('afterbegin',icon(b.dataset.icon)));
function card(face){
  const suit=face.slice(-1), rank=face.slice(0,-1);
  return `<div class="card ${'♦♥'.includes(suit)?'red':''}" aria-label="${face}"><i>${rank}<small>${suit}</small></i><b>${suit}</b><i>${rank}<small>${suit}</small></i></div>`;
}
const backs='<div class="back"></div>'.repeat(3);
function modal(title,content){
  $('dTitle').textContent=title;$('dBody').innerHTML=content;
  $('dialog').showModal();
}
$('close').onclick=()=>$('dialog').close();
$('dialog').onclick=e=>{if(e.target===$('dialog')){
  const r=e.target.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('dialog').close();
}};
function confirmAction(title,message,label,fn){
  modal(title,`<p>${message}</p><button class="primary" id="confirm">${label}</button>`);
  $('confirm').onclick=()=>{$('dialog').close();fn();};
}
$('skin').onclick=()=>{
  modal('Giao diện bàn',`<div class="skins"><button data-skin="l4">Hỏa Long · L4</button><button data-skin="hong">Hồng Sơn</button></div>`);
  for(const b of document.querySelectorAll('[data-skin]'))b.onclick=()=>{
    $('table').classList.toggle('hong',b.dataset.skin==='hong');$('dialog').close();
  };
};
$('expand').onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();
    else throw Error();
  }catch{
    const compact=$('room').classList.toggle('focus');
    notice(compact?'Đã ẩn thanh công cụ. Bấm lại để hiện.':'Đã hiện thanh công cụ.');
  }
};

const base = location.pathname.replace(/\/$/, '');
const money = n => n.toLocaleString('vi-VN');
const signed = n => (n > 0 ? '+' : '') + money(n);
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#39;');
let state, hidden = false, expires = 0, toastTimer;
let busy = false, reading = false, pending = false, stream, lastRead = 0, writes = 0;
function notice(message) {
  $('notice').textContent = message;
  $('notice').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('notice').hidden = true, 3500);
}
const fmt = n => money(n) + ' ' + escape(state.currency);
const mySeat = () => state.seats.find(p => p.self);
const aiCount = () => state.seats.filter(p => p.bot !== null).length;
const lastRow = p => p?.last >= 0 ? state.history[0]?.rows[p.last] : null;

function drawSeat(p, pos) {
  const row = lastRow(p);
  const cards = row?.cards.length ? row.cards.map(card).join('') : state.playing ? backs : '';
  const bot = p.bot !== null;
  const tag = bot ? '<em>' + (state.smart ? 'AI' : 'BOT') + '</em>' : '';
  const avatar = bot ? '<div class="avatar a' + p.bot + '"></div>' :
    '<div class="avatar human">' + escape(Array.from(p.name)[0] || '?') + '</div>';
  const detail = row && !state.history[0].cancel ? (row.fold ? 'Bỏ bài' : row.hand || 'Thắng') + ' · ' + signed(row.net)
    : p.active ? 'Đang chọn…' : p.action + (p.bet ? ' · ' + money(p.bet) : '');
  return `<div class="seat pos${pos} ${p.fold?'folded':''} ${p.active?'active':''} ${row?.net>0?'won':''}">
    <div class="seat-top">${avatar}<div class="mini">${cards}</div></div>
    <div class="plate"><strong>${escape(p.name)}</strong>${tag}<span>${escape(detail)}</span></div></div>`;
}
function drawHand() {
  const prev = lastRow(mySeat());
  const cards = state.playing ? state.cards : prev?.cards || [];
  $('eye').hidden = !cards.length;
  $('hand').innerHTML = !cards.length ? '' : hidden ? backs : cards.map(card).join('');
  $('eye').innerHTML = (hidden ? 'Hiện bài' : escape(state.hand || prev?.hand || '')) + icon(hidden ? 'hide' : 'eye');
  $('eye').setAttribute('aria-label', hidden ? 'Hiện bài' : 'Ẩn bài');
}
$('eye').onclick = () => { hidden = !hidden; drawHand(); };

function clock() {
  const node = $('seconds');
  if (!node || !state) return;
  const seconds = Math.max(0, Math.ceil((expires - Date.now()) / 1000));
  node.textContent = seconds;
  node.style.setProperty('--deg', Math.min(360, seconds * 360000 / state.timerMs) + 'deg');
  if (!seconds && Date.now() - lastRead > 1000) refresh();
}
function render() {
  const s = state, me = mySeat(), bots = aiCount(), others = s.seats.filter(p => !p.self);
  const current = s.seats.find(p => p.active), full = s.seats.length + s.waiting >= 6;
  const previous = lastRow(me);
  const last = s.history[0];
  const strategy = s.smart ? 'AI chiến thuật' : 'BOT thường';
  $('mode').textContent = s.practice ? 'Đấu tập' : 'Ví server';
  $('round').textContent = s.playing ? 'Ván #' + s.seq : s.rematch ? 'Kết quả #' + s.seq : 'Chờ vào bàn';
  $('balance').textContent = money(s.balance) + ' ' + s.currency;
  $('stakeAmount').textContent = money(s.ante) + ' ' + s.currency;
  $('back').textContent = '↗ ' + s.guild + ' · #' + s.channel;
  $('back').href = s.link;
  $('back').hidden = false;
  $('live').textContent = strategy + ' · ' + s.seats.length + '/6 ghế';
  $('table').dataset.count = others.length;
  const positions = [[],[1],[2,3],[2,1,3],[2,3,4,5],[2,1,3,4,5],[2,1,3,4,5,6]][others.length];
  $('players').innerHTML = others.map((p,i) => drawSeat(p,positions[i])).join('');
  drawHand();
  const result = s.rematch && last;
  const pot = s.playing ? s.pot : result ? last.total : s.ante;
  const title = s.playing ? 'TỔNG CƯỢC' : result ? last.cancel ? 'VÁN ĐÃ HỦY' : 'TỔNG CƯỢC CUỐI VÁN' : 'CƯỢC ĐẦU VÁN';
  $('pot').innerHTML = `<div class="chips" aria-hidden="true"><i></i><i></i><i></i></div>
    <small>${title}</small><b>${money(pot)}</b><span>${escape(result ? last.label : s.currency)}</span>`;
  $('pot').classList.toggle('large', money(pot).length > 9);
  if (!s.playing && !s.rematch && !s.seats.length)
    $('hand').innerHTML = '<div class="intro"><b>LIÊNG</b><span>2 – 6 ghế · Chơi cùng bạn bè hoặc AI</span></div>';
  if (me && !s.playing && !$('hand').innerHTML)
    $('hand').innerHTML = '<div class="my-seat"><b>' + escape(me.name) + '</b><span>' + escape(me.action) + '</span></div>';

  $('history').disabled = $('rules').disabled = false;
  $('exit').disabled = busy || s.leaving || !(s.queued || me);
  $('exit').innerHTML = icon('exit') + (s.queued ? 'Rời hàng chờ' : s.playing && me ? 'Rời sau ván' : 'Rời bàn');
  $('setup').disabled = busy || s.playing || !s.owner || (!bots && full);
  let main, detail;
  const actions = [];
  const option = (key, title, sub = '', disabled = false) => {
    actions.push(`<button id="${key}" ${disabled || busy ? 'disabled' : ''}><b>${title}</b>${sub?'<small>'+sub+'</small>':''}</button>`);
  };
  if (s.playing) {
    main = s.turn ? 'Đến lượt bạn' : escape(current.name) + ' đang chọn';
    detail = s.queued ? 'Sẽ tự vào ván sau' : !me ? 'Tham gia để chơi liên tục' : s.leaving ? 'Rời sau ván này' :
      me.fold ? 'Đã bỏ bài · Tự vào ván sau' : 'Đã cược ' + fmt(me.bet);
    if (me) {
      option('fold','Bỏ bài','',!s.turn);
      option('call',s.due ? 'Theo' : 'Nhường',s.due ? money(Math.min(s.balance,s.due)) : '',!s.turn || (!!s.due && !s.balance));
      option('raise','Tố thêm','',!s.turn || !s.canRaise || s.balance <= s.due);
      option('all','Tất tay','',!s.turn || !s.balance || (!s.canRaise && s.balance > s.due));
    } else if (!s.queued) option('join',full?'Đủ ghế':'Chờ ván sau',fmt(s.ante) + '/ván',full);
  } else {
    const humans = s.seats.length - bots;
    const everyone = s.readyCount != null;
    const short = !s.practice && s.balance < s.ante;
    main = s.rematch ? last.cancel ? 'Đã hoàn cược' : previous ? 'Ván #' + s.seq + ' · ' + signed(previous.net) + ' ' + escape(last.label) : 'Chờ chơi tiếp'
      : me ? everyone ? 'Chủ bàn đã đổi cược' : s.owner ? 'Bạn là chủ bàn' : 'Chờ chủ bàn chia bài' : 'Liêng · RAPTOR VIP';
    detail = me && short ? s.owner ? 'Hãy giảm mức cược' : 'Ví không đủ cược' :
      everyone && humans > 1 ? s.readyCount + '/' + humans + ' người sẵn sàng' : s.rematch && bots ? 'BOT đang giữ ghế' :
      !others.length && me ? 'Thêm BOT hoặc đợi bạn bè' : 'Tự chia và thu cược mỗi ván';
    if (s.auto) detail = me && short ? 'Không đủ cược ván sau' : s.seats.length === 1 ? 'Tự thêm BOT nếu còn một mình' : 'Tự chia ván tiếp theo';
    if (!me) option('join',full?'Đủ ghế':'Tham gia',!s.seats.length && short ? 'Tự chọn cược' : fmt(s.ante) + '/ván',full);
    if (s.owner && !full) option('bot','Thêm BOT',strategy);
    if (s.owner) option('ante','Mức cược');
    if (s.auto ? s.owner && humans === 1 && bots : s.owner || (me && everyone))
      option('start',s.ready?'Đã sẵn sàng':s.rematch?'Chơi tiếp':'Bắt đầu',fmt(s.ante) + '/ván',s.seats.length < 2 || s.ready || short);
    if (!s.seats.length || (s.owner && s.seats.length === 1)) option('train','Tập với 3 BOT','Miễn phí');
    if (last && !actions.length) option('show','Xem kết quả');
  }
  $('status').innerHTML = (s.playing || s.auto ? '<span class="clock" id="seconds"></span>' : '<span class="mark">♦</span>') +
    `<div><b>${main}</b><small>${detail}</small></div>`;
  $('choices').className = 'choices' + (s.playing && me ? '' : ' done');
  $('choices').innerHTML = actions.join('');
  clock();
}

function wager(ante) {
  const { due, balance, minimum, practice } = state;
  const low = ante ? minimum : due + 1;
  const high = ante && practice ? Number.MAX_SAFE_INTEGER : balance;
  modal(ante ? 'Cược đầu ván' : 'Tố thêm', `<p>${ante ? 'Tối thiểu ' + fmt(low) : 'Cần theo ' + fmt(due)} · Còn ${fmt(balance)}</p>
    <label for="value">${ante ? 'Mức cược mỗi người' : 'Tổng bỏ thêm, gồm tiền theo'}</label>
    <input id="value" type="number" inputmode="numeric" min="${low}" max="${high}" value="${Math.min(high, state.ante + due)}">
    <div class="splits">${[25,50,75,100].map(n=>'<button data-percent="'+n+'">'+n+'%</button>').join('')}</div>
    <p id="note"></p><button class="primary" id="confirm">${ante?'Đặt mức cược':'Xác nhận tố'}</button>`);
  const input = $('value');
  function check() {
    const n = input.valueAsNumber;
    const ok = Number.isSafeInteger(n) && n >= low && n <= high;
    $('confirm').disabled = !ok;
    $('note').textContent = ok ? (ante ? 'Mỗi ghế góp ' + money(n) + ' ' + state.currency + ' khi chia bài.' : 'Sau khi tố còn ' + money(balance-n) + ' ' + state.currency) :
      'Nhập số nguyên từ ' + money(low) + ' đến ' + money(high) + '.';
  }
  for (const button of document.querySelectorAll('[data-percent]')) button.onclick = () => {
    input.value = Math.max(low, Number(BigInt(balance) * BigInt(button.dataset.percent) / 100n));
    check();
  };
  input.oninput = check;
  check();
  $('confirm').onclick = () => {
    $('dialog').close();
    send(ante ? 'ante' : 'raise',{amount:input.valueAsNumber});
  };
}
$('setup').onclick = () => {
  const min = Math.max(1,aiCount()), max = 6 - state.seats.length + aiCount();
  let smart = state.smart, count = min;
  modal('Chọn đối thủ', `<div id="modes">
    <button data-mode="ai"><b>AI chiến thuật</b><small>Chia thử 360 lần từ bài của chính mình và số đối thủ còn lại.</small></button>
    <button data-mode="bot"><b>BOT thường</b><small>Chọn theo điểm bài và tính cách riêng của từng BOT.</small></button></div>
    <p>Số ghế BOT</p><div class="splits">${[1,2,3,4,5].map(n=>'<button data-seat="'+n+'" '+(n<min||n>max?'disabled':'')+'>'+n+'</button>').join('')}</div>
    <p>BOT giữ ghế đến khi người cuối cùng rời bàn. Bàn tự chia ván tiếp theo sau 6 giây xem kết quả.</p>
    <button class="primary" id="apply">Áp dụng</button>`);
  const update = () => {
    for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed',smart === (b.dataset.mode === 'ai'));
    for (const b of document.querySelectorAll('[data-seat]')) b.setAttribute('aria-pressed',+b.dataset.seat === count);
    $('apply').disabled = count === aiCount() && smart === state.smart;
  };
  for (const b of document.querySelectorAll('[data-mode]')) b.onclick = () => { smart = b.dataset.mode === 'ai'; update(); };
  for (const b of document.querySelectorAll('[data-seat]')) b.onclick = () => { count = +b.dataset.seat; update(); };
  update();
  $('apply').onclick = () => { $('dialog').close(); send('setup',{smart,count}); };
};
function historyView(latest = false) {
  const rows = latest ? state.history.slice(0,1) : state.history;
  modal(latest ? 'Kết quả ván gần nhất' : 'Lịch sử ván chơi', rows.length ? rows.map(r => `
    <section class="record"><b>Ván #${r.number} · ${r.cancel?'Hủy và hoàn cược':money(r.total)+' '+escape(r.label)}</b>
    ${r.rows.map(p=>`<div><strong>${escape(p.name)}</strong><span>${p.fold?'Bỏ bài':p.cards.length?escape(p.cards.join(' '))+'<br>'+escape(p.hand):'Không lật bài'}</span>
    <strong class="${p.net>0?'profit':''}">${signed(p.net)}</strong></div>`).join('')}
    ${r.pots.map((p,i)=>`<small>${p.refund?'Hoàn dư':i?'Quỹ phụ '+i:'Quỹ chính'} · ${money(p.amount)} → ${p.winners.map(j=>escape(r.rows[j].name)).join(', ')}</small>`).join('')}</section>`).join('') :
    '<p>Kết quả sẽ hiện ở đây khi ván đầu tiên kết thúc.</p>');
}
$('history').onclick = () => historyView();
$('rules').onclick = () => modal('Luật chơi', `<p>Bàn này đồng bộ với kênh Discord. ${state.practice?'Đấu tập không trừ ví.':'Mỗi ghế góp '+fmt(state.ante)+' từ ví server khi chia bài. Tiền ảo không quy đổi.'}</p>
  <h3>Chơi một mình hoặc cùng bạn bè</h3><p>Chọn Tham gia, thêm BOT hoặc chờ bạn bè. Chủ bàn chọn kiểu đối thủ trước khi bắt đầu. AI chỉ biết bài của mình và thông tin công khai.</p>
  <p>Chủ bàn chọn Mức cược trước khi chia bài. Nếu đổi cược khi đã có bạn bè ngồi cùng, mỗi người đồng ý một lần ở mức mới. Bàn tự chia và thu cược sau 6 giây xem kết quả. Nếu chỉ còn một người, bàn tự thêm BOT khi cần. Khi chơi một mình với BOT, bấm Chơi tiếp để chia ngay.</p>
  <p>Mỗi người nhận ba lá và có 30 giây mỗi lượt. Theo để bằng mức cược cao nhất, tố để nâng mức cược hoặc tất tay để dùng hết số dư. Hết giờ sẽ tự nhường nếu được, hoặc bỏ bài nếu cần theo.</p>
  <h3>So bài từ mạnh đến yếu</h3><p>Sáp gồm 3 lá cùng số. Liêng gồm 3 lá liên tiếp, cao nhất là Q K A. Ảnh gồm 3 lá J, Q hoặc K còn lại. Cuối cùng so hàng đơn vị của tổng điểm, A tính 1, J Q K tính 0.</p>
  <p>Bài bằng nhau chia quỹ. Tất tay ít hơn chỉ tranh phần đã góp. Bỏ bài hoặc đóng trang vẫn giữ ghế. Hãy bấm Rời sau ván hoặc Rời bàn để dừng. Nếu không đủ tiền cược, bạn tự rời trước lần chia kế tiếp.</p>`);
$('exit').onclick = () => {
  if (state.playing || state.auto) return send('leave');
  confirmAction('Rời bàn?', 'Các BOT sẽ rời cùng người chơi cuối cùng.',
    'Xác nhận rời', () => send('leave'));
};
$('choices').onclick = e => {
  const b = e.target.closest('button');
  if (!b || b.disabled || busy) return;
  if (b.id === 'show') return historyView(true);
  if (b.id === 'raise' || b.id === 'ante') return wager(b.id === 'ante');
  if (b.id === 'all') return confirmAction('Tất tay?', 'Bạn sẽ đặt toàn bộ ' + fmt(state.balance) + ' còn lại.', 'Xác nhận tất tay', () => send('all'));
  send(b.id);
};

// Một yêu cầu ghi tại một thời điểm. Không thử lại thao tác cược khi mạng gián đoạn.
async function request(body) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(base + (body ? '/action' : '/state'), {
      method: body ? 'POST' : 'GET', cache: 'no-store', signal: controller.signal,
      headers: body ? {'Content-Type':'application/json','X-Raptor-Action':'casino'} : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error), {status:response.status});
    return data;
  } finally { clearTimeout(timeout); }
}
function accept(next) {
  if (state && (state.ref.revision !== next.ref.revision || state.balance !== next.balance ||
      state.ref.messageId !== next.ref.messageId) && $('dialog').open && ($('confirm') || $('apply'))) {
    $('dialog').close();
    notice('Bàn hoặc số dư đã thay đổi. Hãy kiểm tra lại.');
  }
  state = next;
  expires = Date.now() + next.until - next.now;
  render();
}
function unavailable(error) {
  state = null;
  stream?.close();
  stream = null;
  $('dialog').close();
  $('dBody').replaceChildren();
  for (const id of ['players','pot','hand','balance','stakeAmount','round','eye','live']) $(id).replaceChildren();
  $('back').hidden = $('eye').hidden = true;
  for (const id of ['setup','exit','history','rules']) $(id).disabled = true;
  $('status').textContent = error.status ? error.message : 'Mất kết nối với bàn Liêng.';
  $('choices').className = 'choices done';
  $('choices').innerHTML = '<button id="retry">Thử lại</button>';
  $('retry').onclick = () => location.reload();
}
async function refresh() {
  if (document.hidden) return;
  if (busy || reading) { pending = true; return; }
  reading = true;
  pending = false;
  const atStart = writes;
  lastRead = Date.now();
  try {
    const data = await request();
    if (atStart !== writes) return;
    accept(data);
    if (!stream && window.EventSource) {
      stream = new EventSource(base + '/events');
      stream.onmessage = () => refresh();
      stream.onerror = () => { $('live').textContent = 'Đang kết nối lại…'; };
    }
  } catch (error) {
    if (atStart === writes) unavailable(error);
  } finally {
    reading = false;
    if (pending && !busy) refresh();
  }
}
async function send(type, fields = {}) {
  if (!state || busy || type === 'retry') return;
  const before = state;
  writes++;
  busy = true;
  render();
  try {
    const next = await request({ type, ref: before.ref, expected: before.balance, ...fields });
    accept(next);
    if (type === 'leave' && next.leaving) notice('Bạn sẽ rời bàn sau khi kết thúc ván.');
    if ((type === 'join' || type === 'start') && !next.practice) notice('Bàn tự thu cược mỗi ván. Bấm Rời bàn hoặc Rời sau ván để dừng.');
    if (type === 'bot' || type === 'setup') notice('Đã lưu ghế đối thủ.');
    if (type === 'ante') notice('Mức cược đầu ván là ' + money(next.ante) + ' ' + next.currency + ' mỗi ghế.');
  } catch (error) {
    if (error.status === 409) notice(error.message);
    else unavailable(error);
    pending = true;
  } finally {
    busy = false;
    if (state) render();
    if (pending || reading) refresh();
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
window.addEventListener('pageshow', e => { if (e.persisted) refresh(); });
setInterval(() => {
  if (!state || document.hidden) return;
  clock();
  const interval = stream?.readyState === 1 ? 15000 : 2500;
  if (Date.now() - lastRead > interval) refresh();
}, 250);
refresh();
