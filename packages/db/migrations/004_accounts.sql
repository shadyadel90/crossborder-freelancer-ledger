-- Accounts that people open themselves. Nothing here sends a message.

-- Finds the workspace behind an email. It holds a hash, so a list of customers cannot be read from it.
CREATE TABLE logins (
  email_sha256 bytea PRIMARY KEY CHECK (octet_length(email_sha256) = 32),
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  user_id uuid NOT NULL,
  FOREIGN KEY (tenant_id, region_id, country_code, user_id) REFERENCES users
);
ALTER TABLE logins ENABLE ROW LEVEL SECURITY;
ALTER TABLE logins FORCE ROW LEVEL SECURITY;
CREATE POLICY in_scope ON logins USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));
-- Before sign-in there is no workspace. The one row a caller can see is the one whose hash they already hold.
CREATE POLICY by_email ON logins FOR SELECT USING (email_sha256 = decode(app.setting('email_sha256'), 'hex'));
GRANT SELECT, INSERT, DELETE ON logins TO ledger_app;

-- Row security on both tables only lets a caller add the workspace named by its own scope.
GRANT INSERT ON tenants, workspaces TO ledger_app;

-- Shown once when the account is made. It has 100 random bits, so a plain hash is enough.
ALTER TABLE users ADD COLUMN recovery_sha256 bytea CHECK (octet_length(recovery_sha256) = 32);
ALTER TABLE users ADD CONSTRAINT recovery_goes_too CHECK (anonymized_at IS NULL OR recovery_sha256 IS NULL);
GRANT UPDATE (recovery_sha256) ON users TO ledger_app;

CREATE OR REPLACE FUNCTION app.anonymize_user(target uuid) RETURNS void LANGUAGE sql AS $$
  DELETE FROM logins WHERE user_id = target;
  DELETE FROM sessions WHERE user_id = target;
  UPDATE users SET email = NULL, display_name = NULL, phone_e164 = NULL, password_hash = NULL, recovery_sha256 = NULL, anonymized_at = now()
  WHERE user_id = target AND anonymized_at IS NULL
$$;

-- Failed sign-ins, by a hash of who and where. Kept here so a restart does not clear them.
CREATE TABLE sign_in_attempts (
  subject_sha256 bytea PRIMARY KEY CHECK (octet_length(subject_sha256) = 32),
  tries integer NOT NULL,
  last_at timestamptz NOT NULL,
  wait_until timestamptz NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON sign_in_attempts TO ledger_app;

-- Counts one try before the password is looked at, so a burst of parallel tries cannot slip through.
-- Returns the seconds left to wait, or 0 when this try may go ahead. An hour without a try starts over.
CREATE FUNCTION app.count_sign_in(subject bytea, free_tries integer) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE a sign_in_attempts;
BEGIN
  INSERT INTO sign_in_attempts VALUES (subject, 0, now(), now()) ON CONFLICT DO NOTHING;
  SELECT * INTO a FROM sign_in_attempts WHERE subject_sha256 = subject FOR UPDATE;
  IF a.wait_until > clock_timestamp() THEN
    RETURN ceil(extract(epoch FROM a.wait_until - clock_timestamp()));
  END IF;
  IF a.last_at < clock_timestamp() - interval '1 hour' THEN a.tries := 0; END IF;
  a.tries := a.tries + 1;
  UPDATE sign_in_attempts SET tries = a.tries, last_at = clock_timestamp(),
    wait_until = CASE WHEN a.tries < free_tries THEN clock_timestamp()
      ELSE clock_timestamp() + least(60 * 2 ^ least(a.tries - free_tries, 6), 3600) * interval '1 second' END
  WHERE subject_sha256 = subject;
  RETURN 0;
END $$;
