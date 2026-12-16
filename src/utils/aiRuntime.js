// Qwen chỉ chạy trên loopback. Mọi tệp thực thi và trọng số đều có kích thước và SHA-256 cố định.
const fs = require('node:fs');
const reply = require('./aiResponse');
const fsp = fs.promises;
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn, execFile } = require('node:child_process');
const exec = require('node:util').promisify(execFile);
const MODEL = 'qwen3:0.6b';
const ROOT = process.getuid?.() === 0;
const CACHE = ROOT ? '/var/cache/bot-raptor-ai' : path.join(__dirname, '../../data/ai-local');
const enabled = () => fs.existsSync(path.join(CACHE,'enabled'));
const PATH = '/usr/local/bin:/usr/bin:/bin';
// Không nhận URL, tên tệp, cờ chạy hoặc số luồng từ Dashboard.
const models = {
  'qwen3:0.6b': {name:'model.gguf', size:522640096, minMiB:1050,
    digest:'7f4030143c1c477224c5434f8272c662a8b042079a0a584f0a27a1684fe2e1fa'},
  'qwen3:1.7b': {name:'qwen3-1.7b.gguf', size:1359279776, minMiB:2350,
    digest:'3d0b790534fe4b79525fc3692950408dca41171676ed7e21db57af5c65ef6ab6'},
  'qwen3:4b-instruct': {name:'qwen3-4b.gguf', size:2497280480, minMiB:4050,
    digest:'85e4a5b7b8ef0e48af0e8658f5aaab9c2324c76c1641493f4d1e25fce54b18b9'},
};
for(const asset of Object.values(models)){
  asset.url='https://registry.ollama.ai/v2/library/qwen3/blobs/sha256:'+asset.digest;
  Object.freeze(asset);
}
Object.freeze(models);
function threadsFor(model, available=os.availableParallelism?.() ?? os.cpus().length) {
  return model===MODEL ? 1 : Math.max(1,Math.min(available,2));
}
const runner = { name: 'runner.tar.gz', size: 24544588,
  digest: 'fbce4f4031db62b5f4cc6a4810337015ebc7a95dde4e9153e3c5f11c27418654',
  url: 'https://github.com/ggml-org/llama.cpp/releases/download/b13372/llama-b13372-bin-ubuntu-x64.tar.gz' };

async function verified(file, asset) {
  const stat = await fsp.lstat(file).catch(() => null);
  if (!stat?.isFile() || stat.size !== asset.size) return false;
  const hash = crypto.createHash('sha256');
  for await (const buf of fs.createReadStream(file)) hash.update(buf);
  return hash.digest('hex') === asset.digest;
}

async function ensureAsset(dir, asset, progress) {
  const file = path.join(dir, asset.name);
  if (!await verified(file, asset)) {
    progress('downloading');
    const space = await fsp.statfs?.(dir);
    if (space && space.bavail * space.bsize < asset.size + 640 * 1024 ** 2) throw Error('disk');
    const part = file + '.' + process.pid + '.' + crypto.randomUUID() + '.part';
    try {
      const env = {PATH};
      for (const name of ['HTTPS_PROXY','https_proxy','NO_PROXY','no_proxy','SSL_CERT_FILE','CURL_CA_BUNDLE']) {
        if (process.env[name]) env[name] = process.env[name];
      }
      await exec('curl', ['--disable', '--fail', '--silent', '--show-error', '--location',
        '--proto', '=https', '--proto-redir', '=https', '--max-redirs', '5', '--max-filesize', String(asset.size),
        '--connect-timeout', '20', '--max-time', '600', '--retry', '2', '-o', part, asset.url], {env});
      if (!await verified(part, asset)) throw Error('checksum');
      await fsp.rename(part, file);
    } catch (e) {
      if (e.message === 'checksum') throw e;
      throw Error('download_error');
    } finally {
      await fsp.rm(part, {force:true});
    }
  }
  await fsp.chmod(file, ROOT && asset !== runner ? 0o644 : 0o600);
  return file;
}

function checkMemory(info, weights) {
  const available=Number(info.match(/^MemAvailable:\s+(\d+)\s+kB/m)?.[1]);
  const total=Number(info.match(/^MemTotal:\s+(\d+)\s+kB/m)?.[1]);
  const required=weights.minMiB*1024;
  if(!Number.isFinite(available))throw Error('memory_unknown');
  if(total<required)throw Error('memory_capacity');
  if(available<required)throw Error('memory');
}

async function prepare(dir, progress, weights) {
  if (process.platform !== 'linux' || process.arch !== 'x64') throw Error('platform');
  const info = await fsp.readFile('/proc/meminfo', 'utf8');
  checkMemory(info,weights);
  await fsp.mkdir(dir, {recursive:true, mode:0o700});
  const stat = await fsp.lstat(dir);
  if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o022)) throw Error('directory');
  await fsp.chmod(dir, ROOT ? 0o711 : 0o700);
  // systemd có thể kết thúc cả bot và Qwen trước khi sự kiện close dọn thư mục cũ.
  for (const entry of await fsp.readdir(dir)) {
    const match = /^bin-(\d+)-[A-Za-z0-9]{6}$/.exec(entry) ||
      /^(?:model\.gguf|qwen3-(?:1\.7b|4b)\.gguf|runner\.tar\.gz)\.(\d+)\.[0-9a-f-]{36}\.part$/.exec(entry);
    if (match && !fs.existsSync('/proc/' + match[1]))
      await fsp.rm(path.join(dir, entry), {recursive:true,force:true});
  }
  const archive = await ensureAsset(dir, runner, progress);
  const file = await ensureAsset(dir, weights, progress);
  // Kiểm tra lại RAM sau khi tải vì bot có thể vừa bắt đầu phát nhạc.
  const latest = await fsp.readFile('/proc/meminfo','utf8');
  checkMemory(latest,weights);
  progress('starting');
  const temp = await fsp.mkdtemp(path.join(dir, 'bin-' + process.pid + '-'));
  try {
    await exec('tar', ['--no-same-owner', '-xzf', archive, '-C', temp], {env:{PATH}});
    const bin = path.join(temp, 'llama-b13372');
    // Khi bot chạy bằng root, tiến trình Qwen chỉ có quyền đọc các tệp đã xác minh.
    if (ROOT) {
      await exec('chmod', ['-R', 'a+rX,go-w', bin], {env:{PATH}});
      await fsp.chmod(temp, 0o711);
    }
    return {temp, file, bin};
  } catch (e) {
    await fsp.rm(temp, {recursive:true,force:true});
    throw e;
  }
}

function launch({bin, file}, key, threads, model) {
  const child = spawn(path.join(bin,'llama-server'), [
    '--offline','--model',file,'--threads',String(threads),'--threads-batch',String(threads),'--threads-http','2','--parallel','1',
    '--ctx-size',String(reply.contextFor(model)),'--n-gpu-layers','0','--host','127.0.0.1','--port','0','--no-ui','--no-slots',
    '--no-warmup','--reasoning','off','--sleep-idle-seconds','120','--cache-ram','0',
    '--batch-size','256','--ubatch-size','128','--load-mode','none',
  ], {cwd:bin, stdio:['ignore','pipe','pipe'], ...(ROOT ? {uid:65534,gid:65534} : {}),
    env:{PATH, HOME:bin, LANG:'C.UTF-8', LLAMA_API_KEY:key, OMP_NUM_THREADS:String(threads)}});
  if (child.pid) { try { os.setPriority(child.pid, 10); } catch {} }
  return child;
}

function listen(child) {
  return new Promise((resolve, reject) => {
    let tail = '';
    const fail = () => { clearTimeout(timer); reject(Error('runner')); };
    const timer = setTimeout(fail, 120_000);
    child.once('error', fail);
    child.once('close', fail);
    function read(chunk) {
      tail = (tail + chunk.toString()).slice(-4096);
      const port = tail.match(/listening on http:\/\/127\.0\.0\.1:(\d+)\s/);
      if (!port || Number(port[1]) < 1 || Number(port[1]) > 65535) return;
      clearTimeout(timer);
      for (const stream of [child.stdout, child.stderr]) {
        stream.off('data', read);
        stream.resume();
      }
      resolve('http://127.0.0.1:' + port[1] + '/v1/chat/completions');
    }
    child.stdout.on('data', read);
    child.stderr.on('data', read);
  });
}

async function generate(url, key, messages, limit, model) {
  const res = await fetch(url, {method:'POST', redirect:'error', signal:AbortSignal.timeout(limit===12 ? 45_000 : reply.timeout(limit,model)),
    headers:{'Content-Type':'application/json', Authorization:'Bearer ' + key},
    body:JSON.stringify({messages, stream:false, temperature:0.35, max_tokens:limit})});
  if (!res.ok) throw Error('inference');
  const result = await res.json();
  const choice = result?.choices?.[0];
  const answer = reply.finish(choice?.message?.content, choice?.finish_reason);
  if (!answer) throw Error('empty');
  return answer;
}

function createRuntime({dir=CACHE, model=MODEL, install=prepare, run=launch, report=()=>{}, retries=2} = {}) {
  if(!Object.hasOwn(models,model)) throw Error('model');
  const threads=threadsFor(model);
  let phase = 'checking', child, url, key, job, stopped = false, retry, retryAt=null, failures = 0;
  const change = state => { phase = state; report(state); };
  const status = () => ({ready:phase === 'ready', phase, engine:'llama.cpp', model, threads,...(retryAt?{retryAt}:{})});
  const stop = async () => {
    stopped = true;
    clearTimeout(retry);
    const proc=child;
    if (!proc) return;
    await new Promise(resolve=>{
      const timer=setTimeout(()=>proc.kill('SIGKILL'),5000);
      timer.unref();
      proc.once('close',()=>{clearTimeout(timer);resolve();});
      proc.kill();
    });
  };
  function failed(reason) {
    if (stopped || retry) return;
    change(['memory','memory_unknown','memory_capacity','disk','platform','directory','checksum','download_error','runner','timeout'].includes(reason) ? reason : 'failed');
    const lowMemory=model==='qwen3:4b-instruct' && ['memory','memory_unknown'].includes(phase);
    if ((++failures<=retries || (retries>0 && lowMemory)) && !['platform','directory','checksum','memory_capacity'].includes(phase)) {
      const delay=Math.min(300_000,60_000*2**Math.min(failures-1,3));
      retryAt=Date.now()+delay;
      retry = setTimeout(() => { retry = null; retryAt=null; start(); }, delay);
      retry.unref();
    }
  }
  async function boot() {
    let files, proc;
    try {
      change('checking');
      files = await install(dir, change, models[model]);
      if (stopped) return;
      key = crypto.randomBytes(32).toString('hex');
      proc = child = run(files, key, threads, model);
      const onExit = () => proc.kill();
      process.once('exit', onExit);
      proc.once('close', () => {
        process.off('exit', onExit);
        if (proc !== child) return;
        child = null;
        if (phase === 'ready') failed('exit');
      });
      url = await listen(proc);
      change('testing');
      await generate(url, key, [{role:'user',content:'Chỉ trả lời một từ OK.'}], 12, model);
      if (child !== proc || stopped) throw Error('exit');
      if (install === prepare && model===MODEL) await fsp.writeFile(path.join(dir,'enabled'), MODEL, {mode:0o600});
      if (child !== proc || stopped) throw Error('exit');
      failures = 0;
      change('ready');
    } catch (e) {
      proc?.kill();
      failed(e.message);
    } finally {
      if (files?.temp) {
        const clean = () => fsp.rm(files.temp, {recursive:true,force:true}).catch(()=>{});
        if (proc && proc.exitCode == null && proc.signalCode == null && proc.pid) proc.once('close', clean);
        else await clean();
      }
    }
  }
  function start() {
    if (job) return job;
    if (stopped || retry || phase === 'ready') return Promise.resolve(status());
    job = boot().then(status).finally(() => { job = null; });
    return job;
  }
  async function chat(messages, limit=reply.normal) {
    if (!status().ready || !child) return '';
    const current = child;
    try {
      return await generate(url, key, messages, limit, model);
    } catch (err) {
      if (child === current && (err.name === 'TimeoutError' || err.name === 'TypeError')) {
        failed(err.name === 'TimeoutError' ? 'timeout' : 'failed');
        current.kill();
      }
      throw err;
    }
  }
  return {start, status, chat, stop};
}
module.exports = {createRuntime, checkMemory, verified, enabled, MODEL, models, CACHE, threadsFor};
