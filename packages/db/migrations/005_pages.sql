-- What a page needs so that a person can come back to it later.
ALTER TABLE documents ADD COLUMN file_name text NOT NULL DEFAULT 'page' CHECK (length(file_name) BETWEEN 1 AND 200);

-- A page can be read more than once. Only its newest reading counts.
ALTER TABLE extractions ADD COLUMN seq bigint GENERATED ALWAYS AS IDENTITY;

-- Reading a page again brings its lines back as new ones. Once a line of the page is confirmed that
-- would count money twice, so the page is closed to new readings, and an old reading cannot be used.
-- Both sides take the same lock, because the two steps can arrive together. The functions run as the
-- owner because the reader has no right to look at confirmations. Row security still applies to them.
CREATE FUNCTION app.page_lock(document uuid) RETURNS void LANGUAGE sql AS
  $$ SELECT pg_advisory_xact_lock(hashtextextended(document::text, 0)) $$;

CREATE FUNCTION app.refuse_settled_page() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM app.page_lock(NEW.document_id);
  IF EXISTS (SELECT 1 FROM confirmations c JOIN extractions e USING (tenant_id, region_id, country_code, extraction_id)
             WHERE (e.tenant_id, e.region_id, e.country_code, e.document_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.document_id)) THEN
    RAISE EXCEPTION 'PAGE_SETTLED: a line of this page is already confirmed' USING ERRCODE = 'P0001', HINT = 'PAGE_SETTLED';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER extractions_settled BEFORE INSERT ON extractions FOR EACH ROW EXECUTE FUNCTION app.refuse_settled_page();

CREATE FUNCTION app.refuse_old_reading() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE page uuid; mine bigint;
BEGIN
  IF NEW.extraction_id IS NULL THEN RETURN NEW; END IF;
  SELECT document_id, seq INTO page, mine FROM extractions e WHERE (e.tenant_id, e.region_id, e.country_code, e.extraction_id)
    = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.extraction_id);
  IF page IS NULL THEN RETURN NEW; END IF; -- the foreign key refuses it
  PERFORM app.page_lock(page);
  IF EXISTS (SELECT 1 FROM extractions e WHERE (e.tenant_id, e.region_id, e.country_code, e.document_id)
             = (NEW.tenant_id, NEW.region_id, NEW.country_code, page) AND e.seq > mine) THEN
    RAISE EXCEPTION 'OLD_READING: this page was read again since' USING ERRCODE = 'P0001', HINT = 'OLD_READING';
  END IF;
  RETURN NEW;
END $$;
-- After the person check, by name.
CREATE TRIGGER confirmations_reading BEFORE INSERT ON confirmations FOR EACH ROW EXECUTE FUNCTION app.refuse_old_reading();

REVOKE ALL ON FUNCTION app.refuse_settled_page(), app.refuse_old_reading() FROM PUBLIC;
