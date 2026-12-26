const { transaction, audit } = require('../auth/sessions');
const { decrypt } = require('./crypto');

const metadata = `s.id, s.created_at AS "createdAt", s.expires_at AS "expiresAt", j.status,
  CASE WHEN j.status <> 'succeeded' THEN 'unavailable'
    WHEN EXISTS (SELECT 1 FROM review_desk.findings f
      WHERE f.submission_id=s.id AND f.decision IS NULL) THEN 'pending'
    ELSE 'complete' END AS "reviewStatus"`;
const owned = `FROM review_desk.scan_submissions s
  JOIN review_desk.scan_jobs j ON j.submission_id=s.id
  WHERE s.user_id=$1 AND s.expires_at > statement_timestamp()`;

async function list(pool, user, limit, offset) {
  const result = await pool.query(`SELECT ${metadata} ${owned}
    ORDER BY s.created_at DESC, s.id DESC LIMIT $2 OFFSET $3`, [user, limit, offset]);
  return { scans: result.rows };
}

async function status(pool, user, id) {
  return (await pool.query(`SELECT ${metadata} ${owned} AND s.id=$2`, [user, id])).rows[0];
}

async function findings(pool, user, id) {
  return (await pool.query(`SELECT ${metadata},
    ARRAY(SELECT json_build_object('start',start_unit,'end',end_unit,
      'category',rule_code,'decision',decision,'revision',revision)
      FROM review_desk.findings WHERE submission_id=s.id ORDER BY start_unit) AS findings
    ${owned} AND s.id=$2`, [user, id])).rows[0];
}

function open(pool, user, id, getKeys) {
  return transaction(pool, async client => {
    const { rows: [row] } = await client.query(`SELECT ${metadata},
      s.user_id,s.encrypted_text,s.key_version,s.text_units ${owned} AND s.id=$2 FOR SHARE OF s`,
    [user, id]);
    if (!row) return;
    const text = decrypt(getKeys(), row);
    const live = await status(client, user, id);
    if (!live) return;
    await audit(client, user, 'scan_opened');
    return { ...live, text };
  });
}

function remove(pool, user, id) {
  return transaction(pool, async client => {
    const deleted = await client.query(`DELETE FROM review_desk.scan_submissions
      WHERE user_id=$1 AND id=$2 AND expires_at > clock_timestamp()`, [user, id]);
    if (!deleted.rowCount) return false;
    await audit(client, user, 'scan_deleted');
    return true;
  });
}

module.exports = { list, status, findings, open, remove };
