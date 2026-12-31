const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { once } = require('node:events');
const express = require('express');
const { applicationDatabase } = require('../../db/pool');
const { startCluster } = require('../../db/testing/cluster');
const { migrate } = require('../../db/migrate');
const { authRouter } = require('../../auth/routes');
const { scanRouter } = require('../routes');
const { keyring } = require('../keys');
const { detect } = require('../../rules');
const { cleanup } = require('../cleanup');
const { claim, recover, fail, load } = require('../jobs');
const { processNext, publish, analyze } = require('../process');

const keys = keyring({ active: 1, keys: { 1: randomBytes(32).toString('base64') } });
const text = ' 🌙 a@example.org\r\na@example.org +91 98765 43210 API key: invented_value ';
const draft = () => ({ text, requestId: randomUUID() });
let cluster, db, pool, origin, server, owner, other, online;
const getKeys = () => {
  if (!online) throw new Error('offline');
  return keys;
};

async function request(cookie, path = '', body, method = body ? 'POST' : 'GET', extra = {}) {
  const headers = { origin, 'x-review-desk': '1', 'content-type': 'application/json', ...extra };
  if (cookie) headers.cookie = cookie;
  const res = await fetch(origin + '/api/' + (path.startsWith('auth/') ? path : 'scans' + path),
    { method, headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const raw = await res.text();
  assert.doesNotMatch(raw, /encrypted_text|key_version|user_id|review_desk\.|stack trace|lease_until/);
  return { status: res.status, body: raw && JSON.parse(raw), cookie: res.headers.get('set-cookie')?.split(';')[0] };
}

async function account() {
  const input = { email: randomUUID() + '@example.org', password: randomBytes(22).toString('hex') };
  assert.equal((await request(null, 'auth/register', input)).status, 202);
  const result = await request(null, 'auth/login', input);
  assert.equal(result.status, 200);
  return result.cookie;
}

before(async () => {
  cluster = await startCluster();
  await migrate(cluster.admin, true);
  db = applicationDatabase(() => cluster.config);
  pool = db.getPool();
  const app = express();
  app.locals.database = db;
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
  const config = { NODE_ENV: 'development', AUTH_ORIGIN: origin, AUTH_IP_LIMIT: '500' };
  app.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use('/api/auth', authRouter(config));
  app.use('/api/scans', scanRouter(config, getKeys));
  other = await account();
});
beforeEach(async () => {
  online = true;
  owner = await account();
});
afterEach(async () => {
  await pool?.query('DELETE FROM review_desk.scan_submissions');
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await db?.close();
  await cluster?.stop();
});

async function queue(input = draft()) {
  const result = await request(owner, '', input);
  assert.equal(result.status, 202);
  return result.body.id;
}
const pathFor = id => '/' + id;
const job = async id => (await pool.query('SELECT * FROM review_desk.scan_jobs WHERE submission_id=$1', [id])).rows[0];

test('session, origin, CSRF, JSON and exact input boundaries', async () => {
  for (const cookie of [null, 'review_session=' + 'A'.repeat(43)]) {
    assert.equal((await request(cookie, '', draft())).status, 401);
  }
  for (const headers of [{ origin: 'https://example.org' }, { 'x-review-desk': '' }]) {
    assert.equal((await request(owner, '', draft(), 'POST', headers)).status, 403);
  }
  assert.equal((await request(owner, '', draft(), 'POST', { 'content-type': 'text/plain' })).status, 415);
  for (const bad of ['{', { userId: randomUUID() }, { text: ' ' }, { text: '\ud800' }, { requestId: [] },
    ...[0, 31, 1.5, null, '7'].map(retentionDays => ({ retentionDays }))]) {
    assert.equal((await request(owner, '', typeof bad === 'string' ? bad : { ...draft(), ...bad })).status, 400);
  }
  for (const length of [30001, 200000]) {
    assert.equal((await request(owner, '', { ...draft(), text: 'a'.repeat(length) })).status, 413);
  }
  await queue({ ...draft(), text: '文'.repeat(30000) });
  await cluster.admin.query(`UPDATE review_desk.auth_sessions SET created_at=now()-interval '2 hours',
    last_seen_at=now()-interval '1 hour', expires_at=now()-interval '1 second'
    WHERE token_digest=$1`, [require('../../auth/security').digest(owner.split('=')[1])]);
  assert.equal((await request(owner)).status, 401);
});

test('concurrent retries deduplicate, conflicts do not extend expiry and accounts are isolated', async () => {
  const input = draft();
  const pair = await Promise.all([request(owner, '', input), request(owner, '', input)]);
  assert.deepEqual(pair.map(r => r.status).sort(), [200, 202]);
  assert.deepEqual(pair[0].body, pair[1].body);
  assert.deepEqual(Object.keys(pair[0].body).sort(), ['createdAt', 'expiresAt', 'id']);
  const path = pathFor(pair[0].body.id);
  for (const changed of [{ text: text.trim() }, { retentionDays: 1 }]) {
    assert.equal((await request(owner, '', { ...input, ...changed })).status, 409);
  }
  assert.equal((await pool.query('SELECT 1 FROM review_desk.scan_jobs')).rowCount, 1);
  assert.equal((await request(other)).body.scans.length, 0);
  assert.equal((await request(other, '', input)).status, 202);
  for (const suffix of ['', '/status', '/findings']) {
    assert.equal((await request(other, path + suffix)).status, 404);
  }
  assert.equal((await request(other, path, {}, 'DELETE')).status, 404);
  assert.equal((await request(owner, path, {}, 'DELETE', { 'x-review-desk': '' })).status, 403);
  assert.equal((await request(owner, path)).body.text, text);
});

test('rollback on job or audit failure leaves no submission', async () => {
  for (const table of ['scan_jobs', 'audit_events']) {
    const grant = table === 'scan_jobs' ? 'INSERT' : 'INSERT (user_id,event_type)';
    await cluster.admin.query(`REVOKE ${grant} ON review_desk.${table} FROM review_desk_app`);
    try {
      assert.equal((await request(owner, '', draft())).status, 503);
      assert.equal((await pool.query('SELECT 1 FROM review_desk.scan_submissions')).rowCount, 0);
    } finally {
      await cluster.admin.query(`GRANT ${grant} ON review_desk.${table} TO review_desk_app`);
    }
  }
});

test('encrypted storage, shared detection offsets, safe metadata, audit and cascade', async () => {
  const id = await queue();
  const path = pathFor(id);
  const row = (await pool.query('SELECT encrypted_text FROM review_desk.scan_submissions WHERE id=$1', [id])).rows[0];
  assert.ok(!row.encrypted_text.includes('invented_value'));
  assert.equal((await request(owner, path + '/status')).body.reviewStatus, 'unavailable');
  await processNext(pool, getKeys);
  const result = (await request(owner, path + '/findings')).body;
  assert.equal(result.status, 'succeeded');
  assert.equal(result.reviewStatus, 'pending');
  assert.deepEqual(result.findings, detect(text).map(({ start, end }, i) => ({
    start, end, category: ['email', 'email', 'phone_in', 'credential'][i], decision: null, revision: 0
  })));
  assert.equal((await request(owner, path)).body.text, text);
  assert.equal((await request(owner, path, {}, 'DELETE')).status, 204);
  assert.equal(await job(id), undefined);
  assert.equal((await pool.query('SELECT 1 FROM review_desk.findings WHERE submission_id=$1', [id])).rowCount, 0);
  const events = await pool.query(`SELECT event_type FROM review_desk.audit_events
    WHERE user_id=$1 ORDER BY id`, [(await request(owner, 'auth/me')).body.user.id]);
  assert.deepEqual(events.rows.map(r => r.event_type), ['signed_in', 'scan_saved', 'scan_opened', 'scan_deleted']);
});

test('bounded history, retention limits, zero findings and expiry before physical cleanup', async () => {
  const ids = [];
  for (const days of [1, undefined, 30]) {
    const id = await queue({ ...draft(), retentionDays: days, text: 'ordinary' });
    ids.push(id);
    const row = (await request(owner, pathFor(id) + '/status')).body;
    assert.equal(Date.parse(row.expiresAt) - Date.parse(row.createdAt), (days ?? 7) * 86400000);
  }
  const page = (await request(owner, '?limit=1&offset=1')).body.scans;
  assert.deepEqual(page.map(r => r.id), [ids[1]]);
  assert.ok(!('text' in page[0]));
  for (const query of ['?limit=51', '?offset=-1', '?limit=2&limit=3']) {
    assert.equal((await request(owner, query)).status, 400);
  }
  await cluster.admin.query(`UPDATE review_desk.scan_submissions SET created_at=now()-interval '1 day',
    expires_at=now() WHERE id=$1`, [ids[0]]);
  for (const suffix of ['', '/status', '/findings']) {
    assert.equal((await request(owner, pathFor(ids[0]) + suffix)).status, 404);
  }
  assert.equal((await request(owner)).body.scans.length, 2);
  await processNext(pool, getKeys);
  assert.equal((await request(owner, pathFor(ids[1]) + '/status')).body.reviewStatus, 'complete');
  assert.equal((await job(ids[0])).attempt_count, 0);
  assert.equal(await cleanup(pool, true), 1);
  assert.equal(await cleanup(pool), 1);
  assert.equal(await cleanup(pool), 0);
  assert.equal(await job(ids[0]), undefined);
  assert.ok(await job(ids[2]));
});

async function ready(id) {
  await pool.query(`UPDATE review_desk.scan_jobs SET available_at=now()-interval '1 minute'
    WHERE submission_id=$1`, [id]);
}

test('exclusive claims, abandoned lease recovery and stale publication', async () => {
  const id = await queue();
  const claims = (await Promise.all([claim(pool), claim(pool)])).filter(Boolean);
  assert.equal(claims.length, 1);
  const [old] = claims;
  await pool.query(`UPDATE review_desk.scan_jobs SET available_at=now()-interval '2 minutes',
    lease_until=now()-interval '1 second' WHERE submission_id=$1`, [id]);
  assert.equal(await publish(pool, old, analyze(text)), false);
  await recover(pool);
  assert.equal((await job(id)).status, 'queued');
  await ready(id);
  const fresh = await claim(pool);
  assert.equal(fresh.attempt, 2);
  assert.equal(await publish(pool, old, analyze(text)), false);
  assert.equal(await fail(pool, old, 'unavailable'), false);
  assert.equal(await publish(pool, fresh, analyze(text)), true);
  assert.equal(await publish(pool, fresh, analyze(text)), false);
  assert.equal((await request(owner, '/' + id + '/findings')).body.findings.length, 4);
});

test('missing keys fail closed, bounded backoff and third failure is terminal', async () => {
  const id = await queue();
  online = false;
  assert.equal((await request(owner, '/' + id)).status, 503);
  assert.equal((await request(owner, '', draft())).status, 503);
  for (const delay of [5, 30]) {
    await processNext(pool, getKeys);
    const result = await pool.query(`SELECT extract(epoch FROM available_at-now())::float AS wait
      FROM review_desk.scan_jobs WHERE submission_id=$1`, [id]);
    assert.ok(Math.abs(result.rows[0].wait - delay) < 3);
    await ready(id);
  }
  await processNext(pool, getKeys);
  const failed = await job(id);
  assert.equal(failed.attempt_count, 3);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.error_code, 'unavailable');
  assert.equal(await claim(pool), undefined);
});

test('deletion during processing prevents all subsequent callbacks', async () => {
  const id = await queue();
  const active = await claim(pool);
  assert.ok(await load(pool, active));
  assert.equal((await request(owner, '/' + id, {}, 'DELETE')).status, 204);
  assert.equal(await load(pool, active), undefined);
  assert.equal(await publish(pool, active, analyze(text)), false);
  assert.equal(await fail(pool, active, 'timeout'), false);
});

test('corrupt envelope cannot be opened or processed', async () => {
  const id = await queue();
  await cluster.admin.query(`UPDATE review_desk.scan_submissions
    SET encrypted_text=substring(encrypted_text FROM 2) WHERE id=$1`, [id]);
  assert.equal((await request(owner, '/' + id)).status, 503);
  await processNext(pool, getKeys);
  assert.equal((await job(id)).error_code, 'unreadable');
  assert.equal((await request(owner, '/' + id + '/findings')).body.findings.length, 0);
});

test('submission attempts are rate limited per account', async () => {
  for (let i = 0; i < 20; i++) assert.equal((await request(owner, '', {})).status, 400);
  assert.equal((await request(owner, '', draft())).status, 429);
  assert.equal((await request(other, '', draft())).status, 202);
});

test('expired retries cannot disclose or restore records pending cleanup', async () => {
  const input = draft();
  const id = await queue(input);
  const active = await claim(pool);
  await cluster.admin.query(`UPDATE review_desk.scan_submissions
    SET created_at=now()-interval '7 days',expires_at=now() WHERE id=$1`, [id]);
  assert.equal((await request(owner, '', input)).status, 409);
  assert.equal((await request(owner, '/' + id, {}, 'DELETE')).status, 404);
  assert.equal(await load(pool, active), undefined);
  assert.equal(await publish(pool, active, analyze(text)), false);
  assert.equal(await cleanup(pool), 1);
  assert.equal(await job(id), undefined);
});

test('publication rolls back the entire batch when success cannot commit', async () => {
  const id = await queue();
  const active = await claim(pool);
  await cluster.admin.query('REVOKE UPDATE (finished_at) ON review_desk.scan_jobs FROM review_desk_app');
  try {
    await assert.rejects(publish(pool, active, analyze(text)), { code: '42501' });
    assert.equal((await job(id)).status, 'running');
    assert.equal((await request(owner, '/' + id + '/findings')).body.findings.length, 0);
  } finally {
    await cluster.admin.query('GRANT UPDATE (finished_at) ON review_desk.scan_jobs TO review_desk_app');
  }
  assert.equal(await publish(pool, active, analyze(text)), true);
});

test('parallel recovery after the third interruption records only one failure', async () => {
  const id = await queue();
  await claim(pool);
  await pool.query(`UPDATE review_desk.scan_jobs SET attempt_count=3,
    available_at=now()-interval '2 minutes',lease_until=now()-interval '1 second'
    WHERE submission_id=$1`, [id]);
  await Promise.all([recover(pool), recover(pool)]);
  const failed = await job(id);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.error_code, 'timeout');
  const events = await pool.query(`SELECT 1 FROM review_desk.audit_events
    WHERE user_id=$1 AND event_type='scan_failed'`, [(await request(owner, 'auth/me')).body.user.id]);
  assert.equal(events.rowCount, 1);
});

test('missing configuration and database failures return only a generic service error', async () => {
  const input = draft();
  const id = await queue(input);
  online = false;
  assert.equal((await request(other, '/' + id)).status, 404);
  assert.equal((await request(owner, '/' + id + '/status')).status, 200);
  const getPool = db.getPool;
  db.getPool = () => { throw new Error('internal database diagnostic'); };
  try {
    const result = await request(owner, '', input);
    assert.equal(result.status, 503);
    assert.deepEqual(result.body, { error: 'Saved scans unavailable.' });
  } finally {
    db.getPool = getPool;
  }
});

test('dashboard summary aggregates owned unexpired scans and findings without decrypting', async () => {
  assert.equal((await request(null, '/summary')).status, 401);
  assert.equal((await request(owner, '/summary', undefined, 'GET', { origin: 'https://example.org' })).status, 403);

  const empty = await request(owner, '/summary');
  assert.equal(empty.status, 200);
  assert.equal(empty.body.totalScans, 0);
  assert.equal(empty.body.pendingReviews, 0);
  assert.equal(empty.body.completedReviews, 0);
  assert.equal(empty.body.totalFindings, 0);
  assert.deepEqual(empty.body.categories, { email: 0, phone_in: 0, credential: 0 });
  assert.equal(empty.body.dailyActivity.length, 30);

  const queuedId = await queue();
  const doneId = await queue();
  const expiredId = await queue();
  await processNext(pool, getKeys);
  await processNext(pool, getKeys);

  // Mark one processed scan's findings complete, expire another, and ensure other account stays isolated.
  await cluster.admin.query(`UPDATE review_desk.findings SET decision='confirmed', decided_at=now(), revision=1
    WHERE submission_id=$1`, [doneId]);
  await cluster.admin.query(`UPDATE review_desk.scan_submissions
    SET created_at=now()-interval '2 hours', expires_at=now()-interval '1 second'
    WHERE id=$1`, [expiredId]);

  online = false; // Summary must not require encryption keys or decrypt plaintext.
  const ownerSummary = await request(owner, '/summary');
  assert.equal(ownerSummary.status, 200);
  assert.equal(ownerSummary.body.totalScans, 2);
  assert.equal(ownerSummary.body.recentWeekScans, 2);
  assert.equal(ownerSummary.body.pendingReviews, 1);
  assert.equal(ownerSummary.body.completedReviews, 1);
  assert.equal(ownerSummary.body.totalFindings, 8);
  assert.deepEqual(ownerSummary.body.categories, { email: 4, phone_in: 2, credential: 2 });
  assert.deepEqual(ownerSummary.body.decisions, { pending: 4, confirmed: 4, dismissed: 0 });
  assert.equal(ownerSummary.body.dailyActivity.at(-1).count, 2);

  const ownerList = await request(owner, '?limit=10&offset=0');
  assert.equal(ownerList.status, 200);
  assert.equal(ownerList.body.scans.length, 2);
  assert.equal(ownerList.body.scans[0].findingCount, 4);

  const otherSummary = await request(other, '/summary');
  assert.equal(otherSummary.status, 200);
  assert.equal(otherSummary.body.totalScans, 0);
  assert.equal(otherSummary.body.totalFindings, 0);
  assert.ok(queuedId);
});
