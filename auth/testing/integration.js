const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const express = require('express');
const { authRouter } = require('../routes');
const { digest } = require('../security');
const { startCluster } = require('../../db/testing/cluster');
const { migrate } = require('../../db/migrate');
const { applicationDatabase } = require('../../db/pool');

let cluster, db;
before(async () => {
  cluster = await startCluster();
  await migrate(cluster.admin, true);
  db = applicationDatabase(() => cluster.config);
});
after(async () => {
  await db?.close();
  await cluster?.stop();
});

async function api(t, overrides = {}, now = Date.now, database = db) {
  const app = express();
  app.locals.database = database;
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const router = authRouter({ NODE_ENV: 'development', AUTH_ORIGIN: origin, ...overrides }, now);
  app.use('/api/auth', router);
  const send = async (action, data = {}, cookie, headers = {}) => {
    const read = action === 'me';
    const requestHeaders = { origin, 'x-review-desk': '1', 'content-type': 'application/json', ...headers };
    if (cookie) requestHeaders.cookie = cookie;
    for (const key of Object.keys(requestHeaders)) if (requestHeaders[key] === null) delete requestHeaders[key];
    const res = await fetch(origin + '/api/auth/' + action, {
      method: read ? 'GET' : 'POST', headers: requestHeaders,
      body: read ? undefined : typeof data === 'string' ? data : JSON.stringify(data)
    });
    const set = res.headers.get('set-cookie');
    const body = await res.text();
    assert.ok(!/password_hash|token_digest|argon2id|stack trace|review_desk\.|session=|SELECT /i.test(body));
    assert.ok(!res.headers.has('access-control-allow-origin'));
    return { status: res.status, json: body ? JSON.parse(body) : null, set,
      cookie: set?.split(';')[0], retry: res.headers.get('retry-after') };
  };
  send.activity = router.activity;
  return send;
}

function account(name) {
  return { email: name + '@example.org', password: randomBytes(24).toString('hex') };
}
async function login(send, input) {
  const result = await send('login', input);
  assert.equal(result.status, 200);
  assert.ok(result.cookie);
  return result.cookie;
}

test('concurrent registration stays generic, normalizes email and never signs in or returns hashes', async t => {
  const send = await api(t);
  const input = { email: '  DUP+one@Example.ORG ', password: ' ' + '🌙'.repeat(126) + ' ' };
  const pair = await Promise.all([send('register', input), send('register', input)]);
  const normalized = { ...input, email: 'dup+one@example.org' };
  for (const result of [...pair, await send('register', normalized)]) {
    assert.equal(result.status, 202);
    assert.deepEqual(result.json, { status: 'accepted' });
    assert.ok(!result.cookie);
  }
  const result = await db.getPool().query('SELECT password_hash FROM review_desk.users WHERE email=$1', [normalized.email]);
  assert.equal(result.rowCount, 1);
  assert.ok(result.rows[0].password_hash.startsWith('$argon2id$'));
  assert.equal((await send('login', { ...normalized, password: input.password.trim() })).status, 401);
  await login(send, normalized);
});

test('both credential endpoints reject malformed, oversized, privileged and unsupported input', async t => {
  const send = await api(t);
  const valid = account('format');
  for (const action of ['register', 'login']) {
    for (const data of ['{','null',[],{}, { password: valid.password }, { email: valid.email },
      { ...valid, email: 'bad' }, { ...valid, password: 'x'.repeat(14) }, { ...valid, password: 'x'.repeat(129) },
      { ...valid, role: 'admin' }, { ...valid, verified: true }, { ...valid, user_id: 'other' }]) {
      assert.equal((await send(action, data)).status, 400);
    }
    assert.equal((await send(action, { ...valid, password: 'x'.repeat(5000) })).status, 413);
    assert.equal((await send(action, valid, null, { 'content-type': 'text/plain' })).status, 415);
  }
});

test('all writes require exact origin, custom header and JSON, including login and logout', async t => {
  const send = await api(t);
  for (const action of ['register','login','logout','logout-all']) {
    for (const headers of [{ origin: null }, { origin: 'null' }, { origin: 'https://other.example' },
      { 'x-review-desk': null }, { 'x-review-desk': '0' }, { 'sec-fetch-site': 'cross-site' }]) {
      assert.equal((await send(action, {}, null, headers)).status, 403);
    }
    assert.equal((await send(action, {}, null, { 'content-type': 'text/plain' })).status, 415);
  }
  assert.equal((await send('logout-all')).status, 401);
});

test('unknown and incorrect credentials match, failures produce no audit rows or cookies', async t => {
  const send = await api(t);
  const input = account('unknown-test');
  await send('register', input);
  const events = async () => (await db.getPool().query('SELECT count(*) FROM review_desk.audit_events')).rows[0].count;
  const before = await events();
  const wrong = await send('login', { ...input, password: 'wrong synthetic password' });
  const unknown = await send('login', account('absent'));
  assert.equal(wrong.status, 401);
  assert.deepEqual(unknown.json, wrong.json);
  assert.equal(unknown.status, 401);
  assert.ok(!wrong.set && !unknown.set);
  assert.equal(await events(), before);
  assert.deepEqual(send.activity(), { registrations: 1, failedLogins: 2, throttled: 0, logoutAll: 0 });
});

test('fresh cookies, fixation resistance, current user and idempotent logout', async t => {
  const send = await api(t);
  const input = account('rotation');
  await send('register', input);
  const first = await login(send, input);
  const second = await send('login', input, first);
  assert.ok(second.cookie && second.cookie !== first);
  assert.ok(/HttpOnly/.test(second.set) && /SameSite=Strict/.test(second.set) && /Path=\//.test(second.set));
  assert.ok(/Max-Age=28800/.test(second.set) && !/Domain=|Secure/.test(second.set));
  assert.deepEqual(Object.keys(second.json), ['user']);
  assert.deepEqual(Object.keys(second.json.user).sort(), ['email','id']);
  assert.equal(second.json.user.email, input.email);
  const me = await send('me', {}, second.cookie);
  assert.equal(me.status, 200);
  assert.deepEqual(me.json, second.json);
  for (const bad of [undefined, first, 'review_session=malformed', 'review_session=' + randomBytes(32).toString('base64url')]) {
    assert.equal((await send('me', {}, bad)).status, 401);
  }
  assert.equal((await send('logout', {}, second.cookie, { origin: null })).status, 403);
  assert.equal((await send('me', {}, second.cookie)).status, 200);
  for (const cookie of [second.cookie, second.cookie, undefined]) {
    const result = await send('logout', {}, cookie);
    assert.equal(result.status, 204);
    // Cookie attributes are unordered. Check deletion and every scope/security attribute.
    const attributes = new Set(result.set.split('; '));
    for (const field of ['review_session=', 'Path=/', 'HttpOnly', 'SameSite=Strict']) {
      assert.ok(attributes.has(field));
    }
    assert.ok(/Expires=[^;]*1970/.test(result.set) && !/Max-Age|Domain=|Secure/.test(result.set));
  }
  assert.equal((await send('me', {}, second.cookie)).status, 401);
});

test('independent devices, scoped logout-all and no client-selected target', async t => {
  const send = await api(t);
  const a = account('multi'), b = account('other');
  await send('register', a);
  await send('register', b);
  const one = await login(send,a), two = await login(send,a), other = await login(send,b);
  await send('logout', {}, one);
  assert.equal((await send('me', {}, two)).status, 200);
  const three = await login(send,a);
  const target = (await send('me', {}, other)).json.user.id;
  assert.equal((await send('logout-all', { userId: target }, two)).status, 400);
  assert.equal((await send('logout-all', {}, two, { 'x-review-desk': null })).status, 403);
  const result = await send('logout-all', {}, three);
  assert.equal(result.status, 204);
  assert.ok(/Expires=.*1970/.test(result.set));
  for (const cookie of [two,three]) assert.equal((await send('me', {}, cookie)).status, 401);
  assert.equal((await send('logout-all', {}, three)).status, 401);
  assert.equal((await send('me', {}, other)).status, 200);
  assert.equal(send.activity().logoutAll, 1);
});

test('idle and absolute expiration independently prevent revival and logout-all', async t => {
  const send = await api(t);
  const input = account('expiry');
  await send('register', input);
  const live = await login(send,input);
  for (const [age,idle,lifetime] of [[60,31,300],[482,3,480]]) {
    const cookie = await login(send,input);
    const key = digest(cookie.split('=')[1]);
    await cluster.admin.query(`UPDATE review_desk.auth_sessions SET
      created_at=now()-$2 * interval '1 minute', last_seen_at=now()-$3 * interval '1 minute',
      expires_at=now()-($2-$4) * interval '1 minute' WHERE token_digest=$1`, [key,age,idle,lifetime]);
    assert.equal((await send('me', {}, cookie)).status, 401);
    assert.equal((await send('logout-all', {}, cookie)).status, 401);
    assert.equal((await send('me', {}, cookie)).status, 401);
    assert.equal((await send('me', {}, live)).status, 200);
  }
});

test('account and IP limits reject attempts, ignore forwarded IPs and recover', async t => {
  let now = 0;
  const send = await api(t, { AUTH_ACCOUNT_LIMIT: '1', AUTH_WINDOW_SECONDS: '5' }, () => now);
  for (const op of ['login','register']) {
    const input = account('limit-' + op);
    await send(op, input);
    const blocked = await send(op, { ...input, email: input.email.toUpperCase() });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.retry, '5');
    now += 5001;
    assert.equal((await send(op, input)).status, op === 'login' ? 401 : 202);
  }
  const limited = await api(t, { AUTH_IP_LIMIT: '1' });
  assert.equal(send.activity().throttled, 2);
  await limited('login', {});
  assert.equal((await limited('register', account('rate'), null, { 'x-forwarded-for': '192.0.2.1' })).status, 429);
});

test('outages and unsafe configuration fail closed with no private diagnostic or logging', async t => {
  const error = new Error('synthetic-private-marker');
  const send = await api(t, {}, Date.now, { getPool() { throw error; } });
  const disabled = await api(t, { NODE_ENV: 'production' });
  const log = t.mock.method(console, 'error', () => {});
  const info = t.mock.method(console, 'log', () => {});
  const cookie = 'review_session=' + randomBytes(32).toString('base64url');
  for (const action of ['login','register','logout','logout-all','me']) {
    const result = await send(action, ['login','register'].includes(action) ? account('offline') : {}, cookie);
    assert.equal(result.status, 503);
    assert.deepEqual(result.json, { error: 'Authentication unavailable.' });
    assert.ok(!result.set);
  }
  assert.equal((await disabled('login', account('offline'))).status, 503);
  assert.ok(log.mock.callCount() === 0 && info.mock.callCount() === 0);
});
