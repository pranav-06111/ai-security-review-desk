const { setTimeout: sleep } = require('node:timers/promises');
const { applicationDatabase } = require('../db/pool');
const { loadKeys } = require('./keys');
const { cleanup } = require('./cleanup');
const { recover } = require('./jobs');
const { processNext } = require('./process');

async function run(db, signal, interval = 1500) {
  if (!Number.isInteger(interval) || interval < 250 || interval > 60000) throw new Error();
  let maintenance = 0;
  let offline = false;
  while (!signal.aborted) {
    try {
      const pool = db.getPool();
      if (Date.now() >= maintenance) {
        const count = await cleanup(pool);
        maintenance = Date.now() + (count === 50 ? 10000 : 3600000);
      }
      await recover(pool);
      const keys = loadKeys();
      const worked = await processNext(pool, () => keys);
      offline = false;
      if (worked) continue;
    } catch {
      if (!offline) console.error('Worker unavailable. Check database and scan keys.');
      offline = true;
    }
    await sleep(offline ? Math.max(5000, interval) : interval, undefined, { signal })
      .catch(error => { if (!signal.aborted) throw error; });
  }
}

if (require.main === module) {
  const db = applicationDatabase();
  const controller = new AbortController();
  process.once('SIGINT', () => controller.abort());
  process.once('SIGTERM', () => controller.abort());
  run(db, controller.signal, Number(process.env.SCAN_POLL_MS ?? 1500))
    .finally(() => db.close()).catch(() => {
      console.error('Worker stopped. Check polling configuration.');
      process.exitCode = 1;
    });
}

module.exports = { run };
