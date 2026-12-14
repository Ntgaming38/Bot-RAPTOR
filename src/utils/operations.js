// Chỉ lưu mã lỗi đã biết, không lưu nội dung tin nhắn, URL hay đối tượng lỗi.
const labels = {
  command: 'Lệnh thất bại', component: 'Lỗi thao tác trên bảng', db: 'Mất kết nối MongoDB',
  gateway: 'Discord mất kết nối', process: 'Lỗi tiến trình', player: 'Lỗi phát nhạc',
  stalled: 'Luồng nhạc bị treo', recovery: 'Không khôi phục được âm thanh',
  service: 'Dịch vụ nền gặp lỗi', ai: 'AI không trả lời được', storage: 'Lỗi lưu dữ liệu',
};
const events = [];
const lastAlert = new Map();
const jobs = new Map();

function report(client, code, guildId, area = '', critical = false) {
  if (!Object.hasOwn(labels, code)) return;
  const name = /^[a-z0-9_-]{1,32}$/i.test(area) ? area : '';
  const at = Date.now();
  const text = labels[code] + (name ? ' · ' + name : '');
  events.push({ at, code, guildId: guildId || null, text });
  if (events.length > 300) events.shift();
  if (!critical || (!client?.user && !client?.isReady?.())) return;
  const key = code + ':' + name;
  if (at - (lastAlert.get(key) ?? -Infinity) < 15 * 60_000) return;
  lastAlert.set(key, at);
  require('./healthWatch').dmOwner(client,
    '🚨 **RAPTOR** · ' + text + (guildId ? ' · Server ' + guildId : '') +
    '\nKiểm tra /diagnose và /errorlog.').catch(() => {});
}

function recent(guildId) {
  return events.filter(e => !e.guildId || e.guildId === guildId).slice(-12).reverse();
}

// Mỗi dịch vụ chỉ có một bộ hẹn giờ và một lượt chạy. Khởi động lại riêng
// lượt quét bị lỗi, lùi dần thời gian chờ, không chạy song song tác vụ cũ.
function supervise(client, name, task, period, first = period) {
  if (jobs.has(name)) return jobs.get(name);
  const job = { name, failures: 0, running: false, lastOk: 0, period };
  jobs.set(name, job);
  function schedule(ms) {
    clearTimeout(job.timer);
    job.timer = setTimeout(run, ms);
    job.timer.unref?.();
  }
  async function run() {
    if (job.running || jobs.get(name) !== job) return;
    job.running = true;
    job.started = Date.now();
    try {
      await task();
      job.failures = 0;
      job.lastOk = Date.now();
    } catch {
      job.failures++;
      report(client, 'service', null, name, job.failures >= 3);
    } finally {
      job.running = false;
      if (jobs.get(name) === job) {
        const delay = job.failures ? Math.min(period, 2000 * 2 ** Math.min(job.failures - 1, 8)) : period;
        schedule(delay);
      }
    }
  }
  job.run = run;
  job.stop = () => { clearTimeout(job.timer); if (jobs.get(name) === job) jobs.delete(name); };
  schedule(first);
  return job;
}

function serviceStatus() {
  return [...jobs.values()].map(j => {
    const hung = j.running && Date.now() - j.started > Math.max(60_000, j.period * 2);
    const state = hung ? '⚠️ chạy lâu' : j.failures ? '🟠 thử lại (' + j.failures + ')' :
      j.running ? '🔵 đang chạy' : j.lastOk ? '🟢 ổn' : '⚪ chờ lượt đầu';
    return j.name + ' · ' + state;
  });
}

module.exports = { report, recent, supervise, serviceStatus };
