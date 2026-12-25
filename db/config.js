const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseEnv } = require('node:util');

class ConfigError extends Error {}

function readConfig(migration = false) {
  const name = migration ? '.env.migration' : '.env';
  const folder = process.env.LOCALAPPDATA || path.join(os.homedir(), '.config');
  const file = path.join(folder, 'ReviewDesk', name);
  let values = {};
  try {
    values = parseEnv(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw new ConfigError('Cannot read ' + name);
  }
  return validateConfig({ ...values, ...process.env }, migration);
}

function validateConfig(env, migration = false) {
  const prefix = migration ? 'MIGRATION_' : 'DB_';
  function field(key, valid) {
    const value = env[prefix + key];
    if (typeof value !== 'string' || !valid(value)) {
      throw new ConfigError('Missing or invalid ' + prefix + key);
    }
    return value;
  }
  const host = field('HOST', v => ['localhost', '127.0.0.1', '::1'].includes(v));
  const port = Number(field('PORT', v => /^[1-9]\d{0,4}$/.test(v) && Number(v) <= 65535));
  const database = field('NAME', v => /^[a-z_][a-z0-9_]{0,62}$/.test(v));
  const user = field('USER', v => migration
    ? /^[a-z_][a-z0-9_]{0,62}$/.test(v) && v !== 'review_desk_app'
    : v === 'review_desk_app');
  const password = field('PASSWORD', v => v.trim().length > 0 && !v.includes('\0'));
  const max = migration ? 1 : Number(field('POOL_MAX', v => /^[1-5]$/.test(v)));
  return {
    host, port, database, user, password, max,
    connectionTimeoutMillis: 3000,
    idleTimeoutMillis: 10000,
    statement_timeout: migration ? 30000 : 3000,
    query_timeout: migration ? 35000 : 4000,
    options: '-c search_path=pg_catalog -c timezone=UTC'
  };
}

module.exports = { ConfigError, readConfig, validateConfig };
