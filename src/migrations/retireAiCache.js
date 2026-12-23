'use strict';

// Migration 1.0.71. Chỉ dọn bộ nhớ đệm do RAPTOR quản lý, sau khi cập nhật thành công.
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const execFile = require('node:util').promisify(require('node:child_process').execFile);
const cache = '/var/cache/bot-raptor-ai';
const project = path.resolve(__dirname, '../..');
const selection = 'selection.json';
const marker = 'enabled';
const archive = 'runner.tar.gz';
const models = {
  'qwen3:0.6b': {name:'model.gguf', size:522640096, minMiB:1050,
    digest:'7f4030143c1c477224c5434f8272c662a8b042079a0a584f0a27a1684fe2e1fa'},
  'qwen3:1.7b': {name:'qwen3-1.7b.gguf', size:1359279776, minMiB:2350,
    digest:'3d0b790534fe4b79525fc3692950408dca41171676ed7e21db57af5c65ef6ab6'},
  'qwen3:4b-instruct': {name:'qwen3-4b.gguf', size:2497280480, minMiB:4050,
    digest:'85e4a5b7b8ef0e48af0e8658f5aaab9c2324c76c1641493f4d1e25fce54b18b9'},
};
const runner = { name: 'runner.tar.gz', size: 24544588,
  digest: 'fbce4f4031db62b5f4cc6a4810337015ebc7a95dde4e9153e3c5f11c27418654' };
const state = {phase:'skipped', removedBytes:0};

async function stat(file) {
  try { return await fsp.lstat(file); }
  catch (err) { if (err.code !== 'ENOENT') throw err; }
}

function owned(st) {
  return st && st.uid === process.getuid() && !(st.mode & 0o022);
}

async function sameFile(file, old) {
  const now = await stat(file);
  return now && old.dev === now.dev && old.ino === now.ino && old.ctimeMs === now.ctimeMs;
}

async function verified(file, info, asset) {
  if (!owned(info) || !info.isFile() || info.nlink !== 1 || info.size !== asset.size) return false;
  const hash = crypto.createHash('sha256');
  for await (const buf of fs.createReadStream(file)) hash.update(buf);
  return hash.digest('hex') === asset.digest && await sameFile(file, info);
}

// systemd có thể để lại thư mục tạm. Không đi theo liên kết trong thư mục.
async function cleanBin(dir, entries) {
  const st = await stat(dir);
  if (!owned(st) || !st.isDirectory()) return;
  const bin = path.join(dir,'llama-b13372');
  const inside = await stat(bin);
  if (owned(inside) && inside.isDirectory() && inside.dev === st.dev) {
    for (const name of await fsp.readdir(bin)) {
      if (!entries.has('llama-b13372/' + name)) continue;
      const file = path.join(bin, name);
      const part = await stat(file);
      if (part?.uid !== st.uid || (!part.isFile() && !part.isSymbolicLink())) continue;
      if (await sameFile(file, part)) await fsp.unlink(file);
    }
    if (!(await fsp.readdir(bin)).length) await fsp.rmdir(bin);
  }
  if (!(await fsp.readdir(dir)).length) await fsp.rmdir(dir);
}

async function clean(dir, assets = [...Object.values(models), runner]) {
  let removedBytes = 0;
  const result = phase => ({phase, removedBytes});
  const folder = await stat(dir);
  if (!folder) return result('clean');
  if (!owned(folder) || !folder.isDirectory() || await fsp.realpath(dir) !== dir) return result('kept');
  const file = name => path.join(dir,name);
  const names = await fsp.readdir(dir);
  if (!names.length) return result('clean');
  const config = await stat(file(selection));
  const flag = await stat(file(marker));
  if (!owned(config) || !config.isFile() || config.nlink !== 1 || config.size > 4096) return result('kept');
  const saved = JSON.parse(await fsp.readFile(file(selection),'utf8'));
  if (saved?.only4b !== true || saved.selected !== 'qwen3:4b-instruct') return result('kept');
  if (flag && (!owned(flag) || !flag.isFile() || flag.nlink !== 1 || flag.size > 40 ||
      (await fsp.readFile(file(marker),'utf8')).trim() !== 'qwen3:0.6b')) return result('kept');

  for (const asset of assets) {
    const target = file(asset.name);
    const info = await stat(target);
    if (!info || !await verified(target,info,asset)) continue;
    if (asset.name === archive) {
      const dirs = names.filter(n => /^bin-\d+-[A-Za-z0-9]{6}$/.test(n));
      if (dirs.length) {
        // Đối chiếu tên với gói cài đặt đã xác minh SHA-256.
        const {stdout} = await execFile('/usr/bin/tar',['-tzf',target],{env:{PATH:'/usr/bin:/bin'}});
        const entries = new Set(stdout.split('\n').map(n=>n.replace(/^\.\//,'')));
        for (const bin of dirs) await cleanBin(file(bin),entries);
        if (dirs.some(bin => fs.existsSync(file(bin)))) continue;
      }
    }
    if (await sameFile(target,info)) {
      await fsp.unlink(target);
      removedBytes += info.size;
    }
  }
  if ((await fsp.readdir(dir)).some(n=>n!==marker && n!==selection)) return result('incomplete');
  if (flag && await sameFile(file(marker),flag)) await fsp.unlink(file(marker));
  if (await sameFile(file(selection),config)) await fsp.unlink(file(selection));
  if ((await fsp.readdir(dir)).length) return result('incomplete');
  await fsp.rmdir(dir);
  return result('clean');
}

async function retire() {
  if (process.getuid?.() !== 0 || os.hostname() !== 'bot-raptor' || project !== '/root/Bot-RAPTOR' ||
      !/^[a-f0-9]{32}$/i.test(process.env.INVOCATION_ID || '')) return;
  const updater = path.join(project,'.git','raptor-auto');
  if (!fs.existsSync(updater)) return;
  state.phase = 'waiting';
  const wait = require('node:timers/promises').setTimeout;
  try {
    // Chờ trình cập nhật xác nhận Discord để còn có thể quay về bản cũ nếu cần.
    await wait(15000);
    for (let n=0; n<24 && fs.existsSync(path.join(updater,'pending.json')); n++) await wait(5000);
    if (fs.existsSync(path.join(updater,'pending.json'))) { state.phase='kept'; return; }
    state.phase = 'checking';
    Object.assign(state, await clean(cache));
  } catch (err) {
    state.phase='incomplete';
    console.warn('[ai-cache]',err.code || err.name);
  }
}

module.exports = { retire, status:()=>({...state}), clean };
