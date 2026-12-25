CREATE TABLE review_desk.findings (
  submission_id uuid NOT NULL REFERENCES review_desk.scan_jobs(submission_id) ON DELETE CASCADE,
  start_unit integer NOT NULL,
  end_unit integer NOT NULL,
  rule_code text NOT NULL CHECK (rule_code IN ('email', 'phone_in', 'credential')),
  decision text CHECK (decision IN ('confirmed', 'dismissed')),
  decided_at timestamptz,
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  PRIMARY KEY (submission_id, start_unit),
  CHECK (start_unit >= 0 AND start_unit < end_unit AND end_unit <= 30000),
  CHECK ((decision IS NULL) = (decided_at IS NULL))
);

CREATE TABLE review_desk.audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES review_desk.users(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN (
    'signed_in', 'signed_out', 'password_changed', 'scan_saved', 'scan_opened',
    'scan_failed', 'decision_changed', 'export_generated', 'scan_deleted'
  )),
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_user_time_idx ON review_desk.audit_events (user_id, occurred_at DESC);
CREATE INDEX audit_time_idx ON review_desk.audit_events (occurred_at);
