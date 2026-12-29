-- Reminders by email (ADR 0038, way 4). This prepares messages. What sends them is one adapter in the server, and the only one so far sends nothing.

-- The language is the one the person used when they chose. A phone app that knows nothing of email leaves both as they are.
ALTER TABLE reminder_settings
  ADD COLUMN email boolean NOT NULL DEFAULT false,
  ADD COLUMN language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'ar')),
  ADD CONSTRAINT reminder_settings_email_days CHECK (days_ahead IS NOT NULL OR NOT email);
GRANT UPDATE (email, language) ON reminder_settings TO ledger_app;

-- One row for each person, way, date and number of days. No address and no text: both are made when it is sent.
CREATE TABLE outbox (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  outbox_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  user_id uuid NOT NULL,
  way text NOT NULL CHECK (way IN ('email')),
  duty_id text NOT NULL CHECK (duty_id ~ '^[a-z0-9-]{1,80}$'),
  tax_year smallint NOT NULL,
  due_date date NOT NULL,
  days_ahead smallint NOT NULL CHECK (days_ahead IN (1, 3, 7, 14, 30)),
  language text NOT NULL CHECK (language IN ('en', 'ar')),
  state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'staged', 'sent', 'failed', 'dropped')),
  tries smallint NOT NULL DEFAULT 0 CHECK (tries BETWEEN 0 AND 3),
  made_at timestamptz NOT NULL DEFAULT now(),
  next_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  PRIMARY KEY (tenant_id, region_id, country_code, outbox_id),
  UNIQUE (tenant_id, region_id, country_code, user_id, way, duty_id, tax_year, due_date, days_ahead),
  FOREIGN KEY (tenant_id, region_id, country_code, user_id) REFERENCES users
);
CREATE INDEX outbox_waiting ON outbox (next_at) WHERE state = 'waiting';
ALTER TABLE outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox FORCE ROW LEVEL SECURITY;
CREATE POLICY mine ON outbox FOR SELECT USING (app.is_mine(tenant_id, region_id, country_code, user_id));
GRANT SELECT ON outbox TO ledger_app;

-- What still waits goes when the choice it came from goes: email switched off, another number of days, an account on hold or closed.
CREATE FUNCTION app.drop_outbox() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE keep smallint;
BEGIN
  IF TG_TABLE_NAME = 'reminder_settings' THEN
    IF NEW.email THEN keep := NEW.days_ahead; END IF;
  END IF;
  UPDATE outbox SET state = 'dropped', ended_at = now()
  WHERE (tenant_id, region_id, country_code, user_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.user_id) AND state = 'waiting' AND days_ahead IS DISTINCT FROM keep;
  RETURN NULL;
END $$;
CREATE TRIGGER reminder_settings_drop_outbox AFTER UPDATE ON reminder_settings FOR EACH ROW EXECUTE FUNCTION app.drop_outbox();
CREATE TRIGGER users_drop_outbox AFTER UPDATE ON users FOR EACH ROW
  WHEN ((NEW.anonymized_at IS NOT NULL AND OLD.anonymized_at IS NULL) OR (NEW.suspended_at IS NOT NULL AND OLD.suspended_at IS NULL)) EXECUTE FUNCTION app.drop_outbox();

-- The keeper role fills and empties the outbox through four functions, and has no right to the table.
-- Which countries have anyone who chose email. The server then works out the dates of these.
CREATE FUNCTION app.outbox_countries() RETURNS TABLE (country char(2)) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT DISTINCT s.country_code FROM reminder_settings s JOIN users u USING (tenant_id, region_id, country_code, user_id)
  WHERE s.email AND u.email IS NOT NULL AND u.anonymized_at IS NULL AND u.suspended_at IS NULL
$$;

-- `dates` is a list of {country, duty, year, date, left}: `left` counts the days from today in that country. A date that someone was
-- already told of with as few days or fewer is not added again. A dropped row comes back when its choice does, with the tries it had.
CREATE FUNCTION app.outbox_fill(dates jsonb) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n integer;
BEGIN
  INSERT INTO outbox AS o (tenant_id, region_id, country_code, user_id, way, duty_id, tax_year, due_date, days_ahead, language)
  SELECT s.tenant_id, s.region_id, s.country_code, s.user_id, 'email', d.duty, d.year, d.date, s.days_ahead, s.language
  FROM jsonb_to_recordset(dates) AS d(country char(2), duty text, year smallint, date date, "left" integer)
  JOIN reminder_settings s ON s.country_code = d.country AND s.email AND d."left" BETWEEN 0 AND s.days_ahead
  JOIN users u ON (u.tenant_id, u.region_id, u.country_code, u.user_id) = (s.tenant_id, s.region_id, s.country_code, s.user_id)
  WHERE u.email IS NOT NULL AND u.anonymized_at IS NULL AND u.suspended_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM outbox t WHERE (t.tenant_id, t.region_id, t.country_code, t.user_id, t.way, t.duty_id, t.tax_year, t.due_date) = (s.tenant_id, s.region_id, s.country_code, s.user_id, 'email', d.duty, d.year, d.date)
      AND t.state IN ('staged', 'sent') AND t.days_ahead <= s.days_ahead)
  ORDER BY 1, 2, 3, 4, 6, 7, 8 -- two servers take the same rows in the same order, so neither waits for the other in a ring
  ON CONFLICT (tenant_id, region_id, country_code, user_id, way, duty_id, tax_year, due_date, days_ahead) DO UPDATE SET state = 'waiting', ended_at = NULL, language = excluded.language
    WHERE o.state = 'dropped' AND o.tries < 3;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- Takes some of what waits. The try is counted and the next one put off here, before anything is sent, so a server that stops
-- in the middle sends again after a while, and three times at most. A row that another server holds is passed over.
CREATE FUNCTION app.outbox_take(most integer) RETURNS TABLE (id uuid, country char(2), duty text, year smallint, due date, lang text, address text, try smallint)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH over AS MATERIALIZED (SELECT x.outbox_id FROM outbox x WHERE x.state = 'waiting' AND x.tries >= 3 AND x.next_at <= now() FOR UPDATE SKIP LOCKED)
  UPDATE outbox o SET state = 'failed', ended_at = now() FROM over WHERE o.outbox_id = over.outbox_id;
  WITH mine AS MATERIALIZED (
    SELECT x.outbox_id, u.email, s.language FROM outbox x JOIN users u USING (tenant_id, region_id, country_code, user_id) JOIN reminder_settings s USING (tenant_id, region_id, country_code, user_id)
    WHERE x.state = 'waiting' AND x.tries < 3 AND x.next_at <= now() AND s.email AND s.days_ahead = x.days_ahead AND u.email IS NOT NULL AND u.anonymized_at IS NULL AND u.suspended_at IS NULL
    ORDER BY x.due_date, x.outbox_id LIMIT least(most, 100) FOR UPDATE OF x SKIP LOCKED)
  UPDATE outbox o SET tries = o.tries + 1, next_at = now() + interval '50 minutes' * power(5, o.tries), language = mine.language FROM mine WHERE o.outbox_id = mine.outbox_id
  RETURNING o.outbox_id, o.country_code, o.duty_id, o.tax_year, o.due_date, o.language, mine.email, o.tries
$$;

-- What came of one try. `failed` ends the row only on the third. An answer from a try that is not the newest counts only if the message left.
CREATE FUNCTION app.outbox_done(row_id uuid, of_try integer, outcome text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE now_is text;
BEGIN
  IF outcome IS NULL OR outcome NOT IN ('staged', 'sent', 'failed', 'dropped') THEN RAISE EXCEPTION 'BAD_REQUEST: unknown outcome' USING ERRCODE = 'P0001', HINT = 'BAD_REQUEST'; END IF;
  UPDATE outbox o SET state = CASE WHEN outcome = 'failed' AND o.tries < 3 THEN 'waiting' ELSE outcome END, ended_at = CASE WHEN outcome = 'failed' AND o.tries < 3 THEN NULL ELSE now() END
  WHERE o.outbox_id = row_id AND ((o.state = 'waiting' AND o.tries = of_try) OR (outcome = 'sent' AND o.state IN ('waiting', 'dropped', 'failed'))) RETURNING o.state INTO now_is;
  RETURN now_is;
END $$;

-- For the panel: how many, and never whose.
CREATE FUNCTION app.outbox_counts(OUT waiting integer, OUT staged integer, OUT sent integer, OUT failed integer) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT count(*) FILTER (WHERE state = 'waiting')::int, count(*) FILTER (WHERE state = 'staged')::int, count(*) FILTER (WHERE state = 'sent')::int, count(*) FILTER (WHERE state = 'failed')::int FROM outbox
$$;
REVOKE ALL ON FUNCTION app.drop_outbox(), app.outbox_countries(), app.outbox_fill(jsonb), app.outbox_take(integer), app.outbox_done(uuid, integer, text), app.outbox_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.outbox_countries(), app.outbox_fill(jsonb), app.outbox_take(integer), app.outbox_done(uuid, integer, text) TO ledger_keeper;
GRANT EXECUTE ON FUNCTION app.outbox_counts() TO ledger_admin;
