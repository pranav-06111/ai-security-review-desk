# Session security and maintenance

[Authentication overview](AUTHENTICATION.md) · [Endpoint contract](AUTH_API.md)

## From login to revocation

The server generates 32 random bytes with Node's cryptographic random generator and encodes them as unpadded base64url. The opaque value travels in an HttpOnly cookie. PostgreSQL stores only the SHA-256 digest of that encoded value in `auth_sessions.token_digest`. Passwords use a separate, deliberately expensive hashing algorithm.

Login always creates a new token. A previously presented session is removed in the same transaction. Other devices stay signed in. The server rejects duplicate cookie names, noncanonical encoding and invalid lengths. A digest or a user ID is not accepted as a cookie.

The reusable `requireSession(config)` middleware in [routes.js](../auth/routes.js) sets `req.user` to the account ID and email. Mount future protected handlers behind both the origin checks and session middleware. Derive ownership from the authenticated session. A client-supplied user ID cannot authorize an operation.

| Rule | Enforcement |
| --- | --- |
| 30 minutes idle | Compare the last recorded activity with the database clock on every authenticated operation. |
| 8 hours absolute | Check the fixed expiration even when the last request was recent. Activity never extends it. |
| Reduced write frequency | Refresh last activity at most once a minute and only while valid. This can shorten the effective idle window by less than a minute. |
| Logout | Delete the presented active session. A missing or already invalid session is safe to log out again. |
| Logout from all devices | Lock the authenticated owner, revalidate the presented session and revoke only that owner's sessions. |
| Database failure | Return a generic 503. If logout fails, retry when the database is available. Do not assume revocation succeeded. |

Run `npm.cmd run sessions:cleanup` manually to **delete expired and idle session rows** in the configured database. This is optional maintenance. Expiration is enforced even without cleanup. No scheduler or background service runs. Logout prevents later requests from using the token. It cannot recall a response already in flight.

## Browser boundary

All cookies use `Path=/`, `HttpOnly`, `SameSite=Strict`, an eight-hour maximum age and no Domain attribute. Logout uses matching scope and an expiration in the past. HTTPS uses the `__Host-review_session` cookie with Secure. HTTP uses `review_session` only for an explicitly configured development loopback origin. See [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

Every authentication write, including registration, login and both logout routes, requires all of the following.

- The exact configured Origin and Host. A missing or opaque Origin fails.
- A custom `X-Review-Desk: 1` request header and `application/json`. The header is a public marker. A plain HTML form cannot set it and a cross-origin browser script would need a successful CORS preflight.
- Fetch Metadata, when present, must indicate same-origin or direct navigation. Cross-site and same-site sibling origins are rejected.

The API does not grant cross-origin access. This implements the [OWASP custom-header approach](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) without a CSRF token endpoint. Keep these checks in place if adding CORS later. SameSite provides another layer. Origin checks cannot prevent script execution on a compromised trusted origin.

Express uses the direct socket address and does not trust forwarded headers. A production TLS terminator must enforce HTTPS, preserve the configured Host and prevent direct access to the HTTP backend. Cookies are shared across ports on the same hostname. Use a dedicated hostname for production. Security headers prevent framing, MIME sniffing and referrer disclosure. This phase adds no script policy that would interfere with the existing canvas or inline controls.

## Request limits

| Process variable | Default | Allowed range |
| --- | ---: | ---: |
| `AUTH_WINDOW_SECONDS` | 900 | 1–3600 |
| `AUTH_IP_LIMIT` | 60 | 1–1000 |
| `AUTH_ACCOUNT_LIMIT` | 10 | 1–100 |

Fixed windows start with the first request. Use the process environment before starting Express. The IP budget covers authentication requests with a separate budget for revocation. Registration and login each have their own normalized-email budget across addresses. Both successful and failed attempts count. Clients receive 429 with `Retry-After` in seconds. Saturated password work returns a one-second retry hint.

The limiter keeps up to 4,096 keyed digests with counts and deadlines. A random per-process key protects raw IP and email identifiers. Expired entries are pruned on the next request. At capacity, new keys wait for expiry. The limits reset on process restart. Shared networks may hit the same budget, and a distributed deployment needs coordinated limits.

## Privacy and audit

The existing database allowlist supports `signed_in` and `signed_out`. Both kinds of logout produce one sign-out event for an actual revocation. The database supplies the ID and time. No target account is invented for an unknown login. The router keeps only process-local aggregate counts for newly registered accounts, failed credential checks, throttling and logout-all. These counts have no public endpoint, contain no identifiers and reset on restart.

Never record cookies, password fields, SQL bindings, request bodies, hashes, session identifiers or full headers in diagnostics. Apply the same exclusions to future proxies and observability tools. The [retention design](DATA_PRIVACY.md) calls for authorized maintenance of old events. An automatic purge is outside this release.
