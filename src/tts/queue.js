// Hàng chờ đọc theo server: câu vào trước đọc trước, câu quá hạn thì bỏ,
// hàng chờ dài thì đọc nhanh hơn (theo kiểu Voxy).
const ITEM_TTL_MS = 60_000; // câu chờ quá 60 giây thì bỏ (tránh đọc tin cũ)
const SPEED_UP_AFTER = 2; // từ câu chờ thứ 3 trở đi thì tăng tốc
const SPEED_UP_STEP = 0.1; // mỗi câu chờ thêm +0.1x
const MAX_RATE = 2.0;

class TtsQueue {
  constructor() {
    this.items = []; // { text, voice, rate, userId, userName, guildId, enqueuedAt, kind }
    this.current = null; // câu đang đọc
    this.speaking = false;
  }

  get size() { return this.items.length; }
  get pending() { return this.items.filter((i) => Date.now() - i.enqueuedAt < ITEM_TTL_MS); }

  enqueue(item) {
    const entry = { ...item, enqueuedAt: Date.now(), kind: item.kind || 'chat' };
    this.items.push(entry);
    return entry;
  }

  // Câu tiếp theo (bỏ các câu đã quá hạn). Trả về null nếu hết.
  next() {
    const now = Date.now();
    while (this.items.length) {
      const item = this.items.shift();
      if (now - item.enqueuedAt < ITEM_TTL_MS) return item;
    }
    return null;
  }

  // Tốc độ hiệu dụng: hàng chờ càng dài đọc càng nhanh, tối đa 2.0x.
  effectiveRate(baseRate) {
    const extra = Math.max(0, this.items.length - SPEED_UP_AFTER);
    return Math.min(MAX_RATE, baseRate + extra * SPEED_UP_STEP);
  }

  // Bỏ câu đang đọc (trả về câu đã bỏ, hoặc null).
  skipCurrent() {
    const cur = this.current;
    this.current = null;
    return cur;
  }

  // Xóa toàn bộ câu đang chờ, trả về số câu đã xóa.
  clear() {
    const n = this.items.length;
    this.items = [];
    return n;
  }
}

module.exports = { TtsQueue, ITEM_TTL_MS, MAX_RATE };
