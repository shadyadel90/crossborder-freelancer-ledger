-- Exchange rates that two public sources publish (ADR 0035). They belong to nobody, so there is no tenant and no row policy: the
-- app may read every row, and a row says nothing about a person.
CREATE TABLE published_rates (
  rate_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source text NOT NULL CHECK (source IN ('ecb', 'treasury')),
  base char(3) NOT NULL REFERENCES currencies (code),
  quote char(3) NOT NULL REFERENCES currencies (code),
  -- The day the source says the rate is for, or is in force from.
  day date NOT NULL CHECK (day >= '1999-01-01'),
  -- Exact, with the decimals it was published with. As long as a rate of an entry may be.
  rate numeric NOT NULL CHECK (rate > 0 AND rate < 1000000000 AND scale(rate) <= 10),
  fetched_at timestamptz NOT NULL DEFAULT now(),
  CHECK (base <> quote),
  CHECK (base = CASE source WHEN 'ecb' THEN 'EUR' ELSE 'USD' END)
);
CREATE INDEX published_rates_newest ON published_rates (source, quote, day DESC, rate_id DESC);
GRANT SELECT ON published_rates TO ledger_app;
CREATE TRIGGER published_rates_append_only BEFORE UPDATE OR DELETE ON published_rates FOR EACH ROW EXECUTE FUNCTION app.append_only();
CREATE TRIGGER published_rates_no_truncate BEFORE TRUNCATE ON published_rates FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();

-- When each source may be asked next. It is kept here and not in the server, so a server that starts again and again asks once.
CREATE TABLE rate_reads (
  source text PRIMARY KEY CHECK (source IN ('ecb', 'treasury')),
  next_at timestamptz NOT NULL DEFAULT now(),
  done_at timestamptz
);
INSERT INTO rate_reads (source) VALUES ('ecb'), ('treasury');

-- The keeper role works through these two functions, and has no right to the tables.
-- One server gets the turn. The next try is put off before anything is asked, so a failure waits six hours.
CREATE FUNCTION app.rates_take(of_source text) RETURNS TABLE (done_at timestamptz) LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE rate_reads r SET next_at = now() + interval '6 hours' WHERE r.source = of_source AND r.next_at <= now() RETURNING r.done_at
$$;

-- `rows` is a list of {quote, day, rate}. The newest figure stored for a day is not stored again. A figure that the source put right is a new row,
-- and the newest row of a day counts. All of it is kept or none. The next turn is after 16:00 UTC, when the European Central Bank has published.
CREATE FUNCTION app.rates_add(of_source text, rows jsonb) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n integer;
BEGIN
  PERFORM 1 FROM rate_reads r WHERE r.source = of_source FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'BAD_REQUEST: unknown source' USING ERRCODE = 'P0001', HINT = 'BAD_REQUEST'; END IF;
  INSERT INTO published_rates (source, base, quote, day, rate)
  SELECT of_source, CASE of_source WHEN 'ecb' THEN 'EUR' ELSE 'USD' END, x.quote, x.day, x.rate
  FROM (SELECT DISTINCT d.quote, d.day, d.rate FROM jsonb_to_recordset(rows) AS d(quote char(3), day date, rate numeric)) x
  WHERE x.rate IS NULL OR x.rate IS DISTINCT FROM (SELECT p.rate FROM published_rates p WHERE (p.source, p.quote, p.day) = (of_source, x.quote, x.day) ORDER BY p.rate_id DESC LIMIT 1)
  ORDER BY x.day, x.quote;
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE rate_reads r SET done_at = now(), next_at = (date_trunc('day', (now() AT TIME ZONE 'UTC') - interval '16 hours') + interval '40 hours') AT TIME ZONE 'UTC' WHERE r.source = of_source;
  RETURN n;
END $$;

-- For the panel: the newest day of each source.
CREATE FUNCTION app.rates_newest() RETURNS TABLE (source text, day date) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT r.source, (SELECT max(p.day) FROM published_rates p WHERE p.source = r.source) FROM rate_reads r ORDER BY r.source
$$;
REVOKE ALL ON FUNCTION app.rates_take(text), app.rates_add(text, jsonb), app.rates_newest() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.rates_take(text), app.rates_add(text, jsonb) TO ledger_keeper;
GRANT EXECUTE ON FUNCTION app.rates_newest() TO ledger_admin;
