const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { existsSync } = require('node:fs');
const express = require('express');
const db = require('../src/db');
const role = require('../src/utils/roleBoards');
const { describe, themes, reactionError } = require('../src/utils/roleView');
const style = require('../src/utils/messageStyle');
const { buildWelcome } = require('../src/utils/welcome');
const { setupEmbed } = require('../src/utils/tickets');

const logo='https://example.org/dino.webp', banner='https://example.org/welcome.png';
const look={logo,banner,color:'#ff009d',footer:'RAPTOR'};
const guild={name:'RAPTOR',id:'123',memberCount:186};
const member={guild,toString:()=>'<@12345>',user:{username:'Minh',tag:'Minh',createdTimestamp:1600000000000,displayAvatarURL:()=>logo}};
const board={id:'a'.repeat(24),name:'Game',theme:'arcade',items:[{roleId:'1',label:'DJ',emoji:'🎧',note:'Chọn nhạc'}],
  channelId:'99',messageId:'88'};

test('Image links, opt-in text formatting, and the Discord welcome preset',async()=>{
  for(const value of ['file:///bad','javascript:bad','https://','https://a:b@example.org','data:image/svg+xml,x','https://a/'+ 'x'.repeat(1000),{}]){
    assert.equal(style.validImage(value),false);
    assert.equal(style.clean({logo:value}),null);
  }
  assert.deepEqual(style.clean({...look,other:'bad'}),look);
  assert.deepEqual(style.content('hello',{}),{content:'hello'});
  assert.equal(style.content('hello',look).embeds[0].toJSON().image.url,banner);
  const welcome=await buildWelcome(member,{imageUrl:logo,cardEnabled:false,color:look.color,bannerRainbow:true,roleChannelId:'22'});
  const em=welcome.embed.toJSON();
  assert.equal(em.color,0xff009d);
  assert.match(em.description,/<@12345>.*RAPTOR/s);
  assert.match(em.description,/186th/);
  assert.match(em.description,/<#22>/);
  assert.equal(em.thumbnail.url,logo);
  assert.equal(em.image.url,'attachment://rainbow.png');
  assert.equal(welcome.files.length,1);
  assert.ok(existsSync(welcome.files[0].attachment));
  const ticket=setupEmbed({ticketPanelImageUrl:logo,ticketLook:{banner,footer:'Ticket'}}).toJSON();
  assert.equal(ticket.image.url,banner);
  assert.equal(ticket.thumbnail.url,logo);
  assert.equal(ticket.footer.text,'Ticket');
});

test('Role layouts respect Discord limits, support legacy IDs, notes, emoji fallback and custom art',()=>{
  assert.equal(reactionError({...board,display:'reactions'}),null);
  assert.ok(reactionError({display:'reactions',items:[{emoji:'<:x:123>'},{emoji:'<a:y:123>'}]}));
  assert.ok(reactionError({display:'reactions',items:[{}]}));
  for(const {value:theme} of themes){
    for(const n of [1,12,13,16,17,20,21,25]){
      const items=Array.from({length:n},(_,i)=>({...board.items[0],roleId:String(i+1)}));
      const data=role.buildPanel({...board,theme,items},guild);
      assert.ok(existsSync(data.files[0].attachment));
      const rows=data.components.map(r=>r.toJSON().components);
      assert.ok(rows.length<=5 && rows.every(r=>r.length<=5));
      assert.equal(rows.flat().filter(c=>c.custom_id.startsWith('rpb:')).length,n);
      assert.equal(rows.flat().some(c=>c.custom_id==='rpi:'+board.id),theme!=='classic'&&n<=20);
    }
  }
  const old=role.buildPanel({...board,theme:undefined},guild,{attach:false});
  assert.equal(old.files.length,0);
  assert.equal(old.components[0].toJSON().components[0].custom_id,'rpb:'+board.id+':1');
  const config={...board,display:'select',exclusive:true,look,requiredRoleId:'7',description:'{server} · {roles}'};
  const view=role.buildPanel(config,guild,{withEmoji:false});
  const menu=view.components[0].toJSON().components[0];
  assert.equal(menu.max_values,1);
  assert.equal(menu.options[0].description,'Chọn nhạc');
  assert.equal(menu.options[0].emoji,undefined);
  assert.equal(view.files.length,0);
  assert.equal(view.embeds[0].toJSON().image.url,banner);
  assert.match(describe(config,guild).description,/RAPTOR.*Chọn nhạc.*<@&7>/s);
});

test('Role choice uses updated member, checks stale message and returns private status',async t=>{
  const cfg={...board,items:[...board.items,{roleId:'2',label:'Mod'}],maxPicks:2};
  t.mock.method(db,'isMongo',()=>true);
  t.mock.method(db.RoleBoard,'findOne',()=>({lean:async()=>cfg}));
  const memberWith=ids=>({roles:{cache:new Set(ids),add:async r=>memberWith([...ids,r.id]),
    remove:async r=>memberWith(ids.filter(id=>id!==(r.id||r)))}});
  const g={...guild,roles:{fetch:async id=>({id,position:id==='3'?5:1})},members:{me:{permissions:{has:()=>true},roles:{highest:{position:4}}}}};
  let reply,flags;
  const i={guild:g,guildId:g.id,channelId:'99',message:{id:'88'},customId:'rpi:'+board.id,member:memberWith(['1']),
    deferReply:async opt=>{flags=opt.flags;},editReply:async opt=>{reply=opt.content;}};
  await role.handleChoice(i);
  assert.equal(flags,64);
  assert.match(reply,/<@&1>/);
  i.customId='rps:'+board.id;
  i.values=['1','2'];
  await role.handleChoice(i);
  assert.match(reply,/Đã bỏ.*Đã nhận/s);
  i.message.id='stale';
  await role.handleChoice(i);
  assert.match(reply,/bảng mới nhất/);
  const denied=async (config,item)=>assert.equal((await role.toggleBoardRole(g,i.member,config,item)).action,'denied');
  await denied(cfg,{roleId:'3'});
  await denied({...cfg,maxPicks:1},{roleId:'2'});
  await denied({...cfg,requiredRoleId:'7'},{roleId:'2'});
  i.member.roles.remove=async()=>{throw Error('Discord permission');};
  await denied(cfg,{roleId:'1'});
  await denied({...cfg,exclusive:true},{roleId:'2'});
});

test('Role panel updates one existing message and does not repost on failed reads',async()=>{
  let edits=0,posts=0;
  const previous={id:board.messageId,edit:async d=>{++edits;assert.equal(d.files.length,0);return previous;}};
  const channel={isTextBased:()=>true,permissionsFor:()=>({has:()=>false}),
    messages:{fetch:async()=>previous},send:async()=>{posts++;}};
  const client={guilds:{fetch:async()=>({...guild,channels:{fetch:async()=>channel}})}};
  await role.renderBoard(client,guild.id,board);
  channel.messages.fetch=async()=>{throw Error('network');};
  await assert.rejects(role.renderBoard(client,guild.id,board),/network/);
  assert.equal(edits,1);
  assert.equal(posts,0);
});

// Dùng schema MongoDB và discord.js thật, thay kết nối ra ngoài bằng dữ liệu trong bộ nhớ.
test('Dashboard routes persist styles separately, validate links and send only on explicit tests',async t=>{
  t.mock.method(db,'isMongo',()=>true);
  t.mock.method(db.AiBridgeItem,'countDocuments',async()=>0);
  for(const model of [db.WelcomeSettings,db.GoodbyeSettings,db.GuildSettings,db.LogSettings,db.AnnounceSettings,
    db.StatsSettings,db.LeaderboardSettings]){
    let doc={guildId:guild.id};
    t.mock.method(model,'findOne',()=>({lean:async()=>structuredClone(doc)}));
    t.mock.method(model,'updateOne',async (filter,update)=>{
      doc=new model({...doc,...update.$set}).toObject();
    });
  }
  const app=express(),sent=[];
  const ch={id:'99',isTextBased:()=>true,permissionsFor:()=>({has:()=>true}),
    send:async payload=>{sent.push(payload);return {id:'88',react:async()=>{}};}};
  const g={...guild,members:{fetch:async id=>id?member:new Map([['12345',member]])},channels:{fetch:async()=>ch}};
  const dash=require('../src/dashboard');
  dash.setClient({guilds:{cache:new Map([[g.id,g]]),fetch:async()=>g}});
  t.after(()=>dash.setClient(null));
  app.use((req,res,next)=>{req.session={user:{id:'12345',username:'Minh',guilds:[{id:g.id,permissions:'32'}]}};next();});
  dash.mount(app);
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  async function call(path,body,status=200,method=body?'PUT':'GET'){
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/dashboard/api/guilds/123/'+path,
      {method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const text=await r.text();
    assert.equal(r.status,status,path+' '+text.slice(0,160));
    return JSON.parse(text);
  }
  const fields={levelLook:look,ticketLook:look,automodLook:look,giveawayLook:look,starboardLook:look};
  await call('settings',fields);
  await call('settings',{xpMin:10});
  const stored=await call('settings');
  for(const field of Object.keys(fields))assert.deepEqual(stored[field],look,field);
  for(const key of ['tempvoice','logs','leaderboard','stats','announce','socialfeed','scamfilter','aichat']){
    await call(key,{look});
    assert.deepEqual((await call(key)).look,look,key);
  }
  await call('settings',{ticketLook:{banner:'data:bad'}},400);
  await call('welcome',{imageUrl:'https://'},400);
  await call('embed/send',{embed:{thumbnail:'javascript:bad'}},400,'POST');
  await call('welcome',{channelId:'99',imageUrl:logo,bannerUrl:banner,look:{footer:'Mới vào'},welcomeText:'Chào {member}'});
  await call('goodbye',{channelId:'99',imageUrl:logo,look:{banner,footer:'Tạm biệt'}});
  assert.equal(sent.length,0);
  for (const [key,footer] of [['welcome','Mới vào'],['goodbye','Tạm biệt']]){
    assert.equal((await call(key)).look.footer,footer);
    await call(key+'/test',{},200,'POST');
    const em=sent.at(-1).embeds[0].toJSON();
    assert.equal(em.footer.text,footer);
    assert.equal(em.image.url,banner);
    assert.equal(em.thumbnail.url,logo);
  }
  assert.equal(sent.length,2);
  const edits=[];
  ch.messages={fetch:async()=>({id:'88',edit:async payload=>edits.push(payload)})};
  await call('stats',{boardChannelId:'99',look});
  await call('stats/board/post',{},200,'POST');
  await call('stats',{boardChannelId:'99',look:{...look,footer:'Mới'}});
  await call('stats/board/post',{},200,'POST');
  assert.equal(sent.length,3);
  assert.equal(edits.length,1);
  assert.equal(edits[0].embeds[0].toJSON().footer.text,'Mới');
  await call('stats',{boardChannelId:'100'});
  assert.equal((await call('stats')).boardMessageId,null);
  const news={channelId:'99',text:'Trang 1\n---\nTrang 2',idx:1,look};
  assert.equal((await call('announce',news)).posted,true);
  assert.equal(sent.at(-1).embeds[0].toJSON().description,'Trang 2');
  ch.messages.fetch=async()=>{throw Error('network');};
  assert.equal((await call('announce',news)).posted,false);
  assert.equal(sent.length,4);

  await call('goodbye',{look:{}});
  assert.ok(!(await call('goodbye')).look);
});


test('Website serves fonts and scenes, guards pages and preserves 100+ valid command choices',async t=>{
  const dash=require('../src/dashboard');
  const config=require('../src/config');
  const originalId=config.clientId;
  config.clientId='987';
  const app=express(), gs=require('../src/utils/guildSettings');
  let ready=true,failed=false;
  let saved={starboard:{enabled:false,emoji:'★',channelId:'99'}};
  t.mock.method(gs,'getGuildSettings',async(gid,opts)=>{
    assert.equal(opts.strict,true);
    if(failed)throw Error('unavailable');
    return saved;
  });
  t.mock.method(gs,'saveGuildSettings',async(gid,patch)=>{saved={...saved,...patch};});
  t.mock.method(require('../src/utils/tickets'),'listTickets',async()=>({}));
  t.mock.method(role,'listBoards',async()=>[]);
  t.mock.method(require('../src/utils/levels'),'getLeaderboard',async()=>[]);
  t.mock.method(require('../src/utils/activity'),'list',async()=>[]);
  const g={...guild,channels:{fetch:async()=>new Map()},roles:{fetch:async()=>new Map()},members:{}};
  const names=Array.from({length:121},(_,i)=>'cmd'+i);
  let membershipRequests=0;
  dash.setClient({isReady:()=>ready,guilds:{
    cache:new Map([[g.id,g]]),fetch:async id=>{membershipRequests++;return id===g.id?g:null;},
  },commands:new Map(names.map(name=>[name,{data:{name}}]))});
  t.after(()=>{dash.setClient(null);config.clientId=originalId;});
  app.use((req,res,next)=>{
    if(!req.query.guest)req.session={user:{id:'12345',username:'Minh',
      guilds:[{id:g.id,permissions:'32'},{id:'456',permissions:'32'}]}};
    next();
  });
  dash.mount(app);
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  const request=(path,body,method='PUT')=>fetch('http://127.0.0.1:'+server.address().port+'/dashboard'+path,{
    redirect:'manual',method:body?method:'GET',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  });
  assert.equal((await request('?open=1&guest=1')).headers.get('location'),'/dashboard/login');
  assert.equal((await request('/123')).status,200);
  for(const path of ['/456','/777','/123?guest=1'])assert.equal((await request(path)).headers.get('location'),'/dashboard');
  const page=await request('');
  assert.equal(page.headers.get('cache-control'),'private, no-store');
  assert.match(await page.text(),/data-state="in" href="\/dashboard\/123"/);
  ready=false;
  const before=membershipRequests;
  const pending=await (await request('/api/me')).json();
  assert.equal(membershipRequests,before);
  assert.deepEqual(pending.guilds.map(g=>[g.bot,g.inviteUrl]),[[null,null],[null,null]]);
  ready=true;
  const me=await (await request('/api/me')).json();
  assert.equal(me.guilds[0].bot,true);
  assert.equal(me.guilds[0].inviteUrl,null);
  const invite=new URL(me.guilds[1].inviteUrl);
  assert.equal(invite.hostname,'discord.com');
  assert.equal(invite.searchParams.get('guild_id'),'456');
  assert.equal(invite.searchParams.get('disable_guild_select'),'true');
  assert.equal(invite.searchParams.get('client_id'),'987');
  assert.equal((await request('/fonts/invalid.ttf')).status,404);
  for(const asset of ['fonts/Inter.ttf','fonts/InterBold.ttf','fonts/Barlow.ttf',
    'music-art/arcade','music-art/rain','music-art/tokyo','music-art/sakura','music-art/gaming']){
    const r=await request('/'+asset);
    assert.equal(r.status,200,asset);
    assert.ok((await r.arrayBuffer()).byteLength>1024);
  }
  const {loadImage}=require('@napi-rs/canvas');
  for(const [path,kind,width] of [['music-art/tokyo?size=mobile','webp',600],['music-art/arcade?size=thumb','webp',160],['logo.jpg?size=icon','jpeg',96]]){
    const [r,second]=await Promise.all([request('/'+path),request('/'+path)]);
    assert.equal(r.status,200);
    assert.equal(r.headers.get('content-type'),'image/'+kind);
    assert.match(r.headers.get('cache-control'),/max-age=/);
    const bytes=Buffer.from(await r.arrayBuffer());
    assert.equal((await loadImage(bytes)).width,width);
    assert.deepEqual(bytes,Buffer.from(await second.arrayBuffer()));
    const original=await request('/'+path.split('?')[0]);
    assert.ok(bytes.length<(await original.arrayBuffer()).byteLength/2);
  }
  assert.equal((await request('/music-art/unknown?size=mobile')).status,404);
  const root='/api/guilds/123/';
  for(ready of [true,false])assert.equal((await (await request(root+'overview')).json()).bot.ready,ready);
  const toggle=body=>request(root+'overview/toggles',body,'POST');
  assert.equal((await toggle({key:'starboard',value:'false'})).status,400);
  assert.equal((await toggle({key:'starboard',value:true})).status,200);
  assert.deepEqual(saved.starboard,{enabled:true,emoji:'★',channelId:'99'});
  assert.equal((await request(root+'commands',{disabled:[...names,'cmd1','unknown']})).status,200);
  assert.deepEqual(saved.disabledCommands,names);
  assert.equal((await request(root+'commands',{})).status,400);
  failed=true;
  assert.equal((await request(root+'commands')).status,503);
  assert.equal((await toggle({key:'starboard',value:false})).status,503);
  assert.equal(saved.starboard.enabled,true);
  assert.deepEqual(saved.disabledCommands,names);
});
