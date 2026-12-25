const { test } = require('node:test');
const assert = require('node:assert/strict');
const { credentials } = require('./validation');

const password = '  ' + '🌙'.repeat(12) + ' ';
const email = 'review+one@example.org';

test('normalize only the email and preserve Unicode, spaces and length boundaries', () => {
  assert.deepEqual(credentials({ email: '  Review+ONE@Example.ORG ', password }), { email, password });
  for (const n of [15, 64, 128]) assert.ok(credentials({ email, password: '🌙'.repeat(n) }));
  for (const bad of [null, 1, '🌙'.repeat(14), 'x'.repeat(129), password + '\ud800']) {
    assert.equal(credentials({ email, password: bad }), null);
  }
});

test('reject malformed addresses, missing fields, arrays and mass assignment', () => {
  for (const bad of [null, 42, 'a', '.a@b.co', 'a..b@b.co', 'a@b', 'a@@b.co', 'a@-b.co',
    'a@b-.co', 'a@b..co', 'a @b.co', 'a'.repeat(65)+'@b.co', 'a@'+'b.'.repeat(127)+'co']) {
    assert.equal(credentials({ email: bad, password }), null);
  }
  for (const body of [undefined, {}, [], { email }, { password }, { email, password, role: 'admin' }]) {
    assert.equal(credentials(body), null);
  }
});
