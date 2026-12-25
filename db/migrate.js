const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

class MigrationError extends Error {}

function migrationFiles(directory = path.join(__dirname, 'migrations')) {
  const names = fs.readdirSync(directory).filter(name => name.endsWith('.sql')).sort();
  if (!names.length) throw new MigrationError('No migration files found.');
  return names.map((name, i) => {
    if (!/^\d{3}_[a-z0-9_]+\.sql$/.test(name) || Number(name.slice(0, 3)) !== i + 1) {
      throw new MigrationError('Migration numbering must be consecutive starting at 001.');
    }
    const sql = fs.readFileSync(path.join(directory, name), 'utf8').replaceAll('\r\n', '\n');
    if (!sql.trim()) throw new MigrationError('Empty migration: ' + name);
    return { name, sql, checksum: createHash('sha256').update(sql).digest('hex') };
  });
}

async function verifyRole(client) {
  const result = await client.query(`
    SELECT 1 FROM pg_roles r
    WHERE rolname = $1 AND rolcanlogin AND NOT rolsuper AND NOT rolcreatedb
      AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls
      AND NOT has_database_privilege(r.oid, current_database(), 'CREATE')
      AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid)
      AND NOT EXISTS (
        SELECT FROM pg_namespace n WHERE nspname !~ '^pg_'
        AND has_schema_privilege(r.oid, n.oid, 'CREATE')
      )`, ['review_desk_app']);
  if (!result.rowCount) throw new MigrationError('Restricted role missing or overprivileged.');
}

async function migrate(pool, apply = false, directory) {
  const files = migrationFiles(directory);
  const client = await pool.connect();
  try {
    await client.query(apply ? 'BEGIN' : 'BEGIN READ ONLY');
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [18220, 1]);
    if (apply) await verifyRole(client);
    const { rows: [state] } = await client.query(`
      SELECT to_regclass('review_desk.schema_migrations') IS NOT NULL AS initialized`);
    if (!state.initialized && apply) {
      // A pre-existing unmanaged schema must fail closed, never be adopted.
      await client.query(`
        CREATE SCHEMA review_desk;
        REVOKE ALL ON SCHEMA review_desk FROM PUBLIC;
        CREATE TABLE review_desk.schema_migrations (
          name text PRIMARY KEY,
          checksum text NOT NULL CHECK (length(checksum) = 64),
          applied_at timestamptz NOT NULL DEFAULT now()
        );
        REVOKE ALL ON review_desk.schema_migrations FROM PUBLIC, review_desk_app;
      `);
    }
    const history = state.initialized
      ? (await client.query('SELECT name, checksum FROM review_desk.schema_migrations ORDER BY name')).rows
      : [];
    if (history.some((row, i) => row.name !== files[i]?.name || row.checksum !== files[i].checksum)) {
      throw new MigrationError('Migration history differs from disk. Restore the original files.');
    }
    const report = [];
    for (const [i, file] of files.entries()) {
      let status = i < history.length ? 'applied' : 'pending';
      if (apply && status === 'pending') {
        try {
          await client.query(file.sql);
          await client.query('INSERT INTO review_desk.schema_migrations (name, checksum) VALUES ($1, $2)',
            [file.name, file.checksum]);
        } catch {
          throw new MigrationError('Migration failed: ' + file.name);
        }
        status = 'installed';
      }
      report.push({ name: file.name, status });
    }
    await client.query('COMMIT');
    return report;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { migrate, MigrationError, migrationFiles, verifyRole };
