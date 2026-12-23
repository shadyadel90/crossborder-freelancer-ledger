-- The audit log of a workspace is a chain. Each event holds a hash of itself and of the one before,
-- so an event that was changed, removed or put in later no longer fits.

ALTER TABLE audit_log ADD COLUMN seq bigint, ADD COLUMN previous_sha256 bytea, ADD COLUMN sha256 bytea;

CREATE FUNCTION app.audit_hash(e audit_log) RETURNS bytea LANGUAGE sql IMMUTABLE AS $$
  SELECT sha256(coalesce(e.previous_sha256, '\x'::bytea) || convert_to(jsonb_build_array(e.tenant_id, e.region_id, e.country_code, e.seq,
    extract(epoch FROM e.at)::text, e.action, e.subject_id, e.actor_kind, e.human_id, e.assisted_by, e.detail)::text, 'UTF8'))
$$;

CREATE FUNCTION app.audit_link() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE last audit_log;
BEGIN
  -- An event names the person or the program that is acting, never someone else.
  IF NEW.actor_kind IS DISTINCT FROM app.setting('actor_kind') OR NEW.human_id::text IS DISTINCT FROM (CASE NEW.actor_kind WHEN 'human' THEN app.setting('user_id') END) THEN
    RAISE EXCEPTION 'AUDIT_ACTOR: the event names someone else' USING ERRCODE = '42501';
  END IF;
  -- One event at a time in each workspace, until the transaction ends.
  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws(':', NEW.tenant_id, NEW.region_id, NEW.country_code), 2));
  SELECT * INTO last FROM audit_log a WHERE (a.tenant_id, a.region_id, a.country_code) = (NEW.tenant_id, NEW.region_id, NEW.country_code) ORDER BY a.seq DESC LIMIT 1;
  NEW.seq := coalesce(last.seq, 0) + 1;
  NEW.at := clock_timestamp();
  NEW.previous_sha256 := last.sha256;
  NEW.sha256 := app.audit_hash(NEW);
  RETURN NEW;
END $$;

-- Events from before this migration get their place in the chain once, here.
ALTER TABLE audit_log DISABLE TRIGGER audit_log_append_only;
DO $$
DECLARE e audit_log; before audit_log;
BEGIN
  FOR e IN SELECT * FROM audit_log ORDER BY tenant_id, region_id, country_code, audit_id LOOP
    IF (before.tenant_id, before.region_id, before.country_code) IS DISTINCT FROM (e.tenant_id, e.region_id, e.country_code) THEN before := NULL; END IF;
    e.seq := coalesce(before.seq, 0) + 1; e.previous_sha256 := before.sha256; e.sha256 := app.audit_hash(e);
    UPDATE audit_log SET seq = e.seq, previous_sha256 = e.previous_sha256, sha256 = e.sha256 WHERE audit_id = e.audit_id;
    before := e;
  END LOOP;
END $$;
ALTER TABLE audit_log ENABLE TRIGGER audit_log_append_only;
ALTER TABLE audit_log ALTER COLUMN seq SET NOT NULL, ALTER COLUMN sha256 SET NOT NULL;
ALTER TABLE audit_log ADD CONSTRAINT audit_log_place UNIQUE (tenant_id, region_id, country_code, seq);
CREATE TRIGGER audit_log_link BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION app.audit_link();

-- Walks the chain of the workspace in scope. `broken_at` is the first event that does not fit.
-- It cannot see events cut off the end, so the last hash is given back to be kept somewhere else.
CREATE FUNCTION app.verify_audit(OUT events bigint, OUT broken_at bigint, OUT head bytea) LANGUAGE sql STABLE AS $$
  SELECT count(*), min(seq) FILTER (WHERE NOT fits), (array_agg(sha256 ORDER BY seq DESC))[1] FROM (
    SELECT seq, sha256, a.sha256 = app.audit_hash(a) AND a.seq = row_number() OVER w AND a.previous_sha256 IS NOT DISTINCT FROM lag(a.sha256) OVER w AS fits
    FROM audit_log a WHERE app.in_scope(a.tenant_id, a.region_id, a.country_code) WINDOW w AS (ORDER BY a.seq)) x
$$;

-- What an event says. Ids, states, dates and figures only. Names, emails and free text stay out,
-- because this table can never be cleaned.
CREATE FUNCTION app.audit(t uuid, r text, c char(2), action text, subject uuid, detail jsonb DEFAULT '{}', helper text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  INSERT INTO audit_log (tenant_id, region_id, country_code, action, subject_id, actor_kind, human_id, assisted_by, detail)
  VALUES (t, r, c, action, subject, app.setting('actor_kind'), CASE app.setting('actor_kind') WHEN 'human' THEN app.setting('user_id')::uuid END, helper, detail)
$$;
CREATE FUNCTION app.decimal(minor bigint, code char(3)) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT round(minor / 10::numeric ^ exponent, exponent)::text FROM currencies WHERE currencies.code = $2
$$;

CREATE OR REPLACE FUNCTION app.audit_human_step() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE n jsonb := to_jsonb(NEW); helper text; read jsonb; detail jsonb := '{}'; was record;
BEGIN
  IF TG_TABLE_NAME = 'confirmations' THEN
    SELECT e.provider, e.proposal->'lines'->(n->>'line_index')::int INTO helper, read FROM extractions e
      WHERE (e.tenant_id, e.region_id, e.country_code, e.extraction_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, (n->>'extraction_id')::uuid);
    -- Only what the person changed, as was and is. A description can hold a name, so it only says that it changed.
    SELECT coalesce(jsonb_object_agg(f, CASE f
        WHEN 'date' THEN jsonb_build_array(read->'date', n->'entry_date') WHEN 'direction' THEN jsonb_build_array(read->'direction', n->'direction')
        WHEN 'currency' THEN jsonb_build_array(read->'currency', n->'currency') WHEN 'amount' THEN jsonb_build_array(read->'amount', app.decimal((n->>'amount_minor')::bigint, (n->>'currency')::char(3)))
        ELSE '"changed"'::jsonb END), '{}') INTO detail FROM jsonb_array_elements_text(n->'edited_fields') f;
    PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'fields.confirmed', (n->>'confirmation_id')::uuid, detail, helper);
  ELSE
    SELECT e.provider INTO helper FROM confirmations c JOIN extractions e USING (tenant_id, region_id, country_code, extraction_id)
      WHERE (c.tenant_id, c.region_id, c.country_code, c.confirmation_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, (n->>'confirmation_id')::uuid);
    IF n->>'corrects_entry_id' IS NOT NULL THEN
      SELECT o.entry_id, app.decimal(o.home_minor, o.home_currency) AS home INTO was FROM ledger_entries o
        WHERE (o.tenant_id, o.region_id, o.country_code, o.entry_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, (n->>'corrects_entry_id')::uuid);
      detail := jsonb_build_object('corrects', was.entry_id, 'home', jsonb_build_array(was.home, app.decimal((n->>'home_minor')::bigint, (n->>'home_currency')::char(3))));
    END IF;
    PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, CASE WHEN n->>'corrects_entry_id' IS NULL THEN 'entry.locked' ELSE 'entry.corrected' END, (n->>'entry_id')::uuid, detail, helper);
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION app.audit_rate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.base <> NEW.quote THEN
    PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'rate.kept', NEW.fx_id,
      jsonb_build_object('pair', NEW.base || '/' || NEW.quote, 'rate', trim_scale(NEW.rate_digits / 10::numeric ^ NEW.rate_scale)::text, 'day', to_char(NEW.as_of AT TIME ZONE 'UTC', 'YYYY-MM-DD'), 'reason', NEW.reason IS NOT NULL));
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER fx_audit AFTER INSERT ON fx_snapshots FOR EACH ROW EXECUTE FUNCTION app.audit_rate();

CREATE OR REPLACE FUNCTION app.audit_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, CASE NEW.state WHEN 'checked' THEN 'entry.checked' ELSE 'entry.questioned' END, NEW.entry_id);
  RETURN NULL;
END $$;

CREATE FUNCTION app.audit_page() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'page.added', NEW.document_id, jsonb_build_object('deleteAfter', NEW.delete_after));
  ELSIF NEW.state = 'deleted' AND OLD.state <> 'deleted' THEN PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'page.deleted', NEW.document_id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER documents_audit AFTER INSERT OR UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION app.audit_page();

CREATE FUNCTION app.audit_person() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'person.joined', NEW.user_id, jsonb_build_object('role', NEW.role));
  ELSIF NEW.anonymized_at IS NOT NULL AND OLD.anonymized_at IS NULL THEN PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'person.left', NEW.user_id, jsonb_build_object('role', NEW.role));
  ELSIF NEW.password_hash IS DISTINCT FROM OLD.password_hash THEN PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'password.changed', NEW.user_id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER users_audit AFTER INSERT OR UPDATE ON users FOR EACH ROW EXECUTE FUNCTION app.audit_person();

CREATE FUNCTION app.audit_invitation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'person.invited', NULL);
  RETURN NULL;
END $$;
CREATE TRIGGER invitations_audit AFTER INSERT ON invitations FOR EACH ROW EXECUTE FUNCTION app.audit_invitation();

-- Which version of the tax rules a workspace works with. Written once, and again when the version changes.
CREATE FUNCTION app.note_rules(version text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE last text;
BEGIN
  SELECT detail->>'is' INTO last FROM audit_log WHERE action = 'rules.used' AND app.in_scope(tenant_id, region_id, country_code) ORDER BY seq DESC LIMIT 1;
  IF last IS DISTINCT FROM version THEN
    PERFORM app.audit(app.setting('tenant_id')::uuid, app.setting('region_id'), app.setting('country_code')::char(2), 'rules.used', NULL, jsonb_build_object('was', last, 'is', version));
  END IF;
END $$;
CREATE INDEX audit_log_action ON audit_log (tenant_id, region_id, country_code, action, seq DESC);
