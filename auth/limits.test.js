const { test } = require('node:test');
const assert = require('node:assert/strict');
const { limits } = require('./limits');

test('separate IP and account limits expire and do not permanently lock accounts', () => {
  let clock = 0;
  const limit = limits({ AUTH_WINDOW_SECONDS: '10', AUTH_ACCOUNT_LIMIT: '1', AUTH_IP_LIMIT: '2' }, () => clock);
  assert.equal(limit.ip('one'), 0);
  assert.equal(limit.ip('one'), 0);
  assert.equal(limit.ip('one'), 10);
  assert.equal(limit.ip('two'), 0);
  assert.equal(limit.account('login', 'one@example.org'), 0);
  assert.equal(limit.account('register', 'one@example.org'), 0);
  clock = 9500;
  assert.equal(limit.account('login', 'one@example.org'), 1);
  clock = 10000;
  assert.equal(limit.account('login', 'one@example.org'), 0);
  assert.equal(limit.ip('one'), 0);
  assert.throws(() => limits({ AUTH_IP_LIMIT: '0' }));
});

test('bounded limiter refuses overflow until expired entries are reclaimed', () => {
  let time = 0;
  const limit = limits({}, () => time);
  for (let i = 0; i < 4096; i++) assert.equal(limit.ip(String(i)), 0);
  assert.ok(limit.ip('new') > 0);
  time = 900001;
  assert.equal(limit.ip('new'), 0);
});
