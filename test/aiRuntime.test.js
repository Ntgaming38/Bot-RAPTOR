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

function localEnv(t, env={}){
  const filename=require.resolve('../src/utils/aiLocal');
  const original=process.env;
  process.env={...original,AI_LOCAL_MODEL:'qwen3:1.7b',AI_LOCAL_AUTO:'',...env};
  delete require.cache[filename];
  t.after(()=>{delete require.cache[filename]; process.env=original;});
  t.mock.method(runtime,'enabled',()=>false);
  return require(filename);
}

test('Dashboard reads and messages never install a model, owner activation only uses pinned local Qwen',async t=>{
  const local=localEnv(t);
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
  const local=localEnv(t,{AI_LOCAL_AUTO:'true'});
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
  const local=localEnv(t,{AI_LOCAL_AUTO:'true'});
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
