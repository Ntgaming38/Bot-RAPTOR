// Chạy thử từng mô hình bằng câu hỏi cố định. Không dùng tin nhắn Discord để đo.
const fs = require('node:fs');
const path = require('node:path');
const engine = require('./aiRuntime');
const os = require('node:os');
const BASE = engine.MODEL, MEDIUM = 'qwen3:1.7b', LARGE = 'qwen3:4b-instruct';
const options = [BASE, MEDIUM, LARGE];
const probe = [{role:'user',content:'Chỉ ghi số 42 bằng chữ số, không viết gì thêm.'}];

function managedInstall(root=path.join(__dirname,'../..')){
  return ['raptor-auto','raptor-update.cjs'].some(name=>fs.existsSync(path.join(root,'.git',name)));
}
function automatic(env=process.env, managed=managedInstall()) {
  if (env.AI_LOCAL_AUTO==='false' || env.AI_LOCAL_MODEL==='off') return false;
  if (env.AI_LOCAL_PRESET) return env.AI_LOCAL_PRESET==='compare';
  // AI_LOCAL_MODEL chọn Ollama. Chỉ AI_LOCAL_PRESET ghim mô hình llama.cpp.
  // Máy đã bật Qwen và trình cập nhật kiểm tra riêng RAM trống và đĩa cho từng bản.
  return managed;
}

// Chỉ chuyển bản đã cài trên VPS bot-raptor do trình cập nhật của dự án quản lý.
// Các máy khác giữ nguyên lựa chọn. Cấu hình ghim của chủ máy luôn được ưu tiên.
function migrateTo4B({host=os.hostname(), managed=managedInstall(), enabled=engine.enabled(), env=process.env}={}){
  return host==='bot-raptor' && managed && enabled && env.AI_LOCAL_AUTO!=='false' &&
    env.AI_LOCAL_MODEL!=='off' && (!env.AI_LOCAL_PRESET || env.AI_LOCAL_PRESET===LARGE);
}

async function pruneSmaller(dir, ready){
  let removedBytes=0, remaining=0;
  for(const name of [BASE,MEDIUM]){
    const asset=engine.models[name];
    const file=path.join(dir,asset.name);
    try {
      const stat=await fs.promises.lstat(file);
      // Chỉ xóa tệp thường đúng kích thước, đúng SHA và không bị đổi trong lúc đọc.
      if(!stat.isFile() || !await engine.verified(file,asset)){
        remaining++;
        continue;
      }
      const current=await fs.promises.lstat(file);
      if(!current.isFile() || current.dev!==stat.dev || current.ino!==stat.ino ||
        current.ctimeMs!==stat.ctimeMs || !ready()){
        remaining++;
        continue;
      }
      await fs.promises.unlink(file);
      removedBytes+=stat.size;
    } catch(e) {
      if(e.code!=='ENOENT')remaining++;
    }
  }
  return {mode:'4b-only',phase:remaining?'incomplete':'clean',removedBytes,remaining};
}

function createManager({dir=engine.CACHE, factory=engine.createRuntime, compare=false, preset='', only4b=false, report=()=>{}}={}) {
  let active, pending, task, retry, closed=false;
  let retryAt=null, failures=0;
  const busy=()=>!!(task || pending || running.size || closed);
  const checks={}, running=new Map();
  const file=path.join(dir,'selection.json');
  let selected=BASE, storage, committed=false;
  try {
    const data=JSON.parse(fs.readFileSync(file,'utf8'));
    committed=data.only4b===true && data.selected===LARGE;
    if(committed && !preset)only4b=true;
    if(options.includes(data.selected)) selected=data.selected;
    for(const name of [MEDIUM,LARGE]){
      const v=data.checks?.[name];
      if(v?.phase==='passed' && Number.isSafeInteger(v.ms) && v.ms>=0 && fs.existsSync(path.join(dir,engine.models[name].name)))
        checks[name]={phase:'passed',ms:v.ms};
    }
  } catch { /* Chưa từng nâng cấp hoặc chưa có bộ nhớ đệm. */ }
  if(only4b){
    delete checks[MEDIUM];
    delete checks[LARGE];
    storage={mode:'4b-only',phase:'checking'};
  }
  async function save(){
    const tmp=file+'.'+process.pid+'.tmp';
    await fs.promises.writeFile(tmp,JSON.stringify({selected,checks,...(only4b?{only4b:true}:{})}),{mode:0o600});
    await fs.promises.rename(tmp,file);
  }
  const usable = name => name===BASE || checks[name]?.phase==='passed';
  function status(){
    const state=active?.status() || {ready:false,phase:checks[LARGE]?.phase || 'checking',engine:'llama.cpp',model:only4b?LARGE:BASE};
    if(only4b)return {...state,retryAt:retryAt||state.retryAt||null,checks:{...checks},pending:pending?{...pending}:null,choices:state.ready?[state.model]:[],storage:{...storage}};
    return {...state,checks:{...checks},pending:pending?{...pending}:null,choices:options.filter(usable)};
  }
  function make(name) {
    return factory({dir,model:name,report:phase=>{
      if(pending?.model===name) pending.phase=phase;
      report(name,phase);
    }});
  }
  async function chat(messages,limit){
    const current=active;
    if(!current?.status().ready || closed)return '';
    const result=current.chat(messages,limit);
    running.set(result,current);
    try {return await result;} finally {running.delete(result);}
  }
  async function retire(old){
    if(!old)return;
    await Promise.allSettled([...running].filter(([,owner])=>owner===old).map(([p])=>p));
    await old.stop();
  }
  // Giao dịch chuyển mô hình không ngắt câu trả lời đang gửi.
  async function attempt(name,activate){
    if(closed || !options.includes(name) || active?.status().model===name) return false;
    pending={model:name,phase:'checking'};
    let candidate;
    try {
      candidate=make(name);
      const ready=await candidate.start();
      if(!ready.ready) throw Error(ready.phase);
      if(closed) return false;
      pending.phase='testing';
      const start=Date.now();
      const answer=await candidate.chat(probe,24);
      if(!/^\s*\**42\**[.!]?\s*$/.test(answer) || !candidate.status().ready) throw Error('invalid_reply');
      if(closed) return false;
      if(name!==BASE)checks[name]={phase:'passed',ms:Date.now()-start};
      if(activate){
        const old=active;
        active=candidate;
        candidate=null;
        selected=name;
        await retire(old);
      }
      return true;
    } catch(e) {
      const phase=['memory','memory_unknown','memory_capacity','disk','platform','directory','checksum','runner','download_error','timeout','invalid_reply'].includes(e.message)?e.message:'failed';
      if(name!==BASE)checks[name]={phase};
      report(name,phase);
      return false;
    } finally {
      await candidate?.stop();
      if(!only4b)await save().catch(()=>report(name,'save_error'));
      pending=null;
    }
  }
  function schedule4B(reason){
    if(closed || retry || !['memory','memory_unknown','download_error','timeout','failed','runner','invalid_reply'].includes(reason))return;
    const wait=Math.min(300_000,60_000*2**Math.min(failures++,3));
    retryAt=Date.now()+wait;
    retry=setTimeout(()=>{
      retry=null;
      retryAt=null;
      if(closed)return;
      if(busy()){schedule4B(reason);return;}
      task=boot4B().then(status).catch(()=>report(LARGE,'failed')).finally(()=>{task=null;});
    },wait);
    retry.unref();
  }
  async function boot4B(){
    // Chỉ ghi lựa chọn cố định sau khi bản 4B thật sự sinh đúng đáp án.
    if(!await attempt(LARGE,true)){
      storage.phase='kept';
      // Lần chuyển đầu thất bại: chỉ dùng lại tệp cũ đã xác minh, không tải thêm.
      if(!active && !committed && !closed && selected!==LARGE){
        const old=engine.models[selected];
        if(await engine.verified(path.join(dir,old.name),old).catch(()=>false))
          await attempt(selected,true);
      }
      schedule4B(checks[LARGE]?.phase);
      return;
    }
    failures=0;
    const ready=()=>!closed && active?.status().ready && active.status().model===LARGE;
    try {
      await save();
      storage.phase='cleaning';
      storage=await pruneSmaller(dir,ready);
      report(LARGE,storage.phase);
    } catch {
      storage.phase='save_error';
      report(LARGE,'save_error');
    }
  }
  async function boot(){
    if(only4b)return boot4B();
    const target=options.includes(preset)?preset:selected;
    // Khôi phục trực tiếp mô hình đã chọn. Chỉ tải thêm theo cấu hình rõ ràng hoặc lần nâng cấp đầu.
    if(target!==BASE && (usable(target) || target===preset)) await attempt(target,true);
    if(!active && !closed){
      active=make(BASE);
      if(!(await active.start()).ready)return;
    }
    if(!closed && compare){
      await runChecks();
      // Chỉ thử lại một lần sau khi Qwen rảnh có thể nhả bộ nhớ.
      if(!closed && Object.values(checks).some(v=>v.phase==='memory')){
        retry=setTimeout(()=>{
          if(!closed && !task && !running.size && active?.status().ready)
            task=runChecks(true).then(status).finally(()=>{task=null;});
        },150_000);
        retry.unref();
      }
    }
  }
  async function runChecks(retryMemory=false){
    const needed=name=>!usable(name) && (!retryMemory || checks[name]?.phase==='memory');
    if(needed(MEDIUM) && active?.status().model!==MEDIUM) await attempt(MEDIUM,active?.status().model===BASE);
    if(!closed && needed(LARGE) && active?.status().model!==LARGE) await attempt(LARGE,false);
  }
  function start(){
    if(!task && !active && !retry && !closed) task=boot().then(status).finally(()=>{task=null;});
    return task || Promise.resolve(status());
  }
  function select(name){
    if(only4b || closed || task || !options.includes(name) || !usable(name) || name===active?.status().model)return false;
    clearTimeout(retry);
    task=attempt(name,true).then(status).finally(()=>{task=null;});
    return true;
  }
  function compareModels(){
    if(only4b || closed || task || !active?.status().ready || (usable(MEDIUM) && usable(LARGE))) return false;
    clearTimeout(retry);
    task=runChecks().then(status).finally(()=>{task=null;});
    return true;
  }
  function restart(){
    if(busy())return false;
    clearTimeout(retry);
    retry=retryAt=null;
    failures=0;
    const old=active;
    active=null;
    if(only4b){
      delete checks[LARGE];
      storage={mode:'4b-only',phase:'checking'};
    }
    task=(async()=>{
      await retire(old);
      if(!closed)await boot();
    })().then(status).catch(()=>report(selected,'failed')).finally(()=>{task=null;});
    return true;
  }
  async function stop(){
    closed=true;
    clearTimeout(retry);
    await task;
    await retire(active);
    active=null;
  }
  return {status,start,select,chat,stop,compareModels,restart,busy};
}
module.exports={createManager,automatic,managedInstall,migrateTo4B};
