// Chạy thử từng mô hình bằng câu hỏi cố định. Không dùng tin nhắn Discord để đo.
const fs = require('node:fs');
const path = require('node:path');
const engine = require('./aiRuntime');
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

function createManager({dir=engine.CACHE, factory=engine.createRuntime, compare=false, preset='', report=()=>{}}={}) {
  let active, pending, task, retry, closed=false;
  const checks={}, running=new Map();
  const file=path.join(dir,'selection.json');
  let selected=BASE;
  try {
    const data=JSON.parse(fs.readFileSync(file,'utf8'));
    if(options.includes(data.selected)) selected=data.selected;
    for(const name of [MEDIUM,LARGE]){
      const v=data.checks?.[name];
      if(v?.phase==='passed' && Number.isSafeInteger(v.ms) && v.ms>=0 && fs.existsSync(path.join(dir,engine.models[name].name)))
        checks[name]={phase:'passed',ms:v.ms};
    }
  } catch { /* Chưa từng nâng cấp hoặc chưa có bộ nhớ đệm. */ }
  async function save(){
    const tmp=file+'.'+process.pid+'.tmp';
    await fs.promises.writeFile(tmp,JSON.stringify({selected,checks}),{mode:0o600});
    await fs.promises.rename(tmp,file);
  }
  const usable = name => name===BASE || checks[name]?.phase==='passed';
  function status(){
    const state=active?.status() || {ready:false,phase:'checking',engine:'llama.cpp',model:BASE};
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
    if(!current?.status().ready)return '';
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
      await save().catch(()=>report(name,'save_error'));
      pending=null;
    }
  }
  async function boot(){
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
    if(!task && !active && !closed) task=boot().then(status).finally(()=>{task=null;});
    return task || Promise.resolve(status());
  }
  function select(name){
    if(closed || task || !options.includes(name) || !usable(name) || name===active?.status().model)return false;
    clearTimeout(retry);
    task=attempt(name,true).then(status).finally(()=>{task=null;});
    return true;
  }
  function compareModels(){
    if(closed || task || !active?.status().ready || (usable(MEDIUM) && usable(LARGE))) return false;
    clearTimeout(retry);
    task=runChecks().then(status).finally(()=>{task=null;});
    return true;
  }
  async function stop(){
    closed=true;
    clearTimeout(retry);
    await task;
    await retire(active);
    active=null;
  }
  return {status,start,select,chat,stop,compareModels};
}
module.exports={createManager,automatic,managedInstall};
