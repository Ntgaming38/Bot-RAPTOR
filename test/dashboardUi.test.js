const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
// jsdom được cài sẵn cùng simple-ytdl-core trong package-lock.
const { JSDOM } = require('jsdom');
const views = require('../src/dashboard/views');

const guild = {id:'123',name:'RAPTOR',memberCount:186};
const channelId='99';
const logo='https://example.org/logo.jpg', banner='https://example.org/banner.webp';
async function dashboard(t,options={}) {
  const writes=[], errors=[];
  const data = {
    aichat:options.aichat||{},
    botavatar:options.botavatar||{},
    meta:{guild,viewer:'Minh',channels:[{type:0,id:channelId,name:'welcome'}],
      roles:[{id:'22',name:'DJ'},{id:'23',name:'VIP'}],categories:[],voice:[]},
    'casino/lieng':{config:require('../src/lieng/game').defaults,channels:[{id:'98',name:'ban-lieng'}],currency:'Xu'},
    casino:{config:require('../src/casino/game').defaults,channels:[{id:'99',name:'gaming'}],admin:true,activity:[]},
    settings:{musicTheme:'tokyo',ticketLook:{footer:'Hỗ trợ 24/7'},musicLook:{logo}},
    logs:{types:[['join','Vào server']],toggles:{}},
    welcome:{channelId,cardEnabled:true},goodbye:{channelId,look:{banner}},
    announce:{channelId,text:'Chào {server}\n---\n{members} thành viên'},stats:{boardChannelId:channelId},
    roleboards:[{id:'b1',name:'Games',itemCount:1}],
    'roleboards/b1':{id:'b1',name:'Games',channelId,theme:'arcade',items:[{roleId:'22',label:'DJ',note:'Chọn nhạc'}]},
    temproles:[],commands:[
      {name:'play',description:'Phát nhạc',group:'nhạc',enabled:true},
      {name:'welcome',description:'Chào mừng',group:'Cộng đồng',enabled:false},
    ],
    overview:{guild,top:[],activity:[],bot:{ready:false,ping:36},toggles:{
      leveling:true,voicexp:true,starboard:false,antiraid:false,
    }},
    music:{musicTheme:'tokyo',queue:[],volume:75,playing:false,health:{}},
    'embed/templates':{templates:[{name:'Mẫu',data:{title:'Đã lưu',image:banner}}]},
  };
  const dom = new JSDOM(views.guild(guild.id,{username:'Minh'}),{
    url:'http://localhost/dashboard/123',runScripts:'dangerously',pretendToBeVisual:true,
    beforeParse(w){
      w.addEventListener('error',e=>errors.push(e.message));
      w.confirm=()=>false;
      w.HTMLCanvasElement.prototype.getContext=function(){
        return require('@napi-rs/canvas').createCanvas(this.width,this.height).getContext('2d');
      };
      w.fetch=async(path,opts={})=>{
        const key=path.split('/123/').pop();
        if(options.fail===key)return Response.json({error:'Unavailable'},{status:503});
        if(!opts.method || opts.method==='GET')return Response.json(data[key]||{});
        const body=opts.body?JSON.parse(opts.body):{};
        writes.push({key,body});
        if(opts.method==='PUT')data[key]={...data[key],...body};
        return Response.json({ok:true,posted:true});
      };
    },
  });
  const w=dom.window, doc=w.document;
  t.after(()=>w.close());
  const $=id=>doc.getElementById(id);
  const click=async id=>{$(id).click();await flush();};
  const input=async(id,value)=>{
    $(id).value=value;
    for(const event of ['input','change'])$(id).dispatchEvent(new w.Event(event,{bubbles:true}));
    await flush();
  };
  await flush();
  assert.doesNotMatch($('toast').textContent,/Lỗi tải|Chưa tải/);
  const check=()=>{assert.deepEqual(errors,[]);assert.equal($('errbox').textContent,'');};
  check();
  return {doc,$,click,input,writes,check,data};
}

test('Dashboard renders 21 categories, 18 message previews and a game preview without sending messages',async t=>{
  const {doc,$,click,writes,check}=await dashboard(t);
  const ids=[...doc.querySelectorAll('[id]')].map(el=>el.id);
  assert.deepEqual(ids.filter((id,i)=>ids.indexOf(id)!==i),[]);
  const links=doc.querySelectorAll('.side .nav[id]');
  assert.equal(links.length,21);
  for(const link of links){
    await click(link.id);
    for(const sub of doc.querySelectorAll('.switch-row button'))sub.click();
    if(link.id==='t-u')doc.querySelector('[data-pane="config"]').click();
    await flush();
    check();
  }
  assert.equal(doc.querySelectorAll('.sample').length,18);
  assert.match($('tx-image').src,/casino\/preview/);
  for(const sample of doc.querySelectorAll('.sample')){
    assert.ok(sample.querySelector('.message').textContent,sample.id);
    assert.ok(sample.querySelector('.sample-head span').textContent,sample.id);
    sample.querySelector('.sample-head button').click();
    assert.ok(sample.classList.contains('phone'));
  }
  assert.equal($('k-look-footer').value,'Hỗ trợ 24/7');
  assert.equal($('mx-look-logo').value,logo);
  assert.equal($('g-look-banner').value,banner);
  assert.deepEqual(writes,[]);
  check();
});

test('Guild page shows per-server avatar controls next to the nickname form', async t=>{
  const {doc,$,click,input,check}=await dashboard(t,{botavatar:{avatarUrl:null,globalAvatarUrl:logo,canEdit:true,isOwner:true,granted:false}});
  await click('t-nick');
  await flush();
  check();
  assert.equal($('av-form').style.display,'block');
  assert.equal($('av-preview').src,logo);
  assert.match($('av-state').textContent,/ảnh chung/);
  assert.ok($('av-link'));
  assert.ok($('av-file'));
  assert.ok($('av-save'));
  assert.ok($('av-clear'));
  await input('av-link',banner);
  await click('av-save');
  await flush();
  check();
  assert.match($('toast').textContent,/Đã đặt ảnh đại diện riêng/);
  assert.equal($('av-preview').src,banner);
  assert.match($('av-state').textContent,/ảnh riêng/);
  assert.equal($('av-link').value,'');
  await click('av-clear');
  await flush();
  check();
  assert.match($('toast').textContent,/Đã gỡ ảnh riêng/);
  assert.equal($('av-preview').src,logo);
  assert.match($('av-state').textContent,/ảnh chung/);
});

test('Welcome preview, rainbow preset, validation, saved test message and template selection', async t=>{
  const {doc,$,click,input,writes,check}=await dashboard(t);
  await click('t-w');
  assert.equal($('w-channel').closest('details'),null);
  assert.match($('w-pv').textContent,/Minh.*RAPTOR/);
  assert.match($('w-pv').textContent,/186/);
  await click('w-preset');
  assert.ok($('w-pv').querySelector('.stripe'));
  assert.equal($('w-pv').querySelector('.hello'),null);
  await input('w-desc','Xin chào {member} <b>nháp</b>');
  assert.match($('w-pv').textContent,/Xin chào @Minh <b>nháp<\/b>/);
  await input('w-image',logo);
  await input('w-look-footer','RAPTOR');
  await input('w-banner','javascript:alert(1)');
  await click('w-save');
  assert.equal($('w-banner').getAttribute('aria-invalid'),'true');
  assert.equal($('w-pv').querySelector('.big-art'),null);
  await input('w-banner',banner);
  assert.equal($('w-pv').querySelector('.big-art').src,banner);
  assert.equal($('w-pv').querySelector('.tiny-art').src,logo);
  assert.equal($('w-pv').querySelector('.stripe'),null);
  await click('w-test');
  assert.deepEqual(writes,[]);
  await click('w-save');
  assert.equal(writes[0].body.imageUrl,logo);
  assert.equal(writes[0].body.bannerUrl,banner);
  assert.equal(writes[0].body.color,'#ff009d');
  assert.equal(writes[0].body.look.footer,'RAPTOR');
  await click('w-test');
  assert.equal(writes[1].key,'welcome/test');
  await click('t-s');
  doc.querySelector('[aria-controls="p-a"]').click();
  doc.querySelector('#a-pv .sample-pages button:last-child').click();
  assert.match($('a-pv').textContent,/186 thành viên/);
  await click('t-embed');
  await input('e-tpl','0');
  assert.match($('e-pv').textContent,/Đã lưu/);
  await input('e-ch',channelId);
  await input('e-thumb','https://');
  await click('e-send');
  assert.equal(writes.length,2);
  check();
});

test('Role editor saves once and section-specific settings do not mix drafts',async t=>{
  const {$,click,input,writes,check}=await dashboard(t);
  await click('t-r');
  await input('r-display','select');
  await input('r-add-role','23');
  await input('r-add-note','Sự kiện riêng');
  await click('r-add');
  await input('r-look-banner',banner);
  assert.match($('r-pv').textContent,/Sự kiện riêng/);
  $('r-save').click();$('r-save').click();
  await flush();
  assert.equal(writes.length,1);
  assert.equal(writes[0].key,'roleboards/b1');
  assert.equal(writes[0].body.items.length,2);
  assert.equal(writes[0].body.look.banner,banner);
  await click('t-t');
  await input('k-look-banner',banner);
  await click('t-x');
  await input('x-look-logo',logo);
  await click('x-save');
  assert.equal(writes[1].body.levelLook.logo,logo);
  assert.ok(!('ticketLook' in writes[1].body));
  await click('t-t');
  await click('k-save');
  assert.equal(writes[2].body.ticketLook.banner,banner);
  assert.ok(!('xpMin' in writes[2].body));
  check();
});

test('Image edits stay with their category and are checked before posting a music board',async t=>{
  const {doc,$,click,input,writes,check}=await dashboard(t);
  for(const [nav,sub,k,field] of [
    ['am',null,'am','automodLook'],['v',null,'v','giveawayLook'],['set','basics','set','starboardLook'],
    ['set','social','sf','look'],['set','filter','scf','look'],['o',null,'o','look'],['voice',null,'tv','look'],
    ['x','l','l','look'],['s','a','a','look'],['g',null,'g','look'],['ai',null,'ai','look']
  ]) {
    await click('t-'+nav);
    if(sub)doc.querySelector('[aria-controls="p-'+sub+'"]').click();
    await input(k+'-look-banner',banner+'?'+k);
    assert.equal($(k+'-pv').querySelector('.big-art').src,banner+'?'+k);
    await click(k+'-save');
    assert.equal(writes.at(-1).body[field]?.banner,banner+'?'+k,k+' '+$('toast').textContent);
  }
  await click('t-u');
  doc.querySelector('[data-pane="config"]').click();
  await input('mx-look-banner',banner);
  await input('mx-channel',channelId);
  doc.defaultView.confirm=()=>true;
  const count=writes.length;
  await click('mx-setup');
  assert.equal(writes.length,count);
  assert.equal($('mx-channel').value,channelId);
  assert.match($('mx-note').textContent,/lưu cài đặt nhạc/);
  await click('u-save');
  assert.equal(writes.at(-1).body.musicLook.banner,banner);
  await click('mx-setup');
  assert.equal(writes.at(-1).key,'music/tools/board');
  check();
});

test('Server chooser shows avatar drafts without submitting profile changes',async t=>{
  const errors=[],requests=[];
  const dom=new JSDOM(views.home({username:'Minh'}),{
    url:'http://localhost/dashboard',runScripts:'dangerously',beforeParse(w){
      w.addEventListener('error',e=>errors.push(e.message));
      w.fetch=async(url,options={})=>{
        requests.push(options.method || 'GET');
        if(url.endsWith('/me'))return Response.json({guilds:[guild]});
        if(url.endsWith('/profile'))return Response.json({canEdit:true,username:'RAPTOR',avatarUrl:logo});
        return Response.json([]);
      };
    },
  });
  t.after(()=>dom.window.close());
  await flush();
  const w=dom.window,doc=w.document;
  const el=doc.getElementById('bp-avatar-url');
  el.value=banner;
  el.dispatchEvent(new w.Event('input'));
  assert.equal(doc.getElementById('bp-avatar').src,banner);
  assert.ok(doc.getElementById('list').textContent.includes('RAPTOR'));
  assert.equal(requests.every(m=>m==='GET'),true);
  assert.deepEqual(errors,[]);
});


test('Landing offers five switchable scenes without changing server settings',t=>{
  const dom=new JSDOM(views.landing('https://discord.com/oauth2/authorize?client_id=123&permissions=8'),{
    url:'https://example.org/',runScripts:'dangerously',
  });
  t.after(()=>dom.window.close());
  const doc=dom.window.document;
  assert.equal(doc.querySelector('.actions .ghost').getAttribute('href'),'/dashboard?open=1');
  assert.equal(doc.querySelectorAll('[data-bg]').length,5);
  assert.equal(doc.querySelectorAll('[data-bg] img[loading="lazy"][src$="?size=thumb"]').length,5);
  dom.window.matchMedia=()=>({matches:true});
  doc.getElementById('back').click();
  assert.equal(doc.querySelector('.scene').dataset.scene,'gaming');
  assert.match(doc.querySelector('.city').style.backgroundImage,/gaming\?size=mobile/);
  dom.window.matchMedia=()=>({matches:false});
  doc.getElementById('next').click();
  assert.equal(doc.querySelector('.scene').dataset.scene,'arcade');
  assert.doesNotMatch(doc.querySelector('.city').style.backgroundImage,/size=/);
  doc.querySelector('[data-bg=rain]').click();
  assert.equal(doc.querySelector('#scene-name').textContent,'Tokyo Rain');
  assert.equal(doc.querySelectorAll('[data-bg][aria-pressed=true]').length,1);
});

test('Server filters route to either a guild or its Discord invitation, with literal guild names',async t=>{
  const url='https://discord.com/oauth2/authorize?guild_id=456';
  const guilds=[{...guild,bot:true},{id:'456',name:'Đêm <b>Tokyo</b>',bot:false,inviteUrl:url}];
  const dom=new JSDOM(views.home({username:'Minh'}),{
    url:'http://localhost/dashboard',runScripts:'dangerously',beforeParse(w){
      w.fetch=async path=>Response.json(path.endsWith('/me')?{guilds}:{},{status:path.endsWith('/me')?200:403});
    },
  });
  t.after(()=>dom.window.close());
  const w=dom.window,doc=w.document;
  await flush();
  const results=()=>[...doc.querySelectorAll('#list a')].map(a=>a.getAttribute('href'));
  assert.deepEqual(results(),['/dashboard/123',url]);
  doc.querySelector('[data-filter="out"]').click();
  assert.deepEqual(results(),[url]);
  assert.match(doc.querySelector('#list').textContent,/Đêm <b>Tokyo<\/b>/);
  doc.querySelector('[data-filter=all]').click();
  const field=doc.getElementById('guild-search');
  field.value='dem';
  field.dispatchEvent(new w.Event('input'));
  assert.deepEqual(results(),[url]);
});

test('Keyboard search and drawer navigate without saving data',async t=>{
  const {doc,$,click,input,writes,check}=await dashboard(t);
  const key=(target,key,opts)=>target.dispatchEvent(new doc.defaultView.KeyboardEvent('keydown',{key,bubbles:true,...opts}));
  await click('mbar-btn');
  assert.equal($('mbar-btn').getAttribute('aria-expanded'),'true');
  key(doc,'Escape');
  assert.equal($('mbar-btn').getAttribute('aria-expanded'),'false');
  key(doc,'k',{ctrlKey:true});
  assert.equal(doc.activeElement,$('nav-search'));
  await input('nav-search','chao mung');
  assert.equal($('jump-list').firstChild.id,'jump-t-w');
  key($('nav-search'),'Enter');
  assert.equal($('t-w').getAttribute('aria-current'),'page');
  assert.equal($('jump-list').hidden,true);
  doc.querySelector('#ov-links [data-t="t-r"]').click();
  await flush();
  assert.equal($('t-r').getAttribute('aria-current'),'page');
  await click('rail-btn');
  assert.equal($('layout').classList.contains('rail'),true);
  assert.deepEqual(writes,[]);
  check();
});

test('Overview uses bot readiness and syncs only the saved switches in both directions',async t=>{
  const opts={};
  const {$,data,click,input,writes,check}=await dashboard(t,opts);
  const state=key=>$('ov-'+key).getAttribute('aria-checked');
  assert.equal($('ov-ready').textContent,'Bot chưa sẵn sàng');
  assert.equal($('ov-ping').textContent,'');
  data.overview.bot.ready=true;
  await click('ov-refresh');
  assert.equal($('ov-ready').textContent,'Bot trực tuyến');
  assert.equal($('ov-ping').textContent,'36 ms');
  await input('w-title','Bản nháp');
  for(const [key,field,expected] of [['leveling','x-on','0'],['voicexp','x-vc-on','0'],['starboard','sb-on',true],['antiraid','ar-on',true]]){
    await click('ov-'+key);
    const value=typeof expected==='boolean'?$(field).checked:$(field).value;
    assert.equal(value,expected);
    assert.equal(state(key),String(expected===true));
    assert.deepEqual(writes.at(-1),{key:'overview/toggles',body:{key,value:expected===true}});
  }
  await input('x-on','1');
  await click('x-save');
  assert.equal(state('leveling'),'true');
  assert.equal(state('starboard'),'true');
  assert.equal($('w-title').value,'Bản nháp');
  opts.fail='overview/toggles';
  await click('ov-leveling');
  assert.equal(state('leveling'),'true');
  assert.equal($('x-on').value,'1');
  assert.equal($('ov-leveling').disabled,false);
  check();
});

test('Command editor blocks an empty save on failed loading and retains filtered drafts',async t=>{
  const opts={fail:'commands'};
  const {doc,$,click,input,writes,check}=await dashboard(t,opts);
  await click('t-cmd');
  assert.equal($('cmd-save').disabled,true);
  assert.equal(doc.querySelector('.command-tools .impact'),null);
  await click('cmd-save');
  assert.deepEqual(writes,[]);
  delete opts.fail;
  doc.querySelector('#cmd-result button').click();
  await flush();
  assert.equal($('cmd-save').disabled,false);
  doc.querySelector('[data-n=play]').click();
  await input('cmd-search','chao mung');
  assert.equal(doc.querySelector('[data-n=play]').closest('label').hidden,true);
  assert.equal(doc.querySelector('[data-n=welcome]').closest('label').hidden,false);
  await click('t-ov');
  await click('t-cmd');
  await click('cmd-save');
  assert.deepEqual(writes,[{key:'commands',body:{disabled:['play','welcome']}}]);
  check();
});

test('Tài Xỉu shows the private wallet, previews giveaway totals and waits for confirmation',async t=>{
  const {doc,$,click,input,writes,check}=await dashboard(t);
  await click('t-casino');
  assert.equal($('tx-seconds').value,'59');
  assert.match($('tx-image').src,/seconds=59/);
  await input('tx-phase','personal');
  assert.match($('tx-image').src,/phase=personal/);
  assert.match($('tx-hint').textContent,/5\.000 Coin/);
  assert.match($('tx-keys').textContent,/Chữ lớn/);
  await input('tx-phase','large');
  assert.equal($('tx-image').hidden,true);
  assert.match($('tx-hint').textContent,/Lịch sử từ cũ đến mới/);
  assert.match($('tx-keys').textContent,/Xem ảnh/);
  await input('tx-phase','waiting');
  assert.equal($('tx-image').hidden,false);
  assert.doesNotMatch($('tx-keys').textContent,/Chữ lớn/);
  assert.equal($('tx-hint').textContent.split('\n')[0],'⏱️ Còn 59 giây');
  assert.ok([...$('tx-keys').querySelectorAll('.tx-green')].some(k=>k.textContent==='Điểm Danh'));
  await input('tx-channelId','99');
  await input('tx-kind','draw');
  await input('tx-destination','99');
  await input('tx-count','3');
  assert.match($('tx-award-preview').textContent,/1\.500 Coin/);
  await click('tx-save');
  await click('tx-award');
  assert.deepEqual(writes,[]);
  doc.defaultView.confirm=()=>true;
  await click('tx-save');
  await click('tx-award');
  assert.deepEqual(writes.map(w=>w.key),['casino','casino/prize']);
  assert.equal(writes[0].body.channelId,'99');
  assert.equal(writes[0].body.seconds,59);
  assert.equal(writes[1].body.count,3);
  assert.equal(writes[1].body.amount,500);
  check();
});

test('Level settings start off, preview the selected channel, and let an admin clear it',async t=>{
  const {$,click,input,writes,check}=await dashboard(t);
  await click('t-x');
  assert.equal($('x-on').value,'0');
  assert.equal($('x-channel').value,'');
  await input('x-on','1');
  await input('x-channel','99');
  assert.match($('x-pv').textContent,/welcome/);
  await click('x-save');
  assert.equal(writes.at(-1).body.levelEnabled,true);
  assert.equal(writes.at(-1).body.levelUpChannelId,'99');
  await input('x-channel','');
  await click('x-save');
  assert.equal(writes.at(-1).body.levelUpChannelId,null);
  check();
});

test('Bot owner can filter joined guilds by name or ID and refresh without management links',async t=>{
  let joined=[{id:'100',name:'Đêm <i>Hội</i>'},{id:'200',name:'Gaming'}];
  const dom=new JSDOM(views.home({username:'Minh'}),{
    url:'http://localhost/dashboard',runScripts:'dangerously',
    beforeParse(w){
      w.fetch=async path=>{
        if(path.endsWith('/me'))return Response.json({guilds:[],bot:{canListGuilds:true}});
        if(path.endsWith('/owner/guilds'))return Response.json({guilds:joined});
        return Response.json({},{status:403});
      };
    },
  });
  const w=dom.window,$=id=>w.document.getElementById(id);
  t.after(()=>w.close());
  await flush();
  assert.equal($('bot-guilds').hidden,false);
  assert.equal($('bot-guilds-count').textContent,'2');
  const rows=$('bot-guild-list'),search=$('bot-guild-search');
  assert.equal(rows.querySelector('i, a'),null);
  assert.equal($('list').querySelector('a'),null);
  search.value='hoi';
  search.dispatchEvent(new w.Event('input'));
  assert.equal(rows.querySelector('code').textContent,'100');
  assert.equal(rows.childElementCount,1);
  search.value='200';
  search.dispatchEvent(new w.Event('input'));
  assert.equal(rows.querySelector('b').textContent,'Gaming');
  joined=joined.slice(0,1);
  $('bot-guild-refresh').click();
  await flush();
  assert.equal($('bot-guilds-count').textContent,'1');
  assert.equal(rows.childElementCount,0);
});

test('Dashboard self-gift ignores stale IDs, confirms the full amount and previews large giveaways',async t=>{
  const {doc,$,click,input,writes,check}=await dashboard(t);
  await click('t-casino');
  assert.doesNotMatch($('tx-admin').textContent,/Ngân sách|10\.000/);
  await input('tx-recipient','999');
  await input('tx-kind','self');
  await input('tx-amount','50000000');
  assert.equal($('tx-to').hidden,true);
  assert.match($('tx-award-preview').textContent,/50\.000\.000 Coin cho chính bạn/);
  await click('tx-award');
  assert.equal(writes.length,0);
  doc.defaultView.confirm=()=>true;
  await click('tx-award');
  assert.equal(writes[0].key,'casino/prize');
  assert.equal(writes[0].body.type,'self');
  assert.equal(writes[0].body.amount,50_000_000);
  assert.equal(writes[0].body.recipient,undefined);
  await input('tx-kind','draw');
  await input('tx-count','4');
  assert.match($('tx-award-preview').textContent,/200\.000\.000 Coin/);
  await input('tx-amount','0.1');
  await click('tx-award');
  assert.equal(writes.length,1);
  check();
});

test('currency label in the check-in settings matches the live preview and its image',async t=>{
  const {$,doc,click,input,check}=await dashboard(t);
  await click('t-casino');
  await input('tx-currency','¥');
  assert.equal(new URL($('tx-image').src).searchParams.get('currency'),'¥');
  assert.equal(doc.querySelector('label[for="tx-base"]').textContent,'Số ¥ mỗi lần');
  assert.match($('tx-starting').textContent,/5\.000 ¥/);
  check();
});

test('AI is locked until the new VPS is configured, and there are no model controls',async t=>{
  const {doc,$,click,check}=await dashboard(t,{aichat:{enabled:true,local:{canInstall:true}}});
  await click('t-ai');
  assert.equal($('ai-on').checked,false);
  assert.equal($('ai-on').disabled,true);
  assert.match($('ai-keystate').textContent,/chưa cấu hình VPS AI/);
  assert.equal(doc.querySelector('#ai-provider,#ai-install,#ai-key,#ai-model,#ops-restart,#ai-apply,#ai-compare'),null);
  check();
});
test('Configured private VPS allows channel preferences but never accepts keys from a server',async t=>{
  const {doc,$,click,input,writes,check}=await dashboard(t,{aichat:{configured:true}});
  await click('t-ai');
  assert.equal($('ai-on').disabled,false);
  $('ai-on').click();
  await input('ai-channel','99');
  await input('ai-tone','playful');
  await click('ai-memory');
  assert.match($('ai-pv').textContent,/tám chuyện/);
  assert.match($('ai-pv').textContent,/welcome/);
  await click('ai-save');
  assert.equal(writes.at(-1).key,'aichat');
  const b=writes.at(-1).body;
  assert.equal(b.actions,true);assert.equal(b.memory,false);
  assert.equal(b.tone,'playful');assert.equal(b.provider,'vps');
  assert.equal(b.channelId,'99');assert.equal(b.enabled,true);
  assert.equal(doc.querySelector('#ai-key'),null);
  check();
});

test('Liêng has its own channel, placement, mode and unlimited BOTs without fund transfers',async t=>{
  const {doc,$,click,input,writes,check}=await dashboard(t);
  await click('t-lieng');
  assert.equal($('p-lieng').style.display,'block');
  assert.match($('lg-status').textContent,/Xu/);
  assert.match($('p-lieng').textContent,/tiền cược ảo không giới hạn/);
  assert.match($('p-lieng').textContent,/Chơi tiếp/);
  assert.match($('p-lieng').textContent,/30 giây mỗi lượt/);
  assert.match($('p-lieng').textContent,/tự chia lại sau 6 giây/);
  assert.match($('p-lieng').textContent,/Cược gợi ý khi mở bàn/);
  assert.equal(doc.querySelector('#lg-bank, #lg-amount, #lg-fund'),null);
  assert.match($('lg-note').textContent,/30 giây/);
  await input('lg-channelId','98');
  await input('lg-enabled','true');
  await input('lg-placement','pin');
  assert.match($('lg-note').textContent,/Ghim/);
  await click('lg-save');
  assert.equal(writes.length,0);
  doc.defaultView.confirm=()=>true;
  await click('lg-save');
  assert.deepEqual(writes[0],{key:'casino/lieng',body:{...require('../src/lieng/game').defaults,enabled:true,channelId:'98',placement:'pin'}});
  assert.equal(writes.length,1);
  await click('t-casino');
  assert.equal($('p-lieng').style.display,'none');
  check();
});

test('Chooser works before owner metadata, survives failed refresh and escapes guild names',async t=>{
  let fail;
  const pending=new Promise(resolve=>{fail=resolve;});
  const name='Hội </b><script>window.injected=true</script>';
  const html=views.home({username:'Minh'},[{...guild,name,bot:true,icon:'abc'},{id:'456',name:'Đêm',bot:false,inviteUrl:'https://discord.com/oauth2/authorize?guild_id=456&x=1'}]);
  assert.doesNotMatch(html,/Đang tải server/);
  const dom=new JSDOM(html,{
    url:'http://localhost/dashboard',runScripts:'dangerously',beforeParse(w){
      w.fetch=async path=>path.endsWith('/me')?pending:Response.json({},{status:403});
    },
  });
  t.after(()=>dom.window.close());
  const w=dom.window,doc=w.document;
  assert.equal(w.injected,undefined);
  assert.equal(doc.querySelector('#list b').textContent,name);
  assert.equal(doc.querySelector('#list img').getAttribute('loading'),'lazy');
  assert.equal(doc.querySelector('#list a').getAttribute('href'),'/dashboard/123');
  doc.querySelector('[data-filter=out]').click();
  assert.equal(doc.querySelector('#list a').href,'https://discord.com/oauth2/authorize?guild_id=456&x=1');
  fail(Response.json({},{status:503}));
  await flush();
  assert.equal(doc.querySelector('#guild-notice').hidden,false);
  assert.equal(doc.querySelector('#bot-guilds').hidden,true);
  doc.querySelector('[data-filter=all]').click();
  const field=doc.getElementById('guild-search');
  field.value='hoi';
  field.dispatchEvent(new w.Event('input'));
  assert.equal(doc.querySelectorAll('#list a').length,1);
  assert.equal(doc.querySelector('#list b').textContent,name);
});

test('Pending membership never offers an invitation and can be refreshed in place',async t=>{
  let ready=false;
  const initial=[{...guild,bot:null,inviteUrl:'https://discord.com/oauth2/authorize?guild_id=123'}];
  const dom=new JSDOM(views.home({username:'Minh'},initial),{
    url:'http://localhost/dashboard',runScripts:'dangerously',beforeParse(w){
      w.fetch=async path=>path.endsWith('/me')?Response.json({guilds:ready?[{...guild,bot:true}]:initial}):Response.json({},{status:403});
    },
  });
  t.after(()=>dom.window.close());
  await flush();
  const doc=dom.window.document;
  assert.equal(doc.querySelector('#list a[href]'),null);
  assert.equal(doc.querySelector('[data-filter=out] small').textContent,'0');
  assert.equal(doc.querySelector('#guild-notice').hidden,false);
  ready=true;
  doc.querySelector('#guild-notice button').click();
  await flush();
  assert.equal(doc.querySelector('#list a').getAttribute('href'),'/dashboard/123');
  assert.equal(doc.querySelector('#guild-notice').hidden,true);
});
