const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');

function keyFile() {
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), '.config');
  const folder = fs.realpathSync(path.join(base, 'ReviewDesk'));
  if (folder.toLowerCase().startsWith(path.resolve(__dirname, '..').toLowerCase()) ||
      /(^|[\\/])onedrive[^\\/]*/i.test(folder)) throw new Error('Unsafe key directory');
  return path.join(folder, 'scan-keys.json');
}

function keyring({ active, keys }) {
  const versions = new Map();
  for (const [id, encoded] of Object.entries(keys)) {
    if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647 ||
        typeof encoded !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(encoded)) {
      throw new Error('Invalid key configuration');
    }
    const bytes = Buffer.from(encoded, 'base64');
    if (bytes.length !== 32 || bytes.toString('base64') !== encoded) throw new Error('Invalid key');
    versions.set(Number(id), bytes);
  }
  if (!versions.has(active)) throw new Error('Missing active key');
  return { active, get: version => versions.get(version) };
}

function loadKeys(file = keyFile()) {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || (process.platform !== 'win32' && (stat.mode & 0o077))) throw new Error();
    return keyring(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    throw new Error('Scan keys unavailable');
  }
}

async function initialize(pool, file = keyFile()) {
  const { rowCount } = await pool.query('SELECT 1 FROM review_desk.scan_submissions LIMIT 1');
  if (rowCount) throw new Error('Restore existing keys');
  // Secure the empty file before writing any material. Leave failures for manual inspection.
  const fd = fs.openSync(file, 'wx', 0o600);
  try {
    if (process.platform === 'win32') {
      const run = (name, args) => execFileSync(path.join(process.env.SystemRoot, 'System32', name),
        args, { windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      const sid = run('whoami.exe', ['/user', '/fo', 'csv', '/nh']).match(/S-1-[0-9-]+/)[0];
      run('icacls.exe', [file, '/inheritance:r', '/grant:r', '*' + sid + ':F']);
    }
    fs.writeFileSync(fd, JSON.stringify({ active: 1, keys: { 1: randomBytes(32).toString('base64') } }));
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

if (require.main === module) {
  const db = require('../db/pool').applicationDatabase();
  Promise.resolve().then(() => initialize(db.getPool())).finally(() => db.close())
    .then(() => console.log('Created local scan key. Back it up securely.'))
    .catch(() => {
      console.error('Initialization refused. Check existing keys, saved records, database and permissions.');
      process.exitCode = 1;
    });
}

module.exports = { keyring, loadKeys, initialize };
