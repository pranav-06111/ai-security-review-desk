const { newToken, digest } = require('./security');

// Fixed SQL fragment shared by reads, conditional activity updates and revocation.
const active = `expires_at > statement_timestamp()
  AND last_seen_at > statement_timestamp() - interval '30 minutes'`;

async function transaction(pool, work) {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    const value = await work(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { discard = true; }
    throw error;
  } finally {
    client.release(discard);
  }
}

function audit(client, userId, event) {
  return client.query('INSERT INTO review_desk.audit_events (user_id, event_type) VALUES ($1,$2)',
    [userId, event]);
}

function issue(pool, account, previousDigest) {
  const { user, previous, upgrade } = account;
  return transaction(pool, async client => {
    // Serialize with logout-all. Never hold a database lock while computing a hash.
    const locked = await client.query(
      'SELECT id FROM review_desk.users WHERE id=$1 AND password_hash=$2 FOR UPDATE', [user.id, previous]);
    if (!locked.rowCount) return null;
    if (upgrade) {
      await client.query('UPDATE review_desk.users SET password_hash=$2 WHERE id=$1', [user.id, upgrade]);
    }
    if (previousDigest) {
      await client.query('DELETE FROM review_desk.auth_sessions WHERE token_digest=$1', [previousDigest]);
    }
    const token = newToken();
    await client.query('INSERT INTO review_desk.auth_sessions (token_digest, user_id) VALUES ($1,$2)',
      [digest(token), user.id]);
    await audit(client, user.id, 'signed_in');
    return token;
  });
}

async function currentUser(pool, key) {
  const { rows: [row] } = await pool.query(`
    SELECT u.id, u.email, s.last_seen_at <= statement_timestamp() - interval '1 minute' AS touch
    FROM review_desk.auth_sessions s JOIN review_desk.users u ON s.user_id=u.id
    WHERE s.token_digest=$1 AND ${active} AND u.email IS NOT NULL`, [key]);
  if (!row) return null;
  if (row.touch) {
    const result = await pool.query(`
      UPDATE review_desk.auth_sessions SET last_seen_at=statement_timestamp()
      WHERE token_digest=$1 AND ${active}
        AND last_seen_at <= statement_timestamp() - interval '1 minute'`, [key]);
    if (!result.rowCount) {
      // Another request may have refreshed or revoked the same session.
      const valid = await pool.query(`
        SELECT 1 FROM review_desk.auth_sessions WHERE token_digest=$1 AND ${active}`, [key]);
      if (!valid.rowCount) return null;
    }
  }
  return { id: row.id, email: row.email };
}

function revoke(pool, key, all = false) {
  return transaction(pool, async client => {
    const { rows: [owner] } = await client.query(`
      SELECT u.id FROM review_desk.users u JOIN review_desk.auth_sessions s ON s.user_id=u.id
      WHERE s.token_digest=$1 AND ${active} FOR UPDATE OF u`, [key]);
    if (!owner) return false;
    const removed = await client.query(`
      DELETE FROM review_desk.auth_sessions WHERE token_digest=$1 AND user_id=$2 AND ${active}`,
      [key, owner.id]);
    if (!removed.rowCount) return false;
    if (all) await client.query('DELETE FROM review_desk.auth_sessions WHERE user_id=$1', [owner.id]);
    await audit(client, owner.id, 'signed_out');
    return true;
  });
}

function cleanup(pool) {
  return pool.query(`DELETE FROM review_desk.auth_sessions WHERE NOT (${active})`);
}

module.exports = { issue, currentUser, revoke, cleanup, transaction, audit };
