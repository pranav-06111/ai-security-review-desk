const { test } = require('node:test');
const assert = require('node:assert/strict');
const argon2 = require('argon2');
const { hash, verify, needsUpgrade, Busy } = require('./password');

test('Argon2id uses unique salts and verifies the whole password without transformations', async () => {
  const password = ' ' + '🌙'.repeat(126) + ' ';
  const a = await hash(password);
  const b = await hash(password);
  assert.ok(a !== b && a.startsWith('$argon2id$v=19$m=19456,t=2,p=1$'));
  assert.ok(!needsUpgrade(a));
  assert.ok(await verify(a, password));
  assert.ok(!await verify(a, password.trim()));
  assert.ok(!await verify(a, password.slice(0, -1) + 'x'));
});

test('unknown and invalid PHC records fail safely and older work factors can be upgraded', async () => {
  for (const bad of [undefined, 'invalid', '$argon2id$v=19$m=999999999,t=6,p=1$x$x']) {
    assert.equal(await verify(bad, 'synthetic test input'), false);
  }
  const old = await argon2.hash('synthetic test input', { memoryCost: 8192, timeCost: 2, parallelism: 1 });
  assert.ok(await verify(old, 'synthetic test input'));
  assert.ok(needsUpgrade(old));
});

test('two hash slots reject excess work without queuing and release slots afterwards', async () => {
  const first = hash('synthetic input one');
  const second = hash('synthetic input two');
  await assert.rejects(hash('synthetic input three'), Busy);
  await Promise.all([first, second]);
  assert.ok(await hash('synthetic input four'));
});
