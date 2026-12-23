'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {clean, retire, status} = require('../src/migrations/retireAiCache');

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'raptor-remove-')));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const dir = path.join(root,'cache');
  fs.mkdirSync(dir,{mode:0o700});
  const file = name=>path.join(dir,name);
  const write = (name,content)=>fs.writeFileSync(file(name),content,{mode:0o600});
  const read = name=>fs.readFileSync(file(name),'utf8');
  write('enabled','qwen3:0.6b');
  write('selection.json',JSON.stringify({selected:'qwen3:4b-instruct',only4b:true,checks:{}}));
  write('qwen3-4b.gguf','test model');
  const asset = name=>{
    const body = fs.readFileSync(file(name));
    return {name,size:body.length,digest:crypto.createHash('sha256').update(body).digest('hex')};
  };
  const weights = asset('qwen3-4b.gguf');
  return {root,dir,file,write,read,weights,asset};
}

test('remove verified weights and extracted runtime, preserve data outside cache, idempotent',async t=>{
  const {dir,file,write,read,weights,asset}=fixture(t);
  write('../wallet','unchanged');
  const temp=file('bin-192-Ck3f5w');
  fs.mkdirSync(path.join(temp,'llama-b13372'),{recursive:true,mode:0o711});
  write('bin-192-Ck3f5w/llama-b13372/llama-server','test binary');
  write('bin-192-Ck3f5w/llama-b13372/libggml.so.1','test library');
  fs.symlinkSync('libggml.so.1',file('bin-192-Ck3f5w/llama-b13372/libggml.so'));
  execFileSync('tar',['-czf',file('runner.tar.gz'),'-C',temp,'llama-b13372']);
  const runtime=asset('runner.tar.gz');
  assert.deepEqual(await clean(dir,[weights,runtime]),{phase:'clean',removedBytes:weights.size+runtime.size});
  assert.equal(fs.existsSync(dir),false);
  assert.deepEqual(await clean(dir),{phase:'clean',removedBytes:0});
  assert.equal(read('../wallet'),'unchanged');
});

test('reject changed weights, hard links, symlinks, unrecognized files and unrelated temp dirs',async t=>{
  for(const kind of ['checksum','hard','link','user','directory']){
    const {dir,file,write,read,weights}=fixture(t);
    const target=file('qwen3-4b.gguf');
    if(kind==='checksum')write('qwen3-4b.gguf','test other');
    if(kind==='hard')fs.linkSync(target,file('../wallet'));
    if(kind==='link'){
      fs.renameSync(target,file('../wallet'));
      fs.symlinkSync(file('../wallet'),target);
    }
    if(kind==='user')write('custom.gguf','private');
    if(kind==='directory')fs.mkdirSync(file('bin-123-abcdef'));
    const result=await clean(dir,[weights]);
    assert.equal(result.phase,'incomplete');
    if(kind==='user')assert.equal(read('custom.gguf'),'private');
    else if(kind==='directory')assert.ok(fs.existsSync(file('bin-123-abcdef')));
    else assert.equal(read('qwen3-4b.gguf'),kind==='checksum'?'test other':'test model');
    assert.equal(read('enabled'),'qwen3:0.6b');
  }
});

test('skip unrecognized and redirected caches and never run a live migration from a test checkout',async t=>{
  const {dir,file,read,write,weights}=fixture(t);
  const link=file('../link');
  fs.symlinkSync(dir,link);
  assert.equal((await clean(link,[weights])).phase,'kept');
  write('selection.json','{}');
  assert.equal((await clean(dir,[weights])).phase,'kept');
  assert.equal(read(weights.name),'test model');
  delete process.env.INVOCATION_ID;
  await retire();
  assert.equal(status().phase,'skipped');
});
