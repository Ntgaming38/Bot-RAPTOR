// Chạy trong trang quản trị. Không ghép dữ liệu Discord hoặc lời nhạc vào HTML.
module.exports = function connectMusic($, api, root, refresh, current, checkBoard) {
  const el = id => $('mx-' + id);
  const text = (id, s) => { el(id).textContent = s; };
  let previous = {}, lyrics, received = 0, pane = 'play', busy = false, shelfRequest = 0;
  const choices = ['loop-mode','preset','genre','channel'];
  const dirty = new Set();
  for (const name of choices) el(name).onchange = () => dirty.add(name);
  const note = (message, bad = false) => {
    el('note').classList.toggle('bad', bad);
    text('note', message);
  };
  function button(title, action, danger) {
    const b = document.createElement('button');
    b.textContent = title;
    if (danger) b.className = 'del';
    b.onclick = action;
    return b;
  }
  function row(name, hint, ...actions) {
    const item = document.createElement('div'), info = document.createElement('span');
    info.textContent = name;
    if (hint) {
      const label = document.createElement('small');
      label.textContent = hint;
      info.append(label);
    }
    item.append(info,...actions);
    return item;
  }
  async function call(action, data = {}, read = false) {
    if (!read && busy) { note('Đang hoàn tất thao tác trước.'); return; }
    if (!read) busy = true;
    note('Đang xử lý…');
    try {
      const result = await api('POST',root+'/tools/'+action, { ...data, version:current()?.version ?? '' });
      note(result.message || '');
      if (!read) await refresh();
      return result;
    } catch (err) {
      note(err.message, true);
      if (!read) await refresh();
    } finally { if (!read) busy = false; }
  }
  function init(channels, st) {
    const input = el('channel');
    input.replaceChildren(new Option('Chọn kênh văn bản',''));
    for (const c of channels.filter(ch => ch.type === 0)) {
      const option = new Option('#' + c.name + (c.lock ? ' · thiếu quyền' : ''), c.id);
      option.disabled = !!c.lock;
      input.add(option);
    }
    input.value = st.musicBoardChannelId || '';
  }
  function displayLyrics() {
    if (!lyrics || pane !== 'play' || $('p-u').style.display === 'none' || document.hidden) return;
    if (lyrics.plain) {
      if (el('lines').textContent !== lyrics.plain) text('lines',lyrics.plain);
      return;
    }
    const m = current();
    const pos = (m.positionMs || 0) + (m.paused ? 0 : Math.min(Date.now() - received,5000));
    const i = lyrics.lines.findLastIndex(l => l.at <= pos);
    const lo = Math.max(0,i-1);
    el('lines').replaceChildren(...lyrics.lines.slice(lo,i+3).map((line,index) => {
      const p = document.createElement(index + lo === i ? 'strong' : 'div');
      p.textContent = line.text;
      return p;
    }));
  }
  function resetLyrics() {
    lyrics = null;
    text('lines','');
    text('lyrics','Hiện lời');
    text('lyric-source','Đánh dấu dòng đang hát nếu có lời đồng bộ.');
  }
  setInterval(displayLyrics,1000);
  el('lyrics').onclick = async () => {
    if (lyrics) return resetLyrics();
    const result = await call('lyrics',{},true);
    if (!result || result.trackId !== current()?.trackId) return;
    lyrics = result;
    text('lyrics','Ẩn lời');
    text('lyric-source',result.source + (result.plain ? ' · lời tĩnh' : ' · lời đồng bộ'));
    displayLyrics();
  };
  function update(m) {
    received = Date.now();
    const b = m.ballot || {};
    if (previous.trackId !== m.trackId) resetLyrics();
    text('meta', (b.listeners || 0) + ' người trong phòng' + (m.requester ? '   ·   Yêu cầu bởi ' + m.requester : '') +
      (m.station && m.station !== 'off' ? '   ·   Radio ' + m.station : '') +
      (m.deadline ? '   ·   Hẹn tắt ' + new Date(m.deadline).toLocaleTimeString('vi-VN') : ''));
    text('votes', (b.votes || 0) + '/' + (b.needed || 1) + ' phiếu' + (b.joined ? '' : ' · Cần vào voice'));
    text('vote',b.voted ? 'Đã bỏ phiếu' : 'Bỏ phiếu');
    el('vote').disabled = !b.joined || b.voted || !m.playing;
    text('until', m.deadline ? 'Rời voice lúc ' + new Date(m.deadline).toLocaleString('vi-VN') : 'Chưa có hẹn giờ.');
    el('cancel').disabled = !m.deadline;
    el('sleep').disabled = !m.version;
    for (const key of ['eq','seek']) el(key).disabled = !m.playing || m.paused;
    el('loop').disabled = el('lyrics').disabled = el('add').disabled = !m.playing;
    el('shuffle').disabled = m.queueCount < 2;
    el('clear').disabled = !m.queueCount;
    text('auto',m.autoplay ? 'Tắt tự phát' : 'Bật tự phát');
    for (const [key,value] of [['loop-mode',m.loop || 'off'],['preset',m.preset || 'off'],['genre',m.station || 'off'],['channel',m.boardChannel || '']]) {
      if (!dirty.has(key) && document.activeElement !== el(key)) el(key).value = value;
    }
    const channel = [...el('channel').options].find(o => o.value === m.boardChannel);
    text('board-status',m.boardChannel ? (m.boardActive ? 'Đang bật · ' : 'Đang chờ khôi phục · ') + (channel?.text || m.boardChannel) : 'Chưa đặt bảng.');
    el('link').hidden = !m.boardLink;
    if (m.boardLink) el('link').href = m.boardLink;
    text('setup', m.boardChannel ? 'Đặt lại bảng' : 'Tạo bảng');
    el('unset').disabled = !m.boardChannel;
    previous = m;
    displayLyrics();
  }

  const set = async (key,action,body) => {
    dirty.delete(key);
    await call(action,body);
  };
  el('seek').onclick = () => call('seek',{ time:el('time').value });
  el('eq').onclick = () => set('preset','equalizer',{ preset:el('preset').value });
  el('loop').onclick = () => set('loop-mode','loop',{ mode:el('loop-mode').value });
  el('auto').onclick = () => call('autoplay',{ enabled:!current()?.autoplay });
  el('radio').onclick = () => set('genre','radio',{ genre:el('genre').value });
  el('sleep').onclick = () => { if (el('minutes').reportValidity()) call('sleep',{ minutes:el('minutes').valueAsNumber }); };
  el('cancel').onclick = () => call('sleep',{minutes:0});
  el('vote').onclick = () => call('voteskip');
  el('shuffle').onclick = () => call('shuffle');
  el('clear').onclick = () => { if (confirm('Xóa tất cả bài chờ và giữ bài đang phát?')) call('clearqueue'); };
  el('setup').onclick = () => {
    const channelId = el('channel').value;
    if (!channelId) return note('Hãy chọn một kênh văn bản.',true);
    try { checkBoard(); }
    catch (err) { return note(err.message,true); }
    if (confirm('Dùng ' + el('channel').selectedOptions[0].text + ' làm kênh nhận yêu cầu nhạc? Bảng cũ sẽ được thay thế nếu khác kênh.')) {
      set('channel','board',{mode:'setup',channelId,previous:current()?.boardMessage || null});
    }
  };
  el('unset').onclick = () => {
    if (confirm('Gỡ bảng và dừng nhận bài qua tin nhắn?')) set('channel','board',{mode:'remove',previous:current()?.boardMessage || null});
  };
  el('check').onclick = async () => {
    text('report','Đang thử các nguồn…');
    const result = await call('musiccheck',{},true);
    text('report',result?.report || 'Chưa kiểm tra được.');
  };

  function songRow(song,kind) {
    const hint = kind === 'playlist' ? song.count + ' bài' : [song.author,song.duration].filter(Boolean).join(' · ');
    const actions = [];
    if (song.id) {
      actions.push(button(kind === 'playlist' ? 'Phát playlist' : 'Thêm bài',() => call('play',{kind,id:song.id})));
      if (!['history','search'].includes(kind)) actions.push(button('Gỡ',async () => {
        if (confirm('Gỡ “' + song.title + '” khỏi danh sách này?') && await call('drop',{kind,id:song.id})) browse();
      },true));
    }
    return row(song.title,hint,...actions);
  }
  async function search(query) {
    text('results','Đang tìm…');
    const result = await call('search',{query},true);
    if (el('query').value.trim() !== query) { text('results',''); return; }
    el('results').replaceChildren(...(result?.items || []).map(s => songRow(s,'search')));
  }
  el('search').onsubmit = e => { e.preventDefault(); search(el('query').value.trim()); };
  el('suggest').onclick = async () => {
    const mood = el('mood').value;
    const result = await call('aidj',{mood},true);
    if (!result || el('mood').value !== mood) return;
    text('source',result.source);
    el('picks').replaceChildren(...result.list.map(name => row(name,'', button('Tìm',() => {
      el('query').value = name;
      search(name);
      el('query').focus();
    }))));
  };
  const explanations = {
    shared:'Mọi người có thể góp bài hiện tại. Phát cả danh sách sẽ thêm các bài theo thứ tự vào phòng của bạn.',
    pin:'Ghim bài đang nghe để server tìm lại nhanh. Quản trị viên và DJ có thể gỡ bài của người khác.',
    history:'25 lượt phát gần đây của server. Mục cũ thiếu mã bài chỉ xem được.',
    favorite:'Chỉ tài khoản Discord của bạn thấy danh sách này. Lưu tối đa 25 bài trên mỗi server.',
    playlist:'Lưu bài đang phát và hàng chờ, tối đa 50 bài. Trùng tên sẽ thay thế playlist cá nhân cũ.',
  };
  async function browse() {
    const ticket = ++shelfRequest, kind = el('kind').value;
    text('shelf-help',explanations[kind] + ' Vào voice để lưu hoặc phát.');
    text('add',kind === 'playlist' ? 'Lưu playlist' : kind === 'pin' ? 'Ghim bài hiện tại' : 'Lưu bài đang phát');
    el('add').hidden = kind === 'history';
    el('list-name').hidden = kind !== 'playlist';
    el('all').hidden = kind !== 'shared';
    text('shelf','Đang tải…');
    const result = await call('browse',{kind},true);
    if (ticket !== shelfRequest) return;
    if (!result?.items?.length) return text('shelf',result ? 'Danh sách trống.' : 'Không tải được danh sách.');
    el('shelf').replaceChildren(...result.items.map(s => songRow(s,kind)));
  }
  el('kind').onchange = el('reload').onclick = browse;
  el('add').onclick = async () => {
    const kind = el('kind').value, name = el('list-name').value.trim();
    if (kind === 'playlist' && !name) return note('Hãy nhập tên playlist trước khi lưu.',true);
    if (kind === 'playlist' && !confirm('Lưu vào “'+name+'” và ghi đè nếu tên đã tồn tại?')) return;
    const result = await call('save',{kind,name});
    if (result) { await browse(); note(result.message); }
  };
  el('all').onclick = () => call('play',{kind:'shared',id:null});
  async function stats() {
    const month = el('month').value;
    const data = await call('stats',{month},true);
    if (el('month').value !== month) return;
    if (!data) {
      text('self','Chưa tải được thống kê.');
      for (const key of ['top','songs','total']) text(key,'');
      return;
    }
    el('month').replaceChildren(new Option('Toàn thời gian',''), ...data.months.map(m => new Option('Wrapped · ' + m,m)));
    el('month').value = month;
    text('self',data.self);
    text('total',data.plays + ' lượt phát · ' + data.time + ' · Ước tính theo mẫu 10 giây');
    el('top').replaceChildren(...data.leaders.map((u,n) => row((n+1)+'. '+u.name,u.badge + ' · ' + u.time)));
    el('songs').replaceChildren(...data.songs.map((s,n) => row((n+1)+'. '+s.title,s.plays + ' lượt')));
    if (!data.leaders.length) text('top','Chưa có người nghe.');
    if (!data.songs.length) text('songs','Chưa ghi nhận bài hát.');
  }
  el('month').onchange = el('recount').onclick = stats;
  const tabs = [...$('p-u').querySelectorAll('[data-pane]')];
  for (const tab of tabs) tab.onclick = () => {
    pane = tab.dataset.pane;
    for (const t of tabs) {
      const active = t === tab;
      t.setAttribute('aria-pressed',String(active));
      el(t.dataset.pane).hidden = !active;
    }
    note('');
    if (pane === 'library') browse();
    if (pane === 'rank') stats();
  };
  return { init, update, remove:index => call('remove',{index}) };
};
