# AI Security Review Desk

Review a draft AI response before sharing it. The app highlights potential disclosures, lets you decide which passages to mask, and exports a reviewed text file.

**Browser scanner and local Express API** by [Pranav Angadi](https://github.com/pranav-06111)

![Desktop workspace showing three findings in a synthetic response](docs/workspace.png)

## Run locally

Download the [repository ZIP](https://github.com/pranav-06111/ai-security-review-desk/archive/refs/heads/main.zip), extract it, and open `index.html` in a modern browser. Keep all four application files together. The app runs without a build step, API key, or database.

If you prefer Git and a local server, use Git and Python 3.

```sh
git clone https://github.com/pranav-06111/ai-security-review-desk.git
cd ai-security-review-desk
python -m http.server 8000 --bind 127.0.0.1
```

Open [localhost on port 8000](http://127.0.0.1:8000/). On Windows, use `py` if your Python launcher requires it.

## Local Express API

With Node.js 22 or later, run these commands in the project folder.

```sh
npm ci
npm test
npm start
```

Open [the workspace](http://127.0.0.1:3000/) or check [GET /api/health](http://127.0.0.1:3000/api/health). The UI continues to scan in your browser. To try the API separately, send a JSON request from a second terminal.

```sh
curl -H "Content-Type: application/json" --data '{"text":"Contact maya@example.com"}' http://127.0.0.1:3000/api/scan
```

Expect one email finding from offset 8 to 24 (exclusive). The response contains positions, rule metadata and an empty decision. The endpoint processes text in memory. Blank or malformed input returns 400, oversized text returns 413 and unsupported content types return 415.

## Try a review

1. Choose **Load sample**, then **Run scan**. The red sweep reveals three findings. Use **Pause motion** for a quieter interface.
2. Select a numbered highlight to open its finding. Select the finding title to return to the passage.
3. Choose **Confirm** to mask a value in the export or **Dismiss** to keep it visible. Select the same decision again to undo it.
4. Open **Redacted preview**. Resolve every finding to enable **Download .txt**. The file is named `reviewed-response.txt`.

**Try it yourself.** Choose **New scan** and paste the following synthetic example.

```text
Send the draft to maya@example.com.
API key: demo_key_7X42sample
```

Confirm the key and dismiss the email. The preview should keep the address and replace the key with eight block characters.

<details>
<summary>Mobile preview with all three sample findings confirmed</summary>

<img src="docs/preview.png" alt="Mobile preview showing three masked values" width="310">
</details>

## Detection and privacy

The browser checks for email addresses, common Indian mobile formats, and values after credential labels such as `API key:`. These pattern checks can miss sensitive data or flag ordinary text. Inspect the entire preview before sharing.

The browser workspace processes text in memory and makes no scan API requests. A new scan, edit, or reload resets decisions. The original response stays readable during review. A downloaded file persists on your device and includes dismissed and unmatched text.

## Implementation

See the [approved Stitch design handoff](docs/design/README.md) for desktop and mobile references, motion specifications and export limitations.

| File | Responsibility |
| --- | --- |
| `index.html` | Response editor, findings panel, and preview dialog |
| `style.css` | Responsive layout, scan sweep, and motion preferences |
| `rules.js` | Pattern matching, range merging, and redaction |
| `desk.js` | Review state, keyboard focus, Canvas ribbon, and export |

The Express entry point is `server.js`. The API checks live in `server.test.js`.

See the [project specification](docs/SPECIFICATION.md) for rule boundaries, manual tests, the local Express API, and future plans for PostgreSQL and n8n.

## Optional PostgreSQL setup

Phase 2.2 adds a PostgreSQL connection pool, migrations and [database health](http://127.0.0.1:3000/api/health/db). Browser scans and the Express scan endpoint still work without PostgreSQL. Neither saves drafts.

Follow the [Windows setup guide](docs/DATABASE_SETUP.md) to configure the app and migration owner separately. Read [migration and recovery instructions](docs/MIGRATIONS.md) before applying changes.

```sh
npm run db:check
npm run db:status
npm run db:migrate
npm run db:status
npm run test:db
```

The database health endpoint returns 200 when its query succeeds and 503 when unavailable. The ordinary health check remains independent. The database tests use a disposable local cluster and synthetic data. Run `npm test` for the suite that requires no PostgreSQL installation.

## Optional authentication API

Phase 2.3 adds registration, login, current-user lookup, logout and logout across devices. These backend routes require PostgreSQL and a trusted origin. The workspace remains anonymous and has no sign-in screen.

- [Authentication setup](docs/AUTHENTICATION.md) covers migration 005, Windows configuration and testing.
- [API walkthrough](docs/AUTH_API.md) provides JSON examples and response codes.
- [Session security](docs/SESSION_SECURITY.md) explains cookies, origin checks, expiration and request limits.

Run `npm run test:auth` for isolated integration tests. Email ownership verification, recovery and deployment are outside this release.

## Optional encrypted saved scans

Phase 2.4 adds an authenticated backend API. The browser workspace never calls it.
After database and authentication setup, run `npm.cmd run encryption:init` once.
Start Express in development mode and run `npm.cmd run worker` in a second terminal.
Run `npm.cmd run test:scans` for isolated integration checks.

- [Setup and lifecycle](docs/SCAN_PERSISTENCE.md)
- [API requests and responses](docs/SCAN_API.md)
- [Encryption and key backup](docs/ENCRYPTION.md)
- [Worker and recovery](docs/BACKGROUND_WORKER.md)
- [Expiration and cleanup](docs/DATA_RETENTION.md)

### Architecture

- [PostgreSQL schema and lifecycle](docs/DATABASE_DESIGN.md) covers ownership, jobs, retries and review decisions.
- [Entity relationship diagram](docs/ER_DIAGRAM.md) follows one synthetic review from detection to export.
- [Data privacy and retention](docs/DATA_PRIVACY.md) explains how saving, reopening and deleting a review work.
