const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const argon2 = require('argon2');
const { startCluster } = require('../../db/testing/cluster');
const { migrate } = require('../../db/migrate');
const { applicationDatabase } = require('../../db/pool');
const { register, authenticate } = require('../accounts');
const { issue, currentUser, revoke, cleanup } = require('../sessions');
const { digest } = require('../security');
const { needsUpgrade } = require('../password');

let cluster, db, pool;
before(async () => {
  cluster = await startCluster();
  await migrate(cluster.admin, true);
  db = applicationDatabase(() => cluster.config);
  pool = db.getPool();
});
after(async () => {
  await db?.close();
  await cluster?.stop();
});

test('duplicate saves preserve the original credential and do not create a session', async () => {
  const input = { email: 'duplicate@example.org', password: randomBytes(24).toString('hex') };
  await register(pool, input);
  await register(pool, { ...input, password: 'different synthetic value' });
  const result = await pool.query('SELECT password_hash FROM review_desk.users WHERE email=$1', [input.email]);
  assert.equal(result.rowCount, 1);
  assert.ok(result.rows[0].password_hash.startsWith('$argon2id$'));
  assert.ok(await authenticate(pool, input));
  assert.equal((await pool.query('SELECT 1 FROM review_desk.auth_sessions')).rowCount, 0);
});

test('a valid login upgrades a legacy hash, records only a digest, and audits sign-in and revocation', async () => {
  const input = { email: 'upgrade@example.org', password: randomBytes(24).toString('hex') };
  const old = await argon2.hash(input.password, { memoryCost: 8192, timeCost: 2, parallelism: 1 });
  await pool.query('INSERT INTO review_desk.users (username,email,password_hash) VALUES ($1,$2,$3)',
    ['upgrade', input.email, old]);
  const account = await authenticate(pool, input);
  assert.ok(account.upgrade);
  const token = await issue(pool, account, null);
  const { rows: [saved] } = await pool.query(`
    SELECT u.password_hash, s.token_digest, s.expires_at - s.created_at = interval '8 hours' AS lifetime
    FROM review_desk.users u JOIN review_desk.auth_sessions s ON u.id=s.user_id WHERE u.email=$1`, [input.email]);
  assert.ok(!needsUpgrade(saved.password_hash) && saved.password_hash !== old);
  assert.ok(saved.token_digest.length === 32 && saved.token_digest.equals(digest(token)));
  assert.ok(saved.lifetime);
  assert.ok(await currentUser(pool, digest(token)));
  assert.equal(await issue(pool, account, null), null);
  await revoke(pool, digest(token));
  assert.equal(await currentUser(pool, digest(token)), null);
  const events = await pool.query('SELECT event_type FROM review_desk.audit_events WHERE user_id=$1 ORDER BY id',
    [account.user.id]);
  assert.deepEqual(events.rows.map(row => row.event_type), ['signed_in', 'signed_out']);
});

test('audit failure rolls back session issuance and revocation', async () => {
  const input = { email: 'atomic@example.org', password: randomBytes(24).toString('hex') };
  await register(pool, input);
  const account = await authenticate(pool, input);
  const first = await issue(pool, account, null);
  // Fault injection stays in the disposable cluster and affects only this test.
  await cluster.admin.query('REVOKE INSERT (user_id,event_type) ON review_desk.audit_events FROM review_desk_app');
  try {
    await assert.rejects(issue(pool, account, digest(first)), { code: '42501' });
    await assert.rejects(revoke(pool, digest(first), true), { code: '42501' });
  } finally {
    await cluster.admin.query('GRANT INSERT (user_id,event_type) ON review_desk.audit_events TO review_desk_app');
  }
  const rows = await pool.query('SELECT token_digest FROM review_desk.auth_sessions WHERE user_id=$1', [account.user.id]);
  assert.equal(rows.rowCount, 1);
  assert.ok(rows.rows[0].token_digest.equals(digest(first)));
});

test('activity writes are throttled, never move expiry, and cleanup retains unexpired sessions', async () => {
  const input = { email: 'activity@example.org', password: randomBytes(24).toString('hex') };
  await register(pool, input);
  const account = await authenticate(pool, input);
  const key = digest(await issue(pool, account, null));
  const read = async () => (await pool.query(`
    SELECT last_seen_at::text AS seen, expires_at::text AS expiry
    FROM review_desk.auth_sessions WHERE token_digest=$1`, [key])).rows[0];
  const original = await read();
  await currentUser(pool, key);
  assert.deepEqual(await read(), original);
  await cluster.admin.query(`UPDATE review_desk.auth_sessions SET created_at=now()-interval '2 minutes',
    last_seen_at=now()-interval '2 minutes', expires_at=now()+interval '6 hours' WHERE token_digest=$1`, [key]);
  const previous = await read();
  await currentUser(pool, key);
  const updated = await read();
  assert.notEqual(updated.seen, previous.seen);
  assert.equal(updated.expiry, previous.expiry);
  const idle = digest(await issue(pool, account, null));
  await cluster.admin.query(`UPDATE review_desk.auth_sessions SET created_at=now()-interval '1 hour',
    last_seen_at=now()-interval '31 minutes', expires_at=now()+interval '1 hour' WHERE token_digest=$1`, [idle]);
  assert.equal(await currentUser(pool, idle), null);
  assert.equal((await cleanup(pool)).rowCount, 1);
  assert.ok(await currentUser(pool, key));
});
