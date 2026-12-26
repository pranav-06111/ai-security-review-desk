const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { encrypt, decrypt, Unreadable } = require('./crypto');
const { keyring } = require('./keys');

const owner = { id: randomUUID(), user_id: randomUUID() };
const ring = () => keyring({ active: 1, keys: { 1: randomBytes(32).toString('base64') } });
const keys = ring();

test('randomized authenticated envelopes preserve exact UTF-16 text', () => {
  for (const text of ['\ufeff 🌙\r\nनमस्ते \0 ', '文'.repeat(30000)]) {
    const row = encrypt(keys, owner, text);
    assert.equal(decrypt(keys, { ...owner, ...row }), text);
    assert.ok(!row.encrypted_text.equals(encrypt(keys, owner, text).encrypted_text));
  }
  for (const text of [' ', '\ud800', 'a'.repeat(30001)]) assert.throws(() => encrypt(keys, owner, text));
});

test('reject tampered format, nonce, ciphertext, tag, metadata, wrong or absent key', () => {
  const row = { ...owner, ...encrypt(keys, owner, 'synthetic') };
  for (const index of [0, 1, 13, row.encrypted_text.length - 1]) {
    const data = Buffer.from(row.encrypted_text);
    data[index] ^= 1;
    assert.throws(() => decrypt(keys, { ...row, encrypted_text: data }), Unreadable);
  }
  for (const change of [{ id: randomUUID() }, { user_id: randomUUID() }, { text_units: 2 },
    { encrypted_text: Buffer.alloc(0) }]) {
    assert.throws(() => decrypt(keys, { ...row, ...change }), Unreadable);
  }
  assert.throws(() => decrypt(ring(), row), Unreadable);
  assert.throws(() => decrypt(keys, { ...row, key_version: 2 }));
});
