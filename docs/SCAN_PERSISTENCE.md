# Explicit saved scans

The browser workspace stays local. Only an authenticated [API request](SCAN_API.md) saves a draft.
No history UI, server-side decision editing or saved-review export is included.

1. Follow [database](DATABASE_SETUP.md) and [authentication](AUTHENTICATION.md) setup. Check
   `npm.cmd run db:check` and `npm.cmd run db:status`. Migrations 001–005 cover this feature.
2. Complete [key setup](ENCRYPTION.md) once. For local HTTP set
   `$env:NODE_ENV = 'development'` in the server terminal. Run `npm.cmd start`.
3. Run `npm.cmd run worker` in another terminal under the same Windows account.
   Register and sign in via the [auth API](AUTH_API.md) before submitting a synthetic draft.
4. Poll status, inspect findings and explicitly request the original only when needed.
   Stop both terminals with Ctrl+C. Review [retention](DATA_RETENTION.md) before saving anything.

```mermaid
flowchart LR
  A[Authenticated save] --> B[Validate and encrypt]
  B --> C[Commit submission, job and audit]
  C --> D[Worker claims lease]
  D --> E[Decrypt and detect in memory]
  E --> F[Commit spans and success]
  F --> G[Owner reads status or findings]
```

A transaction commits all its changes together or rolls them back. A database unique
constraint arbitrates simultaneous retries. The server compares the original text in memory
and checks the original lifetime without keeping a content fingerprint. The authenticated
session supplies the owner in SQL, including the parent query for nested findings.
The [worker](BACKGROUND_WORKER.md) operates across owners internally and has no HTTP control route.
Both processes use review_desk_app. The database role alone cannot isolate accounts.

## Verification

Run `npm.cmd ci`, `npm.cmd test`, `npm.cmd run test:db`, `npm.cmd run test:auth`,
`npm.cmd run test:scans` and `npm.cmd audit`. The integration suites create disposable
local PostgreSQL clusters with synthetic accounts. Set PG_BIN as described in database setup.
They do not use the development database. The unit suite generates temporary test keys.
Avoid request body logging, HTTP tracing and recording error objects at every layer.
