# PostgreSQL design for saved reviews

**Phase 2.3 status.** The schema and [account API](AUTHENTICATION.md) are implemented. Saved reviews remain a proposal. A reviewer can choose to save an exact draft, return to the same highlighted passages and finish a review. Today [the browser](../desk.js) scans locally and [Express](../server.js) processes a separate request in memory. Both paths stay available without an account. Only an explicit, authenticated save would create a submission.

[Current behavior](SPECIFICATION.md) · [Entity relationships](ER_DIAGRAM.md) · [Privacy and retention](DATA_PRIVACY.md)

## Why six tables

Use one PostgreSQL database and one application service. Start with a small connection pool and one worker in the application process. PostgreSQL can hold the queue on an 8 GB laptop. No separate broker, cache, extension or model server is needed.

- Each user owns sessions, submissions and account audit events. Jobs and findings inherit ownership through the submission.
- One immutable submission has one logical job. They share an ID, but separate tables keep the encrypted response out of routine queue queries and allow retries to update a small row.
- A job yields zero or more findings. The sole reviewer is the owner. Each finding holds one current decision, so a separate one-to-one decision table would add a join without preserving any additional fact. Introduce a decision history only if multiple reviewers or a full revision trail become requirements.
- Derive pending counts, review status and exports. Keep rule labels and explanations in the versioned detector catalog in application code. Avoid storing repeated prose, matched values or a second copy of a response.

## Table specifications

Columns are required unless marked nullable. Use PostgreSQL `timestamptz` for instants, database time for deadlines and UTC for display in the API. Creation and event times default to the transaction time. Generate random UUIDs for new account and submission IDs. IDs and ownership never change. Every foreign key below uses `ON DELETE CASCADE`.

### users

| Column | Type | Key or rule |
| --- | --- | --- |
| `id` | uuid | Primary key |
| `username` | text | Unique internal identifier, 3–32 lowercase ASCII letters, digits or underscores |
| `email` | text | Nullable, unique normalized ASCII address, maximum 254 bytes |
| `password_hash` | text | Nonempty encoded Argon2id hash with parameters and salt |
| `created_at` | timestamptz | Account creation |
| `password_changed_at` | timestamptz | Initially creation time, never earlier |

Migration 005 adds email for login. New accounts use a random internal username and an unverified email. Legacy rows retain null email and cannot be automatically linked.

### auth_sessions

| Column | Type | Key or rule |
| --- | --- | --- |
| `token_digest` | bytea | Primary key, exactly 32 bytes |
| `user_id` | uuid | Foreign key to `users.id` |
| `created_at` | timestamptz | Issue time |
| `last_seen_at` | timestamptz | Initially issue time |
| `expires_at` | timestamptz | Fixed absolute deadline |

Check `created_at <= last_seen_at < expires_at`. Enforce the idle deadline on every authenticated request. Revocation deletes the row. Password changes update the hash and revoke all sessions in one transaction.

### scan_submissions

| Column | Type | Key or rule |
| --- | --- | --- |
| `id` | uuid | Primary key |
| `user_id` | uuid | Foreign key to `users.id` |
| `request_id` | uuid | Client-generated once per intentional save |
| `encrypted_text` | bytea | Nonempty authenticated envelope containing format, nonce, ciphertext and tag |
| `key_version` | integer | Positive reference to an external key |
| `text_units` | integer | Between 1 and 30,000 inclusive |
| `created_at` | timestamptz | Save time |
| `expires_at` | timestamptz | After creation, at most 30 days later |

Enforce uniqueness of `(user_id, request_id)`. Validate the exact editor string before encryption. Reject nonstrings, blank input, unpaired surrogates and lengths above 30,000 UTF-16 code units on the saved path. Keep the existing 192 KiB JSON limit. Use trimming only to test blankness. Preserve whitespace, line endings and Unicode exactly as received. Validate `text_units` again after decryption.

### scan_jobs

| Column | Type | Key or rule |
| --- | --- | --- |
| `submission_id` | uuid | Primary key and foreign key to `scan_submissions.id` |
| `detector_version` | text | Nonempty immutable ruleset ID, initially `rules-v1` |
| `status` | text | `queued`, `running`, `succeeded` or `failed` |
| `attempt_count` | smallint | 0–3, initially 0, increments on claim |
| `available_at` | timestamptz | Earliest claim time, initially submission creation |
| `lease_until` | timestamptz | Nullable, deadline for the current attempt |
| `finished_at` | timestamptz | Nullable, terminal transition time |
| `error_code` | text | Nullable, one of `timeout`, `unavailable`, `invalid_result`, `unreadable` |

Apply row checks for the following combinations. A non-null deadline or timestamp must be present exactly where indicated.

| Status | Attempts | Lease | Finished | Error |
| --- | --- | --- | --- | --- |
| `queued` | 0–2 | Null | Null | Null |
| `running` | 1–3 | After `available_at` | Null | Null |
| `succeeded` | 1–3 | Null | At or after `available_at` | Null |
| `failed` | 1–3 | Null | At or after `available_at` | Required |

The shared key guarantees at most one job. The save transaction creates both rows together. The service never deletes a job independently. These service rules enforce the required parent-to-child relationship.

### findings

| Column | Type | Key or rule |
| --- | --- | --- |
| `submission_id` | uuid | Foreign key to `scan_jobs.submission_id`, first part of primary key |
| `start_unit` | integer | Second part of primary key, inclusive |
| `end_unit` | integer | Exclusive |
| `rule_code` | text | `email`, `phone_in` or `credential` |
| `decision` | text | Nullable, `confirmed` or `dismissed` |
| `decided_at` | timestamptz | Nullable, present exactly when `decision` is set |
| `revision` | integer | Nonnegative, initially 0, incremented on each change including undo |

Check `0 <= start_unit < end_unit <= 30000` as separate comparisons. The composite primary key `(submission_id, start_unit)` identifies a merged passage and orders findings for review. A repeated value at a different offset remains independent. The job's finish time records when its findings were published.

[The shared rules](../rules.js) recognize ASCII-style email addresses, common Indian mobile numbers and values following credential labels. Map the codes above to **Email address**, **Phone number** and **Possible credential** respectively. Preserve the mapping and explanations for each retained detector version.

Sort by ascending start, then descending end. Keep rule order for exact ties. Merge overlaps with the first category and furthest end. Adjacent spans stay separate. Before committing the batch, verify that every end fits `text_units`, boundaries do not split surrogate pairs and each start is at least the previous end. These checks span rows or require plaintext. The service enforces them under the job lock, since a PostgreSQL [row check](https://www.postgresql.org/docs/current/ddl-constraints.html) cannot enforce those relationships.

### audit_events

| Column | Type | Key or rule |
| --- | --- | --- |
| `id` | bigint | Generated identity primary key |
| `user_id` | uuid | Foreign key to `users.id`, account concerned |
| `event_type` | text | Allowlisted event code |
| `occurred_at` | timestamptz | Event time |

Constrain codes to `signed_in`, `signed_out`, `password_changed`, `scan_saved`, `scan_opened`, `scan_failed`, `decision_changed`, `export_generated` and `scan_deleted`. Record successful changes in their transaction. Record access when authorized content is released. No scan identifier or free-form payload is needed for an account activity timeline.

## Save, process and recover

1. **Save once.** Resolve the owner from a live session. Insert the submission, queued job and save event atomically. On a uniqueness conflict, load the owner's existing row. For the same exact text and retention choice return the existing job without extending expiry. Reject changed input with a conflict. Compare decrypted input in memory only. Independent saves use new keys even for identical text.
2. **Claim briefly.** Choose a due queued job for an unexpired submission, ordered by `available_at` then `submission_id`. Use [FOR UPDATE SKIP LOCKED](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE) on the job row. Set `running`, increment the attempt and set a 60-second lease. Return the ID and attempt number, then commit before doing detection. Use current database time after lock waits.
3. **Publish atomically.** Recheck that the submission exists and is unexpired. Lock submission then job, verify `running`, matching attempt and live lease. Insert the entire validated batch and mark `succeeded` in one transaction. A crash before commit leaves no partial findings. Duplicate completions return the terminal status without replacing findings or decisions. Discard stale attempts even if a new worker is running.
4. **Recover.** For a temporary error or expired lease, conditionally requeue the same attempt's job after 5 seconds on attempt 1 or 30 seconds on attempt 2. Clear the lease. On the third failure or a permanent error, finish as `failed` with a safe code and no findings. Apply the same state and attempt checks to the recovery worker. Missing or expired submissions cannot be claimed or resurrected.
5. **Start over deliberately.** A fresh saved scan after an edit, terminal failure or ruleset change gets a new submission and request ID. A retry always uses the original version. If unavailable, fail safely. Request deduplication lasts only while the row exists. Never replay a save automatically after deletion or expiry.

## Review, reopen and export

Use the authenticated account in every lookup, including nested finding updates. Join through the owning submission and require `expires_at` to be in the future. Return the same missing-resource response for absent, expired and foreign IDs. A worker's limited claim authority cannot open a user's review.

| Job and findings | Derived review state | Preview | Download |
| --- | --- | --- | --- |
| Queued, running or failed | `unavailable` | No | No |
| Succeeded with any null decision | `pending` | Yes | No |
| Succeeded with every finding resolved, including zero findings | `complete` | Yes | Yes |

On reopen, hydrate the saved ordered findings and map null to the browser's empty decision. Do not run the detector again. Submit the desired decision or null with the expected revision. Under the submission lock, verify success and update only the specified finding at that revision. A repeated desired state is a no-op. On a stale conflicting change, reload instead of overwriting another tab. Undo clears both decision and time.

For export, lock the owned submission as for edits and read a consistent set of decisions. Recompute eligibility server-side. Copy unchanged segments and replace each confirmed range with eight `█` characters. Leave dismissed text visible. An unfinished preview also shows undecided text. Generate output in memory and release locks before network transfer.

## Index budget

Primary keys and unique constraints supply indexes for login, session lookup, request deduplication, job lookup and ordering findings. Add these B-tree indexes for the expected access paths.

| Table and keys | Purpose |
| --- | --- |
| `auth_sessions (user_id)` | Revoke all sessions and cascade account deletion |
| `auth_sessions (expires_at)` | Remove expired sessions in batches |
| `scan_submissions (user_id, created_at DESC, id DESC)` | Page through one owner's history in stable order |
| `scan_submissions (expires_at)` | Find due deletions without reading encrypted text |
| `scan_jobs (available_at, submission_id)` where queued | Claim only ready work in queue order |
| `scan_jobs (lease_until)` where running | Recover abandoned attempts |
| `audit_events (user_id, occurred_at DESC)` | Account activity and cascading deletion |
| `audit_events (occurred_at)` | Purge old events across accounts |

Filter idle sessions during the small cleanup sweep. Avoid indexes on ciphertext, decision alone or every category. Revisit with actual query plans before adding more.

## Future boundaries

| Possible addition | How it fits |
| --- | --- |
| Python FastAPI and NLP entities | Keep one persistence owner. A trusted local process can return spans to the service. Convert Python code point positions to UTF-16 units against the exact draft before validation and merging. |
| Scikit-learn and risk scoring | If needed, add versioned per-job predictions with a documented score scale. Keep model output separate from human decisions. Do not train on saved drafts by default. |
| n8n workflows | An authenticated scheduler asks the API to claim and process by ID and attempt. Only the trusted application reads text and publishes findings. No database credentials or response bodies enter n8n. |
| Analytics dashboard | Start with owner-scoped counts grouped by date, rule and decision on unexpired rows. Exclude draft content and remove deleted scans from totals. |
| PDF reports | Reuse the complete-review export check. Render the masked output on demand, omit hidden original text and metadata, and retain no report copy. |

These are extension points. The current project needs no PostgreSQL installation, migration or additional dependency to read this proposal.
