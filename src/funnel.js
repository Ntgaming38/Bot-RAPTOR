// Tailscale Funnel: địa chỉ HTTPS miễn phí cho Dashboard
// (https://raptor.<tailnet>.ts.net) để nút "Mở bàn lớn" trong Discord hiện ra
// — nút này bắt buộc địa chỉ https: (xem src/casino/board.js tableLink).
// Chạy trong tiến trình bot, KHÔNG chặn khởi động: thiếu TS_AUTHKEY thì bỏ qua,
// tải/chạy Tailscale lỗi thì chỉ ghi log, bot vẫn chạy bằng IP:port như cũ.
// Khóa auth truyền bằng cờ --authkey= (như wrapper TCG đã chạy tốt từ
// 2026-12-14). Bản 1.0.32–1.0.39 chỉ truyền khóa qua biến môi trường
// TS_AUTHKEY, nhưng tailscale up không nhận khóa theo đường đó — node không
// đăng ký vào tailnet, daemon chờ xác thực tương tác (xác nhận 2026-12-16).
// Cờ --authkey hiện trong danh sách tiến trình của máy chủ lúc chạy lệnh,
// nhưng module không bao giờ ghi argv ra log (chỉ ghi nhãn và mã thoát).
// Địa chỉ IP:port cũ vẫn hoạt động song song — Funnel chỉ mở thêm một cửa,
// không đóng cửa cũ.
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const HOSTNAME = 'raptor';
const CLI_TIMEOUT_MS = 90000;
const UP_DELAY_MS = 3000;

function readEnvValue(key, env, fsMod) {
  const fromEnv = (env[key] || '').trim();
  if (fromEnv) return fromEnv;
  try {
    const line = fsMod.readFileSync('.env', 'utf8').split(/\r?\n/)
      .find((l) => l.startsWith(key + '='));
    return line ? line.slice(key.length + 1).trim().replace(/^"|"$/g, '') : '';
  } catch { return ''; }
}

function resolvePort(env) {
  const n = parseInt(env.PORT || '3000', 10);
  return Number.isFinite(n) && n > 0 ? n : 3000;
}

function startFunnel(opts = {}) {
  const {
    port = resolvePort(process.env),
    hostname = HOSTNAME,
    env = process.env,
    fsMod = fs,
    spawnFn = spawn,
    spawnSyncFn = spawnSync,
    setTimeoutFn = setTimeout,
    log = (...a) => console.log(...a),
    cwd = process.cwd(),
  } = opts;

  const authkey = readEnvValue('TS_AUTHKEY', env, fsMod);
  if (!authkey) {
    log('[funnel] chưa có TS_AUTHKEY trong .env — bỏ qua, bot vẫn chạy bằng IP:port');
    return false;
  }

  const binDir = path.join(cwd, 'tailscale-bin');
  const ts = path.join(binDir, 'tailscale');
  const tsd = path.join(binDir, 'tailscaled');
  const sock = path.join(cwd, 'tailscale.sock');
  const stateDir = path.join(cwd, 'tailscale-state');

  if (!fsMod.existsSync(tsd)) {
    log('[funnel] đang tải Tailscale...');
    const dl = spawnSyncFn('sh', ['-c',
      'mkdir -p ' + binDir + ' && curl -fsSL https://pkgs.tailscale.com/stable/tailscale_latest_amd64.tgz -o /tmp/ts.tgz' +
      ' && tar -xzf /tmp/ts.tgz -C ' + binDir + ' --strip-components=1' +
      ' && chmod +x ' + ts + ' ' + tsd,
    ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    log('[funnel] tải về exit=' + dl.status);
    if (dl.status !== 0) return false;
  }

  try { fsMod.mkdirSync(stateDir, { recursive: true }); } catch { /* đã có */ }
  const daemon = spawnFn(tsd, ['--tun=userspace-networking', '--statedir=' + stateDir, '--socket=' + sock], { stdio: ['ignore', 'pipe', 'pipe'] });
  daemon.stdout.on('data', (d) => log('[tailscaled] ' + String(d).trim()));
  daemon.stderr.on('data', (d) => log('[tailscaled] ' + String(d).trim()));
  daemon.on('exit', (c, sig) => log('[funnel] tailscaled exit=' + c + ' signal=' + sig));

  const childEnv = { ...env, TS_AUTHKEY: authkey };
  const runCli = (args, label, done) => {
    const child = spawnFn(ts, args, { stdio: ['ignore', 'pipe', 'pipe'], env: childEnv });
    const timer = setTimeoutFn(() => { log('[funnel] ' + label + ' timeout, killing'); child.kill('SIGKILL'); }, CLI_TIMEOUT_MS);
    child.stdout.on('data', (d) => log('[funnel] ' + String(d).trim()));
    child.stderr.on('data', (d) => log('[funnel] ' + String(d).trim()));
    child.on('error', (e) => { clearTimeout(timer); log('[funnel] ' + label + ' error: ' + e.message); done(1); });
    child.on('exit', (c, sig) => { clearTimeout(timer); log('[funnel] ' + label + ' exit=' + c + ' signal=' + sig); done(c === 0 ? 0 : 1); });
  };

  setTimeoutFn(() => {
    runCli(['--socket=' + sock, 'up', '--authkey=' + authkey, '--hostname=' + hostname, '--accept-dns=false'], 'tailscale up', (upStatus) => {
      if (upStatus !== 0) return;
      runCli(['--socket=' + sock, 'funnel', '--bg', '--yes', '--https=443', 'http://127.0.0.1:' + port], 'funnel', () => {});
    });
  }, UP_DELAY_MS);
  return true;
}

module.exports = { startFunnel, resolvePort, readEnvValue, HOSTNAME };
