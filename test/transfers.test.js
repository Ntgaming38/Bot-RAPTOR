const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path'), os = require('node:os'), fs = require('node:fs');
const { MessageFlags, Collection } = require('discord.js');
const { store, createStore } = require('../src/casino/store');
const game = require('../src/casino/game');
const money = require('../src/utils/currency');
const transfers = require('../src/casino/transfers');
const command = require('../src/commands/fun/chuyencoin');
const actions = require('../src/events/interactionCreate');
const settings = require('../src/utils/guildSettings');
const ui = require('../src/casino/interactions');
const board = require('../src/casino/board');
const flags = MessageFlags.Ephemeral;

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'raptor-transfer-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const db = createStore(dir, { isMongo: () => false });
  for (const key of ['read', 'update']) t.mock.method(store, key, db[key]);
  const st = {};
  t.mock.method(settings, 'getGuildSettings', async () => st);
  const guild = { id: '1', members: { fetch: async ({user,force}) => {
    assert.equal(force, true);
    return user === '6' ? null : { user: { id: user, username: 'Minh', bot: user === '5' } };
  } } };
  const client = { commands: new Map([['chuyencoin', command]]) };
  const calls = [];
  const send = async value => calls.push(value);
  async function run(customId, extra = {}) {
    const i = { client, guild, guildId: guild.id, user: {id:'7'}, customId,
      commandName: customId ? undefined : 'chuyencoin',
      message: {flags:{has: f => f === flags}}, isChatInputCommand: () => !customId,
      isModalSubmit: () => customId?.startsWith('pay:form:'),
      options: {getUser:()=>({id:'8'}),getInteger:()=>500},
      reply:send, followUp:send, showModal:async m=>send(m.toJSON()),
      async deferReply(data) { this.deferred=true; await send(data); },
      async deferUpdate() { this.deferred=true; },
      editReply:send, ...extra };
    await actions.execute(i, client);
    return calls.at(-1);
  }
  return { db, guild, st, calls, run };
}

test('player command previews privately, pays once, both wallets have receipts, no admin grant', async t => {
  const {db, run, calls} = fixture(t);
  assert.ok(command.data.toJSON().default_member_permissions == null);
  const view = await run();
  assert.equal(calls[0].flags, flags);
  assert.match(view.content, /500 Coin.*\n.*<@8>.*\n.*4\.500 Coin/);
  assert.deepEqual((await db.read('1')).users, {});
  const [yes, no] = view.components[0].toJSON().components.map(c=>c.custom_id);
  assert.ok(yes.length <= 100);
  await run(yes, {user:{id:'8'}});
  await run(yes, {message:{flags:{has:()=>false}}});
  assert.deepEqual((await db.read('1')).users, {});
  await Promise.all([run(yes),run(yes)]);
  await run(no);
  const state = await db.read('1');
  assert.equal(state.version, 1);
  assert.equal(state.users['7'].balance, 4500);
  assert.equal(state.users['8'].balance, 5500);
  assert.equal(state.prizeLog, undefined);
  assert.equal(state.users['7'].transfers[0].id, state.users['8'].transfers[0].id);
  assert.match(ui.walletView(state,'7',[],Date.now()).embeds[0].description, /Chuyển −500 Coin cho <@8>/);
  assert.match(ui.walletView(state,'8',[],Date.now()).embeds[0].description, /Nhận \+500 Coin từ <@7>/);
  assert.equal(calls.filter(p=>p.content?.includes('Đã chuyển')).length,1);
});

test('public and personal play boards place transfer next to history and open Discord user picker', async t => {
  const {run,db,st} = fixture(t);
  const s = game.initial();
  game.next(s,'2','3');
  for (const view of [await board.payload(s), await ui.personal(s,'7','1','2',Date.now()),
    await ui.personal(s,'7','1','4',Date.now(),true)]) {
    const rows=view.components.map(r=>r.toJSON().components);
    assert.ok(rows.every(items=>items.length<=5));
    const items=rows.find(row=>row.some(c=>c.label==='Lịch sử'));
    const next=items[items.findIndex(c=>c.label==='Lịch sử')+1];
    assert.equal(next.label,'Chuyển Coin');
    assert.equal(next.custom_id,'pay:open');
  }
  const modal=await run('pay:open',{message:{flags:{has:()=>false}}});
  assert.equal(modal.custom_id,'pay:form:7');
  assert.equal(modal.components[0].component.type,5);
  assert.equal((await run('rp:7:do:chuyencoin')).custom_id,modal.custom_id);
  const form=raw=>run(modal.custom_id,{fields:{
    getSelectedUsers:()=>new Collection([['8',{id:'8'}]]),getTextInputValue:()=>raw,
  }});
  for(const raw of ['1e3','5.5','-50','1 000']) assert.match((await form(raw)).content,/chữ số/);
  const view=await form('5000');
  const [yes,no]=view.components[0].toJSON().components.map(c=>c.custom_id);
  st.disabledCommands=['chuyencoin'];
  assert.match((await run(yes)).content,/Dashboard/);
  assert.match((await run('pay:open')).content,/Dashboard/);
  st.disabledCommands=[];
  assert.match((await run(no)).content,/Đã hủy/);
  assert.match((await run(yes)).content,/hết hạn/);
  assert.equal((await db.read('1')).version,0);
});

test('invalid participants, amounts and changed membership never move coins', async t => {
  const {guild,db} = fixture(t);
  for(const bad of [0,-1,1.5,NaN,Infinity,5001,'500',Number.MAX_SAFE_INTEGER+1])
    await assert.rejects(transfers.preview(guild,'7','8',bad),game.GameError);
  for(const uid of ['7','5','6','abc','08','',null,8])
    await assert.rejects(transfers.preview(guild,'7',uid,500),game.GameError);
  const tx=await transfers.preview(guild,'7','8',500);
  await assert.rejects(transfers.resolve({...guild,id:'2'},'7',tx.id,true),game.GameError);
  guild.members.fetch=async()=>null;
  await assert.rejects(transfers.resolve(guild,'7',tx.id,true),/server/);
  assert.deepEqual((await db.read('1')).users,{});
});

test('expiration, replacement and a concurrent spend invalidate old amounts', async t => {
  const {guild,db}=fixture(t);
  const old=await transfers.preview(guild,'7','8',3000);
  const fresh=await transfers.preview(guild,'7','9',4000);
  await assert.rejects(transfers.resolve(guild,'7',old.id,true),/hết hạn/);
  await money.spendCoins('1','7',2000);
  await assert.rejects(transfers.resolve(guild,'7',fresh.id,true),/Không đủ/);
  const next=await transfers.preview(guild,'7','8',3000);
  const clock=t.mock.method(Date,'now',()=>next.expires);
  await assert.rejects(transfers.resolve(guild,'7',next.id,true),/hết hạn/);
  clock.mock.restore();
  const s=await db.read('1');
  assert.equal(s.users['7'].balance,3000);
  assert.equal(s.users['8'],undefined);
  assert.equal(s.users['9'],undefined);
});

test('all available funds, custom label, simultaneous spend and reserved bets remain consistent', async t => {
  const {db,guild}=fixture(t);
  await db.update('1',s=>{
    s.config.currency='Xu';
    s.users['7']={balance:50001000};
    const r=game.next(s,'2','3');
    game.choose(s,r,'7','tai',1000,Date.now());
    game.choose(s,r,'8','xiu',1000,Date.now());
  });
  const sync=t.mock.method(require('../src/casino/service').service,'syncWallets',()=>{});
  const preview=await transfers.preview(guild,'7','8',50000000);
  assert.equal(preview.label,'Xu');
  assert.equal(preview.remaining,0);
  const done=await transfers.resolve(guild,'7',preview.id,true);
  assert.equal(done.balance,0);
  assert.equal(sync.mock.callCount(),1);
  assert.equal(sync.mock.calls[0].arguments[1].users['8'].balance,50004000);
  const s=await db.read('1');
  assert.equal(s.users['8'].balance,50004000);
  assert.equal(s.round.bets['7'].amount,1000);
  assert.equal(s.round.bets['8'].amount,1000);
  assert.equal(s.users['8'].week,undefined);
  const tx={id:'1',amount:50000000,sender:'8',recipient:'7',label:'Xu'};
  const results=await Promise.allSettled([money.transferCoins('1',tx), money.transferCoins('1',{...tx,id:'2',recipient:'9'})]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const end=await db.read('1');
  assert.equal(end.users['8'].balance,4000);
  assert.equal(end.users['7'].balance,50000000);
  assert.equal(end.users['9'],undefined);
});

test('recipient payout headroom, server currency and receipt replay are checked at commit', async t => {
  const {db,guild}=fixture(t);
  const tx=await transfers.preview(guild,'7','8',100);
  await db.update('1',s=>{
    s.users['8']={balance:Number.MAX_SAFE_INTEGER-500};
    const r=game.next(s,'2','3');
    game.choose(s,r,'8','xiu',450,Date.now());
  });
  await assert.rejects(transfers.resolve(guild,'7',tx.id,true),/người nhận/);
  assert.ok(!(await db.read('1')).users['7']);
  const args={id:'test',sender:'7',recipient:'9',amount:100,label:'Xu'};
  await assert.rejects(money.transferCoins('1',args),/đơn vị/);
  args.label='Coin';
  await money.transferCoins('1',args);
  await assert.rejects(money.transferCoins('1',args),/đã được xử lý/);
  assert.equal((await db.read('1')).users['7'].balance,4900);
});
