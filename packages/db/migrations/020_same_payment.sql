-- Two entries that look like one payment are asked about before the second one counts. ADR 0025.

-- Which page an entry came from and what kind of page that is, so that a match needs no walk back through the corrections.
-- `not_same` holds the entries a person was shown and said are other payments. Who said it and when are on the same row.
ALTER TABLE ledger_entries ADD COLUMN page_id uuid, ADD COLUMN page_kind text NOT NULL DEFAULT 'hand' CHECK (page_kind IN ('hand', 'statement', 'receipt', 'payout')), ADD COLUMN not_same uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE ledger_entries DISABLE TRIGGER USER;
WITH RECURSIVE line AS (
  SELECT e.tenant_id, e.region_id, e.country_code, e.entry_id, x.document_id, x.proposal->>'kind' AS kind FROM ledger_entries e
    JOIN confirmations c USING (tenant_id, region_id, country_code, confirmation_id) JOIN extractions x USING (tenant_id, region_id, country_code, extraction_id)
  UNION ALL
  SELECT n.tenant_id, n.region_id, n.country_code, n.entry_id, l.document_id, l.kind FROM line l
    JOIN ledger_entries n ON (n.tenant_id, n.region_id, n.country_code, n.corrects_entry_id) = (l.tenant_id, l.region_id, l.country_code, l.entry_id)
)
UPDATE ledger_entries e SET page_id = l.document_id, page_kind = coalesce(l.kind, 'statement') FROM line l
  WHERE (e.tenant_id, e.region_id, e.country_code, e.entry_id) = (l.tenant_id, l.region_id, l.country_code, l.entry_id);
ALTER TABLE ledger_entries ENABLE TRIGGER USER;

CREATE OR REPLACE VIEW effective_entries WITH (security_invoker = true) AS
  SELECT e.* FROM ledger_entries e
  WHERE NOT EXISTS (SELECT 1 FROM ledger_entries n WHERE n.corrects_entry_id IS NOT NULL AND (n.tenant_id, n.region_id, n.country_code, n.corrects_entry_id)
    = (e.tenant_id, e.region_id, e.country_code, e.entry_id))
  AND NOT EXISTS (SELECT 1 FROM entry_voids v WHERE (v.tenant_id, v.region_id, v.country_code, v.entry_id) = (e.tenant_id, e.region_id, e.country_code, e.entry_id));

-- One entry at a time in a workspace, so two that look alike cannot both miss the other.
-- The server takes it after the lock on an entry and before everything else.
CREATE FUNCTION app.ledger_lock(t uuid, r text, c char(2)) RETURNS void LANGUAGE sql AS
  $$ SELECT pg_advisory_xact_lock(hashtextextended(concat_ws(':', t, r, c), 5)) $$;
CREATE FUNCTION app.hold_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM app.ledger_lock(NEW.tenant_id, NEW.region_id, NEW.country_code);
  RETURN NEW;
END $$;
-- First by name, because the history has a lock of its own and it is always taken later.
CREATE TRIGGER confirmations_a_ledger BEFORE INSERT ON confirmations FOR EACH ROW EXECUTE FUNCTION app.hold_ledger();

-- The same rule as likelySame in packages/domain, worked out again here. An entry that is being corrected is not a repeat of itself,
-- and a pair that was answered once is not asked about again when one of the two is corrected.
CREATE FUNCTION app.likely_same(n ledger_entries) RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT coalesce(array_agg(m.entry_id), '{}') FROM (
    SELECT e.entry_id FROM effective_entries e
    WHERE (e.tenant_id, e.region_id, e.country_code, e.direction) = (n.tenant_id, n.region_id, n.country_code, n.direction)
      AND e.entry_date BETWEEN n.entry_date - 45 AND n.entry_date + 45
      AND (e.page_id IS NULL OR n.page_id IS NULL OR e.page_id <> n.page_id)
      AND CASE WHEN e.currency = n.currency THEN e.amount_minor = n.amount_minor AND (e.page_kind <> n.page_kind OR abs(e.entry_date - n.entry_date) <= 3)
               ELSE e.page_kind <> n.page_kind AND abs(e.home_minor - n.home_minor)::numeric * 100 <= greatest(e.home_minor, n.home_minor)::numeric * 3 END
      AND (n.corrects_entry_id IS NULL OR (e.entry_id <> n.corrects_entry_id AND NOT n.corrects_entry_id = ANY (e.not_same)
        AND NOT EXISTS (SELECT 1 FROM ledger_entries o WHERE (o.tenant_id, o.region_id, o.country_code, o.entry_id) = (n.tenant_id, n.region_id, n.country_code, n.corrects_entry_id) AND e.entry_id = ANY (o.not_same))))
    ORDER BY abs(e.entry_date - n.entry_date), e.entry_id LIMIT 3) m
$$;

CREATE FUNCTION app.ask_same_payment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE old ledger_entries; alike uuid[]; kept uuid[] := '{}';
BEGIN
  PERFORM app.ledger_lock(NEW.tenant_id, NEW.region_id, NEW.country_code);
  -- Whatever the caller sent about the page is replaced.
  IF NEW.corrects_entry_id IS NULL THEN
    SELECT x.document_id, CASE WHEN x.extraction_id IS NULL THEN 'hand' ELSE coalesce(x.proposal->>'kind', 'statement') END INTO NEW.page_id, NEW.page_kind
      FROM confirmations c LEFT JOIN extractions x USING (tenant_id, region_id, country_code, extraction_id)
      WHERE (c.tenant_id, c.region_id, c.country_code, c.confirmation_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.confirmation_id);
  ELSE
    SELECT * INTO old FROM ledger_entries e WHERE (e.tenant_id, e.region_id, e.country_code, e.entry_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.corrects_entry_id);
    NEW.page_id := old.page_id; NEW.page_kind := coalesce(old.page_kind, 'hand');
    SELECT coalesce(old.not_same, '{}') || coalesce(array_agg(e.entry_id), '{}') INTO kept FROM ledger_entries e
      WHERE (e.tenant_id, e.region_id, e.country_code) = (NEW.tenant_id, NEW.region_id, NEW.country_code) AND NEW.corrects_entry_id = ANY (e.not_same) AND NOT e.entry_id = ANY (coalesce(old.not_same, '{}'));
  END IF;
  alike := app.likely_same(NEW);
  IF NOT alike <@ coalesce(NEW.not_same, '{}') THEN
    RAISE EXCEPTION 'SAME_PAYMENT: this looks like a payment that counts already' USING ERRCODE = 'P0001', HINT = 'SAME_PAYMENT';
  END IF;
  -- Only what was really asked is kept, and what the entry before it was asked.
  NEW.not_same := kept || alike;
  IF alike <> '{}' THEN PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'payment.another', NEW.entry_id, jsonb_build_object('entries', to_jsonb(alike))); END IF;
  RETURN NEW;
END $$;
-- Last by name: the person, the amount and the copied fields are checked before it.
CREATE TRIGGER entries_same_payment BEFORE INSERT ON ledger_entries FOR EACH ROW EXECUTE FUNCTION app.ask_same_payment();

-- The other answer: it is the same payment. Nothing is added, and a line of a page is closed as a repeat of that entry.
CREATE TABLE payment_repeats (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  repeat_id uuid NOT NULL DEFAULT gen_random_uuid(),
  entry_id uuid NOT NULL,
  extraction_id uuid, line_index integer CHECK (line_index >= 0),
  said_by uuid NOT NULL,
  said_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, region_id, country_code, repeat_id),
  UNIQUE (tenant_id, region_id, country_code, extraction_id, line_index),
  CHECK ((extraction_id IS NULL) = (line_index IS NULL)),
  FOREIGN KEY (tenant_id, region_id, country_code, entry_id) REFERENCES ledger_entries,
  FOREIGN KEY (tenant_id, region_id, country_code, extraction_id) REFERENCES extractions,
  FOREIGN KEY (tenant_id, region_id, country_code, said_by) REFERENCES users
);
ALTER TABLE payment_repeats ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_repeats FORCE ROW LEVEL SECURITY;
CREATE POLICY in_scope ON payment_repeats USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));
GRANT SELECT, INSERT ON payment_repeats TO ledger_app;
CREATE TRIGGER payment_repeats_append_only BEFORE UPDATE OR DELETE ON payment_repeats FOR EACH ROW EXECUTE FUNCTION app.append_only();
CREATE TRIGGER payment_repeats_no_truncate BEFORE TRUNCATE ON payment_repeats FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();

CREATE FUNCTION app.repeat_needs_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT app.is_owner(NEW.tenant_id, NEW.region_id, NEW.country_code) OR NEW.said_by IS DISTINCT FROM app.setting('user_id')::uuid THEN
    RAISE EXCEPTION 'HUMAN_REQUIRED: only the owner says that a payment is the same' USING ERRCODE = '42501';
  END IF;
  PERFORM app.entry_lock(NEW.entry_id);
  PERFORM app.ledger_lock(NEW.tenant_id, NEW.region_id, NEW.country_code);
  IF NOT EXISTS (SELECT 1 FROM effective_entries e WHERE (e.tenant_id, e.region_id, e.country_code, e.entry_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.entry_id)) THEN
    RAISE EXCEPTION 'ALREADY_CORRECTED: only an entry that counts can be repeated' USING ERRCODE = 'P0001', HINT = 'ALREADY_CORRECTED';
  END IF;
  IF EXISTS (SELECT 1 FROM confirmations c WHERE (c.tenant_id, c.region_id, c.country_code, c.extraction_id, c.line_index) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.extraction_id, NEW.line_index)) THEN
    RAISE EXCEPTION 'ALREADY_DONE: this line is in the ledger' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payment_repeats_a_owner BEFORE INSERT ON payment_repeats FOR EACH ROW EXECUTE FUNCTION app.repeat_needs_owner();
CREATE TRIGGER payment_repeats_reading BEFORE INSERT ON payment_repeats FOR EACH ROW EXECUTE FUNCTION app.refuse_old_reading();
CREATE TRIGGER payment_repeats_note AFTER INSERT ON payment_repeats FOR EACH ROW EXECUTE FUNCTION app.note_line();

CREATE FUNCTION app.audit_repeat() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'payment.same', NEW.entry_id);
  RETURN NULL;
END $$;
CREATE TRIGGER payment_repeats_audit AFTER INSERT ON payment_repeats FOR EACH ROW EXECUTE FUNCTION app.audit_repeat();

CREATE FUNCTION app.refuse_repeated_line() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM payment_repeats p WHERE (p.tenant_id, p.region_id, p.country_code, p.extraction_id, p.line_index) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.extraction_id, NEW.line_index)) THEN
    RAISE EXCEPTION 'ALREADY_DONE: this line was closed as a repeat' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER confirmations_repeated BEFORE INSERT ON confirmations FOR EACH ROW EXECUTE FUNCTION app.refuse_repeated_line();

-- A closed line settles its page like a locked one.
CREATE OR REPLACE FUNCTION app.refuse_settled_page() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM app.page_lock(NEW.document_id);
  IF EXISTS (SELECT 1 FROM extractions e WHERE (e.tenant_id, e.region_id, e.country_code, e.document_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.document_id)
      AND (EXISTS (SELECT 1 FROM confirmations c WHERE (c.tenant_id, c.region_id, c.country_code, c.extraction_id) = (e.tenant_id, e.region_id, e.country_code, e.extraction_id))
        OR EXISTS (SELECT 1 FROM payment_repeats p WHERE (p.tenant_id, p.region_id, p.country_code, p.extraction_id) = (e.tenant_id, e.region_id, e.country_code, e.extraction_id)))) THEN
    RAISE EXCEPTION 'PAGE_SETTLED: a line of this page is already confirmed' USING ERRCODE = 'P0001', HINT = 'PAGE_SETTLED';
  END IF;
  RETURN NEW;
END $$;

-- Only the owner removes an entry. The server refused everybody else already.
CREATE FUNCTION app.void_needs_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT app.is_owner(NEW.tenant_id, NEW.region_id, NEW.country_code) THEN RAISE EXCEPTION 'HUMAN_REQUIRED: only the owner removes an entry' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER entry_voids_owner BEFORE INSERT ON entry_voids FOR EACH ROW EXECUTE FUNCTION app.void_needs_owner();
