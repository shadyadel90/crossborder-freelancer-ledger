-- The people who run the service. They are not members of any workspace, and their role has no right to
-- a single table with money, pages or history in it. Row security is the second wall, not the first.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'ledger_admin') THEN CREATE ROLE ledger_admin LOGIN NOSUPERUSER NOBYPASSRLS; END IF;
END $$;
GRANT USAGE ON SCHEMA app TO ledger_admin;

ALTER TABLE users ADD COLUMN suspended_at timestamptz;

CREATE TABLE staff (
  staff_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL, name text NOT NULL,
  password_hash text NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
  -- A password someone else has seen. Nothing works until its owner has changed it.
  must_change boolean NOT NULL DEFAULT true,
  role text NOT NULL CHECK (role IN ('admin', 'support')),
  added_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz
);
CREATE UNIQUE INDEX staff_email ON staff (lower(email));
CREATE TABLE staff_sessions (
  token_sha256 bytea PRIMARY KEY CHECK (octet_length(token_sha256) = 32),
  staff_id uuid NOT NULL REFERENCES staff,
  expires_at timestamptz NOT NULL
);
-- What staff changed, chained like the history of a workspace. Ids only.
CREATE TABLE staff_log (
  seq bigint PRIMARY KEY, at timestamptz NOT NULL,
  staff_id uuid REFERENCES staff,
  action text NOT NULL, subject_id uuid, detail jsonb NOT NULL DEFAULT '{}',
  previous_sha256 bytea, sha256 bytea NOT NULL
);
CREATE TRIGGER staff_log_append_only BEFORE UPDATE OR DELETE ON staff_log FOR EACH ROW EXECUTE FUNCTION app.append_only();
CREATE TRIGGER staff_log_no_truncate BEFORE TRUNCATE ON staff_log FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();

CREATE FUNCTION app.staff_hash(e staff_log) RETURNS bytea LANGUAGE sql IMMUTABLE AS $$
  SELECT sha256(coalesce(e.previous_sha256, '\x'::bytea) || convert_to(jsonb_build_array(e.seq, extract(epoch FROM e.at)::text, e.staff_id, e.action, e.subject_id, e.detail)::text, 'UTF8'))
$$;
CREATE FUNCTION app.staff_link() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE last staff_log;
BEGIN
  PERFORM pg_advisory_xact_lock(3);
  SELECT * INTO last FROM staff_log ORDER BY seq DESC LIMIT 1;
  NEW.seq := coalesce(last.seq, 0) + 1; NEW.at := clock_timestamp(); NEW.previous_sha256 := last.sha256; NEW.sha256 := app.staff_hash(NEW);
  RETURN NEW;
END $$;
CREATE TRIGGER staff_log_link BEFORE INSERT ON staff_log FOR EACH ROW EXECUTE FUNCTION app.staff_link();
CREATE FUNCTION app.verify_staff_log(OUT events bigint, OUT broken_at bigint) LANGUAGE sql STABLE AS $$
  SELECT count(*), min(seq) FILTER (WHERE NOT fits) FROM (
    SELECT seq, s.sha256 = app.staff_hash(s) AND s.seq = row_number() OVER w AND s.previous_sha256 IS NOT DISTINCT FROM lag(s.sha256) OVER w AS fits FROM staff_log s WINDOW w AS (ORDER BY s.seq)) x
$$;

-- Everything staff can change goes through the functions below. They run as the owner, look up who is
-- asking, and write the log in the same transaction. The role itself can update nothing here.
CREATE FUNCTION app.acting_admin() RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me uuid;
BEGIN
  SELECT staff_id INTO me FROM staff WHERE staff_id = app.setting('staff_id')::uuid AND role = 'admin' AND disabled_at IS NULL AND NOT must_change;
  IF me IS NULL THEN RAISE EXCEPTION 'ADMIN_ONLY: this needs an admin' USING ERRCODE = 'P0001', HINT = 'ADMIN_ONLY'; END IF;
  RETURN me;
END $$;

ALTER TABLE audit_log DROP CONSTRAINT audit_log_actor_kind_check;
ALTER TABLE audit_log ADD CONSTRAINT audit_log_actor_kind_check CHECK (actor_kind IN ('human', 'ai', 'system', 'staff'));

CREATE OR REPLACE FUNCTION app.audit_person() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE step text;
BEGIN
  step := CASE WHEN TG_OP = 'INSERT' THEN 'person.joined'
    WHEN NEW.anonymized_at IS NOT NULL AND OLD.anonymized_at IS NULL THEN 'person.left'
    WHEN NEW.suspended_at IS NOT NULL AND OLD.suspended_at IS NULL THEN 'person.suspended'
    WHEN NEW.suspended_at IS NULL AND OLD.suspended_at IS NOT NULL THEN 'person.restored'
    WHEN NEW.password_hash IS DISTINCT FROM OLD.password_hash THEN 'password.changed' END;
  IF step IS NOT NULL THEN
    PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, step, NEW.user_id, CASE WHEN step IN ('person.joined', 'person.left') THEN jsonb_build_object('role', NEW.role) ELSE '{}' END);
  END IF;
  RETURN NULL;
END $$;

-- A suspended person is signed out and cannot come back in. Their ledger is not touched, and their own history says it happened.
CREATE FUNCTION app.staff_suspend(person uuid, suspend boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me uuid := app.acting_admin(); u users;
BEGIN
  SELECT * INTO u FROM users WHERE user_id = person AND anonymized_at IS NULL FOR UPDATE;
  IF u.user_id IS NULL OR (u.suspended_at IS NOT NULL) = suspend THEN RETURN false; END IF;
  PERFORM set_config('app.tenant_id', u.tenant_id::text, true), set_config('app.region_id', u.region_id, true), set_config('app.country_code', u.country_code, true), set_config('app.actor_kind', 'staff', true);
  UPDATE users SET suspended_at = CASE WHEN suspend THEN now() END WHERE (tenant_id, region_id, country_code, user_id) = (u.tenant_id, u.region_id, u.country_code, u.user_id);
  IF suspend THEN DELETE FROM sessions WHERE (tenant_id, region_id, country_code, user_id) = (u.tenant_id, u.region_id, u.country_code, u.user_id); END IF;
  INSERT INTO staff_log (staff_id, action, subject_id) VALUES (me, CASE WHEN suspend THEN 'person.suspended' ELSE 'person.restored' END, person);
  RETURN true;
END $$;
CREATE FUNCTION app.refuse_suspended() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM users u WHERE (u.tenant_id, u.region_id, u.country_code, u.user_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.user_id) AND u.suspended_at IS NOT NULL) THEN
    RAISE EXCEPTION 'SUSPENDED: this account is on hold' USING ERRCODE = 'P0001', HINT = 'SUSPENDED';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sessions_suspended BEFORE INSERT ON sessions FOR EACH ROW EXECUTE FUNCTION app.refuse_suspended();

CREATE FUNCTION app.staff_add(new_email text, new_name text, new_role text, new_hash text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me uuid; made uuid;
BEGIN
  -- The first one is added from the command line of the server, by whoever owns the database.
  IF session_user = 'ledger_admin' THEN me := app.acting_admin(); END IF;
  INSERT INTO staff (email, name, role, password_hash) VALUES (new_email, new_name, new_role, new_hash) RETURNING staff_id INTO made;
  INSERT INTO staff_log (staff_id, action, subject_id, detail) VALUES (me, 'staff.added', made, jsonb_build_object('role', new_role));
  RETURN made;
END $$;
CREATE FUNCTION app.staff_change(target uuid, new_role text, disable boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me uuid := app.acting_admin(); was staff;
BEGIN
  -- Two admins could remove each other at the same moment and leave nobody, so changes to staff wait for each other.
  PERFORM pg_advisory_xact_lock(4);
  me := app.acting_admin();
  SELECT * INTO was FROM staff WHERE staff_id = target FOR UPDATE;
  IF was.staff_id IS NULL THEN RETURN false; END IF;
  IF target = me THEN RAISE EXCEPTION 'NOT_YOURSELF: another admin has to do this' USING ERRCODE = 'P0001', HINT = 'NOT_YOURSELF'; END IF;
  UPDATE staff SET role = coalesce(new_role, role), disabled_at = CASE disable WHEN true THEN coalesce(disabled_at, now()) WHEN false THEN NULL ELSE disabled_at END WHERE staff_id = target;
  DELETE FROM staff_sessions WHERE staff_id = target;
  IF new_role <> was.role THEN INSERT INTO staff_log (staff_id, action, subject_id, detail) VALUES (me, 'staff.role', target, jsonb_build_object('role', jsonb_build_array(was.role, new_role))); END IF;
  IF disable <> (was.disabled_at IS NOT NULL) THEN INSERT INTO staff_log (staff_id, action, subject_id) VALUES (me, CASE WHEN disable THEN 'staff.disabled' ELSE 'staff.enabled' END, target); END IF;
  RETURN true;
END $$;
CREATE FUNCTION app.staff_password(new_hash text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me uuid := app.setting('staff_id')::uuid;
BEGIN
  UPDATE staff SET password_hash = new_hash, must_change = false WHERE staff_id = me AND disabled_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_ONLY: nobody is signed in' USING ERRCODE = 'P0001', HINT = 'ADMIN_ONLY'; END IF;
  INSERT INTO staff_log (staff_id, action, subject_id) VALUES (me, 'staff.password', me);
END $$;

REVOKE ALL ON FUNCTION app.staff_suspend(uuid, boolean), app.staff_add(text, text, text, text), app.staff_change(uuid, text, boolean), app.staff_password(text), app.acting_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.staff_suspend(uuid, boolean), app.staff_add(text, text, text, text), app.staff_change(uuid, text, boolean), app.staff_password(text), app.acting_admin() TO ledger_admin;

-- What the role may read: who has an account, how many calls were made, and its own tables. No hash of a person's password or code.
GRANT SELECT ON staff, staff_log, regions, countries TO ledger_admin;
GRANT SELECT, INSERT, DELETE ON staff_sessions TO ledger_admin;
GRANT SELECT (tenant_id, region_id, country_code, user_id, email, display_name, role, joined_at, anonymized_at, suspended_at) ON users TO ledger_admin;
GRANT SELECT ON ai_usage TO ledger_admin;
CREATE POLICY staff_read ON users FOR SELECT TO ledger_admin USING (true);
CREATE POLICY staff_read ON ai_usage FOR SELECT TO ledger_admin USING (true);
CREATE INDEX users_joined ON users (joined_at DESC, user_id DESC);
