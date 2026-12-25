const { randomBytes } = require('node:crypto');
const passwords = require('./password');

async function register(pool, { email, password }) {
  const hash = await passwords.hash(password);
  const username = randomBytes(16).toString('hex');
  // Both a new account and a duplicate do the same work and return no account data.
  const result = await pool.query(`
    INSERT INTO review_desk.users (username, email, password_hash)
    VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING`, [username, email, hash]);
  return result.rowCount === 1;
}

async function authenticate(pool, { email, password }) {
  const { rows: [record] } = await pool.query(
    'SELECT id, email, password_hash FROM review_desk.users WHERE email = $1', [email]);
  if (!await passwords.verify(record?.password_hash, password)) return null;
  const upgrade = passwords.needsUpgrade(record.password_hash) ? await passwords.hash(password) : null;
  return { user: { id: record.id, email: record.email }, previous: record.password_hash, upgrade };
}

module.exports = { register, authenticate };
