-- Rules that must hold even if application code has a bug.

CREATE FUNCTION app.setting(name text) RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.' || name, true), '') $$;

-- Confirming and locking need a signed-in person, and the row must name that same person.
CREATE FUNCTION app.require_human() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE named uuid;
BEGIN
  IF app.setting('actor_kind') IS DISTINCT FROM 'human' THEN
    RAISE EXCEPTION 'HUMAN_REQUIRED: % needs a signed-in person', TG_TABLE_NAME USING ERRCODE = '42501';
  END IF;
  named := CASE TG_TABLE_NAME WHEN 'confirmations' THEN (to_jsonb(NEW)->>'confirmed_by')::uuid
                              ELSE (to_jsonb(NEW)->>'locked_by')::uuid END;
  IF named IS DISTINCT FROM app.setting('user_id')::uuid THEN
    RAISE EXCEPTION 'HUMAN_REQUIRED: the row names someone else' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER confirmations_human BEFORE INSERT ON confirmations FOR EACH ROW EXECUTE FUNCTION app.require_human();
-- Triggers fire in name order, so the person check comes before the amount check.
CREATE TRIGGER entries_a_human BEFORE INSERT ON ledger_entries FOR EACH ROW EXECUTE FUNCTION app.require_human();

-- Append-only tables: a locked entry is corrected by a new one, never edited.
CREATE FUNCTION app.append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'APPEND_ONLY: % rows are never changed or removed', TG_TABLE_NAME USING ERRCODE = '55000';
END $$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ledger_entries', 'confirmations', 'fx_snapshots', 'extractions', 'audit_log'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION app.append_only()', t || '_append_only', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION app.append_only()', t || '_no_truncate', t);
  END LOOP;
END $$;

-- Recomputes the conversion with exact numerics. round() goes half away from zero, the same
-- rule as packages/domain, so a wrong home amount cannot be stored.
CREATE FUNCTION app.check_entry_amount() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c confirmations; f fx_snapshots; be int; qe int; want numeric; home char(3);
BEGIN
  SELECT * INTO c FROM confirmations WHERE (tenant_id, region_id, country_code, confirmation_id)
    = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.confirmation_id);
  SELECT * INTO f FROM fx_snapshots WHERE (tenant_id, region_id, country_code, fx_id)
    = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.fx_id);
  IF c.confirmation_id IS NULL OR f.fx_id IS NULL THEN
    RAISE EXCEPTION 'NOT_CONFIRMED: an entry needs a confirmation and a rate' USING ERRCODE = '23503';
  END IF;
  SELECT home_currency INTO home FROM countries WHERE country_code = NEW.country_code;
  IF f.base <> c.currency OR f.quote <> NEW.home_currency OR NEW.home_currency <> home THEN
    RAISE EXCEPTION 'FX_MISMATCH: rate or home currency does not fit this entry' USING ERRCODE = '23514';
  END IF;
  SELECT exponent INTO be FROM currencies WHERE code = f.base;
  SELECT exponent INTO qe FROM currencies WHERE code = f.quote;
  want := round(c.amount_minor::numeric * f.rate_digits * (10::numeric ^ qe) / (10::numeric ^ (be + f.rate_scale)));
  IF want <> NEW.home_minor THEN
    RAISE EXCEPTION 'AMOUNT_MISMATCH: expected % minor units, got %', want, NEW.home_minor USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER entries_amount BEFORE INSERT ON ledger_entries FOR EACH ROW EXECUTE FUNCTION app.check_entry_amount();

CREATE FUNCTION app.audit_human_step() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r jsonb := to_jsonb(NEW); helper text;
BEGIN
  IF TG_TABLE_NAME = 'confirmations' THEN
    SELECT provider INTO helper FROM extractions e WHERE (e.tenant_id, e.region_id, e.country_code, e.extraction_id)
      = (NEW.tenant_id, NEW.region_id, NEW.country_code, (r->>'extraction_id')::uuid);
  ELSE
    SELECT e.provider INTO helper FROM confirmations c JOIN extractions e USING (tenant_id, region_id, country_code, extraction_id)
      WHERE (c.tenant_id, c.region_id, c.country_code, c.confirmation_id)
      = (NEW.tenant_id, NEW.region_id, NEW.country_code, (r->>'confirmation_id')::uuid);
  END IF;
  INSERT INTO audit_log (tenant_id, region_id, country_code, action, subject_id, actor_kind, human_id, assisted_by, detail)
  VALUES (NEW.tenant_id, NEW.region_id, NEW.country_code,
    CASE TG_TABLE_NAME WHEN 'confirmations' THEN 'fields.confirmed'
      ELSE CASE WHEN r->>'corrects_entry_id' IS NULL THEN 'entry.locked' ELSE 'entry.corrected' END END,
    coalesce(r->>'entry_id', r->>'confirmation_id')::uuid, 'human', app.setting('user_id')::uuid, helper,
    CASE TG_TABLE_NAME WHEN 'confirmations' THEN jsonb_build_object('edited', r->'edited_fields') ELSE '{}'::jsonb END);
  RETURN NULL;
END $$;
CREATE TRIGGER confirmations_audit AFTER INSERT ON confirmations FOR EACH ROW EXECUTE FUNCTION app.audit_human_step();
CREATE TRIGGER entries_audit AFTER INSERT ON ledger_entries FOR EACH ROW EXECUTE FUNCTION app.audit_human_step();

-- Leaving means anonymising: personal fields go, the ledger's references stay valid.
CREATE FUNCTION app.anonymize_user(target uuid) RETURNS void LANGUAGE sql AS $$
  UPDATE users SET email = NULL, display_name = NULL, phone_e164 = NULL, password_hash = NULL, anonymized_at = now()
  WHERE user_id = target AND anonymized_at IS NULL
$$;

CREATE VIEW effective_entries WITH (security_invoker = true) AS
  SELECT e.*, c.entry_date, c.description, c.direction, c.amount_minor, c.currency
  FROM ledger_entries e JOIN confirmations c USING (tenant_id, region_id, country_code, confirmation_id)
  WHERE NOT EXISTS (SELECT 1 FROM ledger_entries n WHERE (n.tenant_id, n.region_id, n.country_code, n.corrects_entry_id)
    = (e.tenant_id, e.region_id, e.country_code, e.entry_id));
