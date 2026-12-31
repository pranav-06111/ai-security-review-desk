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
  const result = await pool.query(`SELECT ${metadata},
    (SELECT COUNT(*)::int FROM review_desk.findings f WHERE f.submission_id = s.id) AS "findingCount"
    ${owned}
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

async function summary(pool, user) {
  const [scanCounts, findingCounts, activity] = await Promise.all([
    pool.query(`SELECT
      COUNT(*)::int AS "totalScans",
      COUNT(*) FILTER (WHERE s.created_at >= statement_timestamp() - interval '7 days')::int AS "recentWeekScans",
      COUNT(*) FILTER (WHERE j.status = 'succeeded' AND EXISTS (
        SELECT 1 FROM review_desk.findings f WHERE f.submission_id = s.id AND f.decision IS NULL
      ))::int AS "pendingReviews",
      COUNT(*) FILTER (WHERE j.status = 'succeeded' AND NOT EXISTS (
        SELECT 1 FROM review_desk.findings f WHERE f.submission_id = s.id AND f.decision IS NULL
      ))::int AS "completedReviews"
      ${owned}`, [user]),
    pool.query(`SELECT
      COUNT(*)::int AS "totalFindings",
      COUNT(*) FILTER (WHERE f.rule_code = 'email')::int AS "email",
      COUNT(*) FILTER (WHERE f.rule_code = 'phone_in')::int AS "phone_in",
      COUNT(*) FILTER (WHERE f.rule_code = 'credential')::int AS "credential",
      COUNT(*) FILTER (WHERE f.decision IS NULL)::int AS "pending",
      COUNT(*) FILTER (WHERE f.decision = 'confirmed')::int AS "confirmed",
      COUNT(*) FILTER (WHERE f.decision = 'dismissed')::int AS "dismissed"
      FROM review_desk.findings f
      JOIN review_desk.scan_submissions s ON s.id = f.submission_id
      WHERE s.user_id = $1 AND s.expires_at > statement_timestamp()`, [user]),
    pool.query(`WITH days AS (
      SELECT generate_series(
        (statement_timestamp() AT TIME ZONE 'UTC')::date - 29,
        (statement_timestamp() AT TIME ZONE 'UTC')::date,
        interval '1 day'
      )::date AS day
    ), counts AS (
      SELECT (s.created_at AT TIME ZONE 'UTC')::date AS day, COUNT(*)::int AS count
      FROM review_desk.scan_submissions s
      WHERE s.user_id = $1
        AND s.expires_at > statement_timestamp()
        AND (s.created_at AT TIME ZONE 'UTC')::date >= (statement_timestamp() AT TIME ZONE 'UTC')::date - 29
      GROUP BY 1
    )
    SELECT to_char(d.day, 'YYYY-MM-DD') AS date, COALESCE(c.count, 0)::int AS count
    FROM days d
    LEFT JOIN counts c ON c.day = d.day
    ORDER BY d.day ASC`, [user])
  ]);
  const scansRow = scanCounts.rows[0];
  const findingsRow = findingCounts.rows[0];
  return {
    totalScans: scansRow.totalScans,
    recentWeekScans: scansRow.recentWeekScans,
    pendingReviews: scansRow.pendingReviews,
    completedReviews: scansRow.completedReviews,
    totalFindings: findingsRow.totalFindings,
    categories: {
      email: findingsRow.email,
      phone_in: findingsRow.phone_in,
      credential: findingsRow.credential
    },
    decisions: {
      pending: findingsRow.pending,
      confirmed: findingsRow.confirmed,
      dismissed: findingsRow.dismissed
    },
    dailyActivity: activity.rows
  };
}

module.exports = { list, summary, status, findings, open, remove };
