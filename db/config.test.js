const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateConfig, ConfigError } = require('./config');
const { applicationDatabase } = require('./pool');

const env = {
  DB_HOST: 'localhost', DB_PORT: '5432', DB_NAME: 'ai_security_review_desk',
  DB_USER: 'review_desk_app', DB_PASSWORD: 'synthetic-only', DB_POOL_MAX: '5'
};

test('runtime rejects invalid settings, elevated logins and ambiguous numbers without echoing values', () => {
  for (const [key, value] of [
    ['DB_PORT', '0'], ['DB_PORT', '65536'], ['DB_PORT', '5432x'], ['DB_NAME', ''],
    ['DB_HOST', 'remote.example'], ['DB_USER', 'postgres'], ['DB_PASSWORD', ' '],
    ['DB_POOL_MAX', '6'], ['DB_POOL_MAX', '0'], ['DB_POOL_MAX', '1.5']
  ]) {
    assert.throws(() => validateConfig({ ...env, [key]: value }),
      { name: 'Error', message: 'Missing or invalid ' + key });
  }
  assert.throws(() => validateConfig({ ...env, DB_PASSWORD: undefined }), ConfigError);
});

test('runtime and migration credentials are separate with bounded pool sizes and timeouts', () => {
  const both = { ...env, MIGRATION_HOST: 'localhost', MIGRATION_PORT: '5432',
    MIGRATION_NAME: env.DB_NAME, MIGRATION_USER: 'postgres', MIGRATION_PASSWORD: 'other-fixture' };
  const app = validateConfig(both);
  assert.equal(app.user, 'review_desk_app');
  assert.equal(app.password, env.DB_PASSWORD);
  assert.equal(app.max, 5);
  assert.ok(app.idleTimeoutMillis > 0 && app.connectionTimeoutMillis > 0);
  assert.equal(validateConfig(both, true).max, 1);
  assert.throws(() => validateConfig(env, true), ConfigError);
  assert.throws(() => validateConfig({ ...both, MIGRATION_USER: env.DB_USER }, true), ConfigError);
});

test('creating and closing an unused application database does not load configuration', async () => {
  const db = applicationDatabase(() => { throw new ConfigError(); });
  await db.close();
  await assert.rejects(db.check(), ConfigError);
  await db.close();
});
