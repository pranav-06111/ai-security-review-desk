# Saved scan HTTP API

Use the [session cookie](AUTH_API.md) on every request. Match the configured host and origin.
For POST and DELETE supply the exact Origin, `X-Review-Desk: 1` and
`Content-Type: application/json`. Send UTF-8 JSON without compression, at most 192 KiB.
All responses carry `Cache-Control: no-store`. Use HTTPS outside local development.

| Method and route | Response |
| --- | --- |
| POST /api/scans | 202 with id, createdAt and expiresAt, or 200 with the same fields on replay |
| GET /api/scans?limit=20&offset=0 | 200 with a scans array, latest creation first then descending ID |
| GET /api/scans/:id | 200 with metadata and exact text, audited on open |
| GET /api/scans/:id/status | 200 with metadata only |
| GET /api/scans/:id/findings | 200 with metadata and findings ordered by start |
| DELETE /api/scans/:id | Send `{}` to delete immediately. Success returns 204 |

Example POST body

```json
{"text":"Contact demo@example.org","retentionDays":7,"requestId":"27700ec7-87ba-4114-952b-93bea83cb304"}
```

Generate a fresh lowercase UUID with `crypto.randomUUID()` for each intended save.
Reuse it only for the same text and lifetime following an uncertain response.
Another owner may independently use the same ID. A changed request returns 409.
An expired row awaiting deletion also blocks reuse. Deduplication ends at physical deletion,
so never automatically retry after deletion or expiry.

Text must be well-formed, nonblank and at most 30,000 UTF-16 units, including whitespace.
Only retentionDays is optional. It defaults to 7 and accepts integers 1–30. Unknown body
properties are rejected. List limits are 1–50 and offsets 0–99999. Concurrent inserts
or deletions can shift offset pages.

Metadata includes id, UTC createdAt and expiresAt, status and reviewStatus.
Processing can be queued, running, succeeded or failed. Review is unavailable until success,
then pending with undecided findings or complete otherwise. A finding contains start
(inclusive), end (exclusive), category (email, phone_in or credential), decision
(null, confirmed or dismissed) and revision. Positions count JavaScript UTF-16 units.
Check status before interpreting an empty array.

Malformed input returns 400, missing or expired sessions 401, origin or marker failures 403,
missing, malformed, foreign or expired scan IDs 404, excessive size 413 and unsupported media
415. A per-process minute allows 180 requests per IP and 20 submission attempts per owner.
Respect Retry-After on 429. A 503 can indicate unavailable storage, keys, failed integrity
or authentication configuration. Do not resend plaintext to a fallback service.
The independent anonymous `POST /api/scan` never saves.
