const argon2 = require('argon2');
const { randomBytes } = require('node:crypto');

const policy = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
class Busy extends Error {}
let active = 0;
let dummy;

async function bounded(work) {
  if (active >= 2) throw new Busy();
  active++;
  try {
    return await work();
  } finally {
    active--;
  }
}

// Bound PHC parameters before handing a stored record to native code.
function validHash(value) {
  if (typeof value !== 'string' || value.length > 160) return false;
  const fields = /^\$argon2id\$v=19\$m=(\d{1,5}),t=([1-6]),p=([1-4])\$([A-Za-z0-9+/]{22})\$([A-Za-z0-9+/]{43})$/.exec(value);
  if (!fields || +fields[1] < 8192 || +fields[1] > 65536) return false;
  return fields.slice(4).every(s => Buffer.from(s, 'base64').toString('base64').replace(/=+$/, '') === s);
}

function hash(password) {
  return bounded(() => argon2.hash(password, policy));
}

function verify(stored, password) {
  return bounded(async () => {
    // Initialize on the first login, whether the identifier exists or not.
    dummy ??= argon2.hash(randomBytes(32), policy);
    const fallback = await dummy;
    const usable = validHash(stored);
    const matches = await argon2.verify(usable ? stored : fallback, password);
    return usable && matches;
  });
}

function needsUpgrade(stored) {
  return argon2.needsRehash(stored, policy);
}

module.exports = { hash, verify, needsUpgrade, Busy };
