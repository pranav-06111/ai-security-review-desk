# Authentication for Review Desk

Phase 2.3 provides an Express API for email and password accounts. The workspace has no login screen and never calls this API. Opening `index.html` and reviewing a draft still works offline. Registering an account does not save scans.

[API examples](AUTH_API.md) · [Session controls](SESSION_SECURITY.md) · [PostgreSQL setup](DATABASE_SETUP.md)

## Start locally on Windows

Use Node.js 24, PowerShell and the existing PostgreSQL installation. Keep database passwords in the separate private files described in [database setup](DATABASE_SETUP.md). Do not copy credentials into the repository.

1. Run `npm.cmd ci`. The only new direct dependency is [node-argon2](https://github.com/ranisalt/node-argon2), an MIT-licensed native binding with Windows x64 binaries.
2. Run `npm.cmd run db:check` to test the restricted login. Confirm the migration owner can run `npm.cmd run db:status`. Apply the reviewed [migrations](MIGRATIONS.md) with `npm.cmd run db:migrate` and check status again. Expect 001 through 005 applied. A successful database health check alone does not establish schema readiness.
3. Set these nonsecret variables in the PowerShell session that starts Express. These are process settings, separate from database files.

```powershell
$env:NODE_ENV = 'development'
$env:PORT = '3012'
$env:AUTH_ORIGIN = 'http://127.0.0.1:3012'
npm.cmd start
```

Open [the local workspace](http://127.0.0.1:3012/) using the same hostname and port. Follow the [API walkthrough](AUTH_API.md) with invented data. Avoid a real email or reused password. Account registration writes to the configured database. Automated tests use disposable clusters.

Development defaults to `http://127.0.0.1` with the server port if `AUTH_ORIGIN` is omitted. Outside explicit development, set a canonical HTTPS origin. Invalid configuration disables the authentication routes with 503 while the public routes stay available. Do not put a trailing slash, path, query, credentials or fragment in the origin.

## What happens to a request

1. [Express](../server.js) sets security headers. [The router](../auth/routes.js) checks the origin, request type, limits and input. An untrusted field such as `role` makes the request invalid.
2. [Validation](../auth/validation.js) trims the email, lowercases both parts and accepts a common ASCII mailbox format with a dotted DNS domain. The address is at most 254 bytes with at most 64 before the @ sign. Quoted local parts and internationalized addresses are outside this version. Dots and plus tags remain significant.
3. [Registration](../auth/accounts.js) hashes the password and inserts a normalized email with an internal random 32-character username. The database enforces uniqueness even across concurrent requests. A conflict leaves the original account unchanged. Both outcomes return the same 202 and neither signs in the caller.
4. On login, the server verifies the password or performs a dummy verification for an unknown or unusable record. Successful login locks the account briefly, rechecks the stored credential, upgrades its hash if necessary and issues a new session. Password computation happens outside database locks.
5. [Session operations](../auth/sessions.js) use the existing lazy pool and the restricted application role. Sign-in and sign-out events commit with the corresponding session change. An audit failure rolls the change back. Public scanning has no dependency on this flow.

Migration 005 adds a nullable unique email. Existing username-only accounts remain intact and cannot sign in using an invented address. There is no automatic linking or verification. Ownership of an email inbox has **not** been proven. Do not use an address as evidence of identity or grant privileges by email domain.

## Why the controls exist

| Control | What it protects |
| --- | --- |
| Argon2id with a random salt per password | Identical passwords produce different records. Slow, memory-consuming verification raises the cost of guessing after a disclosure. |
| A generic registration response and one invalid-login message | A caller cannot directly ask whether an address is registered. Timing differences may remain. |
| Validation, request limits and two hash slots | Oversized input and bursts of expensive work cannot consume an unbounded queue. |
| A fresh cookie backed by a database row | A session can be revoked on the server even if a copy of the cookie survives. |
| Origin and header checks | A different website cannot submit an ordinary form to make the browser sign in or sign out. |
| Separate database roles | An API process has no need to modify schema or migration history. |

### Password policy

Accept 15–128 Unicode code points, including spaces. The server never trims, normalizes, changes case or truncates a password. Unpaired surrogates are rejected. No composition rules apply. Use a password manager.

[The password module](../auth/password.js) uses Argon2id v19 with 19,456 KiB, two iterations and one lane, following the [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). The binding creates the 16-byte salt. The encoded record includes parameters, salt and a 32-byte hash. Stored format and cost bounds are checked before verification. The first login initializes a process-local dummy hash. Up to two operations run concurrently, about 38 MiB of Argon2 working memory at the current settings, plus process overhead. Excess work returns 429.

## Testing and troubleshooting

```powershell
npm.cmd test
npm.cmd run test:db
npm.cmd run test:auth
npm.cmd audit
```

Unit and public API tests need no database. The database and authentication suites use PostgreSQL binaries, a free loopback port, generated credentials and temporary data directories. The authentication suites run sequentially. They manipulate only synthetic timestamps and roles in isolated databases. See [Windows troubleshooting](DATABASE_SETUP.md#troubleshooting) for `PG_BIN`.

| Symptom | Action |
| --- | --- |
| 403 | Match the address bar to `AUTH_ORIGIN`, use the required header and send requests from that origin. |
| 503 | Check explicit development mode or HTTPS origin, limit settings, database login and migration 005. Restart after changing environment variables. |
| 401 after login | Check host, cookie policy, idle time and expiry. A local file tab has no HTTP origin for authentication. |
| 429 | Wait for the indicated interval. Use the isolated tests for repeated experiments. |
| Native binding fails to load | Use the supported x64 Node installation on Windows and rerun `npm.cmd ci` on that machine. |

This is a single-instance development implementation. Before public deployment, review TLS termination and proxy trust, introduce a shared limiter if scaling, validate email ownership before relying on it, define account recovery and deletion, plan audit retention and test incident response. Email delivery, MFA and federated login remain future work. See the [saved scan API](SCAN_API.md) for session usage.
