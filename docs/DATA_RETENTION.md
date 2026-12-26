# Expiration and deletion

PostgreSQL computes expiry at creation using 24-hour periods in UTC. The default is seven
days and the accepted range is one through thirty. Opening, polling and retrying do not
extend the deadline. Queries filter expired rows even if cleanup is offline.

The worker checks on startup and hourly. Each pass deletes at most 50 due submissions,
skipping locked rows. A full batch schedules another pass in ten seconds.
After downtime, restart the worker or run these commands manually.

```powershell
npm.cmd run scans:cleanup -- --dry-run
npm.cmd run scans:cleanup
```

The first reports the next batch size without changes. The second deletes one batch.
Repeat if necessary. Owner deletion and expiry cascade to jobs and findings.
A worker holding an in-memory copy cannot recreate the deleted submission.

Account events have independent retention. The existing allowlist records scan_saved,
scan_opened, scan_failed and scan_deleted for explicit deletion. Processing success,
expiry and status polls add no events. No draft, scan ID or arbitrary details are logged.
The runtime cannot edit or delete events directly. Authorized maintenance must separately
enforce the [30-day activity policy](DATA_PRIVACY.md). No automatic audit purge is included.
Deleting an account cascades its events. Session cleanup remains a separate command.

Deletion cannot recall delivered content, local downloads, database logs or older backups.
Apply separate backup expiry and restore controls before using real data.
