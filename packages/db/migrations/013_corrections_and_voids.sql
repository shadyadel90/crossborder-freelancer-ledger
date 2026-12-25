-- An entry that should not be there, such as the same payment typed twice, is voided. It stays in the ledger
-- with a reason and no longer counts. A correction cannot do this, because an amount is always above zero.
CREATE TABLE entry_voids (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  entry_id uuid NOT NULL,
  reason text NOT NULL CHECK (length(reason) <= 200 AND btrim(reason) <> ''),
  voided_by uuid NOT NULL,
  voided_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, region_id, country_code, entry_id),
  FOREIGN KEY (tenant_id, region_id, country_code, entry_id) REFERENCES ledger_entries,
  FOREIGN KEY (tenant_id, region_id, country_code, voided_by) REFERENCES users
);
ALTER TABLE entry_voids ENABLE ROW LEVEL SECURITY;
ALTER TABLE entry_voids FORCE ROW LEVEL SECURITY;
CREATE POLICY in_scope ON entry_voids USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));
GRANT SELECT, INSERT ON entry_voids TO ledger_app;
CREATE TRIGGER entry_voids_append_only BEFORE UPDATE OR DELETE ON entry_voids FOR EACH ROW EXECUTE FUNCTION app.append_only();
CREATE TRIGGER entry_voids_no_truncate BEFORE TRUNCATE ON entry_voids FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();

-- Held until the transaction ends, so a correction and a void of the same entry cannot both pass.
-- The server takes it first, before anything that takes the lock on the history.
CREATE FUNCTION app.entry_lock(entry uuid) RETURNS void LANGUAGE sql AS
  $$ SELECT pg_advisory_xact_lock(hashtextextended(entry::text, 3)) $$;

CREATE FUNCTION app.void_newest_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF app.setting('actor_kind') IS DISTINCT FROM 'human' OR NEW.voided_by IS DISTINCT FROM app.setting('user_id')::uuid THEN
    RAISE EXCEPTION 'HUMAN_REQUIRED: a void needs the signed-in person who makes it' USING ERRCODE = '42501';
  END IF;
  PERFORM app.entry_lock(NEW.entry_id);
  IF EXISTS (SELECT 1 FROM ledger_entries n WHERE (n.tenant_id, n.region_id, n.country_code, n.corrects_entry_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.entry_id)) THEN
    RAISE EXCEPTION 'ALREADY_CORRECTED: only the newest version can be voided' USING ERRCODE = 'P0001', HINT = 'ALREADY_CORRECTED';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER entry_voids_newest BEFORE INSERT ON entry_voids FOR EACH ROW EXECUTE FUNCTION app.void_newest_only();

CREATE FUNCTION app.refuse_voided() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.corrects_entry_id IS NULL THEN RETURN NEW; END IF;
  PERFORM app.entry_lock(NEW.corrects_entry_id);
  IF EXISTS (SELECT 1 FROM entry_voids v WHERE (v.tenant_id, v.region_id, v.country_code, v.entry_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.corrects_entry_id)) THEN
    RAISE EXCEPTION 'ALREADY_VOIDED: a voided entry is not corrected' USING ERRCODE = 'P0001', HINT = 'ALREADY_VOIDED';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER entries_not_voided BEFORE INSERT ON ledger_entries FOR EACH ROW EXECUTE FUNCTION app.refuse_voided();

CREATE OR REPLACE VIEW effective_entries WITH (security_invoker = true) AS
  SELECT e.* FROM ledger_entries e
  WHERE NOT EXISTS (SELECT 1 FROM ledger_entries n WHERE n.corrects_entry_id IS NOT NULL AND (n.tenant_id, n.region_id, n.country_code, n.corrects_entry_id)
    = (e.tenant_id, e.region_id, e.country_code, e.entry_id))
  AND NOT EXISTS (SELECT 1 FROM entry_voids v WHERE (v.tenant_id, v.region_id, v.country_code, v.entry_id) = (e.tenant_id, e.region_id, e.country_code, e.entry_id));

-- The reason is free text and can hold a name, so the history only says that the entry was voided and what it was worth.
CREATE FUNCTION app.audit_void() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'entry.voided', NEW.entry_id, (SELECT jsonb_build_object('home', app.decimal(e.home_minor, e.home_currency)) FROM ledger_entries e
    WHERE (e.tenant_id, e.region_id, e.country_code, e.entry_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.entry_id)));
  RETURN NULL;
END $$;
CREATE TRIGGER entry_voids_audit AFTER INSERT ON entry_voids FOR EACH ROW EXECUTE FUNCTION app.audit_void();

-- A correction can now change the day, the direction or the currency while the home amount stays, so the history says which.
CREATE OR REPLACE FUNCTION app.audit_human_step() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE n jsonb := to_jsonb(NEW); helper text; read jsonb; detail jsonb := '{}'; was record; changed jsonb;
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
      SELECT o.entry_id, app.decimal(o.home_minor, o.home_currency) AS home, o.entry_date, o.direction, o.currency, app.decimal(o.amount_minor, o.currency) AS amount INTO was FROM ledger_entries o
        WHERE (o.tenant_id, o.region_id, o.country_code, o.entry_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, (n->>'corrects_entry_id')::uuid);
      SELECT coalesce(jsonb_object_agg(v.f, jsonb_build_array(v.was, v.now_is)), '{}') INTO changed FROM (VALUES
        ('date', was.entry_date::text, n->>'entry_date'), ('direction', was.direction, n->>'direction'), ('currency', was.currency::text, n->>'currency'),
        ('amount', was.amount, app.decimal((n->>'amount_minor')::bigint, (n->>'currency')::char(3)))) AS v(f, was, now_is) WHERE v.was IS DISTINCT FROM v.now_is;
      detail := jsonb_build_object('corrects', was.entry_id, 'home', jsonb_build_array(was.home, app.decimal((n->>'home_minor')::bigint, (n->>'home_currency')::char(3))), 'changed', changed);
    END IF;
    PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, CASE WHEN n->>'corrects_entry_id' IS NULL THEN 'entry.locked' ELSE 'entry.corrected' END, (n->>'entry_id')::uuid, detail, helper);
  END IF;
  RETURN NULL;
END $$;
