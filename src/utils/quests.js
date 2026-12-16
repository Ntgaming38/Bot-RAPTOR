// Nhiệm vụ hằng ngày (/quests): chat 20 tin, voice 15 phút, điểm danh /diemdanh.
// Hoàn thành là tự cộng Coin qua utils/currency.js. Lưu Mongo (QuestProgress) hoặc JSON.
const path = require('node:path');
const jsonStore = require('./jsonStore');

const FILE = path.join(__dirname, '..', '..', 'data', 'quests.json');
const DEFS = [
  { id: 'chat', name: 'Trò chuyện sôi nổi', desc: 'Gửi 20 tin nhắn trong ngày', target: 20, reward: 50 },
  { id: 'voice', name: 'Giọng nói vàng', desc: 'Ở kênh voice 15 phút', target: 15, reward: 50 },
  { id: 'checkin', name: 'Điểm danh chăm chỉ', desc: 'Điểm danh /diemdanh hôm nay', target: 1, reward: 30 },
];

function dayKey() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
}
function useMongo() {
  try { return require('../db').isMongo(); } catch { return false; }
}
function loadAll() { return jsonStore.readJson(FILE, {}); }
const blank = () => ({ chat: 0, voice: 0, checkin: false, rewarded: {} });

async function getProgress(guildId, userId, day=dayKey()) {
  if (useMongo()) {
    const { QuestProgress } = require('../db');
    const doc = await QuestProgress.findOne({ guildId, userId, day }).lean().catch(() => null);
    if (doc) return { chat: doc.chat || 0, voice: doc.voice || 0, checkin: !!doc.checkin, rewarded: doc.rewarded || {} };
    return blank();
  }
  const db = loadAll();
  return db[`${guildId}:${userId}:${day}`] || blank();
}

// Tách việc ghi tiến độ và chi thưởng. Ví giữ biên nhận trước khi đánh dấu đã nhận.
async function pay(guildId,userId,day,row,mark) {
  let completed=null;
  for (const def of DEFS) {
    if (Number(row[def.id] || 0)<def.target || row.rewarded[def.id]) continue;
    const {paid,balance}=await require('./currency').rewardQuest(guildId,userId,day,def);
    row.rewarded[def.id]=true;
    if (mark) await mark(def.id);
    if (paid) completed={...def,balance};
  }
  return {row,completed};
}

async function bumpMongo(guildId, userId, field, amount, day) {
  const { QuestProgress } = require('../db');
  const key = { guildId, userId, day };
  const update = field === 'checkin' ? { $set: { checkin: true } } : { $inc: { [field]: amount } };
  const doc = await QuestProgress.findOneAndUpdate(key, update, { upsert: true, new: true });
  const row = { chat: doc?.chat || 0, voice: doc?.voice || 0, checkin: !!doc?.checkin, rewarded: doc?.rewarded || {} };
  return pay(guildId,userId,day,row,id=>QuestProgress.updateOne(key,{$set:{['rewarded.'+id]:true}}));
}

// Đường JSON: khóa theo (guild,user,ngày) để các bump song song xếp hàng,
// tránh đọc-ghi đè nhau như trước.
const bumpLocks = new Map();
function withBumpLock(lockKey, fn) {
  const prev = bumpLocks.get(lockKey) || Promise.resolve();
  const run = prev.then(fn, fn);
  bumpLocks.set(lockKey,run);
  return run.finally(()=>{if(bumpLocks.get(lockKey)===run) bumpLocks.delete(lockKey);});
}

async function bumpJson(guildId,userId,field,amount,day) {
  const row=await getProgress(guildId,userId,day);
  if(field==='checkin') row.checkin=true;
  else row[field]=Math.min(9999,(row[field]||0)+amount);
  const result=await pay(guildId,userId,day,row);
  const data=loadAll();
  data[guildId+':'+userId+':'+day]=row;
  jsonStore.writeJsonAtomic(FILE,data);
  return result;
}

async function bump(guildId,userId,field,amount=1,day=dayKey()) {
  if(useMongo()) return bumpMongo(guildId,userId,field,amount,day);
  return withBumpLock(guildId+':'+userId+':'+day,()=>bumpJson(guildId,userId,field,amount,day));
}

const bumpChat = (g, u) => bump(g, u, 'chat', 1);
const bumpVoice = (g, u) => bump(g, u, 'voice', 1);
const onCheckIn = (g, u, day) => bump(g, u, 'checkin', 0, day);

async function listFor(guildId, userId) {
  const row = await getProgress(guildId, userId);
  return DEFS.map((def) => {
    const cur = def.id === 'checkin' ? (row.checkin ? 1 : 0) : Math.min(def.target, row[def.id] || 0);
    return { ...def, cur, done: !!row.rewarded[def.id] };
  });
}

module.exports = { DEFS, dayKey, getProgress, bumpChat, bumpVoice, onCheckIn, listFor };
