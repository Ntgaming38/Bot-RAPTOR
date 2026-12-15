const fs = require('node:fs');
const path = require('node:path');
const db = require('../db');
const { writeJsonAtomic } = require('../utils/jsonStore');
const { initial, check } = require('./game');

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
    if (!database.isMongo()) return readFile(gid);
    return await collection().findOne({ _id:gid }) || initial();
  }
  const jobs = new Map();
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
      s.version++;
      if (database.isMongo()) {
        try {
          const write = await collection().replaceOne({ _id:gid, version }, { ...s, _id:gid }, { upsert:version===0 });
          if (write.matchedCount || write.upsertedCount) return s;
        } catch(e) { if (e.code !== 11000) throw e; }
      } else if (readFile(gid).version === version) {
        writeJsonAtomic(file(gid),s);
        return s;
      }
    }
    throw new Error('casino write conflict');
  }
  async function active() {
    if (database.isMongo()) {
      const docs = await collection().find({ $or:[{ round:{ $ne:null } },{ 'draws.0':{ $exists:true } }] },{ projection:{_id:1} }).toArray();
      return docs.map(d => d._id);
    }
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter(f=>/^\d+\.json$/.test(f)).map(f=>f.slice(0,-5));
  }
  return { read, update, active };
}

module.exports = { createStore, store:createStore() };
