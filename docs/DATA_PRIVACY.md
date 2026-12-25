# Privacy and retention for saved reviews

[Schema and lifecycle](DATABASE_DESIGN.md) · [Example records](ER_DIAGRAM.md) · [Existing app](../README.md)

**Design proposal.** The current browser keeps a draft in memory. The separate Express scan endpoint returns offsets and rule metadata without saving the draft. This document sets out how a future account holder could opt into saving a review. The [account and session controls](SESSION_SECURITY.md) are implemented in Phase 2.3. Saving reviews and automatic retention remain proposals.

## What the reviewer chooses

| Action | What leaves the browser | What persists |
| --- | --- | --- |
| Scan in the browser | No draft or findings | Nothing in the service |
| Use the existing scan API | The submitted text for in-memory detection | No submission or job |
| Save a review in the proposed service | The exact draft, a random request ID and the chosen lifetime over HTTPS | One encrypted draft, its job and finding metadata, plus account activity |
| Open a saved review | A session cookie and the requested identifier | Existing records and a minimal access event |
| Export | A saved review request if using the service | A user-controlled local file and a minimal event for server-generated exports |

Keep local review the default. Before saving, show the expiry date and explain that the server must be able to decrypt the original. Dismissed passages and undetected values can appear in an export. A reviewer should inspect the full preview before sharing. Masking alone cannot guarantee anonymity.

## Account and session boundary

- Require a canonical email and password. The unverified address is stored in readable form for lookup. New accounts have random internal usernames. Use a maintained Argon2id implementation with a unique random salt per password. Store the encoded hash including parameters. Begin at 19 MiB, two iterations and one lane, then benchmark on the target laptop. Limit concurrent hashes and rate-limit login attempts. Rehash on a successful login when settings change. Follow [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
- Generate a fresh 32-byte cryptographically random token at sign-in. Store only its SHA-256 digest in `auth_sessions`. Send the opaque token in a host-only `__Host-` cookie with `Secure`, `HttpOnly`, `SameSite=Strict` and path `/` over HTTPS. Keep it out of URLs, browser storage and application logs. Require an exact origin and custom header for writes. Loopback HTTP cookies are available only in explicit development mode. See [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
- Reject a session after 30 minutes idle or 8 hours from issue, whichever comes first. Check both limits before updating `last_seen_at`. Rotation replaces the old session. Sign-out deletes the row and clears the cookie. A future password change requires reauthentication and revokes all sessions. Return generic login errors.
- Resolve `user_id` from the verified session only. Scope history, open, decision, export, expiry changes and delete to the owning submission. Check its deadline in the same operation. For a finding, match both the submission and start offset. Treat missing, expired and foreign records alike. An opaque ID alone grants no access.
- Use parameterized queries and a non-owner runtime role without schema administration. Reserve migrations for a separate role. Restrict mutation of account activity to inserts by the application and deletion by retention or account cascade. If additional services later access tables directly, evaluate PostgreSQL row policies before granting access.

## Saving and reopening an exact draft

A hash cannot reconstruct a draft. A stored masked copy cannot support undo, and duplicated matched strings create extra places to leak information. Keep one encrypted original for the time the user chooses.

1. Validate the received string and encode it losslessly as UTF-8. Encrypt in the application with a maintained authenticated encryption implementation such as AES-256-GCM. Use a fresh unique nonce for each encryption under a key and enforce the library's per-key limits. Bind an unambiguous encoding of the owner ID, submission ID, format and key version as authenticated associated data. Store the nonce and tag alongside the ciphertext. Follow [OWASP cryptographic storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html).
2. Keep versioned keys outside PostgreSQL, Git, the web root, synced folders and database backups. For a local deployment, use a restricted OS secret store. Rotate by writing new saves with the new key and retaining old keys only while required to read retained data. Keep any recovery material separately protected. Missing keys or failed authentication must block viewing and export. Never fall back to storing plaintext.
3. List only IDs, dates, job state and derived progress for the signed-in owner. Omit excerpts, matched strings, tokens, hashes and ciphertext. Open an individual review only after an explicit request. Validate access before decryption and check integrity, exact UTF-16 length and span boundaries before release.
4. Return the exact draft and saved choices over HTTPS with `Cache-Control: no-store`. Render as text. Use the saved detector version for labels. Clear the editor, preview and in-memory state on sign-out or account switch. Do not cache a saved draft in local storage, a service worker or browser history state.
5. Generate a preview or final file from authorized data in memory. Recheck completion for download. Avoid temporary files and persistent reports. Stop holding plaintext references when the request finishes. Managed memory does not guarantee immediate erasure.

The application can read drafts during processing. Encryption protects against a database-only disclosure of the original text. It cannot protect an unlocked screen or a compromised application with key access. Email addresses, usernames, lengths, categories, positions, choices and activity times remain sensitive metadata.

## Retention and deletion

These are proposed configurable project defaults. They are independent of the current browser-only workflow.

| Data | Lifetime | Removal |
| --- | --- | --- |
| Account and password hash | Until account deletion | Reauthenticate, delete the user and cascade all dependent rows |
| Sessions | 30 minutes idle, 8 hours absolute | Deny immediately at either deadline, remove on revocation or sweep |
| Submission, job, findings and decisions | 7 days by default, user choice of 1–30 days at save | Deny at `expires_at`, cascade from the submission on deletion |
| Account audit events | 30 days maximum in the live activity view | Purge by `occurred_at` or immediately on account deletion |
| Operational logs | Up to 7 days | Rotate and remove locally |
| Downloaded files | Determined by the reviewer | The reviewer deletes their own copies |

Record a fixed expiry from creation. Reading, retrying and reviewing never extend it. Allow shortening the deadline or deleting now. If a policy limit decreases, shorten affected existing deadlines too. For an expired row awaiting purge, deny all access, including duplicate save responses.

For sessions, use the [manual cleanup command](SESSION_SECURITY.md). For future saved reviews, run a small cleanup batch on startup and hourly while the application is running. Remove expired submissions, expired or idle sessions and old events. A powered-off laptop can delay physical cleanup. Check eligibility at read and write time regardless of scheduler health.

For **Delete scan**, verify ownership and hard-delete the submission in a transaction. Its job, findings and decisions cascade. The generic account activity has no submission key and expires separately. A worker already holding text must discard it and cannot reinsert a deleted parent. For **Delete account**, require fresh authentication, terminate sessions and delete the user with all dependent data. Neither action recalls previously delivered text or downloads.

Keep backups off for synthetic development. If enabled later, encrypt backups separately, limit retention to seven days and restrict restore access. A live deletion may remain in an older snapshot until it expires. Before enabling backups for real data, provide a separate protected record of deleted opaque IDs for the backup window. Replay deletions, drop restored sessions and purge expired records before a restored database can serve users. If that record is unavailable, do not bring the restore online.

## Audit events and safe diagnostics

Record only the identity key, account ID, allowlisted event type and timestamp defined in the [audit table](DATABASE_DESIGN.md#audit_events). A `decision_changed` event discloses neither the selected passage nor the choice. Audit data answers when account activity happened. It cannot reconstruct individual reviews. Restrict access to the owner's activity and authorized maintenance.

Use an allowlist for operational logs as recommended by [OWASP logging guidance](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html). Keep route templates, coarse timing, status and fixed error codes. Exclude request and response bodies, raw URLs, SQL parameters, headers, cookies, IP addresses, usernames, session digests, keys, matched content and exception objects. Apply this to parser errors, proxy logs, database diagnostics, tracing, crash reports and future n8n execution history. Count failed sign-ins without recording attempted usernames or passwords.

## Checks before accepting real data

Use synthetic fixtures in isolated development and test databases. Generate temporary secrets at test time. Never use production dumps, personal drafts or actual credentials in fixtures, screenshots or bug reports.

- Give two invented accounts the same request ID. Each sees only its own scan. Try the other account's IDs on every read, update, export and delete path.
- Reopen the [moon example](ER_DIAGRAM.md#worked-example), then undo a decision. Verify UTF-16 boundaries, preview content and blocked download. Check a zero-finding review too.
- Simulate expired sessions, sign-out, a password change and a stale browser tab. None may restore access with an old token.
- Delete a scan during processing and repeat its callback. Confirm that no result returns. Move the test clock past expiry with cleanup stopped and verify denial before restarting the sweep.
- Corrupt a synthetic envelope or select an unavailable key. Check that preview and export fail closed. Search logs, error responses and workflow records for a unique synthetic marker.
- Exercise account cascade and, if backups are enabled, a restore after deletion. Verify that deleted reviews and old sessions remain inaccessible.
