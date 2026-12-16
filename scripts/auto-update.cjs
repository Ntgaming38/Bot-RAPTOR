'use strict';

// Cài một lần từ bản đã chọn trong Git. Tiến trình cập nhật độc lập với mã bot đang thay đổi.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { isDeepStrictEqual } = require('node:util');
const { setTimeout: sleep } = require('node:timers/promises');

const BOT = 'bot-raptor.service';
const UNIT = 'bot-raptor-update';
const originPattern = /^(?:https:\/\/github\.com\/|git@github\.com:)Ntgaming38\/Bot-RAPTOR(?:\.git)?$/i;
const short = id => id.slice(0, 8);
const text = file => fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '';
const remove = dir => fs.rmSync(dir, { recursive: true, force: true });
function write(file, value) {
  fs.writeFileSync(file + '.tmp', value, { mode: 0o600 });
  fs.renameSync(file + '.tmp', file);
}

// Không in tham số, URL có thông tin đăng nhập hoặc môi trường của tiến trình vào nhật ký.
function command(cwd, bin, args, options = {}) {
  try {
    return (execFileSync(bin, args, {
      cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, ...options,
    }) || '').trim();
  } catch (error) {
    throw new Error(bin + ' ' + args[0] + ' thất bại (' + (error.code || error.signal || error.status) + ')');
  }
}
function systemctl(...args) {
  return command('/', 'systemctl', args, { timeout: 150_000 });
}
function invocation(ctl) {
  const id = ctl('show', BOT, '--property=InvocationID', '--value');
  if (!/^[a-f0-9]{32}$/i.test(id)) throw new Error('Không đọc được mã phiên systemd của RAPTOR.');
  return id;
}
async function waitForDiscord(root, ctl, previous, version, wait = sleep) {
  const id = invocation(ctl);
  if (id === previous) throw new Error('Dịch vụ vẫn đang chạy phiên cũ.');
  const file = path.join(root, 'data', 'raptor-ready.json');
  for (let attempt = 0; attempt < 60; attempt++) {
    ctl('is-active', '--quiet', BOT);
    if (invocation(ctl) !== id) throw new Error('RAPTOR tự khởi động lại khi đang kiểm tra.');
    let info;
    try { info = JSON.parse(text(file)); } catch { /* Chưa đăng nhập xong. */ }
    if (info?.invocation === id && info.version === version) {
      await wait(5000);
      ctl('is-active', '--quiet', BOT);
      if (invocation(ctl) === id) return;
      throw new Error('Dịch vụ vừa mất kết nối.');
    }
    await wait(2000);
  }
  throw new Error('Discord chưa sẵn sàng sau 120 giây.');
}

// Đổi số phiên bản hoặc lệnh test không yêu cầu tải lại ffmpeg và yt-dlp.
function installInputs(dir) {
  const pkg = JSON.parse(text(path.join(dir, 'package.json')));
  const lock = JSON.parse(text(path.join(dir, 'package-lock.json')));
  delete pkg.version;
  if (pkg.scripts) delete pkg.scripts.test;
  delete lock.version;
  if (lock.packages?.['']) delete lock.packages[''].version;
  return [pkg, lock, text(path.join(dir, '.npmrc'))];
}
function prepare(root, stage, git, next) {
  const archive = path.join(stage, 'candidate.tar');
  git('archive', '--format=tar', '-o', archive, next);
  command(stage, 'tar', ['-xf', archive]);
  fs.unlinkSync(archive);
  const modules = path.join(root, 'node_modules');
  const replace = !fs.existsSync(modules) || !isDeepStrictEqual(installInputs(root), installInputs(stage));
  const options = {
    env: { PATH: process.env.PATH, HOME: process.env.HOME, CI: 'true', LANG: 'C.UTF-8' },
    timeout: 300_000, stdio: ['ignore', 'inherit', 'inherit'],
  };
  if (replace) command(stage, 'npm', ['ci', '--no-audit', '--no-fund'], options);
  else command(stage, 'cp', ['-a', '--reflink=auto', modules, path.join(stage, 'node_modules')]);
  command(stage, process.execPath, ['--check', 'src/index.js'], options);
  command(stage, 'npm', ['test'], options);
  return replace;
}

async function update({ root = process.cwd(), ctl = systemctl, origin = originPattern,
  check = prepare, ready = waitForDiscord, log = console.log } = {}) {
  const git = (...args) => command(root, 'git', args);
  const head = () => git('rev-parse', 'HEAD');
  const state = path.join(root, '.git', 'raptor-auto');
  const stage = path.join(state, 'stage');
  const pending = path.join(state, 'pending.json');
  const blocked = path.join(state, 'failed');
  const backup = path.join(state, 'previous-modules');
  const modules = path.join(root, 'node_modules');
  const clean = () => {
    if (git('branch', '--show-current') !== 'main' || git('status', '--porcelain', '-uno'))
      throw new Error('Cần ở nhánh main và không có thay đổi cục bộ trong tệp Git quản lý.');
  };
  fs.mkdirSync(state, { recursive: true, mode: 0o700 });

  function rollback() {
    const { old, next, replace, hadModules } = JSON.parse(text(pending));
    clean();
    if (![old, next].includes(head())) throw new Error('HEAD đã thay đổi. Cần kiểm tra VPS trước khi khôi phục.');
    log('Khôi phục RAPTOR ' + short(old));
    ctl('stop', BOT);
    if (head() === next) git('reset', '--keep', old);
    if (replace && fs.existsSync(backup)) {
      remove(modules);
      fs.renameSync(backup, modules);
    } else if (replace && !hadModules) remove(modules);
    try { ctl('reset-failed', BOT); } catch { /* Unit chưa bị giới hạn số lần khởi động. */ }
    ctl('start', BOT);
    ctl('is-active', '--quiet', BOT);
    write(blocked, next);
    fs.unlinkSync(pending);
    log('Đã khởi động lại bản trước. Tạm bỏ qua ' + short(next) + '.');
  }

  // Nếu máy mất điện giữa hai lần đổi thư mục, luôn xử lý giao dịch trước khi dọn bản cũ.
  if (fs.existsSync(pending)) {
    rollback();
    return 'recovered';
  }
  remove(backup);
  remove(stage);
  clean();
  if (!origin.test(git('remote', 'get-url', 'origin'))) throw new Error('origin không phải kho Bot-RAPTOR đã chọn.');
  if (ctl('show', BOT, '--property=ActiveState', '--value') !== 'active') return 'stopped';
  const old = head();
  git('fetch', '--quiet', '--no-tags', '--no-write-fetch-head', 'origin', 'refs/heads/main:refs/remotes/origin/main');
  const next = git('rev-parse', 'refs/remotes/origin/main');
  if (old === next) return 'current';
  if (next === text(blocked)) return 'blocked';
  git('merge-base', '--is-ancestor', old, next);
  // Bảo vệ cả tệp bị .gitignore bỏ qua. Không nhận symlink hoặc submodule trong bản phát hành.
  for (const entry of git('ls-tree', '-r', '-z', next).split('\0').filter(Boolean)) {
    const file = entry.slice(entry.indexOf('\t') + 1);
    if (!entry.startsWith('100') || /^(?:data|node_modules|tailscale-bin|tailscale-state|tailscale\.sock)(?:\/|$)/.test(file)
      || (file.startsWith('.env') && file !== '.env.example')) throw new Error('Bản mới chứa đường dẫn bị bảo vệ.');
  }
  log('Kiểm tra ' + short(old) + ' → ' + short(next));
  fs.mkdirSync(stage, { mode: 0o700 });
  try {
    let replace;
    try { replace = check(root, stage, git, next); }
    catch (e) { write(blocked, next); throw e; }
    const version = JSON.parse(text(path.join(stage, 'package.json'))).version;
    clean();
    if (head() !== old) throw new Error('HEAD thay đổi trong lúc kiểm thử.');
    if (ctl('show', BOT, '--property=ActiveState', '--value') !== 'active') return 'stopped';
    const previous = invocation(ctl);
    write(pending, JSON.stringify({ old, next, replace, hadModules: fs.existsSync(modules) }));
    try {
      ctl('stop', BOT);
      git('merge', '--ff-only', '--no-overwrite-ignore', '--quiet', next);
      if (replace) {
        if (fs.existsSync(modules)) fs.renameSync(modules, backup);
        fs.renameSync(path.join(stage, 'node_modules'), modules);
      }
      ctl('start', BOT);
      await ready(root, ctl, previous, version);
      fs.unlinkSync(pending);
    } catch (e) {
      rollback();
      throw e;
    }
    remove(backup);
    fs.rmSync(blocked, { force: true });
    log('RAPTOR ' + version + ' đã kết nối Discord · ' + short(next));
    return 'updated';
  } finally {
    if (!fs.existsSync(pending)) remove(stage);
  }
}

function units(root, node) {
  if (![root, node].every(s => /^\/[a-zA-Z0-9_./-]+$/.test(s))) throw new Error('Đường dẫn cài đặt không hợp lệ.');
  return {
    service: `[Unit]
Description=RAPTOR - check GitHub main and deploy tested changes
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
WorkingDirectory=${root}
Environment=PATH=${path.dirname(node)}:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
ExecStart=/usr/bin/flock -n .git/raptor-update.lock ${node} .git/raptor-update.cjs run
Nice=10
PrivateTmp=true
NoNewPrivileges=true
TimeoutStartSec=20min
`,
    timer: `[Unit]
Description=RAPTOR - check GitHub every two minutes

[Timer]
OnActiveSec=2min
OnUnitInactiveSec=2min
AccuracySec=5s

[Install]
WantedBy=timers.target
`,
  };
}

function install(root = process.cwd()) {
  if (process.getuid?.() !== 0) throw new Error('Cài trên VPS bằng tài khoản root.');
  if (root !== '/root/Bot-RAPTOR' || !originPattern.test(command(root, 'git', ['remote', 'get-url', 'origin'])))
    throw new Error('Cần cài trong /root/Bot-RAPTOR từ GitHub Ntgaming38/Bot-RAPTOR.');
  systemctl('is-active', '--quiet', BOT);
  invocation(systemctl);
  fs.accessSync('/usr/bin/flock', fs.constants.X_OK);
  const files = units(root, process.execPath);
  write(path.join(root, '.git', 'raptor-update.cjs'), fs.readFileSync(__filename));
  for (const [ext, content] of Object.entries(files)) {
    const file = '/etc/systemd/system/' + UNIT + '.' + ext;
    write(file, content);
    fs.chmodSync(file, 0o644);
  }
  systemctl('daemon-reload');
  systemctl('enable', '--now', UNIT + '.timer');
  console.log('Đã bật kiểm tra mỗi 2 phút. Đang kiểm tra bản đầu tiên…');
  command('/', 'systemctl', ['start', UNIT + '.service'], { timeout: 1_250_000 });
  systemctl('is-active', '--quiet', UNIT + '.timer');
  const git = (...args) => command(root, 'git', args);
  const id = git('rev-parse', 'HEAD');
  if (id !== git('rev-parse', 'origin/main')) throw new Error('Vẫn đang giữ bản trước.');
  console.log('RAPTOR ' + short(id) + ' · tự động cập nhật đang bật.');
}

if (require.main === module) {
  (async () => {
    if (process.argv[2] === 'install') install();
    else if (process.argv[2] === 'run') await update();
    else throw new Error('Chọn install hoặc run.');
  })().catch(e => {
    console.error(e.message);
    console.error('Kiểm tra bằng journalctl -u ' + UNIT + '.service -n 25 --no-pager');
    process.exitCode = 1;
  });
}
module.exports = { update, prepare, units, waitForDiscord };
