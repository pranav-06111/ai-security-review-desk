-- Existing username-only accounts have no proven email address. Leave them unlinked.
ALTER TABLE review_desk.users ADD COLUMN email text COLLATE "C",
  ADD CONSTRAINT users_email_unique UNIQUE (email),
  ADD CONSTRAINT users_email_canonical CHECK (
    email = lower(email) AND octet_length(email) BETWEEN 5 AND 254
    AND email ~ '^[!-~]+@[!-~]+$' AND length(email) - length(replace(email, '@', '')) = 1
  );
