const { test } = require('node:test');
const assert = require('node:assert/strict');
const { settings, newToken, digest, sessionDigest, setSession, clearSession } = require('./security');
const dev = settings({ NODE_ENV: 'development' });

test('HTTP cookies require explicit development and loopback, production is host-only HTTPS', () => {
  for (const env of [{}, { NODE_ENV: 'production', AUTH_ORIGIN: dev.origin },
    { NODE_ENV: 'development', AUTH_ORIGIN: 'http://example.org' }, { AUTH_ORIGIN: 'https://example.org/path' }]) {
    assert.throws(() => settings(env));
  }
  const prod = settings({ AUTH_ORIGIN: 'https://example.org' });
  assert.equal(prod.name, '__Host-review_session');
  assert.equal(dev.options.secure, false);
  const options = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' };
  const response = {
    cookie(name, value, attrs) {
      assert.equal(name, prod.name);
      assert.deepEqual(attrs, { ...options, maxAge: 28800000 });
    },
    clearCookie(name, attrs) {
      assert.equal(name, prod.name);
      assert.deepEqual(attrs, options);
    }
  };
  setSession(response, prod, newToken());
  clearSession(response, prod);
});

test('duplicate, missing and malformed cookies are never accepted as session identifiers', () => {
  const token = newToken();
  const cookie = dev.name + '=' + token;
  const read = value => sessionDigest({ get: () => value }, dev);
  for (const value of [undefined, 'other=one', cookie + '; ' + cookie, cookie + '=', dev.name + '=%', cookie.slice(0,-1)]) {
    assert.ok(read(value) === null);
  }
  assert.ok(digest(token).equals(read('other=one; ' + cookie)));
  assert.ok(token !== newToken());
});
