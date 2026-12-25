const { readConfig, ConfigError } = require('./config');
const { createPool, check } = require('./pool');
const { migrate, MigrationError, verifyRole } = require('./migrate');

async function run(command) {
  if (!['check', 'migrate', 'status'].includes(command)) throw new Error();
  const pool = createPool(readConfig(command !== 'check'));
  try {
    if (command === 'check') {
      await check(pool);
      await verifyRole(pool);
      console.log('Restricted database connection OK.');
    } else {
      const report = await migrate(pool, command === 'migrate');
      for (const { name, status } of report) console.log(status, name);
    }
  } finally {
    await pool.end();
  }
}

run(process.argv[2]).catch(error => {
  console.error(error instanceof ConfigError || error instanceof MigrationError
    ? error.message : 'Database operation failed. Check local configuration, access and service status.');
  process.exitCode = 1;
});
