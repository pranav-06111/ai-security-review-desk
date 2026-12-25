CREATE TABLE review_desk.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE CHECK (username COLLATE "C" ~ '^[a-z0-9_]{3,32}$'),
  password_hash text NOT NULL CHECK (password_hash LIKE '$argon2id$%' AND length(password_hash) > 10),
  created_at timestamptz NOT NULL DEFAULT now(),
  password_changed_at timestamptz NOT NULL DEFAULT now(),
  CHECK (password_changed_at >= created_at)
);

CREATE TABLE review_desk.auth_sessions (
  token_digest bytea PRIMARY KEY CHECK (octet_length(token_digest) = 32),
  user_id uuid NOT NULL REFERENCES review_desk.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '8 hours',
  CHECK (created_at <= last_seen_at AND last_seen_at < expires_at),
  CHECK (expires_at <= created_at + interval '8 hours')
);

CREATE INDEX sessions_user_idx ON review_desk.auth_sessions (user_id);
CREATE INDEX sessions_expiry_idx ON review_desk.auth_sessions (expires_at);
