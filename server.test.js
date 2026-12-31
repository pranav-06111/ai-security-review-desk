const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const app = require('./server');

let server, base;
before(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});
after(() => server.close());

function scan(body, type = 'application/json') {
  return fetch(base + '/api/scan', { method: 'POST', headers: { 'Content-Type': type }, body });
}

test('serves the UI and health check with private files excluded', async () => {
  assert.equal((await fetch(base)).status, 200);
  for (const route of ['/login', '/register', '/dashboard', '/dashboard.html', '/dashboard.js']) {
    assert.equal((await fetch(base + route)).status, 200, route + ' should return 200');
  }
  assert.deepEqual(await (await fetch(base + '/api/health')).json(), { status: 'ok' });
  for (const path of ['/server.js', '/.git/config', '/.env', '/package.json', '/.env.migration',
    '/db/config.js', '/db/migrations/001_accounts.sql']) {
    assert.equal((await fetch(base + path)).status, 404);
  }
});

test('DB health hides failures and leaves scanning and server health independent', async t => {
  const original = app.locals.database;
  t.after(() => { app.locals.database = original; });
  app.locals.database = { check: async () => { throw new Error('private synthetic detail'); } };
  const unavailable = await fetch(base + '/api/health/db');
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await unavailable.json(), { status: 'unavailable' });
  assert.deepEqual(await (await fetch(base + '/api/health')).json(), { status: 'ok' });
  assert.equal((await scan(JSON.stringify({ text: 'maya@example.com' }))).status, 200);
  app.locals.database = { check: async () => {} };
  const ready = await fetch(base + '/api/health/db');
  assert.equal(ready.status, 200);
  assert.deepEqual(await ready.json(), { status: 'ok' });
});

test('returns offsets without echoing the input', async () => {
  const text = '🌙 maya@example.com +91 98765 43210 API key: demo_key_7X42sample';
  const response = await scan(JSON.stringify({ text }));
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const { findings } = await response.json();
  assert.deepEqual(findings.map(f => text.slice(f.start, f.end)),
    ['maya@example.com', '+91 98765 43210', 'demo_key_7X42sample']);
  assert.doesNotMatch(JSON.stringify(findings), /maya|98765|demo_key/);
});

test('rejects malformed or oversize requests and accepts the editor limit', async () => {
  for (const body of ['{}', '{"text":123}', '{"text":" "}', '{']) {
    assert.equal((await scan(body)).status, 400);
  }
  assert.equal((await scan('abc', 'text/plain')).status, 415);
  assert.equal((await scan(JSON.stringify({text:'x'.repeat(30001)}))).status, 413);
  const response = await scan(JSON.stringify({text:'x'.repeat(30000)}));
  assert.deepEqual(await response.json(), {findings:[]});
});

test('preserves complete email ranges after long words and punctuation', async () => {
  const addresses = ['Maya.A+desk@example.com', '+a_b%2-test@example.org'];
  const text = 'x'.repeat(29000) + ' (' + addresses.join('') + ')';
  const response = await scan(JSON.stringify({ text }));
  const { findings } = await response.json();
  assert.deepEqual(findings.map(f => text.slice(f.start, f.end)), addresses);
});
