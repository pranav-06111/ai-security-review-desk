CREATE TABLE review_desk.scan_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES review_desk.users(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  encrypted_text bytea NOT NULL CHECK (octet_length(encrypted_text) > 0),
  key_version integer NOT NULL CHECK (key_version > 0),
  text_units integer NOT NULL CHECK (text_units BETWEEN 1 AND 30000),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '168 hours',
  UNIQUE (user_id, request_id),
  CHECK (expires_at > created_at AND expires_at <= created_at + interval '720 hours')
);

CREATE INDEX submissions_history_idx ON review_desk.scan_submissions (user_id, created_at DESC, id DESC);
CREATE INDEX submissions_expiry_idx ON review_desk.scan_submissions (expires_at);

CREATE TABLE review_desk.scan_jobs (
  submission_id uuid PRIMARY KEY REFERENCES review_desk.scan_submissions(id) ON DELETE CASCADE,
  detector_version text NOT NULL DEFAULT 'rules-v1' CHECK (btrim(detector_version) <> ''),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  attempt_count smallint NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 3),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  finished_at timestamptz,
  error_code text CHECK (error_code IN ('timeout', 'unavailable', 'invalid_result', 'unreadable')),
  CHECK (CASE WHEN status = 'queued' THEN attempt_count < 3 ELSE attempt_count > 0 END),
  CHECK ((status = 'running') = (lease_until IS NOT NULL)),
  CHECK (lease_until > available_at),
  CHECK ((status IN ('succeeded', 'failed')) = (finished_at IS NOT NULL)),
  CHECK (finished_at >= available_at),
  CHECK ((status = 'failed') = (error_code IS NOT NULL))
);

CREATE INDEX jobs_queue_idx ON review_desk.scan_jobs (available_at, submission_id) WHERE status = 'queued';
CREATE INDEX jobs_recovery_idx ON review_desk.scan_jobs (lease_until) WHERE status = 'running';
