const express = require('express');
const { settings, sameOrigin } = require('../auth/security');
const { requireSession } = require('../auth/routes');
const { limits, throttle } = require('../auth/limits');
const { validText, uuid } = require('./crypto');
const { loadKeys } = require('./keys');
const { save } = require('./submissions');
const reviews = require('./reviews');

function scanRouter(env = process.env, getKeys = loadKeys) {
  const router = express.Router();
  const invalid = res => res.status(400).json({ error: 'Invalid scan request.' });
  const missing = res => res.status(404).json({ error: 'Scan not found.' });
  const unavailable = res => res.status(503).json({ error: 'Saved scans unavailable.' });
  let config;
  try {
    config = settings(env);
  } catch {
    return router.use((req, res) => unavailable(res));
  }
  const limit = limits({ AUTH_WINDOW_SECONDS: '60', AUTH_IP_LIMIT: '180', AUTH_ACCOUNT_LIMIT: '20' });
  router.use(sameOrigin(config), (req, res, next) => {
    const retry = limit.ip(req.socket.remoteAddress);
    return retry ? throttle(res, retry) : next();
  }, requireSession(config), (req, res, next) => {
    req.pool = req.app.locals.database.getPool();
    if (req.method === 'POST') {
      const retry = limit.account('save', req.user.id);
      if (retry) return throttle(res, retry);
    }
    next();
  });
  const json = express.json({ limit: '192kb', inflate: false, verify(req, res, bytes, encoding) {
    if (encoding !== 'utf-8' || !require('node:buffer').isUtf8(bytes)) throw new Error();
  } });

  router.post('/', json, async (req, res) => {
    const body = req.body;
    if (!body || Object.keys(body).some(key => !['text', 'requestId', 'retentionDays'].includes(key))) {
      return invalid(res);
    }
    const { text, requestId, retentionDays = 7 } = body;
    if (typeof text === 'string' && text.length > 30000) {
      return res.status(413).json({ error: 'Text too long.' });
    }
    if (!validText(text) || typeof requestId !== 'string' || !uuid.test(requestId) ||
        !Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 30) return invalid(res);
    const result = await save(req.pool, getKeys(), req.user.id, body);
    res.status(result.status).json(result.body);
  });

  router.get('/', async (req, res) => {
    const { limit = '20', offset = '0' } = req.query;
    if (typeof limit !== 'string' || typeof offset !== 'string' ||
        !/^[1-9]\d?$/.test(limit) || Number(limit) > 50 || !/^(0|[1-9]\d{0,4})$/.test(offset)) {
      return invalid(res);
    }
    res.json(await reviews.list(req.pool, req.user.id, Number(limit), Number(offset)));
  });
  router.get('/summary', async (req, res) => {
    res.json(await reviews.summary(req.pool, req.user.id));
  });
  router.param('id', (req, res, next, id) => uuid.test(id) ? next() : missing(res));
  for (const [path, read] of [['/:id', reviews.open], ['/:id/status', reviews.status],
    ['/:id/findings', reviews.findings]]) {
    router.get(path, async (req, res) => {
      const review = await read(req.pool, req.user.id, req.params.id, getKeys);
      return review ? res.json(review) : missing(res);
    });
  }
  router.delete('/:id', json, async (req, res) => {
    if (!req.body || Array.isArray(req.body) || Object.keys(req.body).length) return invalid(res);
    if (!await reviews.remove(req.pool, req.user.id, req.params.id)) return missing(res);
    res.status(204).end();
  });
  router.use((error, req, res, next) => {
    if (error.type === 'entity.verify.failed') return invalid(res);
    if ([400, 413, 415].includes(error.status)) {
      return res.status(error.status).json({ error: 'Invalid request body.' });
    }
    unavailable(res);
  });
  return router;
}

module.exports = { scanRouter };
