# Entity relationships for saved reviews

[Table specifications](DATABASE_DESIGN.md) · [Privacy and retention](DATA_PRIVACY.md) · [Current review contract](SPECIFICATION.md)

This diagram shows the schema through migration 005. Phase 2.4 implements [saved scans](SCAN_PERSISTENCE.md). The decision edits and export in the example are illustrative future steps. Read down from a user to a submission, its job and the passages the owner can review. An account may have no saved scans.

```mermaid
erDiagram
    users ||..o{ auth_sessions : maintains
    users ||..o{ scan_submissions : owns
    users ||..o{ audit_events : has
    scan_submissions ||--|| scan_jobs : schedules
    scan_jobs ||--o{ findings : produces

    users {
        uuid id PK
        text username UK
        text email UK "Nullable"
        text password_hash
        timestamptz created_at
        timestamptz password_changed_at
    }
    auth_sessions {
        bytea token_digest PK
        uuid user_id FK
        timestamptz created_at
        timestamptz last_seen_at
        timestamptz expires_at
    }
    scan_submissions {
        uuid id PK
        uuid user_id FK "Unique with request_id"
        uuid request_id "Unique with user_id"
        bytea encrypted_text
        integer key_version
        integer text_units
        timestamptz created_at
        timestamptz expires_at
    }
    scan_jobs {
        uuid submission_id PK, FK
        text detector_version
        text status
        smallint attempt_count
        timestamptz available_at
        timestamptz lease_until "Nullable"
        timestamptz finished_at "Nullable"
        text error_code "Nullable"
    }
    findings {
        uuid submission_id PK, FK
        integer start_unit PK
        integer end_unit
        text rule_code
        text decision "Nullable"
        timestamptz decided_at "Nullable"
        integer revision
    }
    audit_events {
        bigint id PK
        uuid user_id FK
        text event_type
        timestamptz occurred_at
    }
```

A solid line means the parent key forms part of the child's primary key. A dotted line means the child has an independent primary key. Both kinds require the parent and cascade deletion. See [Mermaid ER notation](https://mermaid.js.org/syntax/entityRelationshipDiagram.html).

| From | To | Cardinality and meaning |
| --- | --- | --- |
| `users` | `auth_sessions` | One to zero or many. Revoking a session leaves the account intact. |
| `users` | `scan_submissions` | One to zero or many. The same request ID can be used by different owners. |
| `users` | `audit_events` | One to zero or many. Events belong to the account and carry no scan reference. |
| `scan_submissions` | `scan_jobs` | One to one. A shared primary key prevents extra jobs. The save transaction ensures a job exists. |
| `scan_jobs` | `findings` | One to zero or many. Only a successful job can publish rows. Its ID and each start offset form the finding key. |

A decision belongs to one finding. Null means pending. Confirming, dismissing and undoing update that row. Review status is derived, so it has no table or column.

## Worked example

Use the synthetic string from [the API offset test](../server.test.js). The code block's trailing newline is excluded.

```text
🌙 maya@example.com +91 98765 43210 API key: demo_key_7X42sample
```

The moon occupies two UTF-16 units. The entire string occupies 64. All offsets below are zero-based with exclusive ends. The following projections use short aliases for UUIDs and omit cryptographic material. Times are UTC on 1 January 2027 unless specified.

| Table | Example row |
| --- | --- |
| `users` | `id=U1`, `username=demo_reviewer`, `email=demo@example.org`, `created_at=09:00`, `password_changed_at=09:00` |
| `auth_sessions` | `user_id=U1`, `created_at=09:02`, `last_seen_at=09:06`, `expires_at=17:02` |
| `scan_submissions` | `id=S1`, `user_id=U1`, `request_id=R1`, `key_version=1`, `text_units=64`, `created_at=09:03`, `expires_at=8 January 09:03` |
| `scan_jobs` | `submission_id=S1`, `detector_version=rules-v1`, `status=succeeded`, `attempt_count=1`, `available_at=09:03`, `finished_at=09:03:01`, null lease and error |
| `audit_events` | `id=101`, `user_id=U1`, `event_type=scan_opened`, `occurred_at=09:06` |

The three `findings` rows at 09:06 are as follows.

| submission_id | start_unit | end_unit | rule_code | decision | decided_at | revision |
| --- | ---: | ---: | --- | --- | --- | ---: |
| S1 | 3 | 19 | email | dismissed | 09:04 | 1 |
| S1 | 20 | 35 | phone_in | null | null | 0 |
| S1 | 45 | 64 | credential | confirmed | 09:05 | 1 |

The job succeeded but review is pending. Reopening S1 restores the choices without rescanning. Confirming the phone at 09:07 sets its revision to 1, completes review and enables this export.

```text
🌙 maya@example.com ████████ API key: ████████
```

Undoing that confirmation sets the phone's decision and timestamp to null and its revision to 2. Download becomes unavailable again. A repeated completion callback for S1 changes none of these rows.

Deleting S1 removes its job and all three findings. The account, session and account activity remain subject to their own lifetimes. Deleting U1 removes all remaining rows for U1.
