const express = require('express');
const { credentials } = require('./validation');
const { register, authenticate } = require('./accounts');
const sessions = require('./sessions');
const { Busy } = require('./password');
const { settings, sameOrigin, sessionDigest, setSession, clearSession } = require('./security');
const { limits, throttle } = require('./limits');

function unauthorized(res) {
  return res.status(401).json({ error: 'Authentication required.' });
}

function unavailable(req, res) {
  return res.status(503).json({ error: 'Authentication unavailable.' });
}

function requireSession(config) {
  return async (req, res, next) => {
    const key = sessionDigest(req, config);
    if (!key) return unauthorized(res);
    const user = await sessions.currentUser(req.app.locals.database.getPool(), key);
    if (!user) return unauthorized(res);
    req.user = user;
    next();
  };
}

function authRouter(env = process.env, now = Date.now) {
  const router = express.Router();
  // Fixed counters only. Do not persist failures or link them to submitted identifiers.
  const counts = { registrations: 0, failedLogins: 0, throttled: 0, logoutAll: 0 };
  router.activity = () => ({ ...counts });
  function limited(res, seconds) {
    counts.throttled++;
    return throttle(res, seconds);
  }
  let config, limit;
  try {
    config = settings(env);
    limit = limits(env, now);
  } catch {
    // The scanner remains available even if authentication has no safe origin.
    return router.use(unavailable);
  }
  router.use(sameOrigin(config));
  router.use((req, res, next) => {
    const sessionRoute = ['/logout', '/logout-all'].includes(req.path);
    const retry = limit.ip((sessionRoute ? 'revoke:' : 'request:') + req.socket.remoteAddress);
    if (retry) return limited(res, retry);
    next();
  });
  router.use(express.json({ limit: '4kb', inflate: false }));

  function validate(operation) {
    return (req, res, next) => {
      const input = credentials(req.body);
      if (!input) return res.status(400).json({ error: 'Invalid email or password format.' });
      const retry = limit.account(operation, input.email);
      if (retry) return limited(res, retry);
      req.body = input;
      next();
    };
  }

  router.post('/register', validate('register'), async (req, res) => {
    if (await register(req.app.locals.database.getPool(), req.body)) counts.registrations++;
    res.status(202).json({ status: 'accepted' });
  });

  router.post('/login', validate('login'), async (req, res) => {
    const pool = req.app.locals.database.getPool();
    const account = await authenticate(pool, req.body);
    const token = account && await sessions.issue(pool, account, sessionDigest(req, config));
    if (!token) {
      counts.failedLogins++;
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    setSession(res, config, token);
    res.json({ user: account.user });
  });

  router.get('/me', requireSession(config), (req, res) => res.json({ user: req.user }));

  function logout(all) {
    return async (req, res) => {
      if (!req.body || Array.isArray(req.body) || Object.keys(req.body).length) {
        return res.status(400).json({ error: 'Send an empty JSON object.' });
      }
      const key = sessionDigest(req, config);
      const revoked = key && await sessions.revoke(req.app.locals.database.getPool(), key, all);
      if (all && !revoked) return unauthorized(res);
      if (all) counts.logoutAll++;
      clearSession(res, config);
      res.status(204).end();
    };
  }
  router.post('/logout', logout(false));
  router.post('/logout-all', logout(true));

  router.use((error, req, res, next) => {
    if (error instanceof Busy) return limited(res, 1);
    if ([400, 413, 415].includes(error.status)) {
      return res.status(error.status).json({ error: 'Invalid request body.' });
    }
    unavailable(req, res);
  });
  return router;
}

module.exports = { authRouter, requireSession };
