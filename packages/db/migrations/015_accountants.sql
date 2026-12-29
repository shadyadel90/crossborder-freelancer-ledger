-- What a person put away, what they asked an accountant, who the team found, and who signed which rules.

-- True for the signed-in owner of the workspace a row belongs to, and for nobody else.
CREATE FUNCTION app.is_owner(t uuid, r text, c char(2)) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT app.setting('actor_kind') IS NOT DISTINCT FROM 'human' AND EXISTS (SELECT 1 FROM users u
    WHERE (u.tenant_id, u.region_id, u.country_code, u.user_id) = (t, r, c, app.setting('user_id')::uuid) AND u.role = 'owner')
$$;

-- A suggestion that was put away stays away for that tax year.
CREATE TABLE suggestions_away (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2000 AND 2100),
  suggestion_id text NOT NULL CHECK (suggestion_id ~ '^[a-z0-9-]{1,40}$'),
  put_by uuid NOT NULL,
  put_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, region_id, country_code, tax_year, suggestion_id),
  FOREIGN KEY (tenant_id, region_id, country_code, put_by) REFERENCES users
);
ALTER TABLE suggestions_away ENABLE ROW LEVEL SECURITY;
ALTER TABLE suggestions_away FORCE ROW LEVEL SECURITY;
CREATE POLICY in_scope ON suggestions_away USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));
GRANT SELECT, INSERT ON suggestions_away TO ledger_app;
CREATE TRIGGER suggestions_away_append_only BEFORE UPDATE OR DELETE ON suggestions_away FOR EACH ROW EXECUTE FUNCTION app.append_only();
CREATE TRIGGER suggestions_away_no_truncate BEFORE TRUNCATE ON suggestions_away FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();
CREATE FUNCTION app.away_needs_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT app.is_owner(NEW.tenant_id, NEW.region_id, NEW.country_code) OR NEW.put_by IS DISTINCT FROM app.setting('user_id')::uuid THEN
    RAISE EXCEPTION 'HUMAN_REQUIRED: only the owner puts a suggestion away' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER suggestions_away_owner BEFORE INSERT ON suggestions_away FOR EACH ROW EXECUTE FUNCTION app.away_needs_owner();

-- People the team found and checked. A licence that starts with SAMPLE- is staged, and so is its accountant: neither can be said without the other.
-- No role reads this table. An owner sees the one offered to them, and staff see the list, through the functions below.
CREATE TABLE accountants (
  accountant_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(name) <= 80 AND btrim(name) <> ''),
  country_code char(2) NOT NULL REFERENCES countries,
  licence text NOT NULL CHECK (length(licence) <= 60 AND btrim(licence) <> ''),
  issuer text NOT NULL CHECK (length(issuer) <= 120 AND btrim(issuer) <> ''),
  languages text[] NOT NULL CHECK (cardinality(languages) BETWEEN 1 AND 10 AND array_to_string(languages, ' ', '?') ~ '^[a-z]{2}( [a-z]{2})*$'),
  checked_by uuid NOT NULL REFERENCES staff,
  checked_on date NOT NULL,
  sample boolean NOT NULL,
  added_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz,
  CHECK (sample = (upper(licence) LIKE 'SAMPLE-%'))
);
CREATE UNIQUE INDEX accountants_licence ON accountants (country_code, lower(issuer), lower(licence));
ALTER TABLE accountants ENABLE ROW LEVEL SECURITY;
ALTER TABLE accountants FORCE ROW LEVEL SECURITY;

-- A signature is for one file: its country, year, version and hash. A new version has none.
CREATE TABLE rule_signatures (
  signature_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  accountant_id uuid NOT NULL REFERENCES accountants,
  country_code char(2) NOT NULL REFERENCES countries,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2000 AND 2100),
  version text NOT NULL CHECK (version ~ '^\d{4}\.[1-9]\d*$'),
  file_sha256 bytea NOT NULL CHECK (octet_length(file_sha256) = 32),
  signed_on date NOT NULL,
  recorded_by uuid NOT NULL REFERENCES staff,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (country_code, tax_year, version, file_sha256, accountant_id)
);
ALTER TABLE rule_signatures ENABLE ROW LEVEL SECURITY;
ALTER TABLE rule_signatures FORCE ROW LEVEL SECURITY;
CREATE TRIGGER rule_signatures_append_only BEFORE UPDATE OR DELETE ON rule_signatures FOR EACH ROW EXECUTE FUNCTION app.append_only();
CREATE TRIGGER rule_signatures_no_truncate BEFORE TRUNCATE ON rule_signatures FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();

-- A question to an accountant. No amount is attached. The words go when the person leaves, and then only the steps are left.
CREATE TABLE help_requests (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  request_id uuid NOT NULL DEFAULT gen_random_uuid(),
  language text NOT NULL CHECK (language IN ('en', 'ar')),
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2000 AND 2100),
  question text CHECK (length(question) <= 1000 AND btrim(question) <> ''),
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'offered', 'accepted', 'closed')),
  accountant_id uuid REFERENCES accountants,
  -- Those the person said no to, so nobody offers them again.
  turned_down uuid[] NOT NULL DEFAULT '{}',
  asked_by uuid NOT NULL,
  asked_at timestamptz NOT NULL DEFAULT now(), offered_at timestamptz, accepted_at timestamptz, closed_at timestamptz,
  PRIMARY KEY (tenant_id, region_id, country_code, request_id),
  UNIQUE (request_id),
  CHECK (question IS NOT NULL OR state = 'closed'),
  CHECK (CASE state WHEN 'open' THEN accountant_id IS NULL WHEN 'closed' THEN true ELSE accountant_id IS NOT NULL END),
  FOREIGN KEY (tenant_id, region_id, country_code, asked_by) REFERENCES users
);
CREATE UNIQUE INDEX help_requests_one ON help_requests (tenant_id, region_id, country_code) WHERE state <> 'closed';
CREATE INDEX help_requests_recent ON help_requests (tenant_id, region_id, country_code, asked_at DESC);
CREATE INDEX help_requests_queue ON help_requests (state, asked_at, request_id);
CREATE INDEX help_requests_country ON help_requests (state, country_code, asked_at, request_id);
CREATE INDEX help_requests_waiting ON help_requests (country_code) WHERE state = 'open';
CREATE INDEX help_requests_offered ON help_requests (accountant_id) WHERE state = 'offered';
ALTER TABLE help_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE help_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY in_scope ON help_requests USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));
GRANT SELECT, INSERT, UPDATE (state) ON help_requests TO ledger_app;
CREATE TRIGGER help_requests_no_delete BEFORE DELETE ON help_requests FOR EACH ROW EXECUTE FUNCTION app.append_only();
CREATE TRIGGER help_requests_no_truncate BEFORE TRUNCATE ON help_requests FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();

-- Which step may follow which, and who may take it. Whatever the caller sent beside the state is replaced.
CREATE FUNCTION app.help_step() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE who text := app.setting('actor_kind'); step text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT app.is_owner(NEW.tenant_id, NEW.region_id, NEW.country_code) THEN RAISE EXCEPTION 'HUMAN_REQUIRED: only the owner asks' USING ERRCODE = '42501'; END IF;
    IF (SELECT count(*) FROM help_requests h WHERE (h.tenant_id, h.region_id, h.country_code) = (NEW.tenant_id, NEW.region_id, NEW.country_code) AND h.asked_at > now() - interval '1 day') >= 5 THEN
      RAISE EXCEPTION 'TOO_MANY_REQUESTS: five questions in a day' USING ERRCODE = 'P0001', HINT = 'TOO_MANY_REQUESTS';
    END IF;
    NEW.state := 'open'; NEW.accountant_id := NULL; NEW.turned_down := '{}'; NEW.asked_by := app.setting('user_id')::uuid;
    NEW.asked_at := now(); NEW.offered_at := NULL; NEW.accepted_at := NULL; NEW.closed_at := NULL;
    RETURN NEW;
  END IF;
  -- The person has left. No role but the owner of the tables can clear the words.
  IF NEW.question IS NULL AND NEW.state = 'closed' THEN NEW.closed_at := coalesce(OLD.closed_at, now()); RETURN NEW; END IF;
  step := OLD.state || '>' || NEW.state;
  IF who = 'human' THEN
    IF NOT app.is_owner(NEW.tenant_id, NEW.region_id, NEW.country_code) THEN RAISE EXCEPTION 'HUMAN_REQUIRED: only the owner decides' USING ERRCODE = '42501'; END IF;
    IF step NOT IN ('open>closed', 'offered>closed', 'accepted>closed', 'offered>accepted', 'offered>open') THEN step := NULL; END IF;
  ELSIF who IS DISTINCT FROM 'staff' OR step NOT IN ('open>offered', 'offered>open') THEN step := NULL;
  END IF;
  IF step IS NULL THEN RAISE EXCEPTION 'HELP_STEP: this step does not follow' USING ERRCODE = 'P0001', HINT = 'HELP_STEP'; END IF;
  CASE NEW.state
    WHEN 'offered' THEN NEW.offered_at := now();
    WHEN 'accepted' THEN NEW.accepted_at := now();
    WHEN 'closed' THEN NEW.closed_at := now();
    ELSE NEW.accountant_id := NULL; NEW.offered_at := NULL;
      IF who = 'human' THEN NEW.turned_down := OLD.turned_down || OLD.accountant_id; END IF;
  END CASE;
  RETURN NEW;
END $$;
CREATE TRIGGER help_requests_step BEFORE INSERT OR UPDATE ON help_requests FOR EACH ROW EXECUTE FUNCTION app.help_step();

-- Ids only: this history can never be cleaned, so the words of the question stay out of it.
CREATE FUNCTION app.audit_help() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE step text; who uuid := NEW.accountant_id;
BEGIN
  IF TG_OP = 'INSERT' THEN step := 'help.asked';
  ELSIF NEW.state = OLD.state THEN RETURN NULL;
  ELSIF NEW.state = 'open' THEN step := CASE app.setting('actor_kind') WHEN 'staff' THEN 'help.withdrawn' ELSE 'help.declined' END; who := OLD.accountant_id;
  ELSE step := 'help.' || NEW.state;
  END IF;
  PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, step, NEW.request_id, CASE WHEN who IS NULL THEN '{}' ELSE jsonb_build_object('accountant', who) END);
  RETURN NULL;
END $$;
CREATE TRIGGER help_requests_audit AFTER INSERT OR UPDATE ON help_requests FOR EACH ROW EXECUTE FUNCTION app.audit_help();

-- When the owner's name goes, what they wrote to an accountant goes with it, and an open request ends.
CREATE FUNCTION app.forget_questions() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE help_requests SET state = 'closed', question = NULL WHERE (tenant_id, region_id, country_code, asked_by) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.user_id) AND question IS NOT NULL;
  RETURN NULL;
END $$;
CREATE TRIGGER users_forget_questions AFTER UPDATE ON users FOR EACH ROW WHEN (NEW.anonymized_at IS NOT NULL AND OLD.anonymized_at IS NULL) EXECUTE FUNCTION app.forget_questions();

-- What a workspace may learn about an accountant: whether anyone real is listed for its country, who was offered to it, and who signed the file it is shown.
CREATE FUNCTION app.accountant_listed() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM accountants WHERE country_code = app.setting('country_code')::char(2) AND disabled_at IS NULL AND NOT sample)
$$;
CREATE FUNCTION app.offered_accountant(request uuid) RETURNS TABLE (accountant_id uuid, name text, country_code char(2), licence text, issuer text, languages text[], checked_by text, checked_on date, sample boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT a.accountant_id, a.name, a.country_code, a.licence, a.issuer, a.languages, s.name, a.checked_on, a.sample
  FROM help_requests h JOIN accountants a USING (accountant_id) JOIN staff s ON s.staff_id = a.checked_by
  WHERE h.request_id = request AND app.in_scope(h.tenant_id, h.region_id, h.country_code)
$$;
-- A real signature comes before a sample one. One whose accountant was disabled no longer shows.
CREATE FUNCTION app.signature_of(p_year integer, p_version text, p_sha256 bytea) RETURNS TABLE (name text, licence text, signed_on date, sample boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT a.name, a.licence, g.signed_on, a.sample FROM rule_signatures g JOIN accountants a USING (accountant_id)
  WHERE (g.country_code, g.tax_year, g.version, g.file_sha256) = (app.setting('country_code')::char(2), p_year, p_version, p_sha256) AND a.disabled_at IS NULL
  ORDER BY a.sample, g.signed_on, g.signature_id LIMIT 1
$$;
REVOKE ALL ON FUNCTION app.forget_questions(), app.accountant_listed(), app.offered_accountant(uuid), app.signature_of(integer, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.accountant_listed(), app.offered_accountant(uuid), app.signature_of(integer, text, bytea) TO ledger_app;

-- What the panel lists. The views belong to the owner of the tables and are granted to nobody. A test asks each for its plan.
CREATE INDEX users_by_country ON users (country_code, joined_at DESC, user_id DESC) WHERE anonymized_at IS NULL;
CREATE INDEX users_counted ON users (country_code, role) WHERE anonymized_at IS NULL;
CREATE VIEW app.country_counts AS
  SELECT coalesce(u.country_code, h.country_code) AS country_code, coalesce(u.n, 0)::int AS workspaces, coalesce(h.n, 0)::int AS waiting
  FROM (SELECT country_code, count(*) FILTER (WHERE role = 'owner') AS n FROM users WHERE anonymized_at IS NULL GROUP BY country_code) u
  FULL JOIN (SELECT country_code, count(*) AS n FROM help_requests WHERE state = 'open' GROUP BY country_code) h USING (country_code);
-- The words of a closed request are not the team's any more.
CREATE VIEW app.request_rows AS
  SELECT h.request_id, h.country_code, h.language, h.tax_year, h.state, CASE WHEN h.state <> 'closed' THEN h.question END AS question, h.asked_at, h.accountant_id, a.name AS accountant, a.sample, h.turned_down
  FROM help_requests h LEFT JOIN accountants a USING (accountant_id);
CREATE VIEW app.accountant_rows AS
  SELECT a.accountant_id, a.name, a.country_code, a.licence, a.issuer, a.languages, s.name AS checked_by, a.checked_on, a.sample, a.disabled_at,
    coalesce((SELECT jsonb_agg(jsonb_build_object('taxYear', g.tax_year, 'version', g.version, 'sha256', encode(g.file_sha256, 'hex'), 'on', g.signed_on) ORDER BY g.signature_id) FROM rule_signatures g WHERE g.accountant_id = a.accountant_id), '[]') AS signed
  FROM accountants a JOIN staff s ON s.staff_id = a.checked_by;

CREATE FUNCTION app.acting_staff() RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me uuid;
BEGIN
  SELECT staff_id INTO me FROM staff WHERE staff_id = app.setting('staff_id')::uuid AND disabled_at IS NULL AND NOT must_change;
  IF me IS NULL THEN RAISE EXCEPTION 'ADMIN_ONLY: nobody is signed in' USING ERRCODE = 'P0001', HINT = 'ADMIN_ONLY'; END IF;
  RETURN me;
END $$;

-- Each look is written down before the rows are given.
CREATE FUNCTION app.staff_countries() RETURNS SETOF app.country_counts LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO staff_log (staff_id, action) VALUES (app.acting_staff(), 'countries.read');
  RETURN QUERY SELECT * FROM app.country_counts;
END $$;
CREATE FUNCTION app.staff_accountants() RETURNS SETOF app.accountant_rows LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO staff_log (staff_id, action) VALUES (app.acting_staff(), 'accountants.listed');
  RETURN QUERY SELECT * FROM app.accountant_rows ORDER BY country_code, name, accountant_id;
END $$;
-- Whoever has waited longest comes first. `after` is the last one of the page before.
CREATE FUNCTION app.staff_requests(p_state text, p_country char(2), p_after uuid, p_most integer) RETURNS SETOF app.request_rows LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE at timestamptz;
BEGIN
  INSERT INTO staff_log (staff_id, action, detail) VALUES (app.acting_staff(), 'requests.listed', jsonb_build_object('state', p_state, 'country', p_country));
  SELECT asked_at INTO at FROM help_requests WHERE request_id = p_after;
  RETURN QUERY SELECT * FROM app.request_rows r WHERE r.state = p_state AND (p_country IS NULL OR r.country_code = p_country) AND (at IS NULL OR (r.asked_at, r.request_id) > (at, p_after))
    ORDER BY r.asked_at, r.request_id LIMIT p_most;
END $$;

CREATE FUNCTION app.staff_accountant_add(p_name text, p_country char(2), p_licence text, p_issuer text, p_languages text[], p_checked_on date) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me uuid := app.acting_admin(); made uuid;
BEGIN
  -- A day of room, because the team may sit east of the server.
  IF p_checked_on > current_date + 1 THEN RAISE EXCEPTION 'FUTURE_DATE: not checked yet' USING ERRCODE = 'P0001', HINT = 'FUTURE_DATE'; END IF;
  INSERT INTO accountants (name, country_code, licence, issuer, languages, checked_by, checked_on, sample)
    VALUES (btrim(p_name), p_country, btrim(p_licence), btrim(p_issuer), p_languages, me, p_checked_on, upper(btrim(p_licence)) LIKE 'SAMPLE-%') ON CONFLICT DO NOTHING RETURNING accountant_id INTO made;
  IF made IS NULL THEN RAISE EXCEPTION 'ALREADY_LISTED: this licence is on the list' USING ERRCODE = 'P0001', HINT = 'ALREADY_LISTED'; END IF;
  INSERT INTO staff_log (staff_id, action, subject_id, detail) VALUES (me, 'accountant.added', made, jsonb_build_object('country', p_country));
  RETURN made;
END $$;

-- Whoever is being offered at that moment is taken back, so nobody can let in an accountant the team no longer stands behind.
CREATE FUNCTION app.staff_accountant_disable(target uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me uuid := app.acting_admin(); a accountants; h help_requests;
BEGIN
  UPDATE accountants SET disabled_at = now() WHERE accountant_id = target AND disabled_at IS NULL RETURNING * INTO a;
  IF a.accountant_id IS NULL THEN RETURN false; END IF;
  FOR h IN SELECT * FROM help_requests WHERE accountant_id = target AND state = 'offered' ORDER BY request_id FOR UPDATE LOOP
    PERFORM app.staff_enter(h);
    UPDATE help_requests SET state = 'open' WHERE request_id = h.request_id;
  END LOOP;
  INSERT INTO staff_log (staff_id, action, subject_id, detail) VALUES (me, 'accountant.disabled', target, jsonb_build_object('country', a.country_code));
  RETURN true;
END $$;
-- The history of the workspace says that the team did it.
CREATE FUNCTION app.staff_enter(h help_requests) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('app.tenant_id', h.tenant_id::text, true), set_config('app.region_id', h.region_id, true), set_config('app.country_code', h.country_code, true), set_config('app.actor_kind', 'staff', true), set_config('app.user_id', '', true)
$$;

CREATE FUNCTION app.staff_offer(p_request uuid, p_accountant uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me uuid := app.acting_admin(); h help_requests;
BEGIN
  -- The accountant's row is held first, as when they are disabled, so the two cannot pass each other.
  PERFORM 1 FROM accountants WHERE accountant_id = p_accountant FOR SHARE;
  SELECT * INTO h FROM help_requests WHERE request_id = p_request AND state = 'open' FOR UPDATE;
  IF h.request_id IS NULL THEN RETURN false; END IF;
  IF p_accountant = ANY (h.turned_down) OR NOT EXISTS (SELECT 1 FROM accountants a WHERE a.accountant_id = p_accountant AND a.country_code = h.country_code AND a.disabled_at IS NULL) THEN
    RAISE EXCEPTION 'WRONG_ACCOUNTANT: not one for this request' USING ERRCODE = 'P0001', HINT = 'WRONG_ACCOUNTANT';
  END IF;
  PERFORM app.staff_enter(h);
  UPDATE help_requests SET state = 'offered', accountant_id = p_accountant WHERE request_id = p_request;
  INSERT INTO staff_log (staff_id, action, subject_id, detail) VALUES (me, 'accountant.offered', p_request, jsonb_build_object('accountant', p_accountant, 'country', h.country_code));
  RETURN true;
END $$;

-- The server gives the hash, from the file it has. The accountant signs only for their own country.
CREATE FUNCTION app.staff_sign(p_accountant uuid, p_country char(2), p_year integer, p_version text, p_sha256 bytea, p_signed_on date) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me uuid := app.acting_admin(); made bigint;
BEGIN
  IF p_signed_on > current_date + 1 THEN RAISE EXCEPTION 'FUTURE_DATE: not signed yet' USING ERRCODE = 'P0001', HINT = 'FUTURE_DATE'; END IF;
  PERFORM 1 FROM accountants WHERE accountant_id = p_accountant AND country_code = p_country AND disabled_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WRONG_ACCOUNTANT: not one of this country' USING ERRCODE = 'P0001', HINT = 'WRONG_ACCOUNTANT'; END IF;
  INSERT INTO rule_signatures (accountant_id, country_code, tax_year, version, file_sha256, signed_on, recorded_by) VALUES (p_accountant, p_country, p_year, p_version, p_sha256, p_signed_on, me) ON CONFLICT DO NOTHING RETURNING signature_id INTO made;
  IF made IS NULL THEN RETURN false; END IF;
  INSERT INTO staff_log (staff_id, action, subject_id, detail) VALUES (me, 'rules.signed', p_accountant, jsonb_build_object('country', p_country, 'year', p_year, 'version', p_version));
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION app.acting_staff(), app.staff_countries(), app.staff_accountants(), app.staff_requests(text, char, uuid, integer), app.staff_accountant_add(text, char, text, text, text[], date),
  app.staff_accountant_disable(uuid), app.staff_enter(help_requests), app.staff_offer(uuid, uuid), app.staff_sign(uuid, char, integer, text, bytea, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.staff_countries(), app.staff_accountants(), app.staff_requests(text, char, uuid, integer), app.staff_accountant_add(text, char, text, text, text[], date),
  app.staff_accountant_disable(uuid), app.staff_offer(uuid, uuid), app.staff_sign(uuid, char, integer, text, bytea, date) TO ledger_admin;
