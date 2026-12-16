// Dừng bot và sao lưu trước khi chuyển. --data-dir luôn chọn JSON ở thư mục chỉ định.
// Ghi biên nhận ngay trong lần cộng Coin để có thể tiếp tục nếu bị ngắt trước khi xóa credits.
const fs = require('node:fs');
const path = require('node:path');
const {parseArgs} = require('node:util');
const {writeJsonAtomic} = require('../src/utils/jsonStore');
const game = require('../src/casino/game');

function inspect(state, userId, credits) {
  const user = state.users[userId];
  const before = user?.balance ?? game.startingBalance;
  const receipt = user?.migratedCredits;
  if (receipt != null && receipt !== credits) throw Error('Biên nhận khác nguồn credits. Cần đối chiếu bản sao lưu.');
  const after = receipt == null ? before + credits : before;
  const bet = state.round?.phase === 'result' ? 0 : (state.round?.bets?.[userId]?.amount ?? 0);
  if (!Number.isSafeInteger(before) || before < 0 || !Number.isSafeInteger(after + 2*bet)) {
    throw Error('Số dư vượt giới hạn lưu trữ.');
  }
  return {before, after, credited:receipt != null};
}

async function transfer({entries,store,clear,dry,log=console.log}) {
  const fmt = n=>n.toLocaleString('vi-VN');
  if (!entries.length) return log('Không còn credits nào > 0 để chuyển.');
  let total=0, moved=0, amount=0;
  for (const {guildId,userId,credits} of entries) {
    if (![guildId,userId].every(id=>typeof id==='string' && /^\d{1,20}$/.test(id)) ||
        !Number.isSafeInteger(credits) || credits<=0 || !Number.isSafeInteger(total+credits)) {
      throw Error('Dữ liệu credits không hợp lệ.');
    }
    total+=credits;
  }
  log('Tìm thấy '+entries.length+' người có credits, tổng '+fmt(total)+' credits.');
  const day=game.periods(Date.now()).day;
  for (const entry of entries) {
    const {guildId,userId,credits}=entry;
    let info;
    if (dry) info=inspect(await store.read(guildId),userId,credits);
    else {
      await store.update(guildId,state=>{
        info=inspect(state,userId,credits);
        if (info.credited) return false;
        const user=game.wallet(state,userId,day);
        user.balance=info.after;
        user.migratedCredits=credits;
      });
      await clear(entry);
    }
    const prefix=(dry?'[dry] ':'')+guildId+' '+userId+': ';
    if (info.credited) {
      log(prefix+'đã có biên nhận, không cộng lại.');
    } else {
      log(prefix+fmt(info.before)+' Coin + '+fmt(credits)+' credits → '+fmt(info.after)+' Coin');
      moved++;
      amount+=credits;
    }
  }
  log((dry?'DRY-RUN: sẽ chuyển ':'Xong: đã chuyển ')+fmt(amount)+' Coin cho '+moved+' người.');
}

async function main() {
  const {values}=parseArgs({options:{'dry-run':{type:'boolean'},'data-dir':{type:'string'}}});
  const dir=values['data-dir'];
  if (dir!==undefined && (!dir.trim() || dir.startsWith('--') || !fs.statSync(dir).isDirectory())) {
    throw Error('Hãy chỉ định đúng thư mục bản sao JSON.');
  }
  require('dotenv').config();
  const data=dir ? path.resolve(dir) : path.join(__dirname,'..','data');
  const file=path.join(data,'social.json');
  const dry=!!values['dry-run'];
  const uri=dir ? null : process.env.MONGODB_URI;
  // Không gọi connectDB của bot. Lệnh đối chiếu không tạo collection, sửa chỉ mục
  // hay chuyển qua dữ liệu JSON khi MongoDB mất kết nối.
  const mongo=require('mongoose');
  mongo.set('autoIndex',false);
  mongo.set('autoCreate',false);
  const {SocialProfile}=require('../src/db');
  const {createStore}=require('../src/casino/store');
  const store=createStore(path.join(data,'casino'),{isMongo:()=>!!uri,mongoose:mongo});
  console.log((uri?'MongoDB':'JSON '+data)+(dry?' · DRY-RUN':''));
  try {
    let entries=[],clear;
    if (uri) {
      await mongo.connect(uri,{autoIndex:false,autoCreate:false});
      entries=await SocialProfile.find({credits:{$gt:0}},{guildId:1,userId:1,credits:1}).lean();
      clear=async ({_id,guildId,userId,credits})=>{
        const result=await SocialProfile.updateOne({_id,guildId,userId,credits},{$set:{credits:0}});
        if (result.modifiedCount!==1) throw Error('Nguồn credits đã thay đổi. Dừng để đối chiếu.');
      };
    } else {
      const read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
      const source=fs.existsSync(file)?read():{};
      for (const [guildId,users] of Object.entries(source)) {
        for (const [userId,user] of Object.entries(users)) {
          if (user.credits>0) entries.push({guildId,userId,credits:user.credits});
        }
      }
      clear=async ({guildId,userId,credits})=>{
        const latest=read();
        if (latest[guildId]?.[userId]?.credits!==credits) throw Error('Nguồn credits đã thay đổi. Dừng để đối chiếu.');
        latest[guildId][userId].credits=0;
        writeJsonAtomic(file,latest);
      };
    }
    await transfer({entries,store,clear,dry});
  } finally {
    if(uri) await mongo.disconnect();
  }
}
if (require.main === module) main().catch(e=>{console.error('Lỗi chuyển credits:',e.message);process.exitCode=1;});
module.exports={transfer};
