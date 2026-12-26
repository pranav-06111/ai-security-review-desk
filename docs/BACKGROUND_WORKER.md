# Background scan processing

Run `npm.cmd run worker` once alongside Express. The worker uses the existing bounded
pool in its own process and handles one job at a time. SCAN_POLL_MS accepts 250–60000
milliseconds and defaults to 1500 when idle. Database or key outages delay polling by
at least five seconds. Ctrl+C requests shutdown after the current iteration.

1. Run due [maintenance](DATA_RETENTION.md) and check for one expired lease. Check key
   configuration before claiming. A missing configuration pauses new claims.
2. Claim the earliest due live queued job with FOR UPDATE SKIP LOCKED. This skips rows
   another worker has locked. Increment the attempt and grant 60 seconds of exclusive work.
3. Commit before loading the live encrypted row. Verify its attempt, decrypt and run
   rules-v1 from the unchanged shared rules.js. Validate categories, sorted non-overlapping
   spans and UTF-16 boundaries. No matched strings enter the queue or finding rows.
4. Lock the parent then the job, verify attempt, state, expiry and lease. Insert the batch
   and mark succeeded in one transaction. A stale callback cannot replace results.
   A crash rolls back uncommitted results. An expired or deleted parent stops publication.

A temporary failure or abandoned lease requeues after 5 seconds on attempt one and
30 seconds on attempt two. Attempt three is final. Timeout and unavailable describe
recoverable causes. Unreadable ciphertext or invalid results fail immediately.
Terminal codes are timeout, unavailable, unreadable and invalid_result. Only the
processing state is public. Restore missing key versions before retrying. A terminal
failure needs a deliberate new save. Keep older detectors available when changing rules.

No separate broker, lease renewal, management API or automatic scaling is provided.
Longer workloads would need lease renewal and operational monitoring.
