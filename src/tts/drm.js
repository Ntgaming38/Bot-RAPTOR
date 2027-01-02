// Sec-MS-GEC v2 token cho Microsoft Edge Read Aloud TTS.
// Port sang Node.js từ thuật toán công khai của thư viện edge-tts
// (github.com/rany2/edge-tts, src/edge_tts/drm.py — MIT): token là hàm băm
// của thời gian Windows (làm tròn 5 phút) + TRUSTED_CLIENT_TOKEN, dùng
// SHA-256 biến thể + CS64. TRUSTED_CLIENT_TOKEN là hằng số công khai của
// Edge, không phải bí mật riêng của bot. Token chỉ có hiệu lực trong cửa
// sổ 5 phút nên được tạo mới mỗi lần tổng hợp.
const crypto = require('node:crypto');

const TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const WIN_EPOCH = 11644473600;
const MASK = 0xFFFFFFFF;

const SHA256_INITIAL = [0x6A09E667, 0xBB67AE85, 0x3C6EF372, 0xA54FF53A, 0x510E527F, 0x9B05688C, 0x1F83D9AB, 0x5BE0CD19];
const SHA256_STATE = [0xFD9FBEA2, 0x91243CE7, 0xBE499094, 0xCD2E1E0A, 0x6C006F49, 0x04BD35AB, 0xFEB0A7E4, 0x03EFFBD2];
const SHA256_SCHEDULE = [0xEB24BF9E, 0x1558691F, 0xA0C09EE2, 0x0CFA32BA, 0xA622EE8C, 0xD1DD9491, 0xC0DD25A0, 0xF9E70AB6, 0xF0C31573, 0x7058CE4E, 0x7188E606, 0x00E5AB33, 0xD258B060, 0x72766564];
const K = [
  0x428A2F98, 0x71374491, 0xB5C0FBCF, 0xE9B5DBA5, 0x3956C25B, 0x59F111F1, 0x923F82A4, 0xAB1C5ED5,
  0xD807AA98, 0x12835B01, 0x243185BE, 0x550C7DC3, 0x72BE5D74, 0x80DEB1FE, 0x9BDC06A7, 0xC19BF174,
  0xE49B69C1, 0xEFBE4786, 0x0FC19DC6, 0x240CA1CC, 0x2DE92C6F, 0x4A7484AA, 0x5CB0A9DC, 0x76F988DA,
  0x983E5152, 0xA831C66D, 0xB00327C8, 0xBF597FC7, 0xC6E00BF3, 0xD5A79147, 0x06CA6351, 0x14292967,
  0x27B70A85, 0x2E1B2138, 0x4D2C6DFC, 0x53380D13, 0x650A7354, 0x766A0ABB, 0x81C2C92E, 0x92722C85,
  0xA2BFE8A1, 0xA81A664B, 0xC24B8B70, 0xC76C51A3, 0xD192E819, 0xD6990624, 0xF40E3585, 0x106AA070,
  0x19A4C116, 0x1E376C08, 0x2748774C, 0x34B0BCB5, 0x391C0CB3, 0x4ED8AA4A, 0x5B9CCA4F, 0x682E6FF3,
  0x748F82EE, 0x78A5636F, 0x84C87814, 0x8CC70208, 0x90BEFFFA, 0xA4506CEB, 0xBEF9A3F7, 0xC67178F2,
];
const SHA256_ADJUSTMENT = 0xC9DC06A7;
const BLOCK_K = [...K.slice(0, 14), SHA256_ADJUSTMENT, ...K.slice(15)];
const SIGMA0_ADJ = 0x059C0B80;
const SIGMA1_ADJ = 0x000B92C0;

const CS64_COEFFICIENTS = [
  [0xE82E91B1, 0xB32700D0], [0x44DE24C6, 0x88DFF51D], [0x3BEB65BC, 0x29514038], [0xC89C5933, 0xB328CBDF],
  [0x8D1EC211, 0xD405B4D5], [0x314EF5D5, 0x26E55F3C], [0xE92491B1, 0x607801C6], [0xF0A5B9D5, 0x82B2C1FB],
  [0x06064CF3, 0xFA51A3DA], [0xDA79FA60, 0x207CC464], [0xBED20560, 0x3C3C74F3], [0x89F9C9F8, 0xD2D14B61],
  [0x35FA38C6, 0xBB04A2C1], [0xCB49E3C6, 0xC5626167],
];
const CS64_FACTOR = 0x82893933;
const CS64_ADJ0 = 0xF2F90B1A;
const CS64_ADJ1 = 0x0B1A0000;

const u32 = (n) => n >>> 0;
const rotr = (x, n) => u32((x >>> n) | (x << (32 - n)));
const rol16 = (v) => u32((v << 16) | (v >>> 16));
const sigma0 = (x) => u32(rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3));
const sigma1 = (x) => u32(rotr(x, 17) ^ rotr(x, 19) ^ (x >>> 10));

function expandSchedule(words, firstWord = 16) {
  for (let i = firstWord; i < 64; i++) {
    const x = words[i - 2], y = words[i - 15];
    words.push(u32(sigma1(x) + words[i - 7] + sigma0(y) + words[i - 16]));
  }
}

// Standard SHA-256 compression, but with a selectable constant table and start round.
function sha256Rounds(state, words, firstRound = 0) {
  const constants = firstRound === 14 ? BLOCK_K : K;
  let [a, b, c, d, e, f, g, h] = state;
  for (let i = firstRound; i < 64; i++) {
    const S1 = u32(rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25));
    const ch = u32((e & f) ^ (~e & g));
    const t1 = u32(h + S1 + ch + constants[i] + words[i]);
    const S0 = u32(rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22));
    const maj = u32((a & b) ^ (a & c) ^ (b & c));
    const t2 = u32(S0 + maj);
    h = g; g = f; f = e; e = u32(d + t1); d = c; c = b; b = a; a = u32(t1 + t2);
  }
  return [a, b, c, d, e, f, g, h];
}

function sha256Init(data) {
  // data: Buffer, first 7 bytes of the token input.
  const words = new Array(14).fill(0);
  words.push(((data[0] << 16) | (data[1] << 8) | data[2]) >>> 0);
  words.push(((data[3] << 24) | (data[4] << 16) | (data[5] << 8) | data[6]) >>> 0);
  for (let index = 16; index < 30; index++) {
    let value = SHA256_SCHEDULE[index - 16];
    if (index - 2 >= 14) {
      value = u32(value + (index === 16 ? u32(sigma1(words[index - 2]) ^ SIGMA1_ADJ) : sigma1(words[index - 2])));
    }
    if (index - 7 >= 14) value = u32(value + words[index - 7]);
    if (index - 15 >= 14) {
      value = u32(value + (index === 29 ? u32(sigma0(words[index - 15]) ^ SIGMA0_ADJ) : sigma0(words[index - 15])));
    }
    words.push(u32(value));
  }
  words.push(u32(sigma1(words[28]) + words[23] + sigma0(words[15]) + words[14] + SHA256_ADJUSTMENT - K[14]));
  expandSchedule(words, 31);
  const working = sha256Rounds(SHA256_STATE, words, 14);
  return SHA256_INITIAL.map((x, i) => u32(x + working[i]));
}

function sha256Digest(data) {
  // data: Buffer (token input). Custom SHA-256: first 7 bytes folded into the
  // initial state; the rest is hashed with a virtual 64-byte first block.
  if (data.length < 7) throw new Error('Token salt must contain at least seven bytes');
  const length = 57 + data.length;
  const rest = Buffer.from(data.subarray(7));
  const zeroCount = (((55 - length) % 64) + 64) % 64;
  const bitLen = BigInt(length) * 8n;
  const padded = Buffer.concat([
    rest,
    Buffer.from([0x80]),
    Buffer.alloc(zeroCount),
    (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(bitLen); return b; })(),
  ]);
  let state = sha256Init(data.subarray(0, 7));
  for (let off = 0; off < padded.length; off += 64) {
    const words = [];
    for (let i = 0; i < 16; i++) words.push(padded.readUInt32BE(off + i * 4));
    expandSchedule(words);
    const working = sha256Rounds(state, words);
    state = state.map((x, i) => u32(x + working[i]));
  }
  const out = Buffer.alloc(32);
  state.forEach((v, i) => out.writeUInt32BE(v, i * 4));
  return out;
}

function wordsLe4Even(data) {
  // data: Buffer. Prefix 0x00, split into little-endian uint32, pad to even count.
  const buf = Buffer.concat([Buffer.from([0]), data]);
  const padded = Buffer.concat([buf, Buffer.alloc(((-buf.length % 4) + 4) % 4)]);
  const words = [];
  for (let i = 0; i < padded.length; i += 4) words.push(padded.readUInt32LE(i));
  if (words.length % 2) words.push(0);
  return words;
}

function cs64Digest(data, digest) {
  let keyA = digest.readUInt32LE(0) | 1;
  let keyB = digest.readUInt32LE(4) | 1;
  const factors = [Math.imul(keyA, CS64_FACTOR) >>> 0, Math.imul(keyB, CS64_FACTOR) >>> 0];
  const terms = [];
  const offsets = [];
  CS64_COEFFICIENTS.forEach(([coeff, offset], index) => {
    terms.push(Math.imul(coeff, factors[index % 2]) >>> 0);
    offsets.push(offset);
  });
  for (const [index, word] of wordsLe4Even(data).entries()) {
    let term = Math.imul(word, index % 2 === 0 ? keyA : keyB);
    let offset = Math.imul(rol16(word), index % 2 === 0 ? 0xEF0569FB : 0xC31713DB);
    if (index === 0) {
      term = term + Math.imul(CS64_ADJ0, factors[0]);
      offset = offset + CS64_ADJ1;
    }
    terms.push(term >>> 0);
    offsets.push(offset >>> 0);
  }
  let swapAcc = 0, swapLast = 0, state = 0, acc = 0;
  for (let index = 0; index < terms.length; index += 2) {
    const x = terms[index], y = terms[index + 1];
    let t = rol16(u32(offsets[index] + x));
    let q = Math.imul(t, 0x76F50F34) >>> 0;
    swapAcc = swapAcc + (Math.imul(rol16(q), 0xC3EFEA97) + q);
    t = rol16(u32(offsets[index + 1] + y));
    q = Math.imul(t, 0x1881CE3C) >>> 0;
    swapLast = (Math.imul(rol16(q), 0x35BD1EC9) + q) >>> 0;
    swapAcc = u32(swapAcc + swapLast);

    state = u32(Math.imul(state, keyA) + x);
    state = Math.imul(rol16(state), 0xCF98B111) >>> 0;
    state = Math.imul(rol16(state), 0x87085B9F) >>> 0;
    state = Math.imul(rol16(state), 0x12CEB96D) >>> 0;
    state = Math.imul(rol16(state), 0x257E1D83) >>> 0;
    acc += state;
    t = u32(Math.imul(state, keyB) + y);
    t = Math.imul(rol16(t), 0xA27416F5) >>> 0;
    t = Math.imul(rol16(t), 0xD38396FF) >>> 0;
    state = Math.imul(rol16(Math.imul(rol16(t), 0x7C932B89) >>> 0), 0xBFA49F69) >>> 0;
    acc = u32(acc + state);
  }
  return [u32(swapLast ^ state), u32(swapAcc ^ acc)];
}

function tokenHash(data) {
  const digest = sha256Digest(data);
  const [w0, w1] = cs64Digest(data, digest);
  const csBuf = Buffer.alloc(8);
  csBuf.writeUInt32LE(w0, 0);
  csBuf.writeUInt32LE(w1, 4);
  return [csBuf.toString('hex').toUpperCase(), digest.toString('hex').toUpperCase()];
}

function generateSecMsGecV2(unixSeconds) {
  let ticks = (unixSeconds ?? Date.now() / 1000) + WIN_EPOCH;
  ticks -= ticks % 300;
  ticks *= 1e7;
  const strToHash = Buffer.from(`${ticks.toFixed(0)}${TRUSTED_CLIENT_TOKEN}`, 'ascii');
  const [cs64, sha256] = tokenHash(strToHash);
  return `${cs64}-${sha256}`;
}

module.exports = { generateSecMsGecV2, TRUSTED_CLIENT_TOKEN };
