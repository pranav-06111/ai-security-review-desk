function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim();
  if (email.length > 254 || !/^[!-~]+$/.test(email)) return null;
  const [local, domain, extra] = email.toLowerCase().split('@');
  if (extra !== undefined || !local || !domain || local.length > 64) return null;
  if (!/^[a-z0-9!#$%&'*+/=?^_\x60{|}~.-]+$/.test(local) ||
      local.startsWith('.') || local.endsWith('.') || local.includes('..')) return null;
  const labels = domain.split('.');
  if (labels.length < 2 || !/^[a-z]{2,63}$/.test(labels.at(-1))) return null;
  if (!labels.every(s => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s))) return null;
  return email.toLowerCase();
}

function credentials(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== 2 || !Object.hasOwn(body, 'email') ||
      !Object.hasOwn(body, 'password')) return null;
  const email = normalizeEmail(body.email);
  const { password } = body;
  if (!email || typeof password !== 'string' || password.length > 256 ||
      !password.isWellFormed()) return null;
  const length = [...password].length;
  return length >= 15 && length <= 128 ? { email, password } : null;
}

module.exports = { credentials };
