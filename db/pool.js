const { Pool } = require('pg');
const { readConfig } = require('./config');

function createPool(config) {
  const pool = new Pool(config);
  pool.on('error', () => console.error('Idle database connection lost.'));
  return pool;
}

async function check(pool) {
  const result = await pool.query('SELECT 1 AS ok');
  if (result.rows[0]?.ok !== 1) throw new Error('Database unavailable');
}

// Keep startup and browser-local scans independent of PostgreSQL.
function applicationDatabase(load = readConfig) {
  let pool;
  function getPool() {
    pool ??= createPool(load());
    return pool;
  }
  return {
    getPool,
    async check() {
      await check(getPool());
    },
    async close() {
      await pool?.end();
      pool = undefined;
    }
  };
}

module.exports = { applicationDatabase, createPool, check };
