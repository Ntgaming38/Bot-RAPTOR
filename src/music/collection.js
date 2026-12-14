const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { readJson, writeJsonAtomic } = require('../utils/jsonStore');
const db = require('../db');

// Một tài liệu cho từng tủ nhạc riêng, một cho tổng hợp theo server.
// Tuần tự hoá đọc-sửa-ghi trong tiến trình bot, kể cả khi Mongo phản hồi chậm.
function makeStore(file = path.join(__dirname, '../../data/music-library.json')) {
  const writes = new Map();
  async function load(key) {
    if (db.isMongo()) return (await db.MusicLibrary.findOne({ key }).lean())?.data || {};
    return readJson(file, {})[key] || {};
  }
  async function update(key, change) {
    const job = (writes.get(key) || Promise.resolve()).catch(() => {}).then(async () => {
      const data = await load(key);
      const result = change(data);
      if (db.isMongo()) await db.MusicLibrary.updateOne({ key }, { $set: { data } }, { upsert: true });
      else writeJsonAtomic(file, { ...readJson(file, {}), [key]: data });
      return result;
    });
    writes.set(key, job);
    try { return await job; }
    finally { if (writes.get(key) === job) writes.delete(key); }
  }
  function key(gid, uid) { return 'favorite:' + gid + ':' + uid; }
  return {
    async favorites(gid, uid) { return (await load(key(gid, uid))).tracks || []; },
    add(gid, uid, track) {
      if (!/^https?:\/\//i.test(track?.url)) throw new Error('Không lưu được nguồn nhạc này.');
      return update(key(gid, uid), data => {
        const list = data.tracks ||= [];
        if (list.some(t => t.url === track.url)) return 'Bài đã có trong mục yêu thích.';
        if (list.length >= 25) return 'Đã đủ 25 bài. Hãy bỏ một bài trước khi lưu thêm.';
        list.unshift({ id: randomUUID(), title: String(track.cleanTitle || track.title || 'Bài hát').slice(0, 100), url: track.url,
          author: String(track.author || '').slice(0, 80), duration: track.duration || '' });
        return 'Đã lưu bài vào mục yêu thích.';
      });
    },
    remove(gid, uid, id) {
      return update(key(gid, uid), data => {
        const list = data.tracks || [];
        data.tracks = list.filter(t => t.id !== id);
        return data.tracks.length !== list.length;
      });
    },
    log(gid, track, plays, ms, listeners) {
      const id = createHash('sha256').update(String(track.url || track.title)).digest('hex');
      return update('stats:' + gid, s => {
        s.plays = (s.plays || 0) + plays;
        s.ms = (s.ms || 0) + ms;
        s.songs ||= {};
        s.listeners ||= {};
        const song = s.songs[id] ||= { title: String(track.cleanTitle || track.title || 'Bài hát').slice(0, 85), plays: 0 };
        song.plays += plays;
        for (const uid of listeners) {
          if (/^\d+$/.test(uid)) s.listeners[uid] = (s.listeners[uid] || 0) + ms;
        }
        // Giới hạn dữ liệu xếp hạng. Tổng số lượt và thời lượng luôn giữ nguyên.
        for (const [list, score, max] of [[s.songs, item => item.plays, 500], [s.listeners, item => item, 2000]]) {
          const keys = Object.keys(list);
          if (keys.length > max) {
            for (const k of keys.sort((a, b) => score(b) - score(a)).slice(max)) delete list[k];
          }
        }
      });
    },
    async stats(gid) {
      const key = 'stats:' + gid;
      await writes.get(key);
      return load(key);
    },
  };
}

module.exports = { makeStore, ...makeStore() };
