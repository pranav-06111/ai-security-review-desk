// An isolated server for integration tests. Never read the developer's DB settings.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const { randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { createPool } = require('../pool');
const { validateConfig } = require('../config');

const host = '127.0.0.1';
const bin = process.env.PG_BIN || (process.platform === 'win32'
  ? path.join(process.env.ProgramFiles, 'PostgreSQL', '18', 'bin') : '');

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, host, resolve));
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return String(port);
}

async function startCluster() {
  const port = await freePort();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'review-desk-pg-'));
  const data = path.join(root, 'data');
  const secret = path.join(root, 'bootstrap');
  const adminPassword = randomBytes(32).toString('hex');
  const password = randomBytes(32).toString('hex');
  let admin, started = false;

  function tool(name, args) {
    try {
      execFileSync(path.join(bin, name), args, { stdio: 'ignore', windowsHide: true, timeout: 60000 });
    } catch (err) {
      throw new Error(name + ' ' + args[0] + ' failed (' + (err.code || err.status) +
        '). Check PG_BIN, local PostgreSQL binaries and temp directory permissions.',
        { cause: err.code === 'ENOENT' ? 'Binary missing' : undefined });
    }
  }

  async function stop() {
    await admin?.end();
    if (started || fs.existsSync(path.join(data, 'postmaster.pid'))) {
      tool('pg_ctl', ['stop', '-D', data, '-m', 'fast', '-w']);
    }
    if (path.dirname(root) === path.resolve(os.tmpdir()) && path.basename(root).startsWith('review-desk-pg-')) {
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    }
  }

  try {
    fs.writeFileSync(secret, adminPassword + '\n', { flag: 'wx', mode: 0o600 });
    try {
      tool('initdb', ['-D', data, '-U', 'postgres', '--pwfile', secret, '--auth=scram-sha-256',
        '--no-sync', '--encoding=UTF8', '--locale=C']);
    } finally {
      fs.unlinkSync(secret);
    }
    tool('pg_ctl', ['start', '-D', data, '-l', path.join(root, 'postgres.log'), '-w',
      '-o', '-h ' + host + ' -p ' + port + ' -B 1024 -N 15 -c log_statement=none']);
    started = true;
    admin = createPool(validateConfig({
      MIGRATION_HOST: host, MIGRATION_PORT: port, MIGRATION_NAME: 'postgres',
      MIGRATION_USER: 'postgres', MIGRATION_PASSWORD: adminPassword
    }, true));
    const location = await admin.query('SHOW data_directory');
    if (fs.realpathSync(location.rows[0].data_directory) !== fs.realpathSync(data)) {
      throw new Error('Unexpected test cluster.');
    }
    // PostgreSQL utility statements do not accept bind placeholders directly.
    const role = await admin.query(
      "SELECT format('CREATE ROLE review_desk_app LOGIN PASSWORD %L', $1::text) AS ddl", [password]);
    await admin.query(role.rows[0].ddl);
    const config = validateConfig({
      DB_HOST: host, DB_PORT: port, DB_NAME: 'postgres', DB_USER: 'review_desk_app',
      DB_PASSWORD: password, DB_POOL_MAX: '2'
    });
    return { admin, config, root, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

module.exports = { startCluster };
