# Authentication API

[Local setup](AUTHENTICATION.md) · [Cookies and request limits](SESSION_SECURITY.md)

All routes are under `/api/auth`. Responses use `Cache-Control: no-store`. No route returns a password hash, session token, digest or verification claim in JSON.

| Method and path | JSON body | Success | Failure specific to the operation |
| --- | --- | --- | --- |
| `POST /api/auth/register` | Email and password | 202 accepted, no cookie | Invalid fields return 400 |
| `POST /api/auth/login` | Email and password | 200 user and fresh cookie | Unknown account or wrong password returns 401 |
| `GET /api/auth/me` | None | 200 current user | Missing, malformed, revoked or expired session returns 401 |
| `POST /api/auth/logout` | `{}` | 204 with cookie cleared, also on repeat | Additional fields return 400 |
| `POST /api/auth/logout-all` | `{}` | 204 with cookie cleared | Requires a valid session, otherwise 401 |

All POSTs require the exact same origin, `X-Review-Desk: 1` and `Content-Type: application/json`. The host must match the configured authority. Use `credentials: 'same-origin'` in browser requests. Keep tokens out of URLs and web storage. The browser manages cookies automatically.

### Example request and responses

Use the following synthetic JSON shape for registration and login. Never use this example as a real password.

```json
{"email":"Reviewer+demo@example.org","password":"invented review phrase for tests"}
```

Valid registration always returns the same result for new and existing addresses. No account information is returned. Login is a separate operation.

```json
{"status":"accepted"}
```

Example login or current-user response with an invented account ID follows.

```json
{"user":{"id":"11111111-1111-4111-8111-111111111111","email":"reviewer+demo@example.org"}}
```

### Local browser walkthrough

Start the [configured server](AUTHENTICATION.md#start-locally-on-windows). Use an HTTP workspace tab served by that exact origin. This example creates a synthetic account in the configured database, so run it only when you intend to create one. Run `npm.cmd run test:auth` instead for fully isolated verification.

```js
const demo = { email: 'demo-' + crypto.randomUUID() + '@example.org', password: crypto.randomUUID() }
async function request(action, body) {
  const response = await fetch('/api/auth/' + action, {
    method: body ? 'POST' : 'GET',
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json', 'X-Review-Desk': '1' } : {},
    body: body ? JSON.stringify(body) : undefined
  })
  return response.status
}
await request('register', demo) // 202
await request('login', demo)    // 200
await request('me')             // 200
await request('logout', {})     // 204
await request('me')             // 401
await request('login', demo)    // 200
await request('logout-all', {}) // 204
```

The helper returns status only. It never reads a cookie. The approved workspace does not perform these calls.

### Error handling

A failed credential check returns `{"error":"Invalid email or password."}` for either failure. Invalid JSON or fields return 400, origin or header failures 403, payloads over 4 KiB 413 and unsupported media types or encodings 415. Rate or hash capacity limits return 429 and a `Retry-After` header. Invalid service configuration and database errors return a generic 503. No credentialed CORS is enabled.

The public `GET /api/health`, `GET /api/health/db` and `POST /api/scan` routes require no session. The browser scanner remains local and sends no draft to these routes.
