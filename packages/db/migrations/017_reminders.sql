-- How a person is reminded of their dates (ADR 0038). Two ways that need no account anywhere: their own calendar, and the web app while it is open.

-- True for a signed-in person's own row in their own workspace. An accountant has reminders of their own, and the owner does not see them.
CREATE FUNCTION app.is_mine(t uuid, r text, c char(2), who uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT app.in_scope(t, r, c) AND app.setting('actor_kind') IS NOT DISTINCT FROM 'human' AND who = app.setting('user_id')::uuid
$$;

-- No row, or no number of days, means that nothing is on.
CREATE TABLE reminder_settings (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  user_id uuid NOT NULL,
  days_ahead smallint CHECK (days_ahead IN (1, 3, 7, 14, 30)),
  web boolean NOT NULL DEFAULT false,
  PRIMARY KEY (tenant_id, region_id, country_code, user_id),
  CHECK (days_ahead IS NOT NULL OR NOT web),
  FOREIGN KEY (tenant_id, region_id, country_code, user_id) REFERENCES users
);
ALTER TABLE reminder_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminder_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY mine ON reminder_settings USING (app.is_mine(tenant_id, region_id, country_code, user_id)) WITH CHECK (app.is_mine(tenant_id, region_id, country_code, user_id));
GRANT SELECT, INSERT, UPDATE (days_ahead, web) ON reminder_settings TO ledger_app;

-- A private address that a calendar can follow. The secret has 256 random bits, so a plain hash is enough, and the hash is all that is kept.
CREATE TABLE calendar_links (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  link_id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  secret_sha256 bytea NOT NULL UNIQUE CHECK (octet_length(secret_sha256) = 32),
  language text NOT NULL CHECK (language IN ('en', 'ar')),
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  PRIMARY KEY (tenant_id, region_id, country_code, link_id),
  FOREIGN KEY (tenant_id, region_id, country_code, user_id) REFERENCES users
);
CREATE UNIQUE INDEX calendar_links_one ON calendar_links (tenant_id, region_id, country_code, user_id) WHERE ended_at IS NULL;
ALTER TABLE calendar_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendar_links FORCE ROW LEVEL SECURITY;
CREATE POLICY mine ON calendar_links USING (app.is_mine(tenant_id, region_id, country_code, user_id)) WITH CHECK (app.is_mine(tenant_id, region_id, country_code, user_id));
GRANT SELECT, INSERT (tenant_id, region_id, country_code, user_id, secret_sha256, language), UPDATE (ended_at) ON calendar_links TO ledger_app;
CREATE TRIGGER calendar_links_no_delete BEFORE DELETE ON calendar_links FOR EACH ROW EXECUTE FUNCTION app.append_only();
CREATE TRIGGER calendar_links_no_truncate BEFORE TRUNCATE ON calendar_links FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();

-- A link ends once, now, and never comes back. Nothing else about it changes.
CREATE FUNCTION app.link_ends() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.ended_at IS NOT NULL OR NEW.ended_at IS NULL OR to_jsonb(NEW) - 'ended_at' IS DISTINCT FROM to_jsonb(OLD) - 'ended_at' THEN
    RAISE EXCEPTION 'APPEND_ONLY: a calendar link can only end' USING ERRCODE = '55000';
  END IF;
  NEW.ended_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER calendar_links_end BEFORE UPDATE ON calendar_links FOR EACH ROW EXECUTE FUNCTION app.link_ends();

-- Ids only: neither the hash nor the choice is written into a history that can never be cleaned.
CREATE FUNCTION app.audit_reminders() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'reminder_settings' THEN PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'reminders.changed', NEW.user_id);
  ELSE PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, CASE TG_OP WHEN 'INSERT' THEN 'calendar.made' ELSE 'calendar.ended' END, (to_jsonb(NEW)->>'link_id')::uuid);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER reminder_settings_audit AFTER INSERT OR UPDATE ON reminder_settings FOR EACH ROW EXECUTE FUNCTION app.audit_reminders();
CREATE TRIGGER calendar_links_audit AFTER INSERT OR UPDATE ON calendar_links FOR EACH ROW EXECUTE FUNCTION app.audit_reminders();

-- When the person's name goes, their address ends and their choice goes with it.
CREATE FUNCTION app.forget_reminders() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE calendar_links SET ended_at = now() WHERE (tenant_id, region_id, country_code, user_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.user_id) AND ended_at IS NULL;
  DELETE FROM reminder_settings WHERE (tenant_id, region_id, country_code, user_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.user_id);
  RETURN NULL;
END $$;
CREATE TRIGGER users_forget_reminders AFTER UPDATE ON users FOR EACH ROW WHEN (NEW.anonymized_at IS NOT NULL AND OLD.anonymized_at IS NULL) EXECUTE FUNCTION app.forget_reminders();

-- A calendar has no session. Whoever holds the secret learns a country, a language and a number of days, and not whose they are.
CREATE FUNCTION app.calendar_of(hash bytea) RETURNS TABLE (country_code char(2), language text, days_ahead smallint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT l.country_code, l.language, s.days_ahead
  FROM calendar_links l JOIN users u USING (tenant_id, region_id, country_code, user_id) LEFT JOIN reminder_settings s USING (tenant_id, region_id, country_code, user_id)
  WHERE l.secret_sha256 = hash AND l.ended_at IS NULL AND u.anonymized_at IS NULL AND u.suspended_at IS NULL
$$;
REVOKE ALL ON FUNCTION app.forget_reminders(), app.calendar_of(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.calendar_of(bytea) TO ledger_app;
