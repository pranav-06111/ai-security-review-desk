const { randomUUID } = require('node:crypto');
const { transaction, audit } = require('../auth/sessions');
const { encrypt, decrypt } = require('./crypto');

async function save(pool, keys, user, { requestId, text, retentionDays = 7 }) {
  const id = randomUUID();
  const data = encrypt(keys, { id, user_id: user }, text);
  return transaction(pool, async client => {
    const inserted = await client.query(`
      INSERT INTO review_desk.scan_submissions
        (id,user_id,request_id,encrypted_text,key_version,text_units,expires_at)
      VALUES ($1,$2,$3,$4,$5,$6,now() + $7::integer * interval '24 hours')
      ON CONFLICT (user_id,request_id) DO NOTHING
      RETURNING id, created_at AS "createdAt", expires_at AS "expiresAt"`,
    [id, user, requestId, data.encrypted_text, data.key_version, data.text_units, retentionDays]);
    if (inserted.rowCount) {
      await client.query('INSERT INTO review_desk.scan_jobs (submission_id) VALUES ($1)', [id]);
      await audit(client, user, 'scan_saved');
      return { status: 202, body: inserted.rows[0] };
    }
    // A separate statement sees the winning transaction after a concurrent insert.
    const { rows: [row] } = await client.query(`
      SELECT id,user_id,encrypted_text,key_version,text_units,
        created_at AS "createdAt", expires_at AS "expiresAt",
        expires_at = created_at + $3::integer * interval '24 hours' AS same_duration
      FROM review_desk.scan_submissions
      WHERE user_id=$1 AND request_id=$2 AND expires_at > clock_timestamp() FOR SHARE`,
    [user, requestId, retentionDays]);
    if (!row || !row.same_duration || decrypt(keys, row) !== text) {
      return { status: 409, body: { error: 'Request ID unavailable.' } };
    }
    return { status: 200, body: { id: row.id, createdAt: row.createdAt, expiresAt: row.expiresAt } };
  });
}

module.exports = { save };
