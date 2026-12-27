const { Events } = require('discord.js');

module.exports = {
  name: Events.ClientReady,
  once: true,
  async execute(client) {
    console.log(`✅ Bot online: ${client.user.tag}`);
    console.log(`📊 Phục vụ ${client.guilds.cache.size} server`);
    // Chỉ xác nhận đúng phiên systemd vừa đăng nhập. /health có thể trả 200 từ trước khi Discord sẵn sàng.
    if (/^[0-9a-f]{32}$/i.test(process.env.INVOCATION_ID || '')) {
      try {
        const file = require('node:path').join(__dirname, '../../data/raptor-ready.json');
        require('node:fs').writeFileSync(file, JSON.stringify({
          invocation: process.env.INVOCATION_ID, version: require('../../package.json').version,
        }), { mode: 0o600 });
      } catch (err) { console.warn('[update] Không ghi được trạng thái Discord:', err.code); }
    }
    // Khôi phục đồng hồ ngay khi Discord sẵn sàng, không chờ nạp nhạc và nối lại voice.
    console.log('[casino-clock] RAPTOR '+require('../../package.json').version+' · Bật đếm giây Discord');
    require('../casino/service').service.start(client).catch(e => console.warn('[casino]', e.message));
    require('../lieng/service').service.start(client).catch(e => console.warn('[lieng]',e.message));
    require('../migrations/retireAiCache').retire().catch(e => console.warn('[ai-cache]', e.code || e.name));
    void require('../migrations/retireIntegration').retire(client);
    // Chụp link mời (role theo link mời) + bật quét nhắc việc / bình chọn
    try { await require('../utils/inviteRoles').primeAll(client); } catch (e) { console.warn('[invite-prime]', e?.message); }
    try { require('../utils/reminders').startScanner(client); } catch {}
  },
};
