const html = `<section id="p-lieng" class="card" style="display:none">
<h2>Liêng · RAPTOR VIP</h2>
<p id="lg-status" class="mut" role="status"></p>
<fieldset id="lg-controls" disabled>
<div class="grid">
<div><label for="lg-channelId">Kênh riêng cho Liêng</label><select id="lg-channelId"></select></div>
<div><label for="lg-placement">Vị trí bảng</label><select id="lg-placement">
<option value="sticky">Bám cuối kênh</option><option value="pin">Ghim tin nhắn</option><option value="normal">Giữ nguyên vị trí</option></select></div>
<div><label for="lg-enabled">Trạng thái</label><select id="lg-enabled"><option value="false">Tắt và gỡ bảng</option><option value="true">Bật Liêng</option></select></div>
<div><label for="lg-mode">Chế độ</label><select id="lg-mode"><option value="wallet">Ví chung với Tài Xỉu</option><option value="practice">Đấu tập · không trừ ví</option></select></div>
<div><label for="lg-ante">Cược tối thiểu đầu ván</label><input type="number" step="1" min="1" id="lg-ante" value="100" inputmode="numeric"></div>
<div><label for="lg-difficulty">Độ khó BOT</label><select id="lg-difficulty"><option value="easy">Dễ</option><option value="normal">Thường</option><option value="hard">Khó</option></select></div>
</div>
<p class="mut" id="lg-note"></p>
<p>2–6 ghế · 20 giây mỗi lượt · Không giới hạn cược và tố ngoài số dư · Không thu phí.</p>
<button type="button" id="lg-save">Lưu cài đặt</button> <a id="lg-jump" target="_blank" rel="noopener" hidden>Mở bàn trên Discord ↗</a>
</fieldset>
<h3>Quỹ BOT</h3><p id="lg-bank" class="mut"></p>
<div id="lg-admin" hidden><label for="lg-amount">Chuyển từ ví của bạn vào quỹ BOT</label>
<input id="lg-amount" type="number" inputmode="numeric" min="1" step="1" placeholder="Số tiền">
<button id="lg-fund" type="button">Nạp quỹ BOT</button></div>
<p class="mut">BOT chia đều quỹ để tham gia mỗi ván. Chỉ chủ server và Administrator được nạp. Nếu chưa có quỹ, chọn Đấu tập để chơi với BOT ngay.</p>
</section>`;

function mount() {
  const base = '/dashboard/api/guilds/' + G + '/casino/lieng';
  const el = (k) => document.getElementById('lg-' + k);
  let revision, currency;
  function note() {
    el('note').textContent =
      {
        sticky: 'Có tin nhắn mới, RAPTOR đưa bàn xuống cuối kênh tối đa một lần mỗi 30 giây và dọn bảng cũ.',
        pin: 'Ghim một bảng cố định. Cần quyền Ghim tin nhắn.',
        normal: 'Cập nhật tại chỗ, không ghim hoặc di chuyển bảng.',
      }[el('placement').value] + ' /lieng luôn dẫn về kênh đã chọn.';
  }
  async function load() {
    el('controls').disabled = true;
    el('admin').hidden = true;
    el('status').textContent = 'Đang tải…';
    try {
      const d = await api('GET', base);
      currency = d.currency;
      revision = d.fundingVersion;
      el('channelId').replaceChildren(
        new Option('Chọn kênh', ''),
        ...d.channels.map((c) => new Option('#' + c.name, c.id)),
      );
      for (const k of ['enabled', 'mode', 'placement', 'channelId', 'ante', 'difficulty'])
        el(k).value = String(d.config[k]);
      el('status').textContent =
        (d.config.enabled ? 'Đang bật' : 'Đang tắt') +
        ' · ' +
        currency +
        ' · ' +
        (d.playing ? 'Chờ ván hiện tại kết thúc để thay đổi.' : 'Chọn kênh khác với Tài Xỉu.');
      el('bank').textContent =
        (d.playing ? 'Quỹ chưa vào ván · ' : 'Số dư · ') + d.bank.toLocaleString('vi-VN') + ' ' + currency;
      el('jump').hidden = !d.link;
      if (d.link) el('jump').href = d.link;
      el('admin').hidden = !d.admin || d.playing;
      el('controls').disabled = d.playing;
      note();
    } catch (e) {
      el('status').textContent = e.message;
    }
  }
  el('placement').onchange = note;
  el('save').onclick = async () => {
    const cfg = {
      enabled: el('enabled').value === 'true',
      channelId: el('channelId').value || '',
      placement: el('placement').value,
      mode: el('mode').value,
      ante: Number(el('ante').value),
      difficulty: el('difficulty').value,
    };
    if (cfg.enabled && !cfg.channelId) return toast('Chọn kênh riêng cho Liêng.');
    if (!confirm(cfg.enabled ? 'Đăng bàn Liêng và thay bảng cũ, xóa hàng chờ hiện tại?' : 'Tắt Liêng và gỡ bảng?'))
      return;
    el('controls').disabled = true;
    try {
      await api('POST', base, cfg);
      toast('Đã lưu bàn Liêng.');
      await load();
    } catch (e) {
      toast(e.message);
      el('controls').disabled = false;
    }
  };
  el('fund').onclick = async () => {
    const amount = Number(el('amount').value);
    if (!Number.isSafeInteger(amount) || amount <= 0) return toast('Nhập số nguyên dương.');
    if (!confirm('Chuyển ' + amount.toLocaleString('vi-VN') + ' ' + currency + ' từ ví của bạn vào quỹ BOT?'))
      return;
    el('fund').disabled = true;
    try {
      await api('POST', base + '/fund', { amount, version: revision });
      el('amount').value = '';
      toast('Đã nạp quỹ BOT.');
      await load();
    } catch (e) {
      toast(e.message);
    } finally {
      el('fund').disabled = false;
    }
  };
  return { load };
}
module.exports = { html, script: 'const liengUI=(' + mount.toString() + ')();' };
