'use strict';
const path=require('node:path');
const {service,check,ERRORS}=require('./service');
const {render,setupPage}=require('./view');

function mountArk(app,getClient,ark=service){
  const wrap=fn=>async(req,res)=>{
    res.set({'Cache-Control':'private, no-store','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'});
    try{await fn(req,res);}
    catch(e){
      const key=e.arkCode||'failure';
      if(!res.headersSent)res.status(key==='denied'?403:key==='failure'?503:409).json({error:ERRORS[key]||ERRORS.failure});
    }
  };
  const access=(fn,owner=false,initial=false)=>wrap(async(req,res)=>{
    const user=req.session?.user?.id;
    if(!user)return res.status(401).json({error:'Đăng nhập Discord để tiếp tục.'});
    if(req.method!=='GET'&&req.method!=='HEAD'){
      check(req.is('application/json')&&req.get('x-raptor-ark')==='1','denied');
      const origin=req.get('origin');
      check(origin&&origin===req.protocol+'://'+req.get('host'),'denied');
    }
    if(initial&&!ark.pin){
      const choices=await ark.choices(getClient(),user);
      check(choices.length,'denied');
      if(initial==='setup' && (req.method==='GET'||req.method==='HEAD'))return res.type('html').send(setupPage(choices));
      return fn(req,res,'setup',user);
    }
    const role=await ark.webRole(getClient(),user);
    check(role&&(!owner||role==='owner'),'denied');
    return fn(req,res,role,user);
  });
  app.get('/dashboard/ark',access((req,res,role)=>res.type('html').send(render(role)),false,'setup'));
  app.get('/dashboard/ark/art.webp',access((req,res)=>res.sendFile(path.join(__dirname,'../../assets/ark/panorama.webp'),{cacheControl:false}),false,'art'));
  const api='/dashboard/api/ark';
  app.post(api+'/setup',access(async(req,res,role,user)=>{
    check(role==='setup','denied');
    const client=getClient();
    await ark.setup(client,user,req.body.guild);
    const {discord,registerSeparate}=require('./discord');
    if(ark===service)discord.start(client);
    let registered=true;
    try{await registerSeparate(client.rest,client.application.id,null,ark);}
    catch{registered=false;}
    res.json({ok:true,registered});
  },true,true));
  app.get(api+'/status',access((req,res,role)=>res.json(ark.view(role))));
  app.post(api+'/access',access(async(req,res)=>{
    res.json({grants:await ark.grant(getClient(),req.body.id,req.body.allow)});
  },true));
  app.post(api+'/action',access((req,res,role,user)=>{
    const r=ark.request(user,'web',req.body,req.body.confirm);
    res.status(r.queued?202:200).json(r);
  },true));
  app.post(api+'/pair',access((req,res)=>{
    const host=req.get('host');
    check(req.protocol==='https' && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+\.ts\.net$/i.test(host));
    const code=ark.beginPair();
    res.json({code:['ARK1','https://'+host,ark.pin.guild,ark.pin.owner,code].join('|'),seconds:300});
  },true));
  app.post(api+'/disconnect',access((req,res)=>{ark.disconnect();res.json({ok:true});},true));
  // Agent has an independent identity. A bot login cookie cannot impersonate
  // an agent, and the agent cannot submit a new action.
  for(const operation of ['pair','poll']){
    app.post('/ark-agent/v1/'+operation,wrap(async(req,res)=>{
      const m=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.get('authorization')||'');
      check(!!m&&req.is('application/json')&&req.secure,'denied');
      if(operation==='pair'){
        check(ark.pin&&req.body.guild===ark.pin.guild&&req.body.owner===ark.pin.owner,'denied');
        return res.json(ark.pair(m[1]));
      }
      res.json(await ark.poll(getClient(),m[1],req.body));
    }));
  }
}
module.exports={mountArk};
