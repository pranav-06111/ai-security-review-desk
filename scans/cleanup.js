async function cleanup(pool, dryRun = false) {
  const due = `SELECT id FROM review_desk.scan_submissions WHERE expires_at <= statement_timestamp()
    ORDER BY expires_at,id LIMIT 50`;
  const result = await pool.query(dryRun ? due : `
    WITH batch AS (${due} FOR UPDATE SKIP LOCKED)
    DELETE FROM review_desk.scan_submissions s USING batch WHERE s.id=batch.id`);
  return result.rowCount;
}

if (require.main === module) {
  const db = require('../db/pool').applicationDatabase();
  const args = process.argv.slice(2);
  Promise.resolve().then(async () => {
    if (args.length && (args.length !== 1 || args[0] !== '--dry-run')) throw new Error();
    const count = await cleanup(db.getPool(), !!args.length);
    console.log(args.length ? 'Due in next batch' : 'Deleted expired scans', count);
  }).finally(() => db.close()).catch(() => {
    console.error('Scan cleanup unavailable.');
    process.exitCode = 1;
  });
}

module.exports = { cleanup };
