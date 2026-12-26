'use strict';
// A single explicitly pinned Discord identity and guild. Never inherit RAPTOR's
// rename grants, Manage Guild, application team or guest-server ownership.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { PermissionFlagsBits } = require('discord.js');

const MAPS = Object.freeze({'ark-the-island':'The Island','ark-ragnarok':'Ragnarok'});
const ACTIONS = Object.freeze({save:'Lưu game',backup:'Sao lưu',start:'Khởi động',restart:'Khởi động lại',stop:'Dừng',switch:'Đổi map',toggle:'Đổi trạng thái mod'});
const RISK = new Set(['stop','restart','switch','toggle']);
const snow = value => typeof value === 'string' && /^[1-9][0-9]{16,19}$/.test(value);
const random = (n=32) => crypto.randomBytes(n).toString('base64url');
const hash = x => crypto.createHash('sha256').update(x).digest('hex');
const validToken = (input,digest) => typeof input==='string' && /^[\w-]{43}$/.test(input) &&
  typeof digest==='string' && digest.length===64 && crypto.timingSafeEqual(Buffer.from(hash(input)),Buffer.from(digest));
const idle = m => ['exited','dead','created','absent'].includes(m?.state);
const MAX_AGE = 90000;
const ERRORS = {
  denied:'Bạn không có quyền thực hiện thao tác này.', unavailable:'Không thể xác minh thành viên Discord.',
  busy:'Đang có tác vụ khác. Hãy chờ hoàn tất.', offline:'Chưa nhận được trạng thái mới từ VPS ARK.',
  invalid:'Dữ liệu không hợp lệ.', changed:'Trạng thái đã thay đổi. Hãy tải lại bảng.',
  occupied:'Map vẫn còn người chơi.', confirm:'Xác nhận đã hết hạn hoặc không khớp.',
  expired:'Yêu cầu đã hết hạn.', unknown:'Chưa xác nhận được kết quả. Kiểm tra trạng thái trước khi thử lại.',
  offlineMap:'Map chưa sẵn sàng.', conflict:'Đang có map khác chạy. Hãy dùng Đổi map.',
  save:'Lưu thế giới thất bại.', space:'Không đủ dung lượng trống.', cluster:'Kiểm tra cấu hình cụm luân phiên.',
  nosave:'Chưa có dữ liệu thế giới.', partialInstall:'Map chưa cài xong.', autoPaused:'Auto Manager đã tạm dừng.',
  rcon:'Chưa xác nhận được trạng thái qua RCON.', failure:'Tác vụ thất bại. Kiểm tra ARK ASA Manager.',
};
function check(ok,code='invalid') {
  if(!ok) throw Object.assign(new Error(ERRORS[code]||ERRORS.failure),{arkCode:code});
}
function pins(env=process.env) {
  const guild=(env.ARK_GUILD_ID||env.GUILD_ID||'').trim();
  const owner=(env.ARK_OWNER_ID||env.BOT_OWNER_ID||'').trim();
  return snow(guild)&&snow(owner)?{guild,owner}:null;
}
const num = x=>Number.isFinite(x)&&x>=0?Math.round(x*100)/100:null;
const clean = x=>typeof x==='string'?x.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,64):'';
function snapshot(raw) {
  check(raw&&Array.isArray(raw.maps)&&raw.maps.length<=2&&raw.metrics);
  const ids=new Set();
  const maps=raw.maps.map(m=>{
    check(m&&Object.hasOwn(MAPS,m.id)&&!ids.has(m.id));
    ids.add(m.id);
    const state=['online','running','exited','dead','created','absent','restarting','paused'].includes(m.state)?m.state:'error';
    const players=state==='online'&&Array.isArray(m.players)?m.players.slice(0,200).map(clean).filter(Boolean):null;
    const mods=(Array.isArray(m.mods)?m.mods:[]).filter(x=>x&&typeof x.id==='string'&&/^[1-9]\d{0,9}$/.test(x.id))
      .slice(0,60).map(x=>({id:x.id,enabled:x.enabled===true}));
    return {id:m.id,state,name:MAPS[m.id],players,max:num(m.max),mods,build:/^\d+$/.test(m.build)?String(m.build):'',
      auto:m.auto===true,pve:m.pve===true,backup:typeof m.backup==='string'&&Number.isFinite(Date.parse(m.backup))?new Date(m.backup).toISOString():null};
  });
  const metrics=Object.fromEntries(['cpu','ram','ramTotal','disk','diskTotal'].map(k=>[k,num(raw.metrics[k])]));
  return {maps:maps.sort((a,b)=>Object.keys(MAPS).indexOf(a.id)-Object.keys(MAPS).indexOf(b.id)),metrics};
}

class Ark {
  constructor({env=process.env,file=path.join(__dirname,'../../data/ark.json'),now=Date.now}={}) {
    this.pin=pins(env);
    this.configOwner=(env.ARK_OWNER_ID||env.BOT_OWNER_ID||'').trim();
    this.configGuild=(env.ARK_GUILD_ID||env.GUILD_ID||'').trim();
    this.setupAllowed=(!this.configOwner||snow(this.configOwner))&&(!this.configGuild||snow(this.configGuild));
    this.now=now;
    this.file=file;
    this.data={...this.pin,grants:[],history:[]};
    this.prompts=new Map();
    this.last=null;
    this.job=null;
    this.pairing=null;
    if(fs.existsSync(file)){
      try {
        const data=JSON.parse(fs.readFileSync(file,'utf8'));
        if(!this.pin && this.setupAllowed && data.setup===true && snow(data.owner)&&snow(data.guild)
            &&(!this.configOwner||this.configOwner===data.owner)&&(!this.configGuild||this.configGuild===data.guild)){
          this.pin={owner:data.owner,guild:data.guild};
        }
        if(this.pin && data.guild===this.pin.guild&&data.owner===this.pin.owner){
          if(!Array.isArray(data.grants)||!Array.isArray(data.history))throw Error('invalid');

          this.data=data;
          if(data.history[0]?.status==='running'||data.history[0]?.status==='queued'){
            Object.assign(data.history[0],{status:'failed',error:'unknown'});
          }
        }
      } catch {this.pin=null;this.setupAllowed=false;}
    }
  }
  persist(changes){
    const data={...this.data,...changes};
    fs.mkdirSync(path.dirname(this.file),{recursive:true,mode:0o700});
    const temp=this.file+'.'+random(8)+'.tmp';
    try{
      fs.writeFileSync(temp,JSON.stringify(data),{mode:0o600,flag:'wx'});
      fs.renameSync(temp,this.file);
      this.data=data;
    } finally {fs.rmSync(temp,{force:true});}
  }
  async trustedOwner(client,id){
    if(!snow(id)||!client?.isReady?.())return false;
    if(this.configOwner)return id===this.configOwner;
    try{
      const app=client.application;
      if(!app?.owner)await app?.fetch?.();
      return id===(app?.owner?.ownerId||app?.owner?.id);
    }catch{return false;}
  }
  async choices(client,id){
    if(this.pin||!this.setupAllowed||!await this.trustedOwner(client,id))return [];
    return [...client.guilds.cache.values()].filter(g=>snow(g.id)&&g.ownerId===id&&
      (!this.configGuild||this.configGuild===g.id)).map(g=>({id:g.id,name:g.name}));
  }
  async setup(client,id,guild){
    const options=await this.choices(client,id);
    check(snow(guild)&&options.some(g=>g.id===guild),'denied');
    const g=await client.guilds.fetch({guild,force:true});
    const m=await g.members.fetch({user:id,force:true,cache:false});
    check(!this.pin&&g.id===guild&&g.ownerId===id&&m?.id===id&&m.guild?.id===guild&&!m.user?.bot,'denied');
    this.persist({guild,owner:id,setup:true,grants:[],history:[],agent:null,board:null});
    this.pin={guild,owner:id};
  }
  async member(client,id) {
    if(!this.pin||!snow(id)||!client?.isReady?.())return null;
    if(!await this.trustedOwner(client,this.pin.owner))return null;
    const g=client.guilds?.cache?.get(this.pin.guild);
    if(!g||g.id!==this.pin.guild||(this.data.setup&&!this.configGuild&&g.ownerId!==this.pin.owner))return null;
    try{
      const m=await g.members.fetch({user:id,force:true,cache:false});
      return m?.id===id&&m.guild?.id===g.id&&!m.user?.bot?m:null;
    }catch{return null;}
  }
  async webRole(client,id){
    const m=await this.member(client,id);
    if(!m)return null;
    if(id===this.pin.owner)return 'owner';
    if(m.permissions?.has(PermissionFlagsBits.Administrator))return 'admin';
    return this.data.grants.includes(id)?'guest':null;
  }
  async grant(client,id,allow){
    check(snow(id)&&id!==this.pin.owner&&typeof allow==='boolean');
    if(allow)check(await this.member(client,id),'unavailable');
    const grants=new Set(this.data.grants);
    if(allow)grants.add(id);else grants.delete(id);
    check(grants.size<=100);
    this.persist({grants:[...grants]});
    return this.data.grants;
  }
  beginPair(){
    this.expire();
    check(!this.job,'busy');
    const code=random();
    this.pairing={digest:hash(code),expires:this.now()+300000};
    return code;
  }
  disconnect(){
    this.expire();
    check(!this.job,'busy');
    this.persist({agent:null});
    this.pairing=null;this.last=null;this.prompts.clear();
  }
  pair(code){
    this.expire();
    check(this.pin&&this.pairing?.expires>this.now()&&validToken(code,this.pairing.digest),'denied');
    check(!this.job,'busy');
    const token=random();
    this.persist({agent:hash(token)});
    this.pairing=null;this.last=null;this.prompts.clear();
    return {...this.pin,token};
  }
  expire(){
    const now=this.now();
    for(const [id,p] of this.prompts)if(p.expires<=now)this.prompts.delete(id);
    if(this.job&&this.job.deadline<=now)this.finish(false,this.job.status==='queued'?'expired':'unknown');
  }
  view(role='guest'){
    this.expire();
    const fresh=!!(this.last&&this.now()-this.last.at<MAX_AGE);
    const owner=role==='owner';
    return {role,paired:!!this.data.agent,fresh,at:this.last?.at||0,
      maps:fresh?this.last.maps:[],metrics:fresh?this.last.metrics:{},busy:!!this.job,
      ...(owner?{grants:this.data.grants,history:this.data.history.slice(0,15),board:!!this.data.board}:{})};
  }
  // Ignore every unrecognised property. Commands carry neither shell input nor
  // arbitrary RCON strings. Never trust a role supplied by the client.
  validate(q){
    check(q&&Object.hasOwn(ACTIONS,q.action)&&Object.hasOwn(MAPS,q.map));
    const v=this.view();
    check(v.fresh,'offline');
    check(!v.busy,'busy');
    const m=v.maps.find(x=>x.id===q.map);
    check(m,'changed');
    const other=v.maps.find(x=>x.id!==m.id);
    const task={action:q.action,map:m.id};
    if(q.action==='start'){
      check(idle(m),'changed');
      check(!other||idle(other),'conflict');
    }else if(q.action==='toggle'){
      const mod=m.mods.find(t=>t.id===q.modId);
      check(mod&&typeof q.enabled==='boolean'&&q.enabled!==mod.enabled,'changed');
      Object.assign(task,{modId:mod.id,enabled:q.enabled});
    }else if(q.action!=='backup'){
      check(m.state==='online'&&Array.isArray(m.players),'offlineMap');
      if(RISK.has(q.action))check(!m.players.length,'occupied');
      if(q.action==='switch'){
        check(other&&other.id===q.target&&idle(other),'changed');
        task.target=other.id;
      }
    }
    return task;
  }
  request(id,origin,q,confirmation){
    check(this.pin&&id===this.pin.owner&&['web','discord'].includes(origin),'denied');
    const task=this.validate(q);
    if(RISK.has(task.action)){
      const key=JSON.stringify({id,origin,task});
      if(!confirmation){
        if(this.prompts.size>=20)this.prompts.delete(this.prompts.keys().next().value);
        const nonce=random(12);
        this.prompts.set(nonce,{task,key,expires:this.now()+45000});
        return {confirm:nonce,task};
      }
      const p=this.prompts.get(confirmation);
      this.prompts.delete(confirmation);
      check(p&&p.key===key,'confirm');
    }
    const job={...task,id:random(12),actor:id,guild:this.pin.guild,origin,at:this.now(),status:'queued',deadline:this.now()+60000};
    this.persist({history:[job,...this.data.history].slice(0,80)});
    this.job=job;
    return {queued:job.id};
  }
  finish(ok,error){
    const job=this.job;
    if(!job)return;
    const result={...job,status:ok?'done':'failed',end:this.now()};
    if(!ok)result.error=Object.hasOwn(ERRORS,error)?error:'failure';
    this.persist({history:[result,...this.data.history.filter(h=>h.id!==job.id)].slice(0,80)});
    this.job=null;
    if(!ok&&error==='unknown')this.last=null;
  }
  async poll(client,token,body){
    check(this.pin&&validToken(token,this.data.agent),'denied');
    this.expire();
    if(body?.result?.id && this.job?.id===body.result.id && this.job.status==='running'){
      this.finish(body.result.ok===true,body.result.error);
      this.last=null;
    }
    if(body?.snapshot)this.last={...snapshot(body.snapshot),at:this.now()};
    const job=this.job;
    if(job?.status!=='queued'||!this.last)return {};
    const member=await this.member(client,job.actor);
    this.expire();
    check(validToken(token,this.data.agent),'denied');
    if(this.job!==job||job.status!=='queued')return {};
    if(!this.last||this.now()-this.last.at>=MAX_AGE){this.finish(false,'offline');return {};}
    if(!member||job.actor!==this.pin.owner||job.guild!==this.pin.guild){
      this.finish(false,'denied');return {};
    }
    const sent={...job,status:'running',deadline:this.now()+35*60*1000};
    this.persist({history:[sent,...this.data.history.filter(h=>h.id!==job.id)]});
    this.job=sent;
    return {job};
  }
}
const service=new Ark();
module.exports={Ark,service,MAPS,ACTIONS,RISK,ERRORS,snow,check,pins,idle,snapshot};
