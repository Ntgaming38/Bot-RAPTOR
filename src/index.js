'use strict';
const {Client,Events,GatewayIntentBits}=require('discord.js');
const {randomBytes}=require('node:crypto');
const express=require('express');
const session=require('express-session');
const path=require('node:path');

function config(env){
  const {ARK_BOT_TOKEN:token,ARK_CLIENT_ID:id,ARK_OWNER_ID:owner,ARK_GUILD_ID:guild,
    ARK_CLIENT_SECRET:secret,ARK_SESSION_SECRET:key,ARK_ORIGIN:origin,ARK_PORT}=env;
  if(!token?.trim() || ![id,owner,guild].every(x=>/^[1-9]\d{16,19}$/.test(x)))
    throw Error('Thiếu token hoặc ID riêng của bot ARK.');
  const port=Number(ARK_PORT||8798);
  if(origin && (!/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+\.ts\.net$/.test(origin) ||
       !secret || !key || key.length<32 || !Number.isInteger(port) || port<1 || port>65535))
    throw Error('Kiểm tra tên miền Tailscale, cổng, OAuth và khóa phiên ARK.');
  return {token,id,owner,guild,origin,secret,key,port};
}

function web(client,cfg,request=fetch){
  const {mountArk}=require('./ark/routes');
  const {service}=require('./ark/service');
  const app=express();
  const redirect_uri=cfg.origin+'/dashboard/callback';
  app.disable('x-powered-by');
  app.set('trust proxy','loopback');
  app.use((req,res,next)=>{
    if(!req.secure||'https://'+req.get('host')!==cfg.origin)return res.sendStatus(403);
    res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'});
    next();
  });
  app.use(express.json({limit:'128kb'}));
  app.use('/dashboard/fonts',express.static(path.join(__dirname,'../assets/music'),{index:false}));
  app.use('/dashboard',session({name:'__Host-ark',secret:cfg.key,resave:false,saveUninitialized:false,
    cookie:{secure:true,httpOnly:true,path:'/',sameSite:'lax',maxAge:8*3600000}}));
  app.get('/',(req,res)=>res.redirect('/dashboard'));
  app.get('/dashboard',async(req,res)=>{
    if(req.session.user){
      const role=await service.webRole(client,req.session.user.id).catch(()=>null);
      if(!role)return res.status(403).send('Bạn chưa có quyền xem hoặc bot chưa kết nối. <a href="/dashboard/logout">Đăng xuất</a>');
      return res.redirect('/dashboard/ark');
    }
    req.session.state=randomBytes(32).toString('hex');
    const params=new URLSearchParams({client_id:cfg.id,redirect_uri,response_type:'code',
      scope:'identify',state:req.session.state});
    res.redirect('https://discord.com/oauth2/authorize?'+params);
  });
  app.get('/dashboard/callback',async(req,res)=>{
    const {code,state}=req.query;
    if(!state||state!==req.session.state||!code||typeof code!=='string')return res.sendStatus(403);
    delete req.session.state;
    try{
      await new Promise((resolve,reject)=>req.session.save(err=>err?reject(err):resolve()));
      const r=await request('https://discord.com/api/v10/oauth2/token',{method:'POST',
        body:new URLSearchParams({client_id:cfg.id,client_secret:cfg.secret,grant_type:'authorization_code',
          code,redirect_uri}),signal:AbortSignal.timeout(10000)});
      if(!r.ok)return res.sendStatus(403);
      const {access_token}=await r.json();
      if(!access_token)return res.sendStatus(403);
      const me=await request('https://discord.com/api/v10/users/@me',{
        headers:{Authorization:'Bearer '+access_token},signal:AbortSignal.timeout(10000)});
      if(!me.ok)return res.sendStatus(403);
      const {id}=await me.json();
      if(!/^[1-9]\d{16,19}$/.test(id))return res.sendStatus(403);
      req.session.regenerate(err=>{
        if(err)return res.sendStatus(503);
        req.session.user={id};
        res.redirect('/dashboard');
      });
    }catch{return res.sendStatus(503);}
  });
  app.get('/dashboard/logout',(req,res)=>req.session.destroy(()=>{
    res.clearCookie('__Host-ark',{secure:true,path:'/'});
    res.send('Đã đăng xuất. <a href="/dashboard">Đăng nhập Discord</a>');
  }));
  mountArk(app,()=>client);
  app.use((err,req,res,next)=>res.sendStatus(err.status===413?413:400));
  return app;
}
async function main(){
  require('dotenv').config();
  const cfg=config(process.env);
  const {service}=require('./ark/service');
  const {discord,registerSeparate}=require('./ark/discord');
  if(service.pin?.guild!==cfg.guild || service.pin.owner!==cfg.owner)
    throw Error('Kiểm tra ID và tệp trạng thái ARK.');
  const client=new Client({intents:[GatewayIntentBits.Guilds]});
  client.once(Events.ClientReady,async()=>{
    try{
      if(client.user.id!==cfg.id || !client.guilds.cache.has(cfg.guild))
        throw Error('Sai ứng dụng hoặc server');
      await registerSeparate(client.rest,cfg.id,null,service);
      discord.start(client);
      client.on(Events.InteractionCreate,i=>{
        if(i.guildId===cfg.guild && ((i.isChatInputCommand()&&i.commandName==='ark')||
            i.customId?.startsWith('ark:'))) discord.handle(i,client).catch(()=>console.warn('Không trả lời được tương tác.'));
      });
      if(cfg.origin)web(client,cfg).listen(cfg.port,'127.0.0.1',()=>console.log('Dashboard ARK đã sẵn sàng.'));
      console.log('Bot ARK đã kết nối Discord.');
    }catch{
      console.error('Kiểm tra ID ứng dụng, server và quyền đăng ký lệnh.');
      client.destroy();
      process.exitCode=1;
    }
  });
  await client.login(cfg.token);
}
if(require.main===module)main().catch(()=>{console.error('Không khởi động được. Kiểm tra cấu hình riêng trong .env.');process.exitCode=1;});
module.exports={config,web};
