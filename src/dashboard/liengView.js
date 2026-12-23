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
<div><label for="lg-ante">Cược gợi ý khi mở bàn</label><input type="number" step="1" min="1" id="lg-ante" value="100" inputmode="numeric"></div>
<div><label for="lg-difficulty">Độ khó BOT</label><select id="lg-difficulty"><option value="easy">Dễ</option><option value="normal">Thường</option><option value="hard">Khó</option></select></div>
</div>
<p class="mut" id="lg-note"></p>
<p>Chủ bàn có thể chọn <strong>Mức cược</strong> từ 1 đến số dư của mình trước mỗi ván, kể cả thấp hơn mức gợi ý của server.</p>
<p>2–6 ghế · 30 giây mỗi lượt · Không giới hạn cược và tố ngoài số dư · Không thu phí.</p>
<button type="button" id="lg-save">Lưu cài đặt</button> <a id="lg-jump" target="_blank" rel="noopener" hidden>Mở bàn trên Discord ↗</a>
<a id="lg-large" target="_blank" rel="noopener" hidden>Mở bàn lớn ↗</a>
</fieldset>
<h3>Chơi cùng AI chiến thuật</h3>
<p class="mut">Mở bàn lớn từ /lieng để chơi trên điện thoại hoặc máy tính. AI mặc định chia thử 360 lần mỗi lượt và chỉ biết bài của chính mình. Chủ bàn có thể chọn BOT thường trước khi chia bài.</p>
<p class="mut">BOT có tiền cược ảo không giới hạn và không dùng ví quản trị viên. Bấm <strong>Bắt đầu</strong> một lần, bàn tự chia lại sau 6 giây xem kết quả. Khi chơi một mình với BOT, bấm <strong>Chơi tiếp</strong> để chia ngay. BOT giữ ghế đến khi người cuối cùng rời bàn.</p>
</section>`;

function mount() {
  const base = '/dashboard/api/guilds/' + G + '/casino/lieng';
  const el = (k) => document.getElementById('lg-' + k);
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
    el('status').textContent = 'Đang tải…';
    try {
      const d = await api('GET', base);
      el('channelId').replaceChildren(
        new Option('Chọn kênh', ''),
        ...d.channels.map((c) => new Option('#' + c.name, c.id)),
      );
      for (const k of ['enabled', 'mode', 'placement', 'channelId', 'ante', 'difficulty'])
        el(k).value = String(d.config[k]);
      el('status').textContent =
        (d.config.enabled ? 'Đang bật' : 'Đang tắt') +
        ' · ' +
        (d.config.mode === 'practice' ? 'Điểm tập' : d.currency) +
        ' · ' +
        (d.playing ? 'Chờ ván hiện tại kết thúc để thay đổi.' : 'Chọn kênh khác với Tài Xỉu.');
      el('jump').hidden = !d.link;
      if (d.link) el('jump').href = d.link;
      el('large').hidden = !d.link;
      if (d.link) el('large').href = '/lieng/' + G;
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
    if (!confirm(cfg.enabled ? 'Tạo lại bàn Liêng và xóa các ghế cùng hàng chờ hiện tại?' : 'Tắt Liêng và gỡ bảng?'))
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
  return { load };
}
module.exports = { html, script: 'const liengUI=(' + mount.toString() + ')();' };
