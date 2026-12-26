# Local PostgreSQL setup on Windows

Phase 2.2 adds a connection check and the [database schema](DATABASE_DESIGN.md). Phase 2.4 uses the same schema for [explicit authenticated saves](SCAN_PERSISTENCE.md). The browser can still open [index.html](../index.html) directly. The Express scan endpoint stays in memory even when PostgreSQL is available.

## 1. Check the existing installation

Open PowerShell in the project root. Use Node.js 22 or newer and the existing PostgreSQL 18 installation. The commands below assume the standard Windows installation folder.

```powershell
node --version
npm.cmd ci
$env:PG_BIN = 'C:\Program Files\PostgreSQL\18\bin'
& "$env:PG_BIN\pg_isready.exe" -h localhost -p 5432
```

The readiness command checks whether a server answers. It does not verify login. This project assumes that `ai_security_review_desk` and the two logins already exist. Keep the existing passwords. No Docker, hosted database or separate queue is needed.

| Purpose | Login | Capabilities |
| --- | --- | --- |
| Express and `db:check` | `review_desk_app` | Login and connect, schema usage, limited data access after migration |
| `db:status` and `db:migrate` | `postgres` locally, or a separate authorized migration owner | Create and own the project schema, manage its tables and grants |

The app role must have no administrative flags, role memberships or ability to create schemas or persistent tables. The runner checks these conditions before applying migrations. Leave PostgreSQL listening locally. Do not switch authentication to trust or use the admin login to fix an application connection failure.

## 2. Configure the two logins separately

Keep secrets outside the repository and OneDrive. The commands below create missing files only. If both files already exist, just open them in your editor.

```powershell
$folder = Join-Path $env:LOCALAPPDATA 'ReviewDesk'
[System.IO.Directory]::CreateDirectory($folder) | Out-Null
foreach ($name in '.env', '.env.migration') {
  $target = Join-Path $folder $name
  if (!(Test-Path -LiteralPath $target)) {
    [System.IO.File]::Copy((Resolve-Path -LiteralPath "$name.example").Path, $target, $false)
  }
}
```

1. In `%LOCALAPPDATA%\ReviewDesk\.env`, fill in `DB_PASSWORD` with the existing application password. The [application template](../.env.example) defaults to localhost, port 5432, the project database, `review_desk_app` and five connections.
2. In `%LOCALAPPDATA%\ReviewDesk\.env.migration`, fill in `MIGRATION_PASSWORD` with the existing migration login password. The [migration template](../.env.migration.example) has a separate host, port, database and login. Point both files at the same local database.
3. Save as UTF-8 with the exact filenames, without a trailing `.txt`. Quote values containing spaces or `#`. Restrict both files to your Windows account. Clear the migration password when no longer needed. Never put secrets in the examples, terminal commands, browser code, screenshots or Git.

Node's built-in `util.parseEnv` reads only the relevant file. Matching process variables override file values. Avoid setting `MIGRATION_*` in a shell used to launch Express. There is no automatic loading of files in the project directory. Without `LOCALAPPDATA` the fallback directory is `~/.config/ReviewDesk`.

Accepted hosts are `localhost`, `127.0.0.1` and `::1`. Use a port from 1 through 65535, a lowercase database identifier and `DB_POOL_MAX` from 1 through 5. The runtime opens connections on demand, with a three-second connect timeout and a ten-second idle timeout. The migration process uses a single connection.

## 3. Verify and initialize

Review the [migration procedure](MIGRATIONS.md) before applying changes. On a new project database, use these commands in order.

```powershell
npm.cmd run db:check
npm.cmd run db:status
npm.cmd run db:migrate
npm.cmd run db:status
npm.cmd start
```

Expect a restricted connection confirmation, five pending files on first use, then five applied files after migration. Open [server health](http://127.0.0.1:3000/api/health) and [database health](http://127.0.0.1:3000/api/health/db). The database route runs `SELECT 1`. A 200 with `{"status":"ok"}` confirms connectivity. A 503 with `{"status":"unavailable"}` leaves the scanner usable. The route does not check migration status. Use Ctrl+C to stop the server and close its pool. Restart after editing a loaded configuration.

See [authentication setup](AUTHENTICATION.md) for the optional account API and its process settings.

## 4. Run the tests

```powershell
npm.cmd test
npm.cmd run test:db
npm.cmd run test:auth
```

The first suite uses no database. Each of the others needs the installed PostgreSQL binaries and a writable temporary directory. It starts a separate, short-lived cluster on a free loopback port with random test credentials, checks its data directory, creates a test-only role and runs synthetic fixtures. It never targets the development database or uses its passwords. The test harness stops the temporary server and removes its own directory at the end. Run as a normal Windows user.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Missing or invalid setting | Check the exact local filename, required field and any process override. Do not print passwords. |
| Server unavailable | Check the PostgreSQL Windows service, port and `pg_isready`. Try `127.0.0.1` in both files if localhost resolution differs. |
| Port already in use or an older server returns 404 for database health | Stop your old Express process or set `$env:PORT = '3012'` before starting the app. Use that port in the browser. Leave the database port at 5432. |
| Database operation failed | Verify the database name, login and password locally. Confirm that the app can connect and the owner can create a schema. |
| Restricted role missing or overprivileged | Inspect role flags, memberships, database CREATE and schema CREATE grants in pgAdmin. Resolve unintended access with the administrator before retrying. |
| Status differs from disk or migration fails | Stop and follow the [recovery steps](MIGRATIONS.md#recovery-and-rollback). |
| `initdb` or `pg_ctl` failed | Confirm `PG_BIN` contains both executables, the temporary directory is writable and the terminal permits local child processes. Do not stop the development server to run tests. |

See [node-postgres pool configuration](https://node-postgres.com/apis/pool) and [Node environment parsing](https://nodejs.org/api/util.html#utilparseenvcontent) for the underlying APIs.
