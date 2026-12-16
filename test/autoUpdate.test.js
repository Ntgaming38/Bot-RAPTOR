'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { update, waitForDiscord, units } = require('../scripts/auto-update.cjs');
const linux = { skip: process.platform !== 'linux' };
const id = i => String(i).repeat(32);
const read = file => fs.readFileSync(file, 'utf8');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'raptor-updater-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'live');
  const origin = path.join(dir, 'source');
  const state = path.join(root, '.git', 'raptor-auto');
  const write = (file, data, base = origin) => {
    const p = path.join(base, file);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, data);
  };
  const commit = (version = '1.0.2', deps = {}) => {
    write('package.json', JSON.stringify({ name:'fixture', version, dependencies:deps, scripts:{ test:'node test.js' } }));
    write('package-lock.json', JSON.stringify({ version, lockfileVersion:3, packages:{ '':{ version, dependencies:deps } } }));
    git(origin, 'add', '-A');
    git(origin, '-c', 'user.name=fixture', '-c', 'user.email=test@example.invalid', 'commit', '--no-gpg-sign', '-qm', version);
    return git(origin, 'rev-parse', 'HEAD');
  };
  fs.mkdirSync(origin);
  git(origin, 'init', '-q', '-b', 'main');
  write('.gitignore', '.env\ndata/\nnode_modules/\n');
  write('src/index.js', 'module.exports = 1;');
  write('test.js', `const fs = require('node:fs');
    if (fs.existsSync('.env') || fs.existsSync('data/wallet') || process.env.DISCORD_TOKEN) process.exit(1);
    fs.writeFileSync('node_modules/marker', 'test only');`);
  const old = commit('1.0.1');
  git(dir, 'clone', '-q', origin, root);
  write('data/wallet', '12000', root);
  write('.env', 'TEST=yes', root);
  write('node_modules/marker', 'old', root);
  const calls = [];
  let active = true, run = 1;
  const ctl = (op, unit, property) => {
    if (op === 'show') return property === '--property=ActiveState' ? (active ? 'active' : 'inactive') : id(run);
    if (op === 'stop') { active = false; calls.push(op); }
    if (op === 'start') {
      active = true;
      calls.push(op);
      const info = { invocation:id(++run), version:JSON.parse(read(path.join(root, 'package.json'))).version };
      write('data/raptor-ready.json', JSON.stringify(info), root);
    }
    if (op === 'is-active' && !active) throw new Error('stopped');
  };
  const deploy = options => update({ root, ctl, origin:{ test:s => s === origin },
    ready:(...args) => waitForDiscord(...args, async () => {}), log:()=>{}, ...options });
  const head = () => git(root, 'rev-parse', 'HEAD');
  const intact = () => {
    assert.equal(read(path.join(root, 'data/wallet')), '12000');
    assert.equal(read(path.join(root, '.env')), 'TEST=yes');
    assert.equal(read(path.join(root, 'node_modules/marker')), 'old');
  };
  return { root, state, old, git, commit, calls, ctl, deploy, head, write, intact };
}

test('tự cập nhật: đúng main, kiểm thử trên bản sao, không khởi động lại khi không có thay đổi', linux, async t => {
  const f = fixture(t);
  assert.equal(await f.deploy(), 'current');
  const next = f.commit();
  assert.equal(await f.deploy(), 'updated');
  assert.equal(f.head(), next);
  assert.equal(await f.deploy(), 'current');
  assert.deepEqual(f.calls, ['stop', 'start']);
  assert.ok(!fs.existsSync(path.join(f.state, 'stage')));
  f.intact();
});

test('tự cập nhật: lỗi kiểm thử giữ nguyên bot, bỏ qua bản lỗi và nhận bản sửa tiếp theo', linux, async t => {
  const f = fixture(t);
  f.commit();
  await assert.rejects(f.deploy({ check:() => { throw new Error('test failed'); } }), /test failed/);
  assert.equal(await f.deploy(), 'blocked');
  assert.equal(f.head(), f.old);
  assert.deepEqual(f.calls, []);
  f.intact();
  const fixed = f.commit('1.0.3');
  assert.equal(await f.deploy(), 'updated');
  assert.equal(f.head(), fixed);
});

test('tự cập nhật: Discord lỗi sau đổi thư viện thì hoàn nguyên mã và node_modules', linux, async t => {
  const f = fixture(t);
  const next = f.commit('1.0.2', { fixture:'1.0.0' });
  const check = (root, stage) => {
    f.write('package.json', '{"version":"1.0.2"}', stage);
    f.write('node_modules/marker', 'new', stage);
    return true;
  };
  const ready = async () => {
    assert.equal(f.head(), next);
    assert.equal(read(path.join(f.root, 'node_modules/marker')), 'new');
    throw new Error('timeout');
  };
  await assert.rejects(f.deploy({ check, ready }), /timeout/);
  assert.equal(f.head(), f.old);
  assert.equal(await f.deploy(), 'blocked');
  assert.deepEqual(f.calls, ['stop', 'start', 'stop', 'start']);
  f.intact();
});

test('tự cập nhật: khôi phục lượt bị ngắt ngay cả khi bot đang dừng', linux, async t => {
  const f = fixture(t);
  const next = f.commit();
  git(f.root, 'pull', '--ff-only', 'origin', 'main');
  f.ctl('stop');
  f.write('pending.json', JSON.stringify({ old:f.old, next, replace:true, hadModules:true }), f.state);
  fs.renameSync(path.join(f.root, 'node_modules'), path.join(f.state, 'previous-modules'));
  assert.equal(await f.deploy(), 'recovered');
  assert.equal(f.head(), f.old);
  assert.equal(await f.deploy(), 'blocked');
  f.intact();
});

test('tự cập nhật: từ chối origin khác, nhánh khác, sửa cục bộ và lịch sử phân nhánh', linux, async t => {
  const f = fixture(t);
  f.commit();
  await assert.rejects(f.deploy({ origin:/^invalid$/ }), /origin/);
  git(f.root, 'checkout', '-qb', 'local');
  await assert.rejects(f.deploy(), /main/);
  git(f.root, 'checkout', 'main');
  f.write('src/index.js', 'local', f.root);
  await assert.rejects(f.deploy(), /cục bộ/);
  git(f.root, '-c', 'user.name=fixture', '-c', 'user.email=test@example.invalid', 'commit', '--no-gpg-sign', '-qam', 'local');
  await assert.rejects(f.deploy(), /merge-base/);
  assert.equal(read(path.join(f.root, 'src/index.js')), 'local');
  assert.deepEqual(f.calls, []);
});

test('tự cập nhật: không bật bot đã dừng, từ chối commit ghi đè data/', linux, async t => {
  const f = fixture(t);
  f.write('.gitignore', 'node_modules/\n');
  f.write('data/wallet', '0');
  f.commit();
  f.ctl('stop');
  assert.equal(await f.deploy(), 'stopped');
  assert.deepEqual(f.calls, ['stop']);
  f.ctl('start');
  await assert.rejects(f.deploy(), /bảo vệ/);
  assert.equal(f.head(), f.old);
  f.intact();
});

test('tự cập nhật: không dùng dấu sẵn sàng của tiến trình cũ hoặc sai phiên bản', linux, async t => {
  const f = fixture(t);
  const ready = () => waitForDiscord(f.root, f.ctl, id(1), '1.0.2', async () => {});
  await assert.rejects(ready(), /phiên cũ/);
  f.ctl('start');
  await assert.rejects(ready(), /120 giây/);
  f.write('data/raptor-ready.json', JSON.stringify({ invocation:id(1), version:'1.0.2' }), f.root);
  await assert.rejects(ready(), /120 giây/);
  f.write('data/raptor-ready.json', JSON.stringify({ invocation:id(2), version:'1.0.2' }), f.root);
  await assert.rejects(waitForDiscord(f.root, f.ctl, id(1), '1.0.2', async () => f.ctl('start')), /mất kết nối/);
});

test('tự cập nhật: timer chạy độc lập, có khóa chống chạy trùng và không nạp .env', () => {
  const { timer, service } = units('/root/Bot-RAPTOR', '/usr/bin/node');
  assert.match(timer, /OnUnitInactiveSec=2min/);
  assert.match(service, /flock -n/);
  assert.doesNotMatch(service, /EnvironmentFile|DISCORD_TOKEN/);
  assert.throws(() => units('/tmp/a\nExecStart=bad', '/usr/bin/node'), /Đường dẫn/);
});
