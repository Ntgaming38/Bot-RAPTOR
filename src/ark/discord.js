'use strict';
const {ActionRowBuilder,ButtonBuilder,ButtonStyle,SlashCommandBuilder,StringSelectMenuBuilder,
  MessageFlags,Routes,escapeMarkdown}=require('discord.js');
const {service,MAPS,ACTIONS,ERRORS,check,idle}=require('./service');
const {renderBoard}=require('./art');
const descriptions={panel:'Đặt bảng quản lý ARK tại kênh này',status:'Xem trạng thái máy chủ ARK',players:'Xem người chơi',mods:'Xem mod của bản đồ',settings:'Xem cài đặt máy chủ',...ACTIONS};
delete descriptions.toggle;
const slash=new SlashCommandBuilder().setName('ark').setDescription('Quản lý máy chủ ARK ASA');
for(const [key,label] of Object.entries(descriptions)){
  slash.addSubcommand(cmd=>{
    cmd.setName(key).setDescription(label);
    if(!['panel','status'].includes(key))cmd.addStringOption(o=>o.setName('map')
      .setDescription(key==='switch'?'Chọn bản đồ muốn chuyển tới':'Bản đồ').setRequired(true)
      .addChoices(...Object.entries(MAPS).map(([value,name])=>({value,name}))));
    return cmd;
  });
}

// The general command collection, help and global command list never contain /ark.
function scoped(body,scope,ark=service){
  const out=body.filter(c=>c.name!=='ark');
  if(ark.pin&&ark.pin.guild===scope)out.push(slash.toJSON());
  return out;
}
async function registerSeparate(rest,clientId,scope,ark=service){
  if(!ark.pin||scope===ark.pin.guild)return;
  await rest.post(Routes.applicationGuildCommands(clientId,ark.pin.guild),{body:slash.toJSON()});
}
const row=(...components)=>new ActionRowBuilder().addComponents(components);
function button(id,label,style=ButtonStyle.Secondary,disabled=false,emoji){
  const b=new ButtonBuilder().setCustomId('ark:'+id).setLabel(label).setStyle(style).setDisabled(disabled);
  return emoji?b.setEmoji(emoji):b;
}
const {Secondary,Primary,Success,Danger}=ButtonStyle;
function pick(v,id){
  return v.maps.find(m=>m.id===id)||v.maps.find(m=>m.state==='online')||v.maps[0];
}
function controls(v,id){
  const m=pick(v,id);
  if(!m||!v.fresh)return [];
  const other=v.maps.find(x=>x.id!==m.id);
  const menu=new StringSelectMenuBuilder().setCustomId('ark:select').setPlaceholder('Chọn bản đồ')
    .addOptions(v.maps.map(x=>({label:x.name,value:x.id,default:x===m})));
  const ready=m.state==='online'&&m.players!=null;
  const clear=ready&&!m.players.length;
  const btn=(key,label,style,off,emoji)=>button(key+':'+m.id,label,style,off,emoji);
  const busy=v.busy;
  return [row(menu),
    row(btn('save','Lưu game',Success,busy||!ready,'💾'),btn('backup','Sao lưu',Secondary,busy,'📦'),
        btn('switch','Đổi map',Primary,busy||!clear||!idle(other),'🔁')),
    row(btn('players','Người chơi',Secondary,false,'👥'),btn('mods','Mod',Secondary,false,'🧩'),
        btn('settings','Cài đặt',Secondary,false,'⚙️')),
    idle(m)?row(btn('start','Khởi động',Success,busy||!!(other&&!idle(other)),'▶️')):
      row(btn('restart','Khởi động lại',Secondary,busy||!clear,'🔄'),btn('stop','Dừng',Danger,busy||!clear,'⏹️'))];
}
const mentions={parse:[]};
async function payload(v,id){
  return {files:[{attachment:await renderBoard(v,id),name:'ark-asa.jpg',description:'ARK ASA Manager · The Island & Ragnarok'}],
    components:controls(v,id),allowedMentions:mentions};
}

function info(m,key){
  check(m,'offline');
  const title='**'+m.name+'**\n';
  if(key==='players')return title+(m.players?.length?m.players.map(x=>'• '+escapeMarkdown(x)).join('\n').slice(0,1800):m.players?'Chưa có người chơi.':'Chưa nhận được danh sách qua RCON.');
  if(key==='mods')return title+(m.mods.map(x=>(x.enabled?'🟢 ':'⚪ ')+x.id).join('\n')||'Không có mod.')+'\nBật/tắt từng mod trong Dashboard RAPTOR → Quản lý máy chủ ARK.';
  return title+(m.pve?'PvE':'PvP')+' · '+m.max+' chỗ · Steam '+(m.build||'—')+'\nAuto Manager '+(m.auto?'bật':'tắt')+
    '\nSao lưu gần nhất · '+(m.backup?new Date(m.backup).toLocaleString('vi-VN',{timeZone:'Asia/Tokyo'})+' JST':'—')+
    '\nMở Dashboard RAPTOR → Quản lý máy chủ ARK để xem chi tiết và cấp quyền.';
}
function errorMessage(e){return ERRORS[e?.arkCode]||'Không thực hiện được. Kiểm tra quyền gửi tin, đính kèm ảnh và đọc lịch sử của RAPTOR.';}
class DiscordArk{
  constructor(ark=service){this.ark=ark;this.updating=false;this.replies=new Map();}
  async edit(client,selected,requested){
    const a=this.ark,b=a.data.board;
    if(!a.pin||!b||this.updating)return false;
    this.updating=true;
    try{
      const g=client.guilds.cache.get(a.pin.guild);
      if(!g)return false;
      const channel=await g.channels.fetch(b.channel);
      check(channel?.guildId===a.pin.guild,'denied');
      const msg=await channel.messages.fetch(b.message);
      check(msg.author.id===client.user.id&&msg.id===b.message,'denied');
      const v=a.view(),id=selected||b.selected||pick(v)?.id;
      if(requested&&selected)check(v.maps.some(m=>m.id===selected));
      await msg.edit({...await payload(v,id),attachments:[]});
      if(a.data.board===b&&id&&b.selected!==id)a.persist({board:{...b,selected:id}});
      return true;
    }catch(e){
      if(e.code===10008&&a.data.board===b)a.persist({board:null});
      if(requested)throw e;
      return false;
    }finally{this.updating=false;}
  }
  async panel(i,client){
    const a=this.ark;
    check(i.channel?.guildId===a.pin.guild&&!this.updating,'busy');
    if(a.data.board){
      if(a.data.board.channel===i.channel.id){
        if(await this.edit(client,null,true))return 'Đã cập nhật bảng ARK.';
      }
      if(a.data.board)return 'Đã có bảng ARK trong <#'+a.data.board.channel+'>. Dùng lại bảng này để tránh chia sẻ nhầm kênh.';
    }
    this.updating=true;
    try{
      const v=a.view();
      check(v.paired,'offline');
      const selected=pick(v)?.id||'';
      const msg=await i.channel.send(await payload(v,selected));
      a.persist({board:{channel:i.channel.id,message:msg.id,selected}});
      return 'Đã đặt bảng ARK. Bảng sẽ tự làm mới mỗi 30 giây.';
    }finally{this.updating=false;}
  }
  async handle(i,client){
    const a=this.ark;
    const answer=(content,components=[])=>i.editReply({content,components,allowedMentions:mentions});
    try{
      if(!a.pin||i.guildId!==a.pin.guild||i.user.id!==a.pin.owner||!i.inGuild()){
        return await i.reply({content:ERRORS.denied,flags:MessageFlags.Ephemeral,allowedMentions:mentions});
      }
      await i.deferReply({flags:MessageFlags.Ephemeral});
      check(await a.member(client,i.user.id),'denied');
      const v=a.view('owner');
      const slashCall=i.isChatInputCommand();
      let [prefix,key,id]=String(i.customId||'').split(':');
      let task,nonce;
      if(slashCall){
        key=i.options.getSubcommand();id=i.options.getString('map');
        if(key==='panel')return await answer(await this.panel(i,client));
        if(key==='status'){
          const status=v.maps.map(m=>m.name+' · '+(m.state==='online'?'Đang chạy':idle(m)?'Đã dừng':'Chờ kiểm tra')+' · '+(m.players?.length??'—')+'/'+(m.max||'—')).join('\n');
          return await answer(status||ERRORS.offline);
        }
      }else if(key==='confirm'||key==='cancel'){
        const p=a.prompts.get(id);check(p&&p.expires>a.now(),'confirm');
        if(key==='cancel'){a.prompts.delete(id);return await answer('Đã hủy.');}
        task=p.task;nonce=id;
      }else{
        const board=a.data.board;
        check(prefix==='ark'&&board&&i.channelId===board.channel&&i.message?.id===board.message&&i.message?.author?.id===client.user.id,'denied');
        if(key==='select'){
          const next=i.values[0];
          check(v.maps.some(m=>m.id===next),'changed');
          check(await this.edit(client,next,true),'busy');
          return await answer('Đã chọn '+MAPS[next]+'. Chưa thay đổi map đang chạy.');
        }
        check(id===pick(v,board.selected)?.id,'changed');
      }
      if(!task){
        const m=v.maps.find(x=>x.id===id);
        if(['players','mods','settings'].includes(key))return await answer(info(m,key));
        check(m,'offline');
        task={action:key,map:m.id};
        if(key==='switch'){
          const other=v.maps.find(x=>x.id!==id);
          check(other,'changed');
          if(slashCall){task.map=other.id;task.target=m.id;}else task.target=other.id;
        }
      }
      const result=a.request(i.user.id,'discord',task,nonce);
      if(result.confirm){
        return await answer('Xác nhận **'+ACTIONS[task.action]+' · '+MAPS[task.map]+(task.target?' → '+MAPS[task.target]:'')+'**? Hết hạn sau 45 giây.',
          [row(button('confirm:'+result.confirm,'Xác nhận',Danger),button('cancel:'+result.confirm,'Hủy'))]);
      }
      this.replies.set(result.queued,{answer,at:Date.now()});
      await answer('Đã xếp yêu cầu **'+ACTIONS[task.action]+' · '+MAPS[task.map]+'**. Đang chờ VPS.');
    }catch(e){
      if(i.deferred)await answer(errorMessage(e)).catch(()=>{});
    }
  }
  start(client){
    if(!this.ark.pin||this.timer)return;
    let next=0;
    this.timer=setInterval(()=>{
      this.ark.expire();
      for(const [id,r] of this.replies){
        const h=this.ark.data.history.find(x=>x.id===id);
        if(!h||Date.now()-r.at>=14*60000){this.replies.delete(id);continue;}
        if(['failed','done'].includes(h.status)){
          this.replies.delete(id);
          r.answer('**'+ACTIONS[h.action]+' · '+MAPS[h.map]+'** — '+(h.status==='done'?'Hoàn tất.':ERRORS[h.error])).catch(()=>{});
          next=0;
        }
      }
      if(Date.now()>=next&&this.ark.data.board){
        next=Date.now()+30000;
        this.edit(client).catch(()=>{});
      }
    },3000);
    this.timer.unref();
  }
}
module.exports={DiscordArk,discord:new DiscordArk(),scoped,registerSeparate,controls,payload};
