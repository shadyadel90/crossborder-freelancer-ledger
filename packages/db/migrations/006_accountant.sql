-- An accountant is invited into one workspace. They read it and leave checks, and can change nothing.

ALTER TABLE users ADD COLUMN joined_at timestamptz NOT NULL DEFAULT now();

-- A code works once, for a week. Only its hash is kept.
CREATE TABLE invitations (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  code_sha256 bytea PRIMARY KEY CHECK (octet_length(code_sha256) = 32),
  invited_by uuid NOT NULL,
  invited_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (tenant_id, region_id, country_code, invited_by) REFERENCES users
);
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitations FORCE ROW LEVEL SECURITY;
CREATE POLICY in_scope ON invitations USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));
-- Before accepting there is no workspace. The one row a caller can see is the one whose code they already hold.
CREATE POLICY by_code ON invitations FOR SELECT USING (code_sha256 = decode(app.setting('invitation_sha256'), 'hex'));
GRANT SELECT, INSERT, DELETE ON invitations TO ledger_app;

-- What someone other than the person who locked it says about an entry. The newest one counts.
CREATE TABLE entry_checks (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  check_id bigint GENERATED ALWAYS AS IDENTITY,
  entry_id uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('checked', 'question')),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 500 AND (state = 'checked' OR btrim(note) <> '')),
  checked_by uuid NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, region_id, country_code, check_id),
  FOREIGN KEY (tenant_id, region_id, country_code, entry_id) REFERENCES ledger_entries,
  FOREIGN KEY (tenant_id, region_id, country_code, checked_by) REFERENCES users
);
CREATE INDEX entry_checks_newest ON entry_checks (tenant_id, region_id, country_code, entry_id, check_id DESC);
ALTER TABLE entry_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE entry_checks FORCE ROW LEVEL SECURITY;
CREATE POLICY in_scope ON entry_checks USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));
GRANT SELECT, INSERT ON entry_checks TO ledger_app;
CREATE TRIGGER entry_checks_append_only BEFORE UPDATE OR DELETE ON entry_checks FOR EACH ROW EXECUTE FUNCTION app.append_only();
CREATE TRIGGER entry_checks_no_truncate BEFORE TRUNCATE ON entry_checks FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();

CREATE FUNCTION app.check_needs_second_person() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF app.setting('actor_kind') IS DISTINCT FROM 'human' OR NEW.checked_by IS DISTINCT FROM app.setting('user_id')::uuid THEN
    RAISE EXCEPTION 'HUMAN_REQUIRED: a check needs the signed-in person who makes it' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM users u WHERE (u.tenant_id, u.region_id, u.country_code, u.user_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.checked_by) AND u.role = 'viewer')
     OR EXISTS (SELECT 1 FROM ledger_entries e WHERE (e.tenant_id, e.region_id, e.country_code, e.entry_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.entry_id) AND e.locked_by = NEW.checked_by) THEN
    RAISE EXCEPTION 'SECOND_PERSON: an entry is checked by someone who did not lock it' USING ERRCODE = 'P0001', HINT = 'SECOND_PERSON';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER entry_checks_second_person BEFORE INSERT ON entry_checks FOR EACH ROW EXECUTE FUNCTION app.check_needs_second_person();

-- Two rates for the same currency and day can both be right, from two banks. The second one says why.
ALTER TABLE fx_snapshots ADD COLUMN reason text CHECK (length(reason) <= 200 AND btrim(reason) <> '');
CREATE FUNCTION app.rate_needs_reason() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE last fx_snapshots;
BEGIN
  IF NEW.base = NEW.quote THEN RETURN NEW; END IF;
  -- Two entries can arrive together, so the pair and day are held until the transaction ends.
  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws(':', NEW.tenant_id, NEW.country_code, NEW.base, NEW.as_of), 1));
  SELECT * INTO last FROM fx_snapshots f WHERE (f.tenant_id, f.region_id, f.country_code, f.base, f.quote, f.as_of)
    = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.base, NEW.quote, NEW.as_of) ORDER BY f.captured_at DESC, f.fx_id LIMIT 1;
  IF last.fx_id IS NOT NULL AND NEW.reason IS NULL AND last.rate_digits * 10::numeric ^ NEW.rate_scale <> NEW.rate_digits * 10::numeric ^ last.rate_scale THEN
    RAISE EXCEPTION 'RATE_REASON: another rate was used for this currency and day' USING ERRCODE = 'P0001', HINT = 'RATE_REASON';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fx_reason BEFORE INSERT ON fx_snapshots FOR EACH ROW EXECUTE FUNCTION app.rate_needs_reason();
CREATE INDEX fx_snapshots_day ON fx_snapshots (tenant_id, region_id, country_code, base, as_of, captured_at DESC);

CREATE FUNCTION app.audit_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO audit_log (tenant_id, region_id, country_code, action, subject_id, actor_kind, human_id)
  VALUES (NEW.tenant_id, NEW.region_id, NEW.country_code, CASE NEW.state WHEN 'checked' THEN 'entry.checked' ELSE 'entry.questioned' END, NEW.entry_id, 'human', NEW.checked_by);
  RETURN NULL;
END $$;
CREATE TRIGGER entry_checks_audit AFTER INSERT ON entry_checks FOR EACH ROW EXECUTE FUNCTION app.audit_check();
