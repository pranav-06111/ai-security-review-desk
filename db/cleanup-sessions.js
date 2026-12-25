const { applicationDatabase } = require('./pool');
const { cleanup } = require('../auth/sessions');

const db = applicationDatabase();
async function run() {
  try {
    const result = await cleanup(db.getPool());
    console.log('Expired sessions removed:', result.rowCount);
  } finally {
    await db.close();
  }
}
run().catch(() => {
  console.error('Session cleanup failed. Check database configuration and migrations.');
  process.exitCode = 1;
});
