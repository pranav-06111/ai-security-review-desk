const { transaction, audit } = require('../auth/sessions');

// A single statement commits the lease before any text is loaded.
async function claim(pool) {
  const result = await pool.query(`
    WITH candidate AS (
      SELECT j.submission_id FROM review_desk.scan_jobs j
      JOIN review_desk.scan_submissions s ON s.id=j.submission_id
      WHERE j.status='queued' AND j.available_at <= statement_timestamp()
        AND s.expires_at > clock_timestamp()
      ORDER BY j.available_at,j.submission_id LIMIT 1 FOR UPDATE OF j SKIP LOCKED
    )
    UPDATE review_desk.scan_jobs j SET status='running', attempt_count=attempt_count+1,
      lease_until=clock_timestamp()+interval '60 seconds'
    FROM candidate c WHERE j.submission_id=c.submission_id
    RETURNING j.submission_id AS id, j.attempt_count AS attempt, j.detector_version`);
  return result.rows[0];
}

async function load(pool, job) {
  const result = await pool.query(`
    SELECT s.id,s.user_id,s.key_version,s.encrypted_text,s.text_units
    FROM review_desk.scan_submissions s JOIN review_desk.scan_jobs j ON s.id=j.submission_id
    WHERE s.id=$1 AND j.attempt_count=$2 AND j.status='running'
      AND s.expires_at > clock_timestamp() AND j.lease_until > clock_timestamp()`,
  [job.id, job.attempt]);
  return result.rows[0];
}

// Lock parent first to serialize publication with cascading deletion.
async function lock(client, job, expired) {
  const { rows: [owner] } = await client.query(`
    SELECT user_id FROM review_desk.scan_submissions
    WHERE id=$1 AND expires_at > clock_timestamp() FOR UPDATE`, [job.id]);
  if (!owner) return;
  const live = await client.query(`
    SELECT 1 FROM review_desk.scan_jobs j JOIN review_desk.scan_submissions s ON s.id=j.submission_id
    WHERE j.submission_id=$1 AND attempt_count=$2 AND status='running'
      AND s.expires_at > clock_timestamp()
      AND (lease_until <= clock_timestamp())=$3 FOR UPDATE OF j`, [job.id, job.attempt, expired]);
  if (live.rowCount) return owner.user_id;
}

function fail(pool, job, code, expired = false) {
  return transaction(pool, async client => {
    const owner = await lock(client, job, expired);
    if (!owner) return false;
    if (job.attempt < 3 && ['timeout', 'unavailable'].includes(code)) {
      await client.query(`UPDATE review_desk.scan_jobs SET status='queued', lease_until=NULL,
        available_at=clock_timestamp()+$2::integer * interval '1 second'
        WHERE submission_id=$1`, [job.id, job.attempt === 1 ? 5 : 30]);
    } else {
      await client.query(`UPDATE review_desk.scan_jobs SET status='failed', lease_until=NULL,
        finished_at=clock_timestamp(), error_code=$2 WHERE submission_id=$1`, [job.id, code]);
      await audit(client, owner, 'scan_failed');
    }
    return true;
  });
}

async function recover(pool) {
  const { rows: [job] } = await pool.query(`
    SELECT j.submission_id AS id,j.attempt_count AS attempt FROM review_desk.scan_jobs j
    JOIN review_desk.scan_submissions s ON s.id=j.submission_id
    WHERE status='running' AND lease_until <= statement_timestamp() AND expires_at > clock_timestamp()
    ORDER BY lease_until LIMIT 1`);
  if (job) return fail(pool, job, 'timeout', true);
}

module.exports = { claim, load, lock, fail, recover };
