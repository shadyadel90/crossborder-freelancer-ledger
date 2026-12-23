-- Deletes what has passed its date. The role can see and touch nothing that has not.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'ledger_keeper') THEN CREATE ROLE ledger_keeper LOGIN NOSUPERUSER NOBYPASSRLS; END IF;
END $$;
GRANT USAGE ON SCHEMA app TO ledger_keeper;
GRANT SELECT (tenant_id, region_id, country_code, document_id, storage_key, state, delete_after) ON documents TO ledger_keeper;
CREATE POLICY past_its_date ON documents FOR SELECT TO ledger_keeper USING (delete_after < current_date AND state <> 'deleted');
CREATE INDEX documents_expiry ON documents (delete_after) WHERE state <> 'deleted';

-- Marks one page as deleted, once its files are gone. The date is checked here too, so a mistake in the program cannot end a page early.
CREATE FUNCTION app.page_expired(page uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE d documents;
BEGIN
  SELECT * INTO d FROM documents WHERE document_id = page AND delete_after < current_date AND state <> 'deleted' FOR UPDATE;
  IF d.document_id IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.tenant_id', d.tenant_id::text, true), set_config('app.region_id', d.region_id, true), set_config('app.country_code', d.country_code, true), set_config('app.actor_kind', 'system', true), set_config('app.user_id', '', true);
  UPDATE documents SET state = 'deleted' WHERE (tenant_id, region_id, country_code, document_id) = (d.tenant_id, d.region_id, d.country_code, d.document_id);
  RETURN true;
END $$;
-- Sessions, invitations and counts of failed sign-ins that no longer mean anything.
CREATE FUNCTION app.sweep_expired(OUT sessions bigint, OUT invitations bigint, OUT attempts bigint) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n bigint;
BEGIN
  DELETE FROM public.sessions s WHERE s.expires_at < now(); GET DIAGNOSTICS sessions = ROW_COUNT;
  DELETE FROM staff_sessions s WHERE s.expires_at < now(); GET DIAGNOSTICS n = ROW_COUNT; sessions := sessions + n;
  DELETE FROM public.invitations i WHERE i.expires_at < now(); GET DIAGNOSTICS invitations = ROW_COUNT;
  DELETE FROM sign_in_attempts a WHERE a.last_at < now() - interval '1 day' AND a.wait_until < now(); GET DIAGNOSTICS attempts = ROW_COUNT;
END $$;
REVOKE ALL ON FUNCTION app.page_expired(uuid), app.sweep_expired() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.page_expired(uuid), app.sweep_expired() TO ledger_keeper;
