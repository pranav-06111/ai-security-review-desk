-- Scope privileges to the current objects. Future tables require an explicit review.
REVOKE ALL ON SCHEMA review_desk FROM PUBLIC, review_desk_app;
GRANT USAGE ON SCHEMA review_desk TO review_desk_app;

REVOKE ALL ON review_desk.schema_migrations, review_desk.users, review_desk.auth_sessions,
  review_desk.scan_submissions, review_desk.scan_jobs, review_desk.findings, review_desk.audit_events
  FROM PUBLIC, review_desk_app;
REVOKE ALL ON SEQUENCE review_desk.audit_events_id_seq FROM PUBLIC, review_desk_app;

GRANT SELECT, INSERT, DELETE, UPDATE (password_hash, password_changed_at)
  ON review_desk.users TO review_desk_app;
GRANT SELECT, INSERT, DELETE, UPDATE (last_seen_at)
  ON review_desk.auth_sessions TO review_desk_app;
GRANT SELECT, INSERT, DELETE, UPDATE (expires_at)
  ON review_desk.scan_submissions TO review_desk_app;
GRANT SELECT, INSERT, UPDATE (status, attempt_count, available_at, lease_until, finished_at, error_code)
  ON review_desk.scan_jobs TO review_desk_app;
GRANT SELECT, INSERT, UPDATE (decision, decided_at, revision)
  ON review_desk.findings TO review_desk_app;

-- Identity generation needs no direct sequence grant. The server assigns the timestamp.
GRANT SELECT, INSERT (user_id, event_type) ON review_desk.audit_events TO review_desk_app;
