const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { keyring, loadKeys, initialize } = require('./keys');

test('initialization refuses existing rows and never replaces a key', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-keys-'));
  const file = path.join(folder, 'scan-keys.json');
  t.after(() => {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    fs.rmdirSync(folder);
  });
  const pool = { query: async () => ({ rowCount: 1 }) };
  await assert.rejects(initialize(pool, file));
  assert.throws(() => loadKeys(file));
  pool.query = async () => ({ rowCount: 0 });
  await initialize(pool, file);
  const ring = loadKeys(file);
  assert.equal(ring.get(1).length, 32);
  await assert.rejects(initialize(pool, file));
  assert.ok(loadKeys(file).get(1).equals(ring.get(1)));
});

test('reject missing versions, invalid base64 and short keys', () => {
  for (const keys of [{}, { 1: 'a'.repeat(43) + '=' }, { 1: 'AAAA' }]) {
    assert.throws(() => keyring({ active: 1, keys }));
  }
});
