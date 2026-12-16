// Chỉ cung cấp số liệu tổng hợp cho chủ bot. Không chuyển log, tên máy hay URL Git ra web.
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {promisify}=require('node:util');
const exec=promisify(require('node:child_process').execFile);
const root=path.resolve(__dirname,'../..');
const current=require('../../package.json').version;
const MiB=1024**2;
const short=id=>/^[a-f0-9]{7,40}$/.test(id||'')?id.slice(0,8):null;
async function read(name){
  try{return (await fs.readFile(path.join(root,'.git/raptor-auto',name),'utf8')).trim();}catch{return '';}
}
async function command(bin,args){
  try{
    const {stdout}=await exec(bin,args,{cwd:root,timeout:4000,maxBuffer:2*MiB,
      env:{PATH:'/usr/local/bin:/usr/bin:/bin',LC_ALL:'C.UTF-8',GIT_OPTIONAL_LOCKS:'0'}});
    return stdout.trim();
  }catch{return '';}
}
function reason(line){
  if(/ENOSPC|No space left/i.test(line))return 'Ổ đĩa không đủ chỗ trống';
  if(/npm test thất bại|not ok \d+|✖|failing tests|# fail [1-9]/i.test(line))return 'Kiểm thử không đạt';
  if(/npm ci thất bại/i.test(line))return 'Không cài được thư viện';
  if(/git fetch thất bại|Could not resolve host/i.test(line))return 'Không tải được dữ liệu từ GitHub';
  if(/Discord chưa sẵn sàng|không kết nối Discord/i.test(line))return 'Bot chưa kết nối lại Discord';
  if(/thay đổi cục bộ|HEAD thay đổi/i.test(line))return 'Thư mục cài đặt đã thay đổi';
  if(/khôi phục RAPTOR|khởi động lại bản trước/i.test(line))return 'Đã khôi phục phiên bản trước';
  if(/thất bại|failed to start bot-raptor-update|failed with result|lỗi cập nhật/i.test(line))return 'Dịch vụ cập nhật báo lỗi';
  return null;
}
function parseJournal(raw){
  const history=[];
  let run={},lastCheck=null,failedRun=false;
  for(const line of raw.split('\n')){
    const ts=line.match(/^(\d{10})(?:\.\d+)?\s+/);
    if(!ts)continue;
    const at=Number(ts[1])*1000;
    if(/Starting bot-raptor-update\.service|Starting RAPTOR - check GitHub/i.test(line))run={};
    lastCheck=at;
    if(/Finished bot-raptor-update\.service|Finished RAPTOR - check GitHub/i.test(line))failedRun=false;
    const next=line.match(/Kiểm tra [0-9a-f]{7,40} → ([0-9a-f]{7,40})/i);
    if(next)run={revision:short(next[1])};
    const ok=line.match(/RAPTOR (\d+\.\d+\.\d+) đã kết nối Discord · ([a-f0-9]{7,40})/);
    if(ok){
      history.unshift({at,revision:short(ok[2]),version:ok[1],ok:true});
      failedRun=false;run={};continue;
    }
    const why=reason(line);
    if(why && (!run.reason || run.reason==='Dịch vụ cập nhật báo lỗi'))run.reason=why;
    if(/Failed to start bot-raptor-update|Failed with result|Failed to start RAPTOR|Main process exited|status=1\/FAILURE/i.test(line) && !run.recorded){
      history.unshift({at,revision:run.revision||null,ok:false,reason:run.reason||'Dịch vụ cập nhật báo lỗi'});
      failedRun=true;run.recorded=true;
    }
  }
  return {history:history.slice(0,6),lastCheck,failedRun};
}
function updateState({local,remote,version,failed,pending,journal,timer}){
  const {history,lastCheck,failedRun}=parseJournal(journal);
  const head=short(local),target=short(remote);
  const blocked=target && remote===failed && local!==remote;
  const last=history[0];
  let state='unknown',error=null;
  if(blocked){
    state='blocked';
    error=history.find(r=>!r.ok && r.revision===target)?.reason || 'Bản cập nhật bị chặn sau một lần lỗi';
  }else if(pending)state='installing';
  else if(head && target)state=remote===local?'current':'waiting';
  if(state==='current' && version && version!==current){
    state='unknown';
    error='Phiên bản bot đang chạy khác với mã trên đĩa';
  }
  if(failedRun && last && !last.ok && (!last.revision || last.revision===target) && !error){
    error=last.reason;
    if(state==='current')state='unknown';
  }
  return {current,head,target,version:/^\d+\.\d+\.\d+$/.test(version||'')?version:null,
    state,error,history,lastCheck,timer};
}
let updates;
async function readUpdates(){
  if(updates?.until>Date.now())return updates.promise;
  const git=args=>command('git',args);
  const promise=(async()=>{
    const [local,remote,failed,pending,journal,timer]=await Promise.all([
      git(['rev-parse','HEAD']),git(['rev-parse','refs/remotes/origin/main']),
      read('failed'),read('pending.json'),
      command('journalctl',['--no-pager','-u','bot-raptor-update.service','-o','short-unix','-n','2200']),
      command('systemctl',['show','bot-raptor-update.timer','-p','ActiveState','--value'])
    ]);
    let version=null;
    if(/^[a-f0-9]{40}$/.test(remote)){
      try{version=JSON.parse(await git(['show',remote+':package.json'])).version;}catch{}
    }
    return updateState({local,remote,version,failed,pending,journal,timer:timer?timer==='active':null});
  })();
  updates={promise,until:Date.now()+30_000};
  return promise;
}
function cpuTicks(){
  let total=0,idle=0;
  for(const {times} of os.cpus()){
    total+=Object.values(times).reduce((a,b)=>a+b,0);
    idle+=times.idle;
  }
  return {total,idle};
}
let sample;
async function resources(){
  if(sample?.until>Date.now())return sample.promise;
  const promise=(async()=>{
    const a=cpuTicks();
    const [mem,disk]=await Promise.all([
      fs.readFile('/proc/meminfo','utf8').catch(()=>''),fs.statfs(root).catch(()=>null),
      new Promise(resolve=>setTimeout(resolve,350))
    ]);
    const b=cpuTicks(),elapsed=b.total-a.total;
    const total=Number(mem.match(/^MemTotal:\s+(\d+)/m)?.[1])/1024;
    const available=Number(mem.match(/^MemAvailable:\s+(\d+)/m)?.[1])/1024;
    return {cpu:elapsed>0?Math.min(100,Math.max(0,Math.round(100*(1-(b.idle-a.idle)/elapsed)))):null,
      ram:total>0 && available>=0?{total:Math.round(total),available:Math.round(available)}:null,
      disk:disk?.blocks?{total:Math.floor(disk.blocks*disk.bsize/MiB),available:Math.floor(disk.bavail*disk.bsize/MiB)}:null};
  })();
  sample={promise,until:Date.now()+4000};
  return promise;
}
function warnings({ram,disk},update){
  const warnings=[];
  if(update.error)warnings.push('Cập nhật GitHub gặp lỗi. '+update.error+'.');
  if(update.timer===false)warnings.push('Bộ hẹn giờ cập nhật chưa hoạt động.');
  if(ram && ram.available<Math.max(512,ram.total*0.1))warnings.push('RAM khả dụng thấp, còn '+ram.available+' MiB.');
  if(disk && disk.available<Math.max(1024,disk.total*0.1))warnings.push('Ổ đĩa sắp đầy, còn '+disk.available+' MiB trống.');
  return warnings;
}
async function snapshot(){
  const local=require('./aiLocal');
  const [system,update]=await Promise.all([resources(),readUpdates()]);
  const work=require('./aiChat').workload();
  const ai=local.health();
  const state=await local.status();
  return {system,update,warnings:warnings(system,update),work,ai:{
    model:state.model,phase:state.phase||ai.status,ready:state.ready,retryAt:state.retryAt||null,
    canRestart:local.canRestart() && !work.active && !work.waiting
  }};
}
module.exports={snapshot,parseJournal,updateState,warnings};
