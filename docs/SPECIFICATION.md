# Project specification

[AI Security Review Desk](../README.md) · Phase 2.3

## Review contract

The reviewer decides what to remove from a pasted AI response. The application accepts one plain-text response at a time. The editor limits input to 30,000 UTF-16 code units. A blank or whitespace-only draft disables scanning.

The initial view shows a completed sample scan. Editing or loading a draft clears previous findings. Running a scan replaces the prior results. Each result starts undecided. The review becomes complete when the pending count reaches zero, including a scan with zero matches.

## Rules and boundaries

- **Email address.** Match an ASCII-style local part, an @ sign, and a domain with a letter suffix of at least two characters. A match says nothing about deliverability.
- **Phone number.** Match ten digits beginning with 6–9, optionally prefixed by 91 or +91. A space or hyphen may separate the prefix and the two five-digit groups. A ten-digit order ID can also match.
- **Possible credential.** Recognize labels such as API key, access token, password, or secret followed by an equals sign or colon. Flag the following value when at least six supported characters match. A space or unsupported punctuation inside a value can leave part of it visible.

The scanner sorts matches by start position and merges overlapping ranges. The earliest matching range supplies the category. Repeated values at separate positions remain independent.

## Data flow

1. The editor passes the original string to detect() in rules.js.
2. Each finding holds start and end offsets, a category, an explanation, and a decision. The end offset is exclusive.
3. The interface renders text and clickable markers in document order. A marker and its finding share an index.
4. The redaction function copies unchanged segments and substitutes eight block characters for each confirmed range. It preserves line breaks outside the replaced ranges.

The preview can open during review. Undecided and dismissed values stay visible. Download becomes available once every finding has a decision.

## Local Express API

The browser scans locally whether opened from disk or served by Express. The server listens on `127.0.0.1` and defaults to port 3000. It serves the four browser files and exposes two endpoints.

- `GET /api/health` returns `{"status":"ok"}`.
- `POST /api/scan` accepts a JSON object with a nonblank `text` string. It runs the same `detect()` function and returns `findings` with UTF-16 offsets and no original text. The API does not store submissions or review decisions.

Malformed or blank input returns 400. Requests over the 192 KiB JSON body limit or the 30,000 UTF-16 code unit text limit return 413. Unsupported media types return 415.

## Acceptance checks

Use invented values only. Run the sample once with motion enabled and once with the pause control active.

| Input or action | Expected result |
| --- | --- |
| Load sample and run scan | Three findings in order, email, phone, credential |
| Select a highlight and then the corresponding finding title | Focus moves between the two controls |
| Enter maya@example.com twice on separate lines | Two independently reviewable findings |
| Confirm one of two matches and preview | One mask and a disabled download button |
| Dismiss the other match | Download enabled and dismissed value retained |
| Click the same decision again | Finding returns to pending |
| Enter Ticket 1234567890 | Zero findings and unchanged output |
| Paste only spaces | Run scan disabled |
| Start over while scanning | The previous results never replace the new draft |

## Optional backend services

Phase 2.2 introduced [PostgreSQL](DATABASE_SETUP.md) and `GET /api/health/db`. Phase 2.3 adds the [authentication API](AUTH_API.md) and [database sessions](SESSION_SECURITY.md). The workspace does not contact these services. An account does not enable scan persistence.

## Proposed backend roadmap

**Future saved reviews.** Associate submissions with authenticated accounts. Store a scan job separately from its findings so a finished scan can still need review. Define retention and deletion behavior before accepting real submissions.

**Phase 3 · Automatic processing.** Let n8n claim queued jobs and ask the API to process them by ID. Keep response text out of workflow logs. Use an atomic claim, a recovery timeout, and one transaction for findings and completion. Retrying a job must preserve decisions and avoid duplicate findings.

**Phase 4 · Release checks.** Verify that two accounts cannot read or export each other's scans. Test interrupted jobs, repeated callbacks, and an export after reload. Keep the review interface usable on small screens and with reduced motion.
