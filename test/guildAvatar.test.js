const { test } = require('node:test');
const assert = require('node:assert/strict');
const { imageBufferToDataUri } = require('../src/dashboard/index');

function buf(...bytes) {
  const out = Buffer.alloc(12);
  Buffer.from(bytes).copy(out);
  return out;
}

test('imageBufferToDataUri builds a data URI with the right MIME per image type', () => {
  const cases = [
    [buf(0x89, 0x50, 0x4e, 0x47), 'image/png'],
    [buf(0xff, 0xd8, 0xff), 'image/jpeg'],
    [Buffer.from('GIF89a........'), 'image/gif'],
    [Buffer.from('RIFF....WEBP'), 'image/webp'],
  ];
  for (const [input, mime] of cases) {
    const uri = imageBufferToDataUri(input);
    assert.equal(uri.slice(0, `data:${mime};base64,`.length), `data:${mime};base64,`);
    assert.deepEqual(Buffer.from(uri.split(',', 2)[1], 'base64'), input);
  }
});

test('imageBufferToDataUri rejects non-image buffers, short buffers and non-buffers', () => {
  assert.throws(() => imageBufferToDataUri(Buffer.from('hello world!')), /không phải ảnh/);
  assert.throws(() => imageBufferToDataUri(Buffer.alloc(5)), /không phải ảnh/);
  assert.throws(() => imageBufferToDataUri(Buffer.alloc(0)), /không phải ảnh/);
  assert.throws(() => imageBufferToDataUri('data:image/png;base64,AAAA'), /không phải ảnh/);
  assert.throws(() => imageBufferToDataUri(null), /không phải ảnh/);
});
