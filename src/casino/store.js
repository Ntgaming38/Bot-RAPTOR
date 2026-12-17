const fs = require('node:fs');
const path = require('node:path');
const db = require('../db');
const { writeJsonAtomic } = require('../utils/jsonStore');
const { initial, check, defaults, startingBalance } = require('./game');

// Mỗi server có một bản ghi. Số dư, lượt chơi và kết quả được ghi cùng nhau.
// Optimistic concurrency trên Mongo, kiểm tra phiên bản + rename đồng bộ trên JSON.
function createStore(dir = path.join(__dirname,'../../data/casino'), database = db) {
  const collection = () => database.mongoose.connection.collection('casino_tables');
  function file(gid) {
    check(/^\d{1,20}$/.test(gid),'Server không hợp lệ.');
    return path.join(dir, gid + '.json');
  }
  function readFile(gid) {
    try { return JSON.parse(fs.readFileSync(file(gid),'utf8')); }
    catch(e) { if (e.code === 'ENOENT') return initial(); throw e; }
  }
  async function read(gid) {
    const s = database.isMongo() ? await collection().findOne({ _id:gid }) || initial() : readFile(gid);
    // Chỉ bổ sung trường mới. Giữ mốc nhận xu và phiên đang chạy của server cũ.
    // Một số bản ghi cũ có thể thiếu hẳn config — tạo lại từ mặc định.
    s.config ??= { ...defaults };
    s.config.checkInMinutes ??= defaults.checkInMinutes;
    s.config.checkInMode ??= defaults.checkInMode;
    s.config.currency ??= defaults.currency;
    return s;
  }
  const jobs = new Map(), listeners=new Map();
  function listen(gid,fn) {
    if(!listeners.has(gid)) listeners.set(gid,new Set());
    const group=listeners.get(gid);
    group.add(fn);
    return ()=>{
      group.delete(fn);
      if(!group.size && listeners.get(gid)===group) listeners.delete(gid);
    };
  }
  function subscribe(gid,fn) {
    return listen(gid, () => fn());
  }
  // Chỉ báo thay đổi của chính ví đang xem, không chuyển bản ghi server ra ngoài.
  function watchWallet(gid, uid, amount, label, fn) {
    return listen(gid, state => {
      const next = state.users?.[uid]?.balance ?? startingBalance;
      const currency = state.config?.currency || defaults.currency;
      if (next === amount && currency === label) return;
      amount = next;
      label = currency;
      fn();
    });
  }
  function changed(gid,s) {
    // Chỉ báo có thay đổi sau khi đã lưu thành công. Không đẩy dữ liệu ví ra luồng chung.
    for(const notify of listeners.get(gid)||[]) {
      try { notify(s); } catch(e) { console.warn('[casino stream]',e.message); }
    }
    return s;
  }
  function update(gid, mutate) {
    const job = (jobs.get(gid) || Promise.resolve()).catch(() => {}).then(() => commit(gid,mutate));
    jobs.set(gid,job);
    return job.finally(() => { if (jobs.get(gid) === job) jobs.delete(gid); });
  }
  async function commit(gid, mutate) {
    for (let n=0; n<12; n++) {
      const s = await read(gid);
      const version = s.version;
      const result = mutate(s);
      if (result === false) return s;
      if (s.lieng?.hand) require('../lieng/game').checkFunds(s);
      s.version++;
      if (database.isMongo()) {
        try {
          const write = await collection().replaceOne({ _id:gid, version }, { ...s, _id:gid }, { upsert:version===0 });
          if (write.matchedCount || write.upsertedCount) return changed(gid,s);
        } catch(e) { if (e.code !== 11000) throw e; }
      } else if (readFile(gid).version === version) {
        writeJsonAtomic(file(gid),s);
        return changed(gid,s);
      }
    }
    throw new Error('casino write conflict');
  }
  async function active() {
    if (database.isMongo()) {
      const docs = await collection().find({ $or:[{ round:{ $ne:null } },{ 'draws.0':{ $exists:true } },{ 'lieng.config.enabled':true }] },{ projection:{_id:1} }).toArray();
      return docs.map(d => d._id);
    }
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter(f=>/^\d+\.json$/.test(f)).map(f=>f.slice(0,-5));
  }
  return { read, update, active, subscribe, watchWallet };
}

module.exports = { createStore, store:createStore() };
