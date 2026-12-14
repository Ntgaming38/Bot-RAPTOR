const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const ai = require('../../utils/aiChat');
const moods = {
  chill: ['Thư giãn','Lạ Lùng - Vũ.','Bước Qua Mùa Cô Đơn - Vũ.','Bài Này Chill Phết - Đen'],
  happy: ['Vui vẻ','Có Hẹn Với Thanh Xuân - MONSTAR','Đi Đu Đưa Đi - Bích Phương','Một Nhà - Da LAB'],
  study: ['Tập trung','River Flows in You - Yiruma','Lofi piano study beats','A Town With An Ocean View - Joe Hisaishi'],
  night: ['Đêm muộn','Đường Tôi Chở Em Về - Bùi Trường Linh','Tháng Tư Là Lời Nói Dối Của Em - Hà Anh Tuấn','Phố Đã Lên Đèn - Huyền Tâm Môn'],
  party: ['Sôi động','Lo Người Ướt Áo Việt Mino Remix','Vở Kịch Của Em Remix','Nhìn Em Lần Cuối Remix'],
};
const cache = new Map();
async function suggestions(st, mood, gid) {
  const [label, ...local] = moods[mood];
  const cfg = ai.cfgOf(st);
  const fallback = { list: local, source: 'Gợi ý có sẵn' };
  if (!cfg.enabled || cfg.provider !== 'gemini' || !ai.keyConfigured() || st.maintenanceGroups?.includes('ai') ||
      st.disabledCommands?.includes('ai')) return fallback;
  const key = gid + ':' + mood;
  const hit = cache.get(key);
  if (hit?.until > Date.now()) return hit.job;
  const job = (async () => {
    try {
      const raw = await ai.callModel({ ...cfg, persona: 'Gợi ý đúng 5 bài hát Việt có thật. Mỗi dòng chỉ ghi tên bài - nghệ sĩ. Không gửi liên kết.' },
        [{ role: 'user', content: label }]);
      const list = [...new Set(raw.split('\n').map(x => x.replace(/^[-*\d.)\s]+/, '').trim())
        .filter(x => x.length >= 4 && x.length <= 95 && !/[:<>@/\\]|www\.|\.(com|be|vn)\b/i.test(x) && x.includes(' - ')))].slice(0, 5);
      return list.length ? { list, source: 'AI DJ' } : fallback;
    } catch { return fallback; }
  })();
  if (cache.size >= 200) cache.delete(cache.keys().next().value);
  cache.set(key, { job, until: Date.now() + 180000 });
  return job;
}
module.exports = {
  group: 'music', menuGroup: 'library', suggestions, moods,
  data: new SlashCommandBuilder().setName('aidj').setDescription('Gợi ý bài hát theo tâm trạng')
    .addStringOption(o => o.setName('mood').setDescription('Tâm trạng').setRequired(true)
      .addChoices(...Object.entries(moods).map(([value,[name]]) => ({ value, name })))),
  async execute(i) {
    const mood = i.options.getString('mood');
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const st = await require('../../utils/commandPolicy').readPolicy(i.guildId);
    const { list, source } = await suggestions(st || {}, mood, i.guildId);
    const menu = require('../../utils/helpMenu').menu(i.user.id, 'mood:aidj', 'Chọn bài để tìm bằng /play',
      list.map(label => ({ label, value: label })));
    return i.editReply({ content: '🎧 ' + source + ' · ' + moods[mood][0], components: [menu] });
  },
};
