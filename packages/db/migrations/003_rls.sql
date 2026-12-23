-- Two login roles, neither owns a table or can bypass row security.
--   ledger_app        serves signed-in people
--   ledger_extractor  runs the model step: reads documents, writes proposals, nothing else
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'ledger_app') THEN CREATE ROLE ledger_app LOGIN NOSUPERUSER NOBYPASSRLS; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'ledger_extractor') THEN CREATE ROLE ledger_extractor LOGIN NOSUPERUSER NOBYPASSRLS; END IF;
END $$;

-- True only when all three settings are present and match. A missing setting gives NULL, so no rows.
CREATE FUNCTION app.in_scope(t uuid, r text, c char(2)) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT t = app.setting('tenant_id')::uuid AND r = app.setting('region_id') AND c = app.setting('country_code')
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['workspaces', 'users', 'sessions', 'documents', 'extractions', 'confirmations',
                           'fx_snapshots', 'ledger_entries', 'audit_log', 'ai_usage'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY in_scope ON %I USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code))', t);
  END LOOP;
END $$;
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
CREATE POLICY own_tenant ON tenants USING (tenant_id = app.setting('tenant_id')::uuid);

GRANT USAGE ON SCHEMA app TO ledger_app, ledger_extractor;
GRANT SELECT ON regions, countries, currencies TO ledger_app, ledger_extractor;

GRANT SELECT ON tenants, workspaces, extractions, effective_entries, ai_usage TO ledger_app;
GRANT SELECT, INSERT ON users, sessions, documents, confirmations, fx_snapshots, ledger_entries, audit_log TO ledger_app;
GRANT UPDATE (email, display_name, phone_e164, password_hash, anonymized_at) ON users TO ledger_app;
GRANT UPDATE (state) ON documents TO ledger_app;
GRANT DELETE ON sessions TO ledger_app;

GRANT SELECT ON documents TO ledger_extractor;
GRANT SELECT, INSERT ON extractions TO ledger_extractor;
GRANT SELECT, INSERT, UPDATE ON ai_usage TO ledger_extractor;
