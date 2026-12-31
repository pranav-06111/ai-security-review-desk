const express = require('express');
const { detect } = require('./rules');
const { applicationDatabase } = require('./db/pool');
const { authRouter } = require('./auth/routes');
const { scanRouter } = require('./scans/routes');

const app = express();
app.locals.database = applicationDatabase();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY'
  });
  next();
});

// Serve only the public client files from this mixed source directory.
for (const file of ['index.html', 'desk.js', 'rules.js', 'style.css', 'login.html', 'register.html', 'auth.js', 'dashboard.html', 'dashboard.js', 'dashboard-analytics.js']) {
  app.get('/' + file, (req, res) => res.sendFile(file, { root: __dirname }));
}
app.get('/', (req, res) => res.sendFile('index.html', { root: __dirname }));
app.get('/login', (req, res) => res.sendFile('login.html', { root: __dirname }));
app.get('/register', (req, res) => res.sendFile('register.html', { root: __dirname }));
app.get('/dashboard', (req, res) => res.sendFile('dashboard.html', { root: __dirname }));
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use('/api/auth', authRouter());
app.use('/api/scans', scanRouter());
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.get('/api/health/db', async (req, res) => {
  try {
    await req.app.locals.database.check();
    res.json({ status: 'ok' });
  } catch {
    res.status(503).json({ status: 'unavailable' });
  }
});

app.post('/api/scan', express.json({ limit: '192kb' }), (req, res) => {
  if (!req.is('application/json')) {
    return res.status(415).json({ error: 'Send application/json.' });
  }
  const text = req.body?.text;
  if (typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: 'Provide non-empty text.' });
  }
  if (text.length > 30000) {
    return res.status(413).json({ error: 'Text exceeds 30,000 UTF-16 code units.' });
  }
  res.json({ findings: detect(text) });
});

app.use((req, res) => res.status(404).json({ error: 'Route not found.' }));
app.use((err, req, res, next) => {
  const status = [400, 413, 415].includes(err.status) ? err.status : 500;
  res.status(status).json({ error: status === 500 ? 'Scan failed.' : 'Invalid request body.' });
});

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const server = app.listen(port, '127.0.0.1', error => {
    if (error) {
      console.error(error.code === 'EADDRINUSE'
        ? 'Port already in use. Stop the existing server or set PORT to a free port.'
        : 'Unable to start the local server.');
      process.exitCode = 1;
      return;
    }
    console.log('Review Desk running at http://127.0.0.1:' + server.address().port);
  });
  function shutdown() {
    server.close(async () => {
      try {
        await app.locals.database.close();
      } catch {
        process.exitCode = 1;
      }
    });
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
module.exports = app;
