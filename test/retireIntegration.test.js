'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {retire} = require('../src/migrations/retireIntegration');
const app='1'.repeat(18), guild='2'.repeat(18), owner='3'.repeat(18), cmd='4'.repeat(18);
const channel='5'.repeat(18), message='6'.repeat(18);
async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'retire-'));
  t.after(() => fs.rm(dir,{recursive:true,force:true}));
  const actions=[];
  const command={id:cmd,name:'ark',type:1,application_id:app,guild_id:guild};
  const board={channel,message};
  const state={owner,guild,board,grants:[owner],history:[],agent:'secret'};
  const file=path.join(dir,'ark.json');
  await fs.writeFile(file,JSON.stringify(state));
  const msg={id:message,author:{id:app},attachments:[{name:'ark-asa.jpg'}],delete:async()=>actions.push('board')};
  const client={user:{id:app},rest:{
    get:async()=>[command,{...command,name:'coin'},{...command,application_id:owner},{...command,type:2}],
    delete:async p=>actions.push(p)
  },channels:{fetch:async()=>({guildId:guild,messages:{fetch:async()=>msg}})}};
  return {dir,file,client,actions,msg};
}
test('Retire only our old guild slash and board once, preserving grants without credentials',async t=>{
  const {dir,file,client,actions}=await fixture(t);
  assert.equal(await retire(client,dir,{}),'clean');
  await assert.rejects(fs.access(file),{code:'ENOENT'});
  const archived=(await fs.readdir(dir)).find(n=>n.startsWith('archive-'));
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir,archived))),{guild,owner,grants:[owner],history:[]});
  client.rest.get=async()=>{throw Error('already done')};
  assert.equal(await retire(client,dir,{GUILD_ID:guild}),'clean');
  assert.deepEqual(actions,[`/applications/${app}/guilds/${guild}/commands/${cmd}`,'board']);
});
test('Never delete another bot’s board or lose state on incomplete cleanup',async t=>{
  const {dir,file,client,actions,msg}=await fixture(t);
  msg.author.id=owner;
  assert.equal(await retire(client,dir,{}),'pending');
  assert.ok(!actions.includes('board'));
  await fs.access(file);
});
test('Environment-only pins work, missing configuration makes no Discord calls',async t=>{
  const {dir,file,client,actions}=await fixture(t);
  await fs.unlink(file);
  assert.equal(await retire(client,dir,{}),'clean');
  assert.equal(actions.length,0);
  assert.equal(await retire(client,dir,{ARK_GUILD_ID:guild}),'clean');
  assert.equal(actions.length,1);
});
