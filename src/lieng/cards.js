const { randomInt } = require('node:crypto');

function deal(count, random = randomInt) {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = random(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return Array.from({ length: count }, (_, i) => deck.slice(i * 3, i * 3 + 3));
}
const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const suits = ['♠', '♣', '♦', '♥'];
const rank = (n) => Math.floor(n / 4) + 1;
const face = (n) => ranks[rank(n) - 1] + suits[n % 4];

function score(cards) {
  const [a, b, c] = cards.map(rank).sort((x, y) => x - y);
  if (a === c) return { value: 300 + (a === 1 ? 14 : a), name: 'Sáp ' + ranks[a - 1] };
  if ((a + 1 === b && b + 1 === c) || (a === 1 && b === 12 && c === 13)) {
    const top = a === 1 && c === 13 ? 14 : c;
    return { value: 200 + top, name: 'Liêng ' + (top === 14 ? 'A' : ranks[top - 1]) };
  }
  if (a >= 11) return { value: 100, name: 'Ảnh' };
  const points = [a, b, c].reduce((n, k) => n + Math.min(k, 10), 0) % 10;
  return { value: points, name: points + ' điểm' };
}

// Tách từng lớp tiền góp. Bài đã bỏ vẫn góp vào quỹ nhưng không được so.
// Tiền không có đối ứng trả về đúng ghế. Phần lẻ ưu tiên theo thứ tự ghế.
function split(players) {
  const levels = [...new Set(players.map((p) => p.bet))].sort((a, b) => a - b);
  const pots = [],
    awards = players.map(() => 0);
  let previous = 0;
  for (const level of levels) {
    const sides = players.map((_, i) => i).filter((i) => players[i].bet >= level);
    const amount = (level - previous) * sides.length;
    previous = level;
    const eligible = sides.filter((i) => !players[i].fold);
    const best = Math.max(...eligible.map((i) => score(players[i].cards).value));
    const refund = sides.length === 1 || !eligible.length;
    const winners = refund ? sides : eligible.filter((i) => score(players[i].cards).value === best);
    winners.forEach((i, n) => {
      awards[i] += Math.floor(amount / winners.length) + (n < amount % winners.length ? 1 : 0);
    });
    pots.push({ amount, winners, refund });
  }
  return { pots, awards };
}

const bots = ['Luna', 'Yuki', 'Kaito', 'Mochi', 'RAPTOR'];
// Chỉ nhận bài riêng của BOT, số cần theo và dữ liệu công khai.
function decide({ id, cards, left, due, ante, canRaise, raises, difficulty }, random = randomInt) {
  const v = score(cards).value;
  const mood = [-18, 12, 20, random(51) - 25, 0][Number(id.slice(1))];
  const strength = v >= 200 ? 100 : v >= 100 ? 83 : v * 8;
  // BOT vô hạn vẫn cân nhắc độ lớn của cú tố so với tiền cược đầu ván.
  const reference = Number.isFinite(left) ? left : 10 * ante;
  const pressure = Math.min(55, Math.round((35 * due) / Math.max(1, reference)) + raises * 4);
  const chance =
    difficulty === 'easy' ? random(80) : strength + mood - (difficulty === 'hard' ? pressure : pressure / 2);
  if (due && chance < random(45) && random(100) > 15) return { type: 'fold' };
  if (canRaise && left > due && random(100) < Math.max(4, chance - 33 - raises * 12)) {
    return { type: 'raise', amount: Math.min(left, due + ante * (1 + random(3))) };
  }
  return { type: 'call' };
}

module.exports = { deal, face, score, split, bots, decide };
