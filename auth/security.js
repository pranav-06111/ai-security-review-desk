const { createHash, randomBytes } = require('node:crypto');

const lifetime = 8 * 60 * 60 * 1000;
function settings(env = process.env) {
  const development = env.NODE_ENV === 'development';
  const origin = env.AUTH_ORIGIN || (development ? 'http://127.0.0.1:' + (env.PORT || 3000) : '');
  const url = new URL(origin);
  const secure = url.protocol === 'https:';
  if (origin !== url.origin || (!secure && !(development && url.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) {
    throw new Error('Invalid auth origin');
  }
  const name = secure ? '__Host-review_session' : 'review_session';
  const options = { path: '/', httpOnly: true, sameSite: 'strict', secure };
  return { origin, host: url.host, name, options };
}

function sameOrigin(config) {
  return (req, res, next) => {
    const origin = req.get('origin');
    const site = req.get('sec-fetch-site');
    const write = !['GET', 'HEAD'].includes(req.method);
    if (req.get('host') !== config.host || (origin && origin !== config.origin) ||
        (site && site !== 'same-origin' && site !== 'none') ||
        (write && (origin !== config.origin || req.get('x-review-desk') !== '1'))) {
      return res.status(403).json({ error: 'Request forbidden.' });
    }
    if (write && !req.is('application/json')) {
      return res.status(415).json({ error: 'Send application/json.' });
    }
    next();
  };
}

function newToken() {
  return randomBytes(32).toString('base64url');
}

function digest(token) {
  return createHash('sha256').update(token).digest();
}

function sessionDigest(req, config) {
  const matches = (req.get('cookie') || '').split(';').map(s => s.trim())
    .filter(s => s.startsWith(config.name + '='));
  if (matches.length !== 1) return null;
  const token = matches[0].slice(config.name.length + 1);
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || Buffer.from(token, 'base64url').toString('base64url') !== token) {
    return null;
  }
  return digest(token);
}

function setSession(res, config, token) {
  res.cookie(config.name, token, { ...config.options, maxAge: lifetime });
}

function clearSession(res, config) {
  res.clearCookie(config.name, config.options);
}

module.exports = { settings, sameOrigin, newToken, digest, sessionDigest, setSession, clearSession };
