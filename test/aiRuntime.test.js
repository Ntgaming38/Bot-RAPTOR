const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PassThrough}=require('node:stream');
const {EventEmitter}=require('node:events');
const fs=require('node:fs/promises');
const crypto=require('node:crypto');
const os=require('node:os');
const path=require('node:path');
const {setImmediate:flush}=require('node:timers/promises');
const runtime=require('../src/utils/aiRuntime');

test('Qwen checks the complete file, rejects symlinks and does not trust size alone', async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'raptor-ai-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,'file');
  const asset={size:4,digest:crypto.createHash('sha256').update('abcd').digest('hex')};
  assert.equal(await runtime.verified(file,asset),false);
  await fs.writeFile(file,'abcd');
  assert.equal(await runtime.verified(file,asset),true);
  await fs.symlink(file,file+'.link');
  assert.equal(await runtime.verified(file+'.link',asset),false);
  await fs.writeFile(file,'abce');
  assert.equal(await runtime.verified(file,asset),false);
});

function mockRunner(){
  const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stderr:new PassThrough()});
  child.kill=()=>{child.emit('close',0);};
  return child;
}

test('Qwen stays private, starts once, waits for real content and leaves ready state on exit',async t=>{
  const child=mockRunner(), phases=[],calls=[];
  let auth, release;
  const inst=runtime.createRuntime({
    install:async(dir,progress)=>{progress('downloading');return {};},
    run:(_,key)=>{auth=key;return child;},report:phase=>phases.push(phase),
  });
  t.after(()=>inst.stop());
  t.mock.method(global,'fetch',async(url,options)=>{
    assert.equal(url,'http://127.0.0.1:51023/v1/chat/completions');
    assert.equal(options.headers.Authorization,'Bearer '+auth);
    assert.equal(options.redirect,'error');
    assert.equal(auth.length,64);
    calls.push(JSON.parse(options.body));
    if(calls.length===1)await new Promise(resolve=>{release=resolve;});
    return Response.json({choices:[{message:{content:'<think>private</think>Tokyo'}}]});
  });
  const one=inst.start(),two=inst.start();
  await flush();
  assert.equal(await inst.chat([]),'');
  child.stdout.write('listening on http://0.0.0.0:9876\n');
  assert.equal(calls.length,0);
  child.stderr.write('listening on http://127.0.0.1:51');
  assert.equal(calls.length,0);
  child.stderr.write('023\n');
  await flush();
  assert.equal(inst.status().phase,'testing');
  assert.equal(inst.status().ready,false);
  release();
  assert.equal((await one).ready,true);
  assert.deepEqual(await two,await one);
  assert.equal(await inst.chat([{role:'user',content:'Test'}]),'Tokyo');
  assert.equal(calls.length,2);
  assert.equal(calls[1].max_tokens,320);
  assert.doesNotMatch(JSON.stringify(inst.status()),/127\.0|51023|private|Tokyo/);
  child.kill();
  assert.equal(inst.status().ready,false);
  assert.deepEqual(phases,['checking','downloading','testing','ready','failed']);
});

test('Empty replies and corrupt downloads cannot signal model readiness',async t=>{
  const child=mockRunner();
  t.mock.method(global,'fetch',async()=>Response.json({choices:[{message:{content:' '}}]}));
  const empty=runtime.createRuntime({install:async()=>({}),run:()=>child});
  t.after(()=>empty.stop());
  const started=empty.start();
  await flush();
  child.stdout.write('listening on http://127.0.0.1:44444\n');
  assert.equal((await started).phase,'failed');
  const corrupt=runtime.createRuntime({install:async()=>{throw Error('checksum');},run:()=>assert.fail()});
  assert.equal((await corrupt.start()).phase,'checksum');
  corrupt.stop();
});

async function localEnv(t, env={}){
  // Trên VPS chạy bằng root, thư mục mặc định được dùng chung giữa bản thử và bản đang chạy.
  // Tách cả selection.json lẫn cờ enabled. Không đọc hoặc ghi lựa chọn thật khi chạy npm test.
  const originalCache=runtime.CACHE;
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'raptor-ai-test-'));
  runtime.CACHE=dir;
  t.after(async()=>{
    runtime.CACHE=originalCache;
    await fs.rm(dir,{recursive:true,force:true});
  });
  const filename=require.resolve('../src/utils/aiLocal');
  const original=process.env;
  process.env={...original,AI_LOCAL_MODEL:'qwen3:1.7b',AI_LOCAL_AUTO:'',AI_LOCAL_PRESET:'',...env};
  delete require.cache[filename];
  t.after(()=>{delete require.cache[filename]; process.env=original;});
  t.mock.method(runtime,'enabled',()=>false);
  return require(filename);
}

test('Dashboard reads and messages never install a model, owner activation only uses pinned local Qwen',async t=>{
  const local=await localEnv(t);
  t.mock.method(global,'fetch',async()=>{throw Error('offline');});
  const probe=t.mock.method(runtime,'createRuntime',()=>{
    const status=()=>({phase:'ready',ready:true,model:'qwen3:0.6b',engine:'llama.cpp'});
    return {start:async()=>status(),status,chat:async turns=>{
      assert.equal(turns.length,4);
      assert.ok(turns[0].content.length<3300);
      assert.equal(turns.at(-1).content,'Lời nhắn mới nhất');
      return 'Tokyo';
    }};
  });
  await local.start();
  assert.equal((await local.status()).ready,false);
  assert.deepEqual(local.health(),{status:'basic'});
  assert.equal(await local.chat({},[],''),'');
  assert.equal(probe.mock.callCount(),0);
  await Promise.all([local.enable(),local.enable()]);
  assert.equal(probe.mock.callCount(),1);
  assert.deepEqual(local.health(),{status:'ready'});
  const turns=Array.from({length:10},()=>({role:'user',content:'a'.repeat(1000)}));
  turns.push({role:'user',content:'Lời nhắn mới nhất'});
  assert.equal(await local.chat({persona:'a'.repeat(1500)},turns,'b'.repeat(3000)),'Tokyo');
});

test('Ollama, explicit disable and custom models are respected',async t=>{
  const local=await localEnv(t,{AI_LOCAL_AUTO:'true'});
  t.mock.method(global,'fetch',async()=>Response.json({details:{format:'gguf'}}));
  t.mock.method(runtime,'createRuntime',()=>assert.fail('unexpected installation'));
  assert.equal((await local.start()).engine,'Ollama');
  assert.equal(local.canInstall(),false);
  process.env.AI_LOCAL_MODEL='off';
  assert.equal(local.canInstall(),false);
  assert.equal((await local.enable()).ready,false);
  assert.deepEqual(local.health(),{status:'off'});
  process.env.AI_LOCAL_MODEL='custom:local';
  assert.equal(local.canInstall(),false);
});

test('Enabled Qwen starts once across reconnects, with useful feedback during startup',async t=>{
  const local=await localEnv(t,{AI_LOCAL_AUTO:'true'});
  t.mock.method(global,'fetch',async()=>{throw Error('offline');});
  const probe=t.mock.method(runtime,'createRuntime',()=>{
    const status=()=>({ready:false,phase:'downloading',model:'qwen3:0.6b',engine:'llama.cpp'});
    return {start:async()=>status(),status};
  });
  await Promise.all([local.start(),local.start()]);
  assert.equal(probe.mock.callCount(),1);
  assert.match((await local.status()).note,/tải Qwen/);
  assert.match(local.fallback('Thủ đô Nhật Bản?',{}),/tải Qwen/);
  assert.match(local.fallback('Xin chào',{}),/Chào/);
});

test('Local replies keep a complete sentence and explain the cutoff only when the model hit its limit',()=>{
  const {finish,plan,timeout}=require('../src/utils/aiResponse');
  assert.equal(finish('Câu đầy đủ.','stop'),'Câu đầy đủ.');
  const cut=finish('1. Học từ mới.\n2. Sau đó bạn nên','length');
  assert.match(cut,/Học từ mới\.\n\n.*giới hạn/);
  assert.doesNotMatch(cut,/Sau đó|2\./);
  assert.equal(plan('vi sao bau troi xanh?').limit,480);
  assert.ok(timeout(480)>timeout(320));
});

const {createManager,automatic,managedInstall}=require('../src/utils/aiModels');
const small='qwen3:0.6b', medium='qwen3:1.7b', large='qwen3:4b-instruct';
const untilIdle=async pool=>{for(let i=0;i<100&&pool.status().pending;i++)await new Promise(r=>setTimeout(r,2));assert.equal(pool.status().pending,null);};

async function fixtures(t,invalid=''){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'raptor-load-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const started=[],stopped=[];
  const factory=({model,report})=>({
    async start(){
      report('starting');
      started.push(model);
      await fs.writeFile(path.join(dir,runtime.models[model].name),'mock');
      return {ready:true};
    },
    status:()=>({model,threads:runtime.threadsFor(model,2),ready:true,phase:'ready'}),
    async chat(msg){
      if(msg[0].role==='user')return model===invalid?'incorrect':'42';
      return model;
    },
    async stop(){stopped.push(model);}
  });
  return {factory,dir,started,stopped};
}

test('Qwen runs at most two CPU threads, verifies each model separately and respects opt-out',()=>{
  assert.equal(runtime.threadsFor(large,1),1);
  assert.equal(runtime.threadsFor(medium,8),2);
  assert.equal(runtime.threadsFor(small,8),1);
  assert.throws(()=>runtime.createRuntime({model:'../../invalid'}),/model/);
  assert.equal(new Set(Object.values(runtime.models).map(m=>m.name)).size,3);
  assert.ok(Object.values(runtime.models).every(m=>m.url==='https://registry.ollama.ai/v2/library/qwen3/blobs/sha256:'+m.digest));
  const env={INVOCATION_ID:'1'.repeat(32)};
  assert.equal(automatic(env,true),true);
  assert.equal(automatic(env,false),false);
  assert.equal(automatic({AI_LOCAL_PRESET:'compare'},false),true);
  for(const opt of [{AI_LOCAL_MODEL:'off'},{AI_LOCAL_PRESET:small},{AI_LOCAL_AUTO:'false'}])
    assert.equal(automatic({...env,...opt},true),false);
});

test('Managed updates recognize saved state without an invocation ID and respect explicit llama.cpp pins',async t=>{
  const {dir}=await fixtures(t);
  assert.equal(managedInstall(dir),false);
  await fs.mkdir(path.join(dir,'.git','raptor-auto'),{recursive:true});
  assert.equal(managedInstall(dir),true);
  assert.equal(automatic({AI_LOCAL_MODEL:small},managedInstall(dir)),true);
  for(const pin of [small,medium,large])
    assert.equal(automatic({AI_LOCAL_MODEL:small,AI_LOCAL_PRESET:pin},true),false);
});

test('Ordinary managed host upgrades when legacy Ollama names 0.6B but is offline',async t=>{
  const local=await localEnv(t,{AI_LOCAL_MODEL:small,AI_LOCAL_PRESET:'',INVOCATION_ID:''});
  t.mock.method(global,'fetch',async()=>{throw Error('offline');});
  runtime.enabled.mock.mockImplementation(()=>true);
  const opts=await fixtures(t);
  const models=require('../src/utils/aiModels');
  const policy=models.migrateTo4B;
  t.mock.method(models,'migrateTo4B',()=>policy({host:'other-host',managed:true}));
  t.mock.method(models,'automatic',()=>automatic(process.env,true));
  t.mock.method(models,'createManager',config=>createManager({...config,...opts}));
  const result=await local.start();
  assert.equal(result.model,medium);
  assert.equal(local.health().checks[large].phase,'passed');
  assert.deepEqual(opts.started,[small,medium,large]);
});

test('Checks 1.7B and 4B in order, stores active model and rejects duplicate or unknown switches',async t=>{
  const opts=await fixtures(t);
  const m=createManager({...opts,compare:true});
  const [a,b]=await Promise.all([m.start(),m.start()]);
  assert.deepEqual(a,b);
  assert.deepEqual(opts.started,[small,medium,large]);
  assert.deepEqual(opts.stopped,[small,large]);
  assert.deepEqual(a.choices,[small,medium,large]);
  assert.equal(a.model,medium);
  assert.equal(m.select('qwen3:cloud'),false);
  assert.equal(m.select(large),true);
  assert.equal(m.select(large),false);
  await untilIdle(m);
  assert.equal(m.status().model,large);
  await m.stop();
  const next=createManager({...opts,compare:true});
  assert.equal((await next.start()).model,large);
  assert.deepEqual(opts.started,[small,medium,large,large,large]);
  assert.equal(next.select(small),true);
  await untilIdle(next);
  await next.stop();
  const pinned=createManager({...opts,compare:true});
  assert.equal((await pinned.start()).model,small);
  await pinned.stop();
});

test('Bad 4B answer is discarded and previous model remains available',async t=>{
  const opts=await fixtures(t,large);
  const m=createManager(opts);
  await m.start();
  assert.equal(m.compareModels(),true);
  assert.equal(m.compareModels(),false);
  await untilIdle(m);
  const state=m.status();
  assert.equal(state.model,medium);
  assert.equal(state.checks[large].phase,'invalid_reply');
  assert.equal(m.select(large),false);
  assert.equal(await m.chat([{role:'system'}]),medium);
  assert.deepEqual(opts.stopped,[small,large]);
  await m.stop();
});

test('A switch drains an existing response before stopping the old worker',async t=>{
  const opts=await fixtures(t);
  let finish;
  const m=createManager({...opts,factory:opt=>{
    const inst=opts.factory(opt);
    if(opt.model===small)inst.chat=()=>new Promise(resolve=>{finish=resolve;});
    return inst;
  }});
  await m.start();
  const chat=m.chat([{role:'system'}]);
  assert.equal(m.compareModels(),true);
  await new Promise(r=>setTimeout(r,10));
  assert.deepEqual(opts.stopped,[]);
  finish('answered');
  assert.equal(await chat,'answered');
  await untilIdle(m);
  assert.equal(m.status().model,medium);
  assert.deepEqual(opts.stopped,[small,large]);
  await m.stop();
});

test('Preflight distinguishes insufficient guest RAM, busy memory and missing measurements',()=>{
  const ram=(total,free)=>'MemTotal:       '+total*1024+' kB\nMemAvailable:   '+free*1024+' kB\n';
  const check=(model,total,free)=>runtime.checkMemory(ram(total,free),runtime.models[model]);
  assert.throws(()=>check(large,2450,1700),/memory_capacity/);
  assert.throws(()=>check(medium,2450,1700),/^Error: memory$/);
  assert.throws(()=>runtime.checkMemory('MemFree: 9999999 kB',runtime.models[large]),/memory_unknown/);
  check(medium,8100,2350);
  check(large,8100,4050);
});
test('After idle, retry only temporarily blocked models and keep the previous worker available',async t=>{
  const opts=await fixtures(t);
  let free=false, retry;
  const m=createManager({...opts,compare:true,factory:opt=>{
    const inst=opts.factory(opt);
    const start=inst.start;
    inst.start=async()=>{
      if(opt.model===large)return {ready:false,phase:'memory_capacity'};
      if(opt.model===medium && !free)return {ready:false,phase:'memory'};
      return start();
    };
    return inst;
  }});
  const original=global.setTimeout;
  const timer=t.mock.method(global,'setTimeout',(fn,ms,...args)=>{
    if(ms!==150000)return original(fn,ms,...args);
    retry=fn;
    return {unref(){}};
  });
  const state=await m.start();
  timer.mock.restore();
  assert.equal(state.checks[medium].phase,'memory');
  assert.equal(state.checks[large].phase,'memory_capacity');
  assert.equal(state.model,small);
  free=true;
  retry();
  await untilIdle(m);
  assert.equal(m.status().model,medium);
  assert.equal(m.status().checks[large].phase,'memory_capacity');
  assert.deepEqual(opts.stopped,[medium,large,small]);
  await m.stop();
});

test('4B migration is restricted to the managed RAPTOR host with local AI already enabled',()=>{
  const {migrateTo4B}=require('../src/utils/aiModels');
  const target={host:'bot-raptor',managed:true,enabled:true,env:{}};
  assert.equal(migrateTo4B(target),true);
  for(const opt of [{host:'elsewhere'},{managed:false},{enabled:false},{env:{AI_LOCAL_MODEL:'off'}},
    {env:{AI_LOCAL_AUTO:'false'}},{env:{AI_LOCAL_PRESET:medium}},{env:{AI_LOCAL_PRESET:'compare'}}])
    assert.equal(migrateTo4B({...target,...opt}),false);
});

async function legacyCache(t,invalid){
  const opts=await fixtures(t,invalid);
  const item=name=>path.join(opts.dir,runtime.models[name].name);
  const file=path.join(opts.dir,'selection.json');
  const previous=JSON.stringify({selected:medium,checks:{[medium]:{phase:'passed',ms:290},[large]:{phase:'passed',ms:633}}});
  await fs.writeFile(file,previous);
  for(const name of [small,medium,large])await fs.writeFile(item(name),'mock');
  t.mock.method(runtime,'verified',async(file,asset)=>{
    assert.equal(path.basename(file),asset.name);
    return (await fs.readFile(file,'utf8'))==='mock';
  });
  return {...opts,file,item,previous,compare:true,only4b:true};
}

test('4B-only deployment saves a successful probe before pruning and never reinstalls old models',async t=>{
  const opts=await legacyCache(t);
  const local=await localEnv(t,{AI_LOCAL_PRESET:'',AI_LOCAL_MODEL:medium});
  runtime.enabled.mock.mockImplementation(()=>true);
  const models=require('../src/utils/aiModels');
  const policy=models.migrateTo4B;
  t.mock.method(models,'migrateTo4B',()=>policy({host:'bot-raptor',managed:true}));
  t.mock.method(models,'createManager',cfg=>createManager({...cfg,dir:opts.dir,factory:opts.factory}));
  t.mock.method(global,'fetch',async()=>{throw Error('offline');});
  const other=path.join(opts.dir,'custom.gguf');
  await fs.writeFile(other,'personal');
  const original=fs.unlink;
  t.mock.method(fs,'unlink',async file=>{
    const saved=JSON.parse(await fs.readFile(opts.file,'utf8'));
    assert.equal(saved.only4b,true);
    assert.equal(saved.selected,large);
    assert.equal(saved.checks[large].phase,'passed');
    return original(file);
  });
  await local.start();
  assert.equal(local.canChangeModels(),false);
  assert.equal(local.compareModels(),false);
  assert.equal(local.selectModel(medium),false);
  assert.deepEqual(local.health().storage,{mode:'4b-only',phase:'clean',removedBytes:8,remaining:0});
  assert.equal(local.health().model,large);
  assert.equal(await fs.readFile(other,'utf8'),'personal');
  for(const name of [small,medium])await assert.rejects(fs.stat(opts.item(name)),{code:'ENOENT'});
  const next=createManager({...opts,only4b:false});
  assert.equal((await next.start()).storage.removedBytes,0);
  assert.deepEqual(opts.started,[large,large]);
  assert.deepEqual(next.status().choices,[large]);
  assert.equal(next.select(small),false);
  assert.equal(next.compareModels(),false);
  await next.stop();
});

test('4B-only refuses to delete an unexpected file or a symbolic link',async t=>{
  const opts=await legacyCache(t);
  await fs.writeFile(opts.item(medium),'mine');
  await fs.unlink(opts.item(small));
  await fs.symlink(opts.item(large),opts.item(small));
  const m=createManager(opts);
  const s=await m.start();
  assert.equal(s.storage.phase,'incomplete');
  assert.equal(s.storage.remaining,2);
  assert.equal(s.storage.removedBytes,0);
  assert.ok((await fs.lstat(opts.item(small))).isSymbolicLink());
  assert.equal(await fs.readFile(opts.item(medium),'utf8'),'mine');
  await m.stop();
});

test('A failed 4B probe keeps the previously working local files and selection',async t=>{
  const opts=await legacyCache(t,large);
  const m=createManager(opts);
  const s=await m.start();
  assert.equal(s.storage.phase,'kept');
  assert.equal(s.checks[large].phase,'invalid_reply');
  assert.equal(s.model,medium);
  assert.equal(await fs.readFile(opts.file,'utf8'),opts.previous);
  for(const name of [small,medium])assert.equal(await fs.readFile(opts.item(name),'utf8'),'mock');
  await m.stop();
});

test('4B does not remove working files if the new selection cannot be persisted',async t=>{
  const opts=await legacyCache(t);
  t.mock.method(fs,'rename',async()=>{throw Error('readonly');});
  const m=createManager(opts);
  const s=await m.start();
  assert.equal(s.storage.phase,'save_error');
  assert.equal(s.model,large);
  assert.equal(await fs.readFile(opts.file,'utf8'),opts.previous);
  for(const name of [small,medium])assert.equal(await fs.readFile(opts.item(name),'utf8'),'mock');
  await m.stop();
});

test('A host already using 4B still rechecks it before cleanup, then never falls back to a new download',async t=>{
  const opts=await legacyCache(t);
  await fs.writeFile(opts.file,JSON.stringify({...JSON.parse(opts.previous),selected:large}));
  const m=createManager(opts);
  assert.equal((await m.start()).storage.phase,'clean');
  await m.stop();
  const next=createManager({...opts,only4b:false,factory:opt=>{
    const instance=opts.factory(opt);
    instance.chat=async()=>'invalid';
    return instance;
  }});
  const state=await next.start();
  assert.equal(state.ready,false);
  assert.deepEqual(state.choices,[]);
  assert.equal(state.checks[large].phase,'invalid_reply');
  assert.deepEqual(opts.started,[large,large]);
  for(const name of [small,medium])await assert.rejects(fs.stat(opts.item(name)),{code:'ENOENT'});
  await next.stop();
});

test('A first-install test cannot inherit or overwrite an existing 4B-only deployment',async t=>{
  const live=await fs.mkdtemp(path.join(os.tmpdir(),'raptor-prior-cache-'));
  const original=runtime.CACHE;
  const file=path.join(live,'selection.json');
  const saved=JSON.stringify({selected:large,only4b:true,checks:{[large]:{phase:'passed',ms:630}}});
  await fs.writeFile(file,saved);
  await fs.writeFile(path.join(live,runtime.models[large].name),'existing-model');
  await fs.writeFile(path.join(live,'enabled'),small);
  runtime.CACHE=live;
  let local;
  try {
    local=await localEnv(t,{AI_LOCAL_AUTO:'true'});
    assert.notEqual(runtime.CACHE,live);
    t.mock.method(global,'fetch',async()=>{throw Error('offline');});
    const started=[];
    t.mock.method(runtime,'createRuntime',({model,dir})=>{
      started.push({model,dir});
      const status=()=>({ready:true,phase:'ready',model,threads:1});
      return {status,start:async()=>status(),stop:async()=>{},chat:async()=>'42'};
    });
    assert.equal((await local.start()).model,small);
    assert.deepEqual(started,[{model:small,dir:runtime.CACHE}]);
    assert.equal(await fs.readFile(file,'utf8'),saved);
    assert.equal(await fs.readFile(path.join(live,runtime.models[large].name),'utf8'),'existing-model');
  } finally {
    t.after(()=>{runtime.CACHE=original;});
    await fs.rm(live,{recursive:true,force:true});
  }
});

test('4B recovers from low memory without loading a smaller model or interrupting a reply',async t=>{
  const opts=await fixtures(t);
  const timers=[],original=global.setTimeout;
  t.mock.method(global,'setTimeout',(fn,ms,...args)=>{
    if(ms<60000)return original(fn,ms,...args);
    timers.push({fn,ms});return {unref(){}};
  });
  let tries=0,finish;
  const m=createManager({...opts,only4b:true,factory:opt=>{
    assert.equal(opt.model,large);
    const worker=opts.factory(opt);
    if(++tries<=4)worker.start=async()=>({ready:false,phase:'memory'});
    const chat=worker.chat;
    worker.chat=msg=>msg[0].role==='user'?chat(msg):new Promise(r=>{finish=r;});
    return worker;
  }});
  t.after(()=>m.stop());
  await m.start();
  for(const delay of [60000,120000,240000,300000]){
    assert.equal(m.status().phase,'memory');
    assert.ok(m.status().retryAt>Date.now());
    await m.start();
    assert.equal(timers.length,1);
    const timer=timers.shift();
    assert.equal(timer.ms,delay);
    timer.fn();
    await m.start();
  }
  assert.equal(m.status().ready,true);
  assert.equal(m.status().retryAt,null);
  const reply=m.chat([{role:'system',content:'question'}]);
  assert.equal(m.restart(),false);
  finish('answer');
  assert.equal(await reply,'answer');
  assert.equal(m.restart(),true);
  assert.equal(m.restart(),false);
  assert.equal((await m.start()).ready,true);
  assert.deepEqual(opts.started,[large,large]);
  assert.equal(timers.length,0);
});

test('4B will not loop when physical RAM is insufficient',async t=>{
  const opts=await fixtures(t);
  const m=createManager({...opts,only4b:true,factory:opt=>({...opts.factory(opt),
    start:async()=>({ready:false,phase:'memory_capacity'})})});
  const state=await m.start();
  assert.equal(state.phase,'memory_capacity');
  assert.equal(state.retryAt,null);
  await m.stop();
});
