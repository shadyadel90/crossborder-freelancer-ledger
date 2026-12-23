-- What the measurements in docs/performance.md asked for.

-- A char(2) column compared with text cannot use its place in an index. Compared with char(2) it can.
CREATE OR REPLACE FUNCTION app.in_scope(t uuid, r text, c char(2)) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT t = app.setting('tenant_id')::uuid AND r = app.setting('region_id') AND c = app.setting('country_code')::char(2)
$$;

-- The ledger is read by date and added up by direction and currency. Those fields were one table away,
-- on the confirmation. An entry now carries its own copy, which cannot go stale because neither row ever changes.
ALTER TABLE ledger_entries ADD COLUMN entry_date date, ADD COLUMN direction text, ADD COLUMN amount_minor bigint, ADD COLUMN currency char(3);
ALTER TABLE ledger_entries DISABLE TRIGGER USER;
UPDATE ledger_entries e SET entry_date = c.entry_date, direction = c.direction, amount_minor = c.amount_minor, currency = c.currency FROM confirmations c
  WHERE (c.tenant_id, c.region_id, c.country_code, c.confirmation_id) = (e.tenant_id, e.region_id, e.country_code, e.confirmation_id);
ALTER TABLE ledger_entries ENABLE TRIGGER USER;
ALTER TABLE ledger_entries ALTER COLUMN entry_date SET NOT NULL, ALTER COLUMN direction SET NOT NULL, ALTER COLUMN amount_minor SET NOT NULL, ALTER COLUMN currency SET NOT NULL;

CREATE FUNCTION app.copy_confirmed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Whatever the caller sent in these four columns is replaced.
  SELECT c.entry_date, c.direction, c.amount_minor, c.currency INTO NEW.entry_date, NEW.direction, NEW.amount_minor, NEW.currency
    FROM confirmations c WHERE (c.tenant_id, c.region_id, c.country_code, c.confirmation_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.confirmation_id);
  RETURN NEW;
END $$;
CREATE TRIGGER entries_copy BEFORE INSERT ON ledger_entries FOR EACH ROW EXECUTE FUNCTION app.copy_confirmed();

CREATE INDEX ledger_entries_by_date ON ledger_entries (tenant_id, region_id, country_code, entry_date DESC, locked_at DESC, entry_id DESC) INCLUDE (direction, home_minor, currency, amount_minor);
CREATE INDEX ledger_entries_corrections ON ledger_entries (tenant_id, region_id, country_code, corrects_entry_id) WHERE corrects_entry_id IS NOT NULL;

DROP VIEW effective_entries;
CREATE VIEW effective_entries WITH (security_invoker = true) AS
  SELECT e.* FROM ledger_entries e
  WHERE NOT EXISTS (SELECT 1 FROM ledger_entries n WHERE n.corrects_entry_id IS NOT NULL AND (n.tenant_id, n.region_id, n.country_code, n.corrects_entry_id)
    = (e.tenant_id, e.region_id, e.country_code, e.entry_id));
GRANT SELECT ON effective_entries TO ledger_app;

-- A page keeps its newest reading and how far it is, so a list of pages does not open every reading.
ALTER TABLE documents ADD COLUMN reading_id uuid, ADD COLUMN lines integer, ADD COLUMN lines_done integer NOT NULL DEFAULT 0;
CREATE INDEX extractions_newest ON extractions (tenant_id, region_id, country_code, document_id, seq DESC);
UPDATE documents d SET reading_id = x.extraction_id, lines = coalesce(jsonb_array_length(x.proposal->'lines'), 0),
    lines_done = (SELECT count(*) FROM confirmations c WHERE (c.tenant_id, c.region_id, c.country_code, c.extraction_id) = (x.tenant_id, x.region_id, x.country_code, x.extraction_id))
  FROM (SELECT DISTINCT ON (tenant_id, region_id, country_code, document_id) * FROM extractions ORDER BY tenant_id, region_id, country_code, document_id, seq DESC) x
  WHERE (x.tenant_id, x.region_id, x.country_code, x.document_id) = (d.tenant_id, d.region_id, d.country_code, d.document_id);

-- Both run as the owner, because neither role may write these columns. Both already hold the lock on the page.
CREATE FUNCTION app.note_reading() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE documents SET reading_id = NEW.extraction_id, lines = coalesce(jsonb_array_length(NEW.proposal->'lines'), 0), lines_done = 0
    WHERE (tenant_id, region_id, country_code, document_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.document_id);
  RETURN NULL;
END $$;
CREATE TRIGGER extractions_note AFTER INSERT ON extractions FOR EACH ROW EXECUTE FUNCTION app.note_reading();
CREATE FUNCTION app.note_line() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.extraction_id IS NOT NULL THEN
    UPDATE documents SET lines_done = lines_done + 1 WHERE (tenant_id, region_id, country_code, reading_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.extraction_id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER confirmations_note AFTER INSERT ON confirmations FOR EACH ROW EXECUTE FUNCTION app.note_line();
REVOKE ALL ON FUNCTION app.note_reading(), app.note_line() FROM PUBLIC;

CREATE INDEX documents_newest ON documents (tenant_id, region_id, country_code, uploaded_at DESC, document_id DESC);
CREATE INDEX documents_reading ON documents (tenant_id, region_id, country_code, reading_id);
CREATE INDEX documents_waiting ON documents (tenant_id, region_id, country_code, uploaded_at, document_id) WHERE lines_done < lines;
