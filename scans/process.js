const { detect } = require('../rules');
const { transaction } = require('../auth/sessions');
const { decrypt, Unreadable } = require('./crypto');
const jobs = require('./jobs');

const categories = new Map([
  ['Email address', 'email'], ['Phone number', 'phone_in'], ['Possible credential', 'credential']
]);

function analyze(text) {
  let previous = 0;
  const boundary = n => Number.isInteger(n) && n >= 0 && n <= text.length &&
    !/[\uDC00-\uDFFF]/.test(text.charAt(n));
  return detect(text).map(({ start, end, name }) => {
    if (!categories.has(name) || !boundary(start) || !boundary(end) || start < previous || end <= start) {
      throw new Error('Invalid result');
    }
    previous = end;
    return { start, end, category: categories.get(name) };
  });
}

function publish(pool, job, findings) {
  return transaction(pool, async client => {
    if (!await jobs.lock(client, job, false)) return false;
    if (findings.length) {
      await client.query(`
        INSERT INTO review_desk.findings (submission_id,start_unit,end_unit,rule_code)
        SELECT $1, f."start", f."end", f.category FROM json_to_recordset($2::json)
          AS f("start" integer,"end" integer,category text)`, [job.id, JSON.stringify(findings)]);
    }
    const result = await client.query(`
      UPDATE review_desk.scan_jobs j SET status='succeeded', finished_at=clock_timestamp(), lease_until=NULL
      FROM review_desk.scan_submissions s WHERE j.submission_id=$1 AND s.id=j.submission_id
        AND j.lease_until > clock_timestamp() AND s.expires_at > clock_timestamp()`, [job.id]);
    if (!result.rowCount) throw new Error('Lease ended');
    return true;
  });
}

async function processNext(pool, getKeys) {
  const job = await jobs.claim(pool);
  if (!job) return false;
  let code = 'unavailable';
  try {
    const row = await jobs.load(pool, job);
    if (!row) return true;
    const text = decrypt(getKeys(), row);
    code = 'invalid_result';
    if (job.detector_version !== 'rules-v1') throw new Error('Unknown detector');
    const findings = analyze(text);
    code = 'unavailable';
    await publish(pool, job, findings);
  } catch (error) {
    await jobs.fail(pool, job, error instanceof Unreadable ? 'unreadable' : code);
  }
  return true;
}

module.exports = { analyze, publish, processNext };
