const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { readJson, writeJsonAtomic } = require('../utils/jsonStore');
const db = require('../db');

// Một tài liệu cho từng tủ nhạc riêng, một cho tổng hợp theo server.
// Tuần tự hoá đọc-sửa-ghi trong tiến trình bot, kể cả khi Mongo phản hồi chậm.
function monthOf(gid, date = new Date()) {
  const zone = require('../utils/guildSettings').lastKnown(gid)?.timezone || 'Asia/Ho_Chi_Minh';
  try {
    return new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', timeZone: zone }).format(date);
  } catch { return date.toISOString().slice(0, 7); }
}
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
    async shelf(gid, type) {
      const key = type + ':' + gid;
      await writes.get(key);
      return (await load(key)).tracks || [];
    },
    saveSong(gid, type, uid, track) {
      if (!/^https?:\/\//i.test(track?.url)) throw Error('Nguồn không hỗ trợ lưu.');
      return update(type + ':' + gid, data => {
        const list = data.tracks ||= [];
        if (list.some(t => t.url === track.url)) return 'Bài này đã có trong danh sách.';
        if (list.length >= 25) return 'Đã đủ 25 bài, hãy bỏ một bài trước khi thêm.';
        list.push({ id: randomUUID(), uid, url: track.url, title: String(track.cleanTitle || track.title || 'Bài hát').slice(0, 90),
          author: String(track.author || '').slice(0, 75), duration: track.duration || '' });
        return type === 'pin' ? 'Đã ghim bài trên server.' : 'Đã thêm bài vào playlist chung.';
      });
    },
    removeSong(gid, type, id, uid, admin) {
      return update(type + ':' + gid, data => {
        const index = data.tracks?.findIndex(t => t.id === id && (admin || t.uid === uid)) ?? -1;
        if (index < 0) return false;
        data.tracks.splice(index, 1);
        return true;
      });
    },
    log(gid, track, plays, ms, listeners, month = monthOf(gid)) {
      const id = createHash('sha256').update(String(track.url || track.title)).digest('hex');
      return update('stats:' + gid, s => {
        s.months ||= {};
        const period = s.months[month] ||= {};
        for (const old of Object.keys(s.months).sort().slice(0, -3)) delete s.months[old];
        for (const bucket of [s, period]) accumulate(bucket, id, track, plays, ms, listeners);
      });
    },
    async stats(gid) {
      const key = 'stats:' + gid;
      await writes.get(key);
      return load(key);
    },
  };
}
function accumulate(s, id, track, plays, ms, listeners) {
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
}

module.exports = { makeStore, monthOf, ...makeStore() };
