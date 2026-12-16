const {test}=require('node:test');
const assert=require('node:assert/strict');
const {updateState,warnings}=require('../src/utils/botOperations');
const local='a'.repeat(40),remote='b'.repeat(40);
const start='Starting bot-raptor-update.service - RAPTOR - check GitHub main and deploy tested changes...';
const done='Finished bot-raptor-update.service - RAPTOR - check GitHub main and deploy tested changes.';
const fail=['Main process exited, code=exited, status=1/FAILURE',"Failed with result 'exit-code'.",'Failed to start bot-raptor-update.service'];
const log=(...messages)=>messages.map((line,i)=>(1797447582+i)+'.003000 private-host service[1]: '+line).join('\n');

test('A blocked SHA retains its reason through subsequent no-op checks, no raw log is shared',()=>{
  const journal=log(start,'Kiểm tra aaaaaaaa → bbbbbbbb','npm test thất bại (1) confidential',...fail,start,done);
  const state=updateState({local,remote,version:'1.0.61',failed:remote,journal,timer:true});
  assert.equal(state.state,'blocked');
  assert.equal(state.history.length,1);
  assert.equal(state.history[0].revision,'bbbbbbbb');
  assert.equal(state.error,'Kiểm thử không đạt');
  assert.doesNotMatch(JSON.stringify(state),/private-host|confidential/);
  assert.match(warnings({},state)[0],/Kiểm thử/);
  const ok=updateState({local:remote,remote,failed:'',journal:journal+'\n'+log(start,'RAPTOR 1.0.61 đã kết nối Discord · bbbbbbbb',done)});
  assert.equal(ok.state,'current');
  assert.equal(ok.error,null);
  assert.equal(ok.history[0].version,'1.0.61');
  assert.equal(ok.history[1].ok,false);
});

test('Failed fetch cannot masquerade as current and a later successful check clears the alert',()=>{
  const lines=[start,'git fetch thất bại (128)',...fail];
  const state=updateState({local,remote:local,journal:log(...lines)});
  assert.equal(state.state,'unknown');
  assert.match(state.error,/GitHub/);
  const ok=updateState({local,remote:local,journal:log(...lines,start,done)});
  assert.equal(ok.error,null);
  assert.equal(ok.history.length,1);
  assert.equal(updateState({local,remote,journal:''}).state,'waiting');
  assert.equal(updateState({local,remote,pending:'{}',journal:''}).state,'installing');
  assert.equal(updateState({journal:''}).state,'unknown');
  const mismatch=updateState({local,remote:local,version:'0.0.1',journal:''});
  assert.equal(mismatch.state,'unknown');
  assert.match(mismatch.error,/trên đĩa/);
});

test('Meter warnings use available capacity and tolerate unavailable values',()=>{
  assert.deepEqual(warnings({},{timer:null}),[]);
  const system={ram:{available:700,total:7800},disk:{available:950,total:8000}};
  assert.equal(warnings(system,{timer:false}).length,3);
  system.ram.available=1024;
  system.disk.available=1400;
  assert.deepEqual(warnings(system,{timer:true}),[]);
});
