const test = require('node:test');
const assert = require('node:assert/strict');
const art = require('../src/music/art');

test('four approved backgrounds and the rainy variant render distinct WebP cards offline', async () => {
  const cards = new Set();
  for (const { value } of art.choices) {
    const b = await art.image(value, { currentTrack: { title: 'Nhìn Em Lần Cuối '.repeat(12), author: 'Việt Mino Remix' },
      node: { isPaused: () => false, getTimestamp: () => ({ progress: 36 }) } });
    assert.equal(b.subarray(8, 12).toString(), 'WEBP');
    cards.add(require('node:crypto').hash('sha256', b));
  }
  assert.equal(cards.size, 5);
  assert.ok((await art.image('../', null)).length > 1024);
});
