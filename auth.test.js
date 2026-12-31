const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const app = require('./server');
const {
  normalizeEmail,
  validateEmail,
  passwordCodePoints,
  validatePassword,
  mapAuthError
} = require('./auth.js');

let server, base;
before(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});
after(() => server.close());

test('client email validation matches server rules', () => {
  assert.deepEqual(validateEmail(''), { ok: false, error: 'Enter your email address.' });
  assert.deepEqual(validateEmail('   '), { ok: false, error: 'Enter your email address.' });
  assert.deepEqual(validateEmail('not-an-email'), { ok: false, error: 'Enter a valid email address.' });
  assert.deepEqual(validateEmail('maya..kapoor@example.org'), { ok: false, error: 'Enter a valid email address.' });
  assert.deepEqual(validateEmail('  Maya+Desk@Example.ORG '), { ok: true, email: 'maya+desk@example.org' });
  assert.equal(normalizeEmail('reviewer@reviewdesk.sec'), 'reviewer@reviewdesk.sec');
});

test('client password validation enforces 15-128 Unicode code points and preserves spaces', () => {
  assert.deepEqual(validatePassword(''), { ok: false, error: 'Enter your password.' });
  assert.deepEqual(validatePassword('short pass'), { ok: false, error: 'Password must be between 15 and 128 characters.' });
  assert.deepEqual(validatePassword('a'.repeat(129)), { ok: false, error: 'Password must be between 15 and 128 characters.' });
  assert.equal(passwordCodePoints('🌙'.repeat(15)), 15);
  assert.deepEqual(validatePassword('🌙'.repeat(15)), { ok: true, length: 15 });
  assert.deepEqual(validatePassword('               '), { ok: true, length: 15 });
  assert.deepEqual(validatePassword('a'.repeat(128)), { ok: true, length: 128 });
});

test('auth error mapping handles 400, 401, 403, 429, and 503 safely', () => {
  assert.equal(mapAuthError(401, { error: 'Invalid email or password.' }), 'Invalid email or password.');
  assert.equal(mapAuthError(400, { error: 'Invalid email or password format.' }), 'Invalid email or password format.');
  assert.match(mapAuthError(403, {}), /configured origin/);
  assert.match(mapAuthError(429, {}, '12'), /12 seconds/);
  assert.match(mapAuthError(503, {}), /Anonymous scans still work/);
});

test('serves login, registration, and auth client script without exposing storage tokens', async () => {
  for (const route of ['/login', '/register', '/login.html', '/register.html', '/auth.js']) {
    const res = await fetch(base + route);
    assert.equal(res.status, 200, route + ' should return 200');
  }

  const loginHtml = await (await fetch(base + '/login')).text();
  assert.match(loginHtml, /id="login-form"/);
  assert.match(loginHtml, /id="toggle-login-password"/);
  assert.match(loginHtml, /href="\/register"/);
  assert.match(loginHtml, /src="\/auth\.js"/);

  const registerHtml = await (await fetch(base + '/register')).text();
  assert.match(registerHtml, /id="register-form"/);
  assert.match(registerHtml, /id="toggle-reg-password"/);
  assert.match(registerHtml, /id="toggle-reg-confirm"/);
  assert.match(registerHtml, /href="\/login"/);
  assert.match(registerHtml, /src="\/auth\.js"/);

  const authJs = fs.readFileSync(path.join(__dirname, 'auth.js'), 'utf8');
  assert.doesNotMatch(authJs, /localStorage|sessionStorage/);
  assert.match(authJs, /credentials:\s*'same-origin'/);
  assert.match(authJs, /'X-Review-Desk':\s*'1'/);
});
