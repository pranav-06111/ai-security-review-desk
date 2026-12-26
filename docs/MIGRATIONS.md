# Managing PostgreSQL migrations

Read [Windows setup](DATABASE_SETUP.md) first. These changes are for the configured local database. Check the host, port and database name before proceeding. The runner does not create a database, replace a role or change an existing password.

## Inspect, apply and verify

```powershell
npm.cmd run db:status
npm.cmd run db:migrate
npm.cmd run db:status
```

Status uses the separate migration connection in a read-only transaction. Before initialization it reports pending files without creating anything. Apply uses the same owner and creates the `review_desk` schema. If a schema by that name already exists without migration history, stop and investigate it. The runner will not adopt or replace it.

| File | Effect |
| --- | --- |
| [001_accounts.sql](../db/migrations/001_accounts.sql) | Creates users and expiring sessions with a 32-byte digest key |
| [002_scans.sql](../db/migrations/002_scans.sql) | Creates owner-scoped submissions, one job per submission and queue indexes |
| [003_review.sql](../db/migrations/003_review.sql) | Creates findings keyed by submission and start offset, plus account activity |
| [004_permissions.sql](../db/migrations/004_permissions.sql) | Grants access to identified objects and columns only |
| [005_account_email.sql](../db/migrations/005_account_email.sql) | Adds a nullable, unique email address with canonical form checks. Existing records retain null. |

The existing SELECT and INSERT grants cover email. The restricted role cannot update it directly. Files 001 through 004 keep their original checksums.

The [runner](../db/migrate.js) checks filenames in consecutive numeric order, starting at 001. It takes a transaction-scoped advisory lock so two runners cannot both install the same file. It compares the applied prefix with `review_desk.schema_migrations`, which contains a filename primary key, SHA-256 checksum and application timestamp. Checksums normalize Windows CRLF to LF. Missing, renamed or edited applied files stop the operation.

Each invocation uses [one connection for the transaction](https://node-postgres.com/features/transactions). All pending changes, including first-time setup and history entries, commit together. A failed statement rolls the batch back. A second invocation skips committed files. Output marks new files `installed` and previously committed files `applied`. After a lost connection during commit, check status before retrying.

## Permissions and data boundaries

The migration login owns the schema and tables. Application queries must qualify objects with `review_desk.`. The connection search path is restricted to `pg_catalog`. The app receives schema usage and these [PostgreSQL privileges](https://www.postgresql.org/docs/18/ddl-priv.html).

| Object | Allowed application operations |
| --- | --- |
| `users` | Select, insert, delete, update password hash and change time |
| `auth_sessions` | Select, insert, delete, update last activity |
| `scan_submissions` | Select, insert, delete, update expiry |
| `scan_jobs` | Select, insert, update status, attempt counter, availability, lease, finish and error fields |
| `findings` | Select, insert, update decision, decision time and revision |
| `audit_events` | Select and insert only the user and event type. PostgreSQL supplies the identity and timestamp. |
| `schema_migrations` and audit identity sequence | No direct privileges |

The app has no direct delete grant on jobs, findings or audit events. Foreign key cascades remove dependent rows with their parent. A deletion of a submission leaves account activity intact. Account deletion removes that user's activity. Only authorized maintenance may purge old events directly. The app does not own objects, create tables or receive grants on future tables.

The schema checks row shape, deadlines, offset bounds and state combinations. The [account API](AUTHENTICATION.md) manages credentials and sessions. The [saved scan service](SCAN_PERSISTENCE.md) must enforce account ownership on every query, create the submission and job together, validate encrypted envelopes, check spans against decrypted text, verify lease transitions, limit expiry changes and perform retention cleanup. A byte length check cannot establish encryption. Database role permissions alone do not isolate individual reviewers. Migration 005 already supports encrypted saves and worker cleanup. No new grants are required. See the [privacy design](DATA_PRIVACY.md).

## Adding a migration

Add the next three-digit number and a short lowercase name under `db/migrations`. Use schema-qualified SQL. Keep the file transaction-safe, with no transaction control or commands requiring execution outside a transaction. Never edit an applied file, delete history or grant permissions to all future tables. Update the integration tests and expected file count. Run `npm.cmd test` and `npm.cmd run test:db` before applying to development.

## Recovery and rollback

1. If an operation fails, stop further changes and run `npm.cmd run db:status`. A lock timeout can mean another migration is running. Wait for it to finish. Check the login, schema ownership, original file checksums and reported filename. Do not paste database logs or credentials into reports.
2. For an uncommitted batch, correct the cause and rerun. Restore any changed applied file from its original Git revision. Never manufacture a history row to bypass a mismatch.
3. For an already committed change, stop writers and prefer a reviewed forward correction in a new migration. Rolling back application code alone leaves the database intact. There is no automatic down command because dropping these tables could destroy saved reviews.
4. Before any later irreversible change, obtain an authorized, protected backup and verify a restore in a separate database. If recovery requires restoring that backup, validate the restored schema, replay deletions, invalidate old sessions and check retention before changing the connection target. Keep the original database until recovery is verified. Follow the [backup policy](DATA_PRIVACY.md#retention-and-deletion).
