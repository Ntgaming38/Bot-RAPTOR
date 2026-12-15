const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startFunnel, resolvePort, readEnvValue } = require('../src/funnel');

test('resolvePort: PORT hợp lệ, thiếu hoặc sai thì về 3000', () => {
  assert.equal(resolvePort({ PORT: '26380' }), 26380);
  assert.equal(resolvePort({}), 3000);
  assert.equal(resolvePort({ PORT: 'abc' }), 3000);
  assert.equal(resolvePort({ PORT: '0' }), 3000);
});

test('readEnvValue: ưu tiên process.env, rồi mới đọc .env', () => {
  assert.equal(readEnvValue('TS_AUTHKEY', { TS_AUTHKEY: '  key-tu-env ' }, fs), 'key-tu-env');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'funnel-'));
  const prev = process.cwd();
  try {
    process.chdir(dir);
    fs.writeFileSync('.env', 'OTHER=1\nTS_AUTHKEY=key-tu-file\n');
    assert.equal(readEnvValue('TS_AUTHKEY', {}, fs), 'key-tu-file');
    assert.equal(readEnvValue('KHONG_CO', {}, fs), '');
  } finally { process.chdir(prev); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('startFunnel: thiếu TS_AUTHKEY thì bỏ qua, không spawn gì', () => {
  const calls = [];
  const ok = startFunnel({
    env: {}, fsMod: fs,
    spawnFn: () => { calls.push('spawn'); throw new Error('must not spawn'); },
    spawnSyncFn: () => { calls.push('sync'); throw new Error('must not spawn'); },
    setTimeoutFn: (fn) => { fn(); return 0; },
    log: () => {},
  });
  assert.equal(ok, false);
  assert.deepEqual(calls, []);
});

test('startFunnel: có key thì up với hostname raptor, funnel về đúng cổng, key qua cờ --authkey', () => {
  const spawned = [];
  const mkChild = () => {
    const h = { stdout: { on: () => {} }, stderr: { on: () => {} }, on: (ev, cb) => { if (ev === 'exit') h._exit = cb; }, kill: () => {} };
    spawned.push(h);
    return h;
  };
  const fakeFs = { ...fs, existsSync: (p) => String(p).includes('tailscaled'), mkdirSync: () => {} };
  const ok = startFunnel({
    port: 26380, env: { TS_AUTHKEY: 'khoa-bi-mat' }, fsMod: fakeFs,
    spawnFn: (cmd, args, opts) => { const c = mkChild(); c._cmd = cmd; c._args = args; c._env = opts.env; return c; },
    spawnSyncFn: () => { throw new Error('must not download when binary exists'); },
    setTimeoutFn: (fn) => { fn(); return 0; },
    log: () => {},
  });
  assert.equal(ok, true);
  // tailscaled + tailscale up (funnel chạy sau khi up exit 0)
  assert.equal(spawned.length, 2);
  const up = spawned[1];
  assert.ok(up._args.includes('--hostname=raptor'));
  assert.equal(up._env.TS_AUTHKEY, 'khoa-bi-mat');
  // Cờ --authkey là bắt buộc: tailscale up không nhận khóa chỉ qua biến môi
  // trường (node không đăng ký, daemon chờ xác thực tương tác — 2026-12-16).
  // Khóa không được ghi log: runCli chỉ ghi nhãn và mã thoát, không ghi argv.
  assert.ok(up._args.includes('--authkey=khoa-bi-mat'));
  up._exit(0, null);
  assert.equal(spawned.length, 3);
  const funnel = spawned[2];
  assert.ok(funnel._args.includes('funnel'));
  assert.ok(funnel._args.includes('--https=443'));
  assert.ok(funnel._args.includes('http://127.0.0.1:26380'));
});
