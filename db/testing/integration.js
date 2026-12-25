const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { startCluster } = require('./cluster');
const { migrate, verifyRole } = require('../migrate');
const { createPool, applicationDatabase, check } = require('../pool');
const app = require('../../server');

let cluster, admin, runtime;
before(async () => {
  cluster = await startCluster();
  admin = cluster.admin;
  runtime = createPool(cluster.config);
});
after(async () => {
  await runtime?.end();
  await cluster?.stop();
});

test('status is read-only, migrations apply exactly once and a failed batch rolls back', async () => {
  const pending = await migrate(admin);
  assert.equal(pending.length, 5);
  assert.ok(pending.every(m => m.status === 'pending'));
  const schema = await admin.query("SELECT to_regnamespace('review_desk') AS name");
  assert.equal(schema.rows[0].name, null);
  const applied = await migrate(admin, true);
  assert.ok(applied.every(m => m.status === 'installed'));
  const history = () => admin.query('SELECT * FROM review_desk.schema_migrations ORDER BY name');
  const previous = (await history()).rows;
  assert.equal(previous.length, 5);
  assert.ok((await migrate(admin, true)).every(m => m.status === 'applied'));
  assert.deepEqual((await history()).rows, previous);

  const dir = path.join(cluster.root, 'fixtures');
  fs.cpSync(path.join(__dirname, '../migrations'), dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '006_probe.sql'), 'CREATE TABLE review_desk.probe (id integer)');
  fs.writeFileSync(path.join(dir, '007_fail.sql'), 'SELECT 1 / 0');
  await assert.rejects(migrate(admin, true, dir), /007_fail/);
  assert.equal((await admin.query("SELECT to_regclass('review_desk.probe') AS name")).rows[0].name, null);
  assert.deepEqual((await history()).rows, previous);
  fs.appendFileSync(path.join(dir, '001_accounts.sql'), '\n-- changed');
  await assert.rejects(migrate(admin, true, dir), /history differs/);
  await assert.rejects(migrate(runtime, true), { code: '42501' });
});

test('real application login, SELECT 1 and HTTP success, then failed login returns a generic 503', async t => {
  await check(runtime);
  await verifyRole(runtime);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const original = app.locals.database;
  t.after(async () => {
    server.close();
    await app.locals.database.close();
    app.locals.database = original;
  });
  const url = 'http://127.0.0.1:' + server.address().port + '/api/health/db';
  for (const ok of [true, false]) {
    app.locals.database = applicationDatabase(() => ok ? cluster.config
      : { ...cluster.config, password: randomUUID() });
    const response = await fetch(url);
    assert.equal(response.status, ok ? 200 : 503);
    assert.deepEqual(await response.json(), { status: ok ? 'ok' : 'unavailable' });
    await app.locals.database.close();
  }
});

// The cluster is disposable. Keep each expected SQL error in its own transaction.
const query = (sql, values) => runtime.query(sql, values);
const reject = (code, sql, values) => assert.rejects(query(sql, values), { code });
const account = 'INSERT INTO review_desk.users (username, password_hash) VALUES ($1, $2) RETURNING id';
const hashFixture = '$argon2id$synthetic-format-only';
test('nullable email preserves username accounts and enforces canonical uniqueness', async () => {
  const sql = 'INSERT INTO review_desk.users (username, password_hash, email) VALUES ($1, $2, $3)';
  await query(sql, ['legacy_one', hashFixture, null]);
  await query(sql, ['legacy_two', hashFixture, null]);
  await query(sql, ['new_one', hashFixture, 'new@example.org']);
  await reject('23505', sql, ['new_two', hashFixture, 'new@example.org']);
  await reject('23514', sql, ['mixed_case', hashFixture, 'New@example.org']);
  await reject('42501', 'UPDATE review_desk.users SET email=NULL WHERE false');
});
const session = 'INSERT INTO review_desk.auth_sessions (user_id, token_digest) VALUES ($1, $2)';
const submission = `INSERT INTO review_desk.scan_submissions
  (user_id, request_id, encrypted_text, key_version, text_units) VALUES ($1,$2,$3,$4,$5) RETURNING id`;
const job = 'INSERT INTO review_desk.scan_jobs (submission_id) VALUES ($1)';
const finding = `INSERT INTO review_desk.findings (submission_id, start_unit, end_unit, rule_code)
  VALUES ($1,$2,$3,$4)`;
const audit = 'INSERT INTO review_desk.audit_events (user_id, event_type) VALUES ($1,$2)';

test('rejects malformed accounts, expired sessions, invalid ranges and dangling references', async () => {
  await reject('23514', account, ['A!', hashFixture]);
  await reject('23514', account, ['tester', '']);
  const id = (await query(account, ['unit_tester', hashFixture])).rows[0].id;
  await reject('23505', account, ['unit_tester', hashFixture]);
  const digest = randomBytes(32);
  await query(session, [id, digest]);
  await reject('23505', session, [id, digest]);
  await reject('23514', session, [id, randomBytes(31)]);
  await reject('23514', 'UPDATE review_desk.auth_sessions SET last_seen_at = expires_at WHERE user_id=$1', [id]);
  await reject('23503', session, [randomUUID(), randomBytes(32)]);
  await reject('23503', submission, [randomUUID(), randomUUID(), randomBytes(48), 1, 5]);
  await reject('23503', job, [randomUUID()]);
  await reject('23503', finding, [randomUUID(), 0, 5, 'email']);
  await reject('23503', audit, [randomUUID(), 'scan_saved']);
  await reject('23514', audit, [id, 'arbitrary_message']);
  for (const [bytes, key, units] of [[0,1,1], [48,0,1], [48,1,0], [48,1,30001]]) {
    await reject('23514', submission, [id, randomUUID(), randomBytes(bytes), key, units]);
  }
});

test('request uniqueness is owner-scoped, job states and decisions are constrained, deletes cascade', async () => {
  const owner = (await query(account, ['owner_a', hashFixture])).rows[0].id;
  const other = (await query(account, ['owner_b', hashFixture])).rows[0].id;
  const args = [owner, randomUUID(), randomBytes(48), 1, 30000];
  const id = (await query(submission, args)).rows[0].id;
  await reject('23505', submission, args);
  await query(submission, [other, ...args.slice(1)]);
  await reject('23514', `UPDATE review_desk.scan_submissions
    SET expires_at = created_at + interval '31 days' WHERE id=$1`, [id]);
  await query(session, [owner, randomBytes(32)]);
  await query(audit, [owner, 'scan_saved']);
  await query(job, [id]);
  await reject('23505', job, [id]);
  const change = 'UPDATE review_desk.scan_jobs SET status=$2, attempt_count=$3 WHERE submission_id=$1';
  for (const [status, tries] of [['queued',3], ['running',1], ['succeeded',1], ['failed',1], ['other',0]]) {
    await reject('23514', change, [id, status, tries]);
  }
  await query(`UPDATE review_desk.scan_jobs SET status='running', attempt_count=1,
    lease_until=now()+interval '60 seconds' WHERE submission_id=$1`, [id]);
  await query(`UPDATE review_desk.scan_jobs SET status='succeeded', lease_until=NULL,
    finished_at=now() WHERE submission_id=$1`, [id]);
  await query(finding, [id,3,19,'email']);
  await reject('23505', finding, [id,3,20,'email']);
  for (const row of [[-1,3,'email'], [0,0,'phone_in'], [0,30001,'credential'], [0,1,'unknown']]) {
    await reject('23514', finding, [id,...row]);
  }
  await reject('23514', "UPDATE review_desk.findings SET decision='confirmed' WHERE submission_id=$1", [id]);
  await query(`UPDATE review_desk.findings SET decision='confirmed', decided_at=now(),
    revision=revision+1 WHERE submission_id=$1`, [id]);
  await query('DELETE FROM review_desk.users WHERE id=$1', [owner]);
  for (const sql of [
    'SELECT 1 FROM review_desk.auth_sessions WHERE user_id=$1',
    'SELECT 1 FROM review_desk.audit_events WHERE user_id=$1',
    'SELECT 1 FROM review_desk.scan_submissions WHERE user_id=$1'
  ]) assert.equal((await query(sql, [owner])).rowCount, 0);
  assert.equal((await query('SELECT 1 FROM review_desk.scan_jobs WHERE submission_id=$1', [id])).rowCount, 0);
  assert.equal((await query('SELECT 1 FROM review_desk.findings WHERE submission_id=$1', [id])).rowCount, 0);
  assert.equal((await query('SELECT 1 FROM review_desk.scan_submissions WHERE user_id=$1', [other])).rowCount, 1);
});

test('runtime cannot administer the schema, rewrite audit data or modify immutable fields', async () => {
  const result = await query(`SELECT rolcreatedb, rolcreaterole, rolreplication, rolsuper, rolbypassrls,
    has_database_privilege(current_database(), 'CREATE') AS can_create_schema,
    has_schema_privilege('public', 'CREATE') AS can_create_public
    FROM pg_roles WHERE rolname = current_user`);
  assert.deepEqual(Object.values(result.rows[0]), Array(7).fill(false));
  for (const sql of [
    'CREATE TABLE review_desk.forbidden (id integer)',
    'ALTER SCHEMA review_desk RENAME TO forbidden',
    'DROP TABLE review_desk.findings',
    'SELECT * FROM review_desk.schema_migrations',
    'DELETE FROM review_desk.schema_migrations WHERE false',
    'UPDATE review_desk.audit_events SET occurred_at=now() WHERE false',
    'DELETE FROM review_desk.audit_events WHERE false',
    'TRUNCATE review_desk.audit_events',
    "SELECT nextval('review_desk.audit_events_id_seq')",
    'UPDATE review_desk.scan_submissions SET key_version=2 WHERE false',
    'UPDATE review_desk.findings SET start_unit=1 WHERE false',
    'DELETE FROM review_desk.scan_jobs WHERE false'
  ]) await reject('42501', sql);
});
