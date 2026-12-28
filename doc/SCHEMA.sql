-- Keepside schema snapshot. Read-only reference.
-- Source of truth: packages/db/migrations/001_schema.sql through 013_corrections_and_voids.sql, and 015_recovery_code_in_the_history.sql
-- Generated 25 December 2026 from a fresh PostgreSQL 16 database after those files ran in order.
-- Do not apply this file to a live database. Add a new migration instead.
-- staff_read policies on users and ai_usage still use USING (true); see doc/security_issues.md.

--
-- PostgreSQL database dump
--


-- Dumped from database version 16.16 (Ubuntu 16.16-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.16 (Ubuntu 16.16-0ubuntu0.24.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: app; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA app;


--
-- Name: ltree; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS ltree WITH SCHEMA public;


--
-- Name: EXTENSION ltree; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION ltree IS 'data type for hierarchical tree-like structures';


--
-- Name: acting_admin(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.acting_admin() RETURNS uuid
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE me uuid;
BEGIN
  SELECT staff_id INTO me FROM staff WHERE staff_id = app.setting('staff_id')::uuid AND role = 'admin' AND disabled_at IS NULL AND NOT must_change;
  IF me IS NULL THEN RAISE EXCEPTION 'ADMIN_ONLY: this needs an admin' USING ERRCODE = 'P0001', HINT = 'ADMIN_ONLY'; END IF;
  RETURN me;
END $$;


--
-- Name: anonymize_user(uuid); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.anonymize_user(target uuid) RETURNS void
    LANGUAGE sql
    AS $$
  DELETE FROM logins WHERE user_id = target;
  DELETE FROM sessions WHERE user_id = target;
  UPDATE users SET email = NULL, display_name = NULL, phone_e164 = NULL, password_hash = NULL, recovery_sha256 = NULL, anonymized_at = now()
  WHERE user_id = target AND anonymized_at IS NULL
$$;


--
-- Name: append_only(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.append_only() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'APPEND_ONLY: % rows are never changed or removed', TG_TABLE_NAME USING ERRCODE = '55000';
END $$;


--
-- Name: audit(uuid, text, character, text, uuid, jsonb, text); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.audit(t uuid, r text, c character, action text, subject uuid, detail jsonb DEFAULT '{}'::jsonb, helper text DEFAULT NULL::text) RETURNS void
    LANGUAGE sql
    AS $$
  INSERT INTO audit_log (tenant_id, region_id, country_code, action, subject_id, actor_kind, human_id, assisted_by, detail)
  VALUES (t, r, c, action, subject, app.setting('actor_kind'), CASE app.setting('actor_kind') WHEN 'human' THEN app.setting('user_id')::uuid END, helper, detail)
$$;


--
-- Name: audit_check(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.audit_check() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, CASE NEW.state WHEN 'checked' THEN 'entry.checked' ELSE 'entry.questioned' END, NEW.entry_id);
  RETURN NULL;
END $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_log (
    tenant_id uuid NOT NULL,
    region_id text NOT NULL,
    country_code character(2) NOT NULL,
    audit_id bigint NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    action text NOT NULL,
    subject_id uuid,
    actor_kind text NOT NULL,
    human_id uuid,
    assisted_by text,
    detail jsonb DEFAULT '{}'::jsonb NOT NULL,
    seq bigint NOT NULL,
    previous_sha256 bytea,
    sha256 bytea NOT NULL,
    CONSTRAINT audit_log_actor_kind_check CHECK ((actor_kind = ANY (ARRAY['human'::text, 'ai'::text, 'system'::text, 'staff'::text]))),
    CONSTRAINT audit_log_check CHECK (((actor_kind <> 'human'::text) OR (human_id IS NOT NULL)))
);

ALTER TABLE ONLY public.audit_log FORCE ROW LEVEL SECURITY;


--
-- Name: audit_hash(public.audit_log); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.audit_hash(e public.audit_log) RETURNS bytea
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT sha256(coalesce(e.previous_sha256, '\x'::bytea) || convert_to(jsonb_build_array(e.tenant_id, e.region_id, e.country_code, e.seq,
    extract(epoch FROM e.at)::text, e.action, e.subject_id, e.actor_kind, e.human_id, e.assisted_by, e.detail)::text, 'UTF8'))
$$;


--
-- Name: audit_human_step(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.audit_human_step() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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


--
-- Name: audit_invitation(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.audit_invitation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'person.invited', NULL);
  RETURN NULL;
END $$;


--
-- Name: audit_link(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.audit_link() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE last audit_log;
BEGIN
  -- An event names the person or the program that is acting, never someone else.
  IF NEW.actor_kind IS DISTINCT FROM app.setting('actor_kind') OR NEW.human_id::text IS DISTINCT FROM (CASE NEW.actor_kind WHEN 'human' THEN app.setting('user_id') END) THEN
    RAISE EXCEPTION 'AUDIT_ACTOR: the event names someone else' USING ERRCODE = '42501';
  END IF;
  -- One event at a time in each workspace, until the transaction ends.
  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws(':', NEW.tenant_id, NEW.region_id, NEW.country_code), 2));
  SELECT * INTO last FROM audit_log a WHERE (a.tenant_id, a.region_id, a.country_code) = (NEW.tenant_id, NEW.region_id, NEW.country_code) ORDER BY a.seq DESC LIMIT 1;
  NEW.seq := coalesce(last.seq, 0) + 1;
  NEW.at := clock_timestamp();
  NEW.previous_sha256 := last.sha256;
  NEW.sha256 := app.audit_hash(NEW);
  RETURN NEW;
END $$;


--
-- Name: audit_page(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.audit_page() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'page.added', NEW.document_id, jsonb_build_object('deleteAfter', NEW.delete_after));
  ELSIF NEW.state = 'deleted' AND OLD.state <> 'deleted' THEN PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'page.deleted', NEW.document_id);
  END IF;
  RETURN NULL;
END $$;


--
-- Name: audit_person(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.audit_person() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE step text;
BEGIN
  step := CASE WHEN TG_OP = 'INSERT' THEN 'person.joined'
    WHEN NEW.anonymized_at IS NOT NULL AND OLD.anonymized_at IS NULL THEN 'person.left'
    WHEN NEW.suspended_at IS NOT NULL AND OLD.suspended_at IS NULL THEN 'person.suspended'
    WHEN NEW.suspended_at IS NULL AND OLD.suspended_at IS NOT NULL THEN 'person.restored'
    WHEN NEW.password_hash IS DISTINCT FROM OLD.password_hash THEN 'password.changed'
    WHEN NEW.recovery_sha256 IS DISTINCT FROM OLD.recovery_sha256 THEN 'recovery.changed' END;
  IF step IS NOT NULL THEN
    PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, step, NEW.user_id, CASE WHEN step IN ('person.joined', 'person.left') THEN jsonb_build_object('role', NEW.role) ELSE '{}' END);
  END IF;
  RETURN NULL;
END $$;


--
-- Name: audit_rate(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.audit_rate() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.base <> NEW.quote THEN
    PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'rate.kept', NEW.fx_id,
      jsonb_build_object('pair', NEW.base || '/' || NEW.quote, 'rate', trim_scale(NEW.rate_digits / 10::numeric ^ NEW.rate_scale)::text, 'day', to_char(NEW.as_of AT TIME ZONE 'UTC', 'YYYY-MM-DD'), 'reason', NEW.reason IS NOT NULL));
  END IF;
  RETURN NULL;
END $$;


--
-- Name: audit_void(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.audit_void() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'entry.voided', NEW.entry_id, (SELECT jsonb_build_object('home', app.decimal(e.home_minor, e.home_currency)) FROM ledger_entries e
    WHERE (e.tenant_id, e.region_id, e.country_code, e.entry_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.entry_id)));
  RETURN NULL;
END $$;


--
-- Name: check_entry_amount(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.check_entry_amount() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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


--
-- Name: check_needs_second_person(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.check_needs_second_person() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF app.setting('actor_kind') IS DISTINCT FROM 'human' OR NEW.checked_by IS DISTINCT FROM app.setting('user_id')::uuid THEN
    RAISE EXCEPTION 'HUMAN_REQUIRED: a check needs the signed-in person who makes it' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM users u WHERE (u.tenant_id, u.region_id, u.country_code, u.user_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.checked_by) AND u.role = 'viewer')
     OR EXISTS (SELECT 1 FROM ledger_entries e WHERE (e.tenant_id, e.region_id, e.country_code, e.entry_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.entry_id) AND e.locked_by = NEW.checked_by) THEN
    RAISE EXCEPTION 'SECOND_PERSON: an entry is checked by someone who did not lock it' USING ERRCODE = 'P0001', HINT = 'SECOND_PERSON';
  END IF;
  RETURN NEW;
END $$;


--
-- Name: copy_confirmed(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.copy_confirmed() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Whatever the caller sent in these four columns is replaced.
  SELECT c.entry_date, c.direction, c.amount_minor, c.currency INTO NEW.entry_date, NEW.direction, NEW.amount_minor, NEW.currency
    FROM confirmations c WHERE (c.tenant_id, c.region_id, c.country_code, c.confirmation_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.confirmation_id);
  RETURN NEW;
END $$;


--
-- Name: count_sign_in(bytea, integer); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.count_sign_in(subject bytea, free_tries integer) RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE a sign_in_attempts;
BEGIN
  INSERT INTO sign_in_attempts VALUES (subject, 0, now(), now()) ON CONFLICT DO NOTHING;
  SELECT * INTO a FROM sign_in_attempts WHERE subject_sha256 = subject FOR UPDATE;
  IF a.wait_until > clock_timestamp() THEN
    RETURN ceil(extract(epoch FROM a.wait_until - clock_timestamp()));
  END IF;
  IF a.last_at < clock_timestamp() - interval '1 hour' THEN a.tries := 0; END IF;
  a.tries := a.tries + 1;
  UPDATE sign_in_attempts SET tries = a.tries, last_at = clock_timestamp(),
    wait_until = CASE WHEN a.tries < free_tries THEN clock_timestamp()
      ELSE clock_timestamp() + least(60 * 2 ^ least(a.tries - free_tries, 6), 3600) * interval '1 second' END
  WHERE subject_sha256 = subject;
  RETURN 0;
END $$;


--
-- Name: decimal(bigint, character); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app."decimal"(minor bigint, code character) RETURNS text
    LANGUAGE sql STABLE
    AS $_$
  SELECT round(minor / 10::numeric ^ exponent, exponent)::text FROM currencies WHERE currencies.code = $2
$_$;


--
-- Name: entry_lock(uuid); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.entry_lock(entry uuid) RETURNS void
    LANGUAGE sql
    AS $$ SELECT pg_advisory_xact_lock(hashtextextended(entry::text, 3)) $$;


--
-- Name: in_scope(uuid, text, character); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.in_scope(t uuid, r text, c character) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  SELECT t = app.setting('tenant_id')::uuid AND r = app.setting('region_id') AND c = app.setting('country_code')::char(2)
$$;


--
-- Name: note_line(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.note_line() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.extraction_id IS NOT NULL THEN
    UPDATE documents SET lines_done = lines_done + 1 WHERE (tenant_id, region_id, country_code, reading_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.extraction_id);
  END IF;
  RETURN NULL;
END $$;


--
-- Name: note_reading(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.note_reading() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  UPDATE documents SET reading_id = NEW.extraction_id, lines = coalesce(jsonb_array_length(NEW.proposal->'lines'), 0), lines_done = 0
    WHERE (tenant_id, region_id, country_code, document_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.document_id);
  RETURN NULL;
END $$;


--
-- Name: note_rules(text); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.note_rules(version text) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE last text;
BEGIN
  SELECT detail->>'is' INTO last FROM audit_log WHERE action = 'rules.used' AND app.in_scope(tenant_id, region_id, country_code) ORDER BY seq DESC LIMIT 1;
  IF last IS DISTINCT FROM version THEN
    PERFORM app.audit(app.setting('tenant_id')::uuid, app.setting('region_id'), app.setting('country_code')::char(2), 'rules.used', NULL, jsonb_build_object('was', last, 'is', version));
  END IF;
END $$;


--
-- Name: page_expired(uuid); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.page_expired(page uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE d documents;
BEGIN
  SELECT * INTO d FROM documents WHERE document_id = page AND delete_after < current_date AND state <> 'deleted' FOR UPDATE;
  IF d.document_id IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.tenant_id', d.tenant_id::text, true), set_config('app.region_id', d.region_id, true), set_config('app.country_code', d.country_code, true), set_config('app.actor_kind', 'system', true), set_config('app.user_id', '', true);
  UPDATE documents SET state = 'deleted' WHERE (tenant_id, region_id, country_code, document_id) = (d.tenant_id, d.region_id, d.country_code, d.document_id);
  RETURN true;
END $$;


--
-- Name: page_lock(uuid); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.page_lock(document uuid) RETURNS void
    LANGUAGE sql
    AS $$ SELECT pg_advisory_xact_lock(hashtextextended(document::text, 0)) $$;


--
-- Name: rate_needs_reason(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.rate_needs_reason() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE last fx_snapshots;
BEGIN
  IF NEW.base = NEW.quote THEN RETURN NEW; END IF;
  -- Two entries can arrive together, so the pair and day are held until the transaction ends.
  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws(':', NEW.tenant_id, NEW.country_code, NEW.base, NEW.as_of), 1));
  SELECT * INTO last FROM fx_snapshots f WHERE (f.tenant_id, f.region_id, f.country_code, f.base, f.quote, f.as_of)
    = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.base, NEW.quote, NEW.as_of) ORDER BY f.captured_at DESC, f.fx_id LIMIT 1;
  IF last.fx_id IS NOT NULL AND NEW.reason IS NULL AND last.rate_digits * 10::numeric ^ NEW.rate_scale <> NEW.rate_digits * 10::numeric ^ last.rate_scale THEN
    RAISE EXCEPTION 'RATE_REASON: another rate was used for this currency and day' USING ERRCODE = 'P0001', HINT = 'RATE_REASON';
  END IF;
  RETURN NEW;
END $$;


--
-- Name: refuse_old_reading(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.refuse_old_reading() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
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


--
-- Name: refuse_settled_page(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.refuse_settled_page() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM app.page_lock(NEW.document_id);
  IF EXISTS (SELECT 1 FROM confirmations c JOIN extractions e USING (tenant_id, region_id, country_code, extraction_id)
             WHERE (e.tenant_id, e.region_id, e.country_code, e.document_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.document_id)) THEN
    RAISE EXCEPTION 'PAGE_SETTLED: a line of this page is already confirmed' USING ERRCODE = 'P0001', HINT = 'PAGE_SETTLED';
  END IF;
  RETURN NEW;
END $$;


--
-- Name: refuse_suspended(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.refuse_suspended() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM users u WHERE (u.tenant_id, u.region_id, u.country_code, u.user_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.user_id) AND u.suspended_at IS NOT NULL) THEN
    RAISE EXCEPTION 'SUSPENDED: this account is on hold' USING ERRCODE = 'P0001', HINT = 'SUSPENDED';
  END IF;
  RETURN NEW;
END $$;


--
-- Name: refuse_voided(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.refuse_voided() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.corrects_entry_id IS NULL THEN RETURN NEW; END IF;
  PERFORM app.entry_lock(NEW.corrects_entry_id);
  IF EXISTS (SELECT 1 FROM entry_voids v WHERE (v.tenant_id, v.region_id, v.country_code, v.entry_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.corrects_entry_id)) THEN
    RAISE EXCEPTION 'ALREADY_VOIDED: a voided entry is not corrected' USING ERRCODE = 'P0001', HINT = 'ALREADY_VOIDED';
  END IF;
  RETURN NEW;
END $$;


--
-- Name: require_human(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.require_human() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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


--
-- Name: setting(text); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.setting(name text) RETURNS text
    LANGUAGE sql STABLE
    AS $$ SELECT nullif(current_setting('app.' || name, true), '') $$;


--
-- Name: staff_add(text, text, text, text); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.staff_add(new_email text, new_name text, new_role text, new_hash text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE me uuid; made uuid;
BEGIN
  -- The first one is added from the command line of the server, by whoever owns the database.
  IF session_user = 'ledger_admin' THEN me := app.acting_admin(); END IF;
  INSERT INTO staff (email, name, role, password_hash) VALUES (new_email, new_name, new_role, new_hash) RETURNING staff_id INTO made;
  INSERT INTO staff_log (staff_id, action, subject_id, detail) VALUES (me, 'staff.added', made, jsonb_build_object('role', new_role));
  RETURN made;
END $$;


--
-- Name: staff_change(uuid, text, boolean); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.staff_change(target uuid, new_role text, disable boolean) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE me uuid := app.acting_admin(); was staff;
BEGIN
  -- Two admins could remove each other at the same moment and leave nobody, so changes to staff wait for each other.
  PERFORM pg_advisory_xact_lock(4);
  me := app.acting_admin();
  SELECT * INTO was FROM staff WHERE staff_id = target FOR UPDATE;
  IF was.staff_id IS NULL THEN RETURN false; END IF;
  IF target = me THEN RAISE EXCEPTION 'NOT_YOURSELF: another admin has to do this' USING ERRCODE = 'P0001', HINT = 'NOT_YOURSELF'; END IF;
  UPDATE staff SET role = coalesce(new_role, role), disabled_at = CASE disable WHEN true THEN coalesce(disabled_at, now()) WHEN false THEN NULL ELSE disabled_at END WHERE staff_id = target;
  DELETE FROM staff_sessions WHERE staff_id = target;
  IF new_role <> was.role THEN INSERT INTO staff_log (staff_id, action, subject_id, detail) VALUES (me, 'staff.role', target, jsonb_build_object('role', jsonb_build_array(was.role, new_role))); END IF;
  IF disable <> (was.disabled_at IS NOT NULL) THEN INSERT INTO staff_log (staff_id, action, subject_id) VALUES (me, CASE WHEN disable THEN 'staff.disabled' ELSE 'staff.enabled' END, target); END IF;
  RETURN true;
END $$;


--
-- Name: staff_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff_log (
    seq bigint NOT NULL,
    at timestamp with time zone NOT NULL,
    staff_id uuid,
    action text NOT NULL,
    subject_id uuid,
    detail jsonb DEFAULT '{}'::jsonb NOT NULL,
    previous_sha256 bytea,
    sha256 bytea NOT NULL
);


--
-- Name: staff_hash(public.staff_log); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.staff_hash(e public.staff_log) RETURNS bytea
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT sha256(coalesce(e.previous_sha256, '\x'::bytea) || convert_to(jsonb_build_array(e.seq, extract(epoch FROM e.at)::text, e.staff_id, e.action, e.subject_id, e.detail)::text, 'UTF8'))
$$;


--
-- Name: staff_link(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.staff_link() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE last staff_log;
BEGIN
  PERFORM pg_advisory_xact_lock(3);
  SELECT * INTO last FROM staff_log ORDER BY seq DESC LIMIT 1;
  NEW.seq := coalesce(last.seq, 0) + 1; NEW.at := clock_timestamp(); NEW.previous_sha256 := last.sha256; NEW.sha256 := app.staff_hash(NEW);
  RETURN NEW;
END $$;


--
-- Name: staff_note_read(text, jsonb); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.staff_note_read(p_action text, p_detail jsonb DEFAULT '{}'::jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE me uuid;
BEGIN
  SELECT staff_id INTO me FROM staff
    WHERE staff_id = app.setting('staff_id')::uuid AND disabled_at IS NULL AND NOT must_change;
  IF me IS NULL THEN
    RAISE EXCEPTION 'ADMIN_ONLY: nobody is signed in' USING ERRCODE = 'P0001', HINT = 'ADMIN_ONLY';
  END IF;
  IF p_action NOT IN ('people.listed', 'numbers.read', 'staff.listed', 'staff.log.read') THEN
    RAISE EXCEPTION 'BAD_REQUEST: unknown staff read' USING ERRCODE = 'P0001', HINT = 'BAD_REQUEST';
  END IF;
  IF coalesce(p_detail, '{}'::jsonb)::text ~ '@' THEN
    RAISE EXCEPTION 'BAD_REQUEST: a staff read keeps no address' USING ERRCODE = 'P0001', HINT = 'BAD_REQUEST';
  END IF;
  INSERT INTO staff_log (staff_id, action, detail) VALUES (me, p_action, coalesce(p_detail, '{}'::jsonb));
END $$;


--
-- Name: staff_password(text); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.staff_password(new_hash text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE me uuid := app.setting('staff_id')::uuid;
BEGIN
  UPDATE staff SET password_hash = new_hash, must_change = false WHERE staff_id = me AND disabled_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_ONLY: nobody is signed in' USING ERRCODE = 'P0001', HINT = 'ADMIN_ONLY'; END IF;
  INSERT INTO staff_log (staff_id, action, subject_id) VALUES (me, 'staff.password', me);
END $$;


--
-- Name: staff_suspend(uuid, boolean); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.staff_suspend(person uuid, suspend boolean) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE me uuid := app.acting_admin(); u users;
BEGIN
  SELECT * INTO u FROM users WHERE user_id = person AND anonymized_at IS NULL FOR UPDATE;
  IF u.user_id IS NULL OR (u.suspended_at IS NOT NULL) = suspend THEN RETURN false; END IF;
  PERFORM set_config('app.tenant_id', u.tenant_id::text, true), set_config('app.region_id', u.region_id, true), set_config('app.country_code', u.country_code, true), set_config('app.actor_kind', 'staff', true);
  UPDATE users SET suspended_at = CASE WHEN suspend THEN now() END WHERE (tenant_id, region_id, country_code, user_id) = (u.tenant_id, u.region_id, u.country_code, u.user_id);
  IF suspend THEN DELETE FROM sessions WHERE (tenant_id, region_id, country_code, user_id) = (u.tenant_id, u.region_id, u.country_code, u.user_id); END IF;
  INSERT INTO staff_log (staff_id, action, subject_id) VALUES (me, CASE WHEN suspend THEN 'person.suspended' ELSE 'person.restored' END, person);
  RETURN true;
END $$;


--
-- Name: sweep_expired(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.sweep_expired(OUT sessions bigint, OUT invitations bigint, OUT attempts bigint) RETURNS record
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE n bigint;
BEGIN
  DELETE FROM public.sessions s WHERE s.expires_at < now(); GET DIAGNOSTICS sessions = ROW_COUNT;
  DELETE FROM staff_sessions s WHERE s.expires_at < now(); GET DIAGNOSTICS n = ROW_COUNT; sessions := sessions + n;
  DELETE FROM public.invitations i WHERE i.expires_at < now(); GET DIAGNOSTICS invitations = ROW_COUNT;
  DELETE FROM sign_in_attempts a WHERE a.last_at < now() - interval '1 day' AND a.wait_until < now(); GET DIAGNOSTICS attempts = ROW_COUNT;
END $$;


--
-- Name: take_back_try(bytea, integer); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.take_back_try(subject bytea, free_tries integer) RETURNS void
    LANGUAGE sql
    AS $$
  UPDATE sign_in_attempts SET tries = greatest(tries - 1, 0), wait_until = CASE WHEN tries - 1 < free_tries THEN clock_timestamp() ELSE wait_until END WHERE subject_sha256 = subject
$$;


--
-- Name: verify_audit(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.verify_audit(OUT events bigint, OUT broken_at bigint, OUT head bytea) RETURNS record
    LANGUAGE sql STABLE
    AS $$
  SELECT count(*), min(seq) FILTER (WHERE NOT fits), (array_agg(sha256 ORDER BY seq DESC))[1] FROM (
    SELECT seq, sha256, a.sha256 = app.audit_hash(a) AND a.seq = row_number() OVER w AND a.previous_sha256 IS NOT DISTINCT FROM lag(a.sha256) OVER w AS fits
    FROM audit_log a WHERE app.in_scope(a.tenant_id, a.region_id, a.country_code) WINDOW w AS (ORDER BY a.seq)) x
$$;


--
-- Name: verify_staff_log(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.verify_staff_log(OUT events bigint, OUT broken_at bigint) RETURNS record
    LANGUAGE sql STABLE
    AS $$
  SELECT count(*), min(seq) FILTER (WHERE NOT fits) FROM (
    SELECT seq, s.sha256 = app.staff_hash(s) AND s.seq = row_number() OVER w AND s.previous_sha256 IS NOT DISTINCT FROM lag(s.sha256) OVER w AS fits FROM staff_log s WINDOW w AS (ORDER BY s.seq)) x
$$;


--
-- Name: void_newest_only(); Type: FUNCTION; Schema: app; Owner: -
--

CREATE FUNCTION app.void_newest_only() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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


--
-- Name: ai_usage; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_usage (
    tenant_id uuid NOT NULL,
    region_id text NOT NULL,
    country_code character(2) NOT NULL,
    day date NOT NULL,
    calls integer DEFAULT 0 NOT NULL,
    micro_usd bigint DEFAULT 0 NOT NULL,
    simulated_micro_usd bigint DEFAULT 0 NOT NULL
);

ALTER TABLE ONLY public.ai_usage FORCE ROW LEVEL SECURITY;


--
-- Name: audit_log_audit_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.audit_log ALTER COLUMN audit_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.audit_log_audit_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: confirmations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.confirmations (
    tenant_id uuid NOT NULL,
    region_id text NOT NULL,
    country_code character(2) NOT NULL,
    confirmation_id uuid DEFAULT gen_random_uuid() NOT NULL,
    extraction_id uuid,
    line_index smallint,
    confirmed_by uuid NOT NULL,
    confirmed_at timestamp with time zone DEFAULT now() NOT NULL,
    entry_date date NOT NULL,
    description text NOT NULL,
    direction text NOT NULL,
    amount_minor bigint NOT NULL,
    currency character(3) NOT NULL,
    edited_fields text[] DEFAULT '{}'::text[] NOT NULL,
    CONSTRAINT confirmations_amount_minor_check CHECK ((amount_minor > 0)),
    CONSTRAINT confirmations_direction_check CHECK ((direction = ANY (ARRAY['in'::text, 'out'::text])))
);

ALTER TABLE ONLY public.confirmations FORCE ROW LEVEL SECURITY;


--
-- Name: countries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.countries (
    country_code character(2) NOT NULL,
    region_id text NOT NULL,
    home_currency character(3) NOT NULL
);


--
-- Name: currencies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.currencies (
    code character(3) NOT NULL,
    exponent smallint NOT NULL,
    CONSTRAINT currencies_exponent_check CHECK (((exponent >= 0) AND (exponent <= 4)))
);


--
-- Name: documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.documents (
    tenant_id uuid NOT NULL,
    region_id text NOT NULL,
    country_code character(2) NOT NULL,
    document_id uuid DEFAULT gen_random_uuid() NOT NULL,
    sha256 bytea NOT NULL,
    media_type text NOT NULL,
    byte_size integer NOT NULL,
    storage_key text NOT NULL,
    state text DEFAULT 'quarantined'::text NOT NULL,
    uploaded_by uuid NOT NULL,
    uploaded_at timestamp with time zone DEFAULT now() NOT NULL,
    delete_after date NOT NULL,
    file_name text DEFAULT 'page'::text NOT NULL,
    reading_id uuid,
    lines integer,
    lines_done integer DEFAULT 0 NOT NULL,
    CONSTRAINT documents_byte_size_check CHECK ((byte_size > 0)),
    CONSTRAINT documents_file_name_check CHECK (((length(file_name) >= 1) AND (length(file_name) <= 200))),
    CONSTRAINT documents_sha256_check CHECK ((octet_length(sha256) = 32)),
    CONSTRAINT documents_state_check CHECK ((state = ANY (ARRAY['quarantined'::text, 'accepted'::text, 'rejected'::text, 'deleted'::text])))
);

ALTER TABLE ONLY public.documents FORCE ROW LEVEL SECURITY;


--
-- Name: entry_voids; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.entry_voids (
    tenant_id uuid NOT NULL,
    region_id text NOT NULL,
    country_code character(2) NOT NULL,
    entry_id uuid NOT NULL,
    reason text NOT NULL,
    voided_by uuid NOT NULL,
    voided_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT entry_voids_reason_check CHECK (((length(reason) <= 200) AND (btrim(reason) <> ''::text)))
);

ALTER TABLE ONLY public.entry_voids FORCE ROW LEVEL SECURITY;


--
-- Name: ledger_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ledger_entries (
    tenant_id uuid NOT NULL,
    region_id text NOT NULL,
    country_code character(2) NOT NULL,
    entry_id uuid DEFAULT gen_random_uuid() NOT NULL,
    confirmation_id uuid NOT NULL,
    fx_id uuid NOT NULL,
    home_minor bigint NOT NULL,
    home_currency character(3) NOT NULL,
    corrects_entry_id uuid,
    locked_by uuid NOT NULL,
    locked_at timestamp with time zone DEFAULT now() NOT NULL,
    entry_date date NOT NULL,
    direction text NOT NULL,
    amount_minor bigint NOT NULL,
    currency character(3) NOT NULL,
    CONSTRAINT ledger_entries_check CHECK ((corrects_entry_id <> entry_id)),
    CONSTRAINT ledger_entries_home_minor_check CHECK ((home_minor >= 0))
);

ALTER TABLE ONLY public.ledger_entries FORCE ROW LEVEL SECURITY;


--
-- Name: effective_entries; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.effective_entries WITH (security_invoker='true') AS
 SELECT tenant_id,
    region_id,
    country_code,
    entry_id,
    confirmation_id,
    fx_id,
    home_minor,
    home_currency,
    corrects_entry_id,
    locked_by,
    locked_at,
    entry_date,
    direction,
    amount_minor,
    currency
   FROM public.ledger_entries e
  WHERE ((NOT (EXISTS ( SELECT 1
           FROM public.ledger_entries n
          WHERE ((n.corrects_entry_id IS NOT NULL) AND ((n.tenant_id = e.tenant_id) AND (n.region_id = e.region_id) AND (n.country_code = e.country_code) AND (n.corrects_entry_id = e.entry_id)))))) AND (NOT (EXISTS ( SELECT 1
           FROM public.entry_voids v
          WHERE ((v.tenant_id = e.tenant_id) AND (v.region_id = e.region_id) AND (v.country_code = e.country_code) AND (v.entry_id = e.entry_id))))));


--
-- Name: entry_checks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.entry_checks (
    tenant_id uuid NOT NULL,
    region_id text NOT NULL,
    country_code character(2) NOT NULL,
    check_id bigint NOT NULL,
    entry_id uuid NOT NULL,
    state text NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    checked_by uuid NOT NULL,
    checked_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT entry_checks_check CHECK (((length(note) <= 500) AND ((state = 'checked'::text) OR (btrim(note) <> ''::text)))),
    CONSTRAINT entry_checks_state_check CHECK ((state = ANY (ARRAY['checked'::text, 'question'::text])))
);

ALTER TABLE ONLY public.entry_checks FORCE ROW LEVEL SECURITY;


--
-- Name: entry_checks_check_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.entry_checks ALTER COLUMN check_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.entry_checks_check_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: extractions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.extractions (
    tenant_id uuid NOT NULL,
    region_id text NOT NULL,
    country_code character(2) NOT NULL,
    extraction_id uuid DEFAULT gen_random_uuid() NOT NULL,
    document_id uuid NOT NULL,
    provider text NOT NULL,
    mode text NOT NULL,
    status text NOT NULL,
    proposal jsonb NOT NULL,
    injection_flags text[] DEFAULT '{}'::text[] NOT NULL,
    attempts smallint NOT NULL,
    cost_micro_usd bigint NOT NULL,
    cost_simulated boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    seq bigint NOT NULL,
    CONSTRAINT extractions_attempts_check CHECK (((attempts >= 0) AND (attempts <= 4))),
    CONSTRAINT extractions_check CHECK (((mode = 'live'::text) OR cost_simulated)),
    CONSTRAINT extractions_cost_micro_usd_check CHECK ((cost_micro_usd >= 0)),
    CONSTRAINT extractions_mode_check CHECK ((mode = ANY (ARRAY['mock'::text, 'live'::text]))),
    CONSTRAINT extractions_status_check CHECK ((status = ANY (ARRAY['proposed'::text, 'abstained'::text])))
);

ALTER TABLE ONLY public.extractions FORCE ROW LEVEL SECURITY;


--
-- Name: extractions_seq_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.extractions ALTER COLUMN seq ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.extractions_seq_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: fx_snapshots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fx_snapshots (
    tenant_id uuid NOT NULL,
    region_id text NOT NULL,
    country_code character(2) NOT NULL,
    fx_id uuid DEFAULT gen_random_uuid() NOT NULL,
    base character(3) NOT NULL,
    quote character(3) NOT NULL,
    rate_digits bigint NOT NULL,
    rate_scale smallint NOT NULL,
    source text NOT NULL,
    is_sample boolean NOT NULL,
    as_of timestamp with time zone NOT NULL,
    captured_at timestamp with time zone DEFAULT now() NOT NULL,
    reason text,
    CONSTRAINT fx_snapshots_check CHECK (((base <> quote) OR ((rate_digits = 1) AND (rate_scale = 0)))),
    CONSTRAINT fx_snapshots_rate_digits_check CHECK ((rate_digits > 0)),
    CONSTRAINT fx_snapshots_rate_scale_check CHECK (((rate_scale >= 0) AND (rate_scale <= 10))),
    CONSTRAINT fx_snapshots_reason_check CHECK (((length(reason) <= 200) AND (btrim(reason) <> ''::text)))
);

ALTER TABLE ONLY public.fx_snapshots FORCE ROW LEVEL SECURITY;


--
-- Name: invitations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invitations (
    tenant_id uuid NOT NULL,
    region_id text NOT NULL,
    country_code character(2) NOT NULL,
    code_sha256 bytea NOT NULL,
    invited_by uuid NOT NULL,
    invited_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT invitations_code_sha256_check CHECK ((octet_length(code_sha256) = 32))
);

ALTER TABLE ONLY public.invitations FORCE ROW LEVEL SECURITY;


--
-- Name: logins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.logins (
    email_sha256 bytea NOT NULL,
    tenant_id uuid NOT NULL,
    region_id text NOT NULL,
    country_code character(2) NOT NULL,
    user_id uuid NOT NULL,
    CONSTRAINT logins_email_sha256_check CHECK ((octet_length(email_sha256) = 32))
);

ALTER TABLE ONLY public.logins FORCE ROW LEVEL SECURITY;


--
-- Name: regions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.regions (
    region_id text NOT NULL,
    CONSTRAINT regions_region_id_check CHECK ((region_id = ANY (ARRAY['eu-central'::text, 'me-central'::text, 'us-east'::text])))
);


--
-- Name: sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sessions (
    tenant_id uuid NOT NULL,
    region_id text NOT NULL,
    country_code character(2) NOT NULL,
    token_sha256 bytea NOT NULL,
    user_id uuid NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT sessions_token_sha256_check CHECK ((octet_length(token_sha256) = 32))
);

ALTER TABLE ONLY public.sessions FORCE ROW LEVEL SECURITY;


--
-- Name: sign_in_attempts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sign_in_attempts (
    subject_sha256 bytea NOT NULL,
    tries integer NOT NULL,
    last_at timestamp with time zone NOT NULL,
    wait_until timestamp with time zone NOT NULL,
    CONSTRAINT sign_in_attempts_subject_sha256_check CHECK ((octet_length(subject_sha256) = 32))
);


--
-- Name: staff; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff (
    staff_id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    name text NOT NULL,
    password_hash text NOT NULL,
    must_change boolean DEFAULT true NOT NULL,
    role text NOT NULL,
    added_at timestamp with time zone DEFAULT now() NOT NULL,
    disabled_at timestamp with time zone,
    CONSTRAINT staff_password_hash_check CHECK ((password_hash ~~ '$argon2id$%'::text)),
    CONSTRAINT staff_role_check CHECK ((role = ANY (ARRAY['admin'::text, 'support'::text])))
);


--
-- Name: staff_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff_sessions (
    token_sha256 bytea NOT NULL,
    staff_id uuid NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT staff_sessions_token_sha256_check CHECK ((octet_length(token_sha256) = 32))
);


--
-- Name: tenants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tenants (
    tenant_id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL
);

ALTER TABLE ONLY public.tenants FORCE ROW LEVEL SECURITY;


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    tenant_id uuid NOT NULL,
    region_id text NOT NULL,
    country_code character(2) NOT NULL,
    user_id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text,
    display_name text,
    phone_e164 text,
    password_hash text,
    role text NOT NULL,
    anonymized_at timestamp with time zone,
    recovery_sha256 bytea,
    joined_at timestamp with time zone DEFAULT now() NOT NULL,
    suspended_at timestamp with time zone,
    CONSTRAINT recovery_goes_too CHECK (((anonymized_at IS NULL) OR (recovery_sha256 IS NULL))),
    CONSTRAINT users_check CHECK (((anonymized_at IS NULL) OR ((email IS NULL) AND (display_name IS NULL) AND (phone_e164 IS NULL) AND (password_hash IS NULL)))),
    CONSTRAINT users_password_hash_check CHECK (((password_hash IS NULL) OR (password_hash ~~ '$argon2id$%'::text))),
    CONSTRAINT users_phone_e164_check CHECK ((phone_e164 ~ '^\+[1-9][0-9]{6,14}$'::text)),
    CONSTRAINT users_recovery_sha256_check CHECK ((octet_length(recovery_sha256) = 32)),
    CONSTRAINT users_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'viewer'::text])))
);

ALTER TABLE ONLY public.users FORCE ROW LEVEL SECURITY;


--
-- Name: workspaces; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workspaces (
    tenant_id uuid NOT NULL,
    region_id text NOT NULL,
    country_code character(2) NOT NULL,
    path public.ltree NOT NULL
);

ALTER TABLE ONLY public.workspaces FORCE ROW LEVEL SECURITY;


--
-- Name: ai_usage ai_usage_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_usage
    ADD CONSTRAINT ai_usage_pkey PRIMARY KEY (tenant_id, region_id, country_code, day);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (tenant_id, region_id, country_code, audit_id);


--
-- Name: audit_log audit_log_place; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_place UNIQUE (tenant_id, region_id, country_code, seq);


--
-- Name: confirmations confirmations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.confirmations
    ADD CONSTRAINT confirmations_pkey PRIMARY KEY (tenant_id, region_id, country_code, confirmation_id);


--
-- Name: confirmations confirmations_tenant_id_region_id_country_code_extraction_i_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.confirmations
    ADD CONSTRAINT confirmations_tenant_id_region_id_country_code_extraction_i_key UNIQUE (tenant_id, region_id, country_code, extraction_id, line_index);


--
-- Name: countries countries_country_code_region_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.countries
    ADD CONSTRAINT countries_country_code_region_id_key UNIQUE (country_code, region_id);


--
-- Name: countries countries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.countries
    ADD CONSTRAINT countries_pkey PRIMARY KEY (country_code);


--
-- Name: currencies currencies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.currencies
    ADD CONSTRAINT currencies_pkey PRIMARY KEY (code);


--
-- Name: documents documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_pkey PRIMARY KEY (tenant_id, region_id, country_code, document_id);


--
-- Name: documents documents_tenant_id_region_id_country_code_sha256_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_tenant_id_region_id_country_code_sha256_key UNIQUE (tenant_id, region_id, country_code, sha256);


--
-- Name: entry_checks entry_checks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entry_checks
    ADD CONSTRAINT entry_checks_pkey PRIMARY KEY (tenant_id, region_id, country_code, check_id);


--
-- Name: entry_voids entry_voids_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entry_voids
    ADD CONSTRAINT entry_voids_pkey PRIMARY KEY (tenant_id, region_id, country_code, entry_id);


--
-- Name: extractions extractions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.extractions
    ADD CONSTRAINT extractions_pkey PRIMARY KEY (tenant_id, region_id, country_code, extraction_id);


--
-- Name: fx_snapshots fx_snapshots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fx_snapshots
    ADD CONSTRAINT fx_snapshots_pkey PRIMARY KEY (tenant_id, region_id, country_code, fx_id);


--
-- Name: invitations invitations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT invitations_pkey PRIMARY KEY (code_sha256);


--
-- Name: ledger_entries ledger_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_entries
    ADD CONSTRAINT ledger_entries_pkey PRIMARY KEY (tenant_id, region_id, country_code, entry_id);


--
-- Name: ledger_entries ledger_entries_tenant_id_region_id_country_code_confirmatio_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_entries
    ADD CONSTRAINT ledger_entries_tenant_id_region_id_country_code_confirmatio_key UNIQUE (tenant_id, region_id, country_code, confirmation_id);


--
-- Name: ledger_entries ledger_entries_tenant_id_region_id_country_code_corrects_en_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_entries
    ADD CONSTRAINT ledger_entries_tenant_id_region_id_country_code_corrects_en_key UNIQUE (tenant_id, region_id, country_code, corrects_entry_id);


--
-- Name: logins logins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.logins
    ADD CONSTRAINT logins_pkey PRIMARY KEY (email_sha256);


--
-- Name: regions regions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regions
    ADD CONSTRAINT regions_pkey PRIMARY KEY (region_id);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (token_sha256);


--
-- Name: sign_in_attempts sign_in_attempts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sign_in_attempts
    ADD CONSTRAINT sign_in_attempts_pkey PRIMARY KEY (subject_sha256);


--
-- Name: staff_log staff_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_log
    ADD CONSTRAINT staff_log_pkey PRIMARY KEY (seq);


--
-- Name: staff staff_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff
    ADD CONSTRAINT staff_pkey PRIMARY KEY (staff_id);


--
-- Name: staff_sessions staff_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_sessions
    ADD CONSTRAINT staff_sessions_pkey PRIMARY KEY (token_sha256);


--
-- Name: tenants tenants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenants
    ADD CONSTRAINT tenants_pkey PRIMARY KEY (tenant_id);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (tenant_id, region_id, country_code, user_id);


--
-- Name: workspaces workspaces_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspaces
    ADD CONSTRAINT workspaces_pkey PRIMARY KEY (tenant_id, region_id, country_code);


--
-- Name: audit_log_action; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_log_action ON public.audit_log USING btree (tenant_id, region_id, country_code, action, seq DESC);


--
-- Name: documents_expiry; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX documents_expiry ON public.documents USING btree (delete_after) WHERE (state <> 'deleted'::text);


--
-- Name: documents_newest; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX documents_newest ON public.documents USING btree (tenant_id, region_id, country_code, uploaded_at DESC, document_id DESC);


--
-- Name: documents_reading; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX documents_reading ON public.documents USING btree (tenant_id, region_id, country_code, reading_id);


--
-- Name: documents_waiting; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX documents_waiting ON public.documents USING btree (tenant_id, region_id, country_code, uploaded_at, document_id) WHERE (lines_done < lines);


--
-- Name: entry_checks_newest; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX entry_checks_newest ON public.entry_checks USING btree (tenant_id, region_id, country_code, entry_id, check_id DESC);


--
-- Name: extractions_newest; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX extractions_newest ON public.extractions USING btree (tenant_id, region_id, country_code, document_id, seq DESC);


--
-- Name: fx_snapshots_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fx_snapshots_day ON public.fx_snapshots USING btree (tenant_id, region_id, country_code, base, as_of, captured_at DESC);


--
-- Name: ledger_entries_by_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ledger_entries_by_date ON public.ledger_entries USING btree (tenant_id, region_id, country_code, entry_date DESC, locked_at DESC, entry_id DESC) INCLUDE (direction, home_minor, currency, amount_minor);


--
-- Name: ledger_entries_corrections; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ledger_entries_corrections ON public.ledger_entries USING btree (tenant_id, region_id, country_code, corrects_entry_id) WHERE (corrects_entry_id IS NOT NULL);


--
-- Name: staff_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX staff_email ON public.staff USING btree (lower(email));


--
-- Name: users_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX users_email ON public.users USING btree (tenant_id, region_id, country_code, lower(email));


--
-- Name: users_joined; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX users_joined ON public.users USING btree (joined_at DESC, user_id DESC);


--
-- Name: audit_log audit_log_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_log_append_only BEFORE DELETE OR UPDATE ON public.audit_log FOR EACH ROW EXECUTE FUNCTION app.append_only();


--
-- Name: audit_log audit_log_link; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_log_link BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION app.audit_link();


--
-- Name: audit_log audit_log_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON public.audit_log FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();


--
-- Name: confirmations confirmations_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER confirmations_append_only BEFORE DELETE OR UPDATE ON public.confirmations FOR EACH ROW EXECUTE FUNCTION app.append_only();


--
-- Name: confirmations confirmations_audit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER confirmations_audit AFTER INSERT ON public.confirmations FOR EACH ROW EXECUTE FUNCTION app.audit_human_step();


--
-- Name: confirmations confirmations_human; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER confirmations_human BEFORE INSERT ON public.confirmations FOR EACH ROW EXECUTE FUNCTION app.require_human();


--
-- Name: confirmations confirmations_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER confirmations_no_truncate BEFORE TRUNCATE ON public.confirmations FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();


--
-- Name: confirmations confirmations_note; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER confirmations_note AFTER INSERT ON public.confirmations FOR EACH ROW EXECUTE FUNCTION app.note_line();


--
-- Name: confirmations confirmations_reading; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER confirmations_reading BEFORE INSERT ON public.confirmations FOR EACH ROW EXECUTE FUNCTION app.refuse_old_reading();


--
-- Name: documents documents_audit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER documents_audit AFTER INSERT OR UPDATE ON public.documents FOR EACH ROW EXECUTE FUNCTION app.audit_page();


--
-- Name: ledger_entries entries_a_human; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER entries_a_human BEFORE INSERT ON public.ledger_entries FOR EACH ROW EXECUTE FUNCTION app.require_human();


--
-- Name: ledger_entries entries_amount; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER entries_amount BEFORE INSERT ON public.ledger_entries FOR EACH ROW EXECUTE FUNCTION app.check_entry_amount();


--
-- Name: ledger_entries entries_audit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER entries_audit AFTER INSERT ON public.ledger_entries FOR EACH ROW EXECUTE FUNCTION app.audit_human_step();


--
-- Name: ledger_entries entries_copy; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER entries_copy BEFORE INSERT ON public.ledger_entries FOR EACH ROW EXECUTE FUNCTION app.copy_confirmed();


--
-- Name: ledger_entries entries_not_voided; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER entries_not_voided BEFORE INSERT ON public.ledger_entries FOR EACH ROW EXECUTE FUNCTION app.refuse_voided();


--
-- Name: entry_checks entry_checks_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER entry_checks_append_only BEFORE DELETE OR UPDATE ON public.entry_checks FOR EACH ROW EXECUTE FUNCTION app.append_only();


--
-- Name: entry_checks entry_checks_audit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER entry_checks_audit AFTER INSERT ON public.entry_checks FOR EACH ROW EXECUTE FUNCTION app.audit_check();


--
-- Name: entry_checks entry_checks_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER entry_checks_no_truncate BEFORE TRUNCATE ON public.entry_checks FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();


--
-- Name: entry_checks entry_checks_second_person; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER entry_checks_second_person BEFORE INSERT ON public.entry_checks FOR EACH ROW EXECUTE FUNCTION app.check_needs_second_person();


--
-- Name: entry_voids entry_voids_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER entry_voids_append_only BEFORE DELETE OR UPDATE ON public.entry_voids FOR EACH ROW EXECUTE FUNCTION app.append_only();


--
-- Name: entry_voids entry_voids_audit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER entry_voids_audit AFTER INSERT ON public.entry_voids FOR EACH ROW EXECUTE FUNCTION app.audit_void();


--
-- Name: entry_voids entry_voids_newest; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER entry_voids_newest BEFORE INSERT ON public.entry_voids FOR EACH ROW EXECUTE FUNCTION app.void_newest_only();


--
-- Name: entry_voids entry_voids_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER entry_voids_no_truncate BEFORE TRUNCATE ON public.entry_voids FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();


--
-- Name: extractions extractions_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER extractions_append_only BEFORE DELETE OR UPDATE ON public.extractions FOR EACH ROW EXECUTE FUNCTION app.append_only();


--
-- Name: extractions extractions_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER extractions_no_truncate BEFORE TRUNCATE ON public.extractions FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();


--
-- Name: extractions extractions_note; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER extractions_note AFTER INSERT ON public.extractions FOR EACH ROW EXECUTE FUNCTION app.note_reading();


--
-- Name: extractions extractions_settled; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER extractions_settled BEFORE INSERT ON public.extractions FOR EACH ROW EXECUTE FUNCTION app.refuse_settled_page();


--
-- Name: fx_snapshots fx_audit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER fx_audit AFTER INSERT ON public.fx_snapshots FOR EACH ROW EXECUTE FUNCTION app.audit_rate();


--
-- Name: fx_snapshots fx_reason; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER fx_reason BEFORE INSERT ON public.fx_snapshots FOR EACH ROW EXECUTE FUNCTION app.rate_needs_reason();


--
-- Name: fx_snapshots fx_snapshots_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER fx_snapshots_append_only BEFORE DELETE OR UPDATE ON public.fx_snapshots FOR EACH ROW EXECUTE FUNCTION app.append_only();


--
-- Name: fx_snapshots fx_snapshots_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER fx_snapshots_no_truncate BEFORE TRUNCATE ON public.fx_snapshots FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();


--
-- Name: invitations invitations_audit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER invitations_audit AFTER INSERT ON public.invitations FOR EACH ROW EXECUTE FUNCTION app.audit_invitation();


--
-- Name: ledger_entries ledger_entries_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ledger_entries_append_only BEFORE DELETE OR UPDATE ON public.ledger_entries FOR EACH ROW EXECUTE FUNCTION app.append_only();


--
-- Name: ledger_entries ledger_entries_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ledger_entries_no_truncate BEFORE TRUNCATE ON public.ledger_entries FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();


--
-- Name: sessions sessions_suspended; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sessions_suspended BEFORE INSERT ON public.sessions FOR EACH ROW EXECUTE FUNCTION app.refuse_suspended();


--
-- Name: staff_log staff_log_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER staff_log_append_only BEFORE DELETE OR UPDATE ON public.staff_log FOR EACH ROW EXECUTE FUNCTION app.append_only();


--
-- Name: staff_log staff_log_link; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER staff_log_link BEFORE INSERT ON public.staff_log FOR EACH ROW EXECUTE FUNCTION app.staff_link();


--
-- Name: staff_log staff_log_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER staff_log_no_truncate BEFORE TRUNCATE ON public.staff_log FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();


--
-- Name: users users_audit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER users_audit AFTER INSERT OR UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION app.audit_person();


--
-- Name: ai_usage ai_usage_tenant_id_region_id_country_code_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_usage
    ADD CONSTRAINT ai_usage_tenant_id_region_id_country_code_fkey FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES public.workspaces(tenant_id, region_id, country_code);


--
-- Name: audit_log audit_log_tenant_id_region_id_country_code_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_tenant_id_region_id_country_code_fkey FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES public.workspaces(tenant_id, region_id, country_code);


--
-- Name: confirmations confirmations_currency_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.confirmations
    ADD CONSTRAINT confirmations_currency_fkey FOREIGN KEY (currency) REFERENCES public.currencies(code);


--
-- Name: confirmations confirmations_tenant_id_region_id_country_code_confirmed_b_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.confirmations
    ADD CONSTRAINT confirmations_tenant_id_region_id_country_code_confirmed_b_fkey FOREIGN KEY (tenant_id, region_id, country_code, confirmed_by) REFERENCES public.users(tenant_id, region_id, country_code, user_id);


--
-- Name: confirmations confirmations_tenant_id_region_id_country_code_extraction__fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.confirmations
    ADD CONSTRAINT confirmations_tenant_id_region_id_country_code_extraction__fkey FOREIGN KEY (tenant_id, region_id, country_code, extraction_id) REFERENCES public.extractions(tenant_id, region_id, country_code, extraction_id);


--
-- Name: countries countries_region_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.countries
    ADD CONSTRAINT countries_region_id_fkey FOREIGN KEY (region_id) REFERENCES public.regions(region_id);


--
-- Name: documents documents_tenant_id_region_id_country_code_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_tenant_id_region_id_country_code_uploaded_by_fkey FOREIGN KEY (tenant_id, region_id, country_code, uploaded_by) REFERENCES public.users(tenant_id, region_id, country_code, user_id);


--
-- Name: entry_checks entry_checks_tenant_id_region_id_country_code_checked_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entry_checks
    ADD CONSTRAINT entry_checks_tenant_id_region_id_country_code_checked_by_fkey FOREIGN KEY (tenant_id, region_id, country_code, checked_by) REFERENCES public.users(tenant_id, region_id, country_code, user_id);


--
-- Name: entry_checks entry_checks_tenant_id_region_id_country_code_entry_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entry_checks
    ADD CONSTRAINT entry_checks_tenant_id_region_id_country_code_entry_id_fkey FOREIGN KEY (tenant_id, region_id, country_code, entry_id) REFERENCES public.ledger_entries(tenant_id, region_id, country_code, entry_id);


--
-- Name: entry_voids entry_voids_tenant_id_region_id_country_code_entry_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entry_voids
    ADD CONSTRAINT entry_voids_tenant_id_region_id_country_code_entry_id_fkey FOREIGN KEY (tenant_id, region_id, country_code, entry_id) REFERENCES public.ledger_entries(tenant_id, region_id, country_code, entry_id);


--
-- Name: entry_voids entry_voids_tenant_id_region_id_country_code_voided_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entry_voids
    ADD CONSTRAINT entry_voids_tenant_id_region_id_country_code_voided_by_fkey FOREIGN KEY (tenant_id, region_id, country_code, voided_by) REFERENCES public.users(tenant_id, region_id, country_code, user_id);


--
-- Name: extractions extractions_tenant_id_region_id_country_code_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.extractions
    ADD CONSTRAINT extractions_tenant_id_region_id_country_code_document_id_fkey FOREIGN KEY (tenant_id, region_id, country_code, document_id) REFERENCES public.documents(tenant_id, region_id, country_code, document_id);


--
-- Name: fx_snapshots fx_snapshots_base_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fx_snapshots
    ADD CONSTRAINT fx_snapshots_base_fkey FOREIGN KEY (base) REFERENCES public.currencies(code);


--
-- Name: fx_snapshots fx_snapshots_quote_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fx_snapshots
    ADD CONSTRAINT fx_snapshots_quote_fkey FOREIGN KEY (quote) REFERENCES public.currencies(code);


--
-- Name: fx_snapshots fx_snapshots_tenant_id_region_id_country_code_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fx_snapshots
    ADD CONSTRAINT fx_snapshots_tenant_id_region_id_country_code_fkey FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES public.workspaces(tenant_id, region_id, country_code);


--
-- Name: invitations invitations_tenant_id_region_id_country_code_invited_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT invitations_tenant_id_region_id_country_code_invited_by_fkey FOREIGN KEY (tenant_id, region_id, country_code, invited_by) REFERENCES public.users(tenant_id, region_id, country_code, user_id);


--
-- Name: ledger_entries ledger_entries_home_currency_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_entries
    ADD CONSTRAINT ledger_entries_home_currency_fkey FOREIGN KEY (home_currency) REFERENCES public.currencies(code);


--
-- Name: ledger_entries ledger_entries_tenant_id_region_id_country_code_confirmati_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_entries
    ADD CONSTRAINT ledger_entries_tenant_id_region_id_country_code_confirmati_fkey FOREIGN KEY (tenant_id, region_id, country_code, confirmation_id) REFERENCES public.confirmations(tenant_id, region_id, country_code, confirmation_id);


--
-- Name: ledger_entries ledger_entries_tenant_id_region_id_country_code_corrects_e_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_entries
    ADD CONSTRAINT ledger_entries_tenant_id_region_id_country_code_corrects_e_fkey FOREIGN KEY (tenant_id, region_id, country_code, corrects_entry_id) REFERENCES public.ledger_entries(tenant_id, region_id, country_code, entry_id);


--
-- Name: ledger_entries ledger_entries_tenant_id_region_id_country_code_fx_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_entries
    ADD CONSTRAINT ledger_entries_tenant_id_region_id_country_code_fx_id_fkey FOREIGN KEY (tenant_id, region_id, country_code, fx_id) REFERENCES public.fx_snapshots(tenant_id, region_id, country_code, fx_id);


--
-- Name: ledger_entries ledger_entries_tenant_id_region_id_country_code_locked_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_entries
    ADD CONSTRAINT ledger_entries_tenant_id_region_id_country_code_locked_by_fkey FOREIGN KEY (tenant_id, region_id, country_code, locked_by) REFERENCES public.users(tenant_id, region_id, country_code, user_id);


--
-- Name: logins logins_tenant_id_region_id_country_code_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.logins
    ADD CONSTRAINT logins_tenant_id_region_id_country_code_user_id_fkey FOREIGN KEY (tenant_id, region_id, country_code, user_id) REFERENCES public.users(tenant_id, region_id, country_code, user_id);


--
-- Name: sessions sessions_tenant_id_region_id_country_code_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_tenant_id_region_id_country_code_user_id_fkey FOREIGN KEY (tenant_id, region_id, country_code, user_id) REFERENCES public.users(tenant_id, region_id, country_code, user_id);


--
-- Name: staff_log staff_log_staff_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_log
    ADD CONSTRAINT staff_log_staff_id_fkey FOREIGN KEY (staff_id) REFERENCES public.staff(staff_id);


--
-- Name: staff_sessions staff_sessions_staff_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_sessions
    ADD CONSTRAINT staff_sessions_staff_id_fkey FOREIGN KEY (staff_id) REFERENCES public.staff(staff_id);


--
-- Name: users users_tenant_id_region_id_country_code_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_tenant_id_region_id_country_code_fkey FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES public.workspaces(tenant_id, region_id, country_code);


--
-- Name: workspaces workspaces_country_code_region_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspaces
    ADD CONSTRAINT workspaces_country_code_region_id_fkey FOREIGN KEY (country_code, region_id) REFERENCES public.countries(country_code, region_id);


--
-- Name: workspaces workspaces_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspaces
    ADD CONSTRAINT workspaces_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(tenant_id);


--
-- Name: ai_usage; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

--
-- Name: invitations by_code; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY by_code ON public.invitations FOR SELECT USING ((code_sha256 = decode(app.setting('invitation_sha256'::text), 'hex'::text)));


--
-- Name: logins by_email; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY by_email ON public.logins FOR SELECT USING ((email_sha256 = decode(app.setting('email_sha256'::text), 'hex'::text)));


--
-- Name: confirmations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.confirmations ENABLE ROW LEVEL SECURITY;

--
-- Name: documents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;

--
-- Name: entry_checks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.entry_checks ENABLE ROW LEVEL SECURITY;

--
-- Name: entry_voids; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.entry_voids ENABLE ROW LEVEL SECURITY;

--
-- Name: extractions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.extractions ENABLE ROW LEVEL SECURITY;

--
-- Name: fx_snapshots; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fx_snapshots ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_usage in_scope; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY in_scope ON public.ai_usage USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));


--
-- Name: audit_log in_scope; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY in_scope ON public.audit_log USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));


--
-- Name: confirmations in_scope; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY in_scope ON public.confirmations USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));


--
-- Name: documents in_scope; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY in_scope ON public.documents USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));


--
-- Name: entry_checks in_scope; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY in_scope ON public.entry_checks USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));


--
-- Name: entry_voids in_scope; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY in_scope ON public.entry_voids USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));


--
-- Name: extractions in_scope; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY in_scope ON public.extractions USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));


--
-- Name: fx_snapshots in_scope; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY in_scope ON public.fx_snapshots USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));


--
-- Name: invitations in_scope; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY in_scope ON public.invitations USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));


--
-- Name: ledger_entries in_scope; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY in_scope ON public.ledger_entries USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));


--
-- Name: logins in_scope; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY in_scope ON public.logins USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));


--
-- Name: sessions in_scope; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY in_scope ON public.sessions USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));


--
-- Name: users in_scope; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY in_scope ON public.users USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));


--
-- Name: workspaces in_scope; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY in_scope ON public.workspaces USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));


--
-- Name: invitations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;

--
-- Name: ledger_entries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;

--
-- Name: logins; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.logins ENABLE ROW LEVEL SECURITY;

--
-- Name: tenants own_tenant; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY own_tenant ON public.tenants USING ((tenant_id = (app.setting('tenant_id'::text))::uuid));


--
-- Name: documents past_its_date; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY past_its_date ON public.documents FOR SELECT TO ledger_keeper USING (((delete_after < CURRENT_DATE) AND (state <> 'deleted'::text)));


--
-- Name: sessions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_usage staff_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_read ON public.ai_usage FOR SELECT TO ledger_admin USING (true);


--
-- Name: users staff_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_read ON public.users FOR SELECT TO ledger_admin USING (true);


--
-- Name: tenants; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;

--
-- Name: users; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

--
-- Name: workspaces; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;

--
-- Name: SCHEMA app; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA app TO ledger_app;
GRANT USAGE ON SCHEMA app TO ledger_extractor;
GRANT USAGE ON SCHEMA app TO ledger_admin;
GRANT USAGE ON SCHEMA app TO ledger_keeper;


--
-- Name: FUNCTION acting_admin(); Type: ACL; Schema: app; Owner: -
--

REVOKE ALL ON FUNCTION app.acting_admin() FROM PUBLIC;
GRANT ALL ON FUNCTION app.acting_admin() TO ledger_admin;


--
-- Name: TABLE audit_log; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT ON TABLE public.audit_log TO ledger_app;


--
-- Name: FUNCTION note_line(); Type: ACL; Schema: app; Owner: -
--

REVOKE ALL ON FUNCTION app.note_line() FROM PUBLIC;


--
-- Name: FUNCTION note_reading(); Type: ACL; Schema: app; Owner: -
--

REVOKE ALL ON FUNCTION app.note_reading() FROM PUBLIC;


--
-- Name: FUNCTION page_expired(page uuid); Type: ACL; Schema: app; Owner: -
--

REVOKE ALL ON FUNCTION app.page_expired(page uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app.page_expired(page uuid) TO ledger_keeper;


--
-- Name: FUNCTION refuse_old_reading(); Type: ACL; Schema: app; Owner: -
--

REVOKE ALL ON FUNCTION app.refuse_old_reading() FROM PUBLIC;


--
-- Name: FUNCTION refuse_settled_page(); Type: ACL; Schema: app; Owner: -
--

REVOKE ALL ON FUNCTION app.refuse_settled_page() FROM PUBLIC;


--
-- Name: FUNCTION staff_add(new_email text, new_name text, new_role text, new_hash text); Type: ACL; Schema: app; Owner: -
--

REVOKE ALL ON FUNCTION app.staff_add(new_email text, new_name text, new_role text, new_hash text) FROM PUBLIC;
GRANT ALL ON FUNCTION app.staff_add(new_email text, new_name text, new_role text, new_hash text) TO ledger_admin;


--
-- Name: FUNCTION staff_change(target uuid, new_role text, disable boolean); Type: ACL; Schema: app; Owner: -
--

REVOKE ALL ON FUNCTION app.staff_change(target uuid, new_role text, disable boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION app.staff_change(target uuid, new_role text, disable boolean) TO ledger_admin;


--
-- Name: TABLE staff_log; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.staff_log TO ledger_admin;


--
-- Name: FUNCTION staff_note_read(p_action text, p_detail jsonb); Type: ACL; Schema: app; Owner: -
--

REVOKE ALL ON FUNCTION app.staff_note_read(p_action text, p_detail jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION app.staff_note_read(p_action text, p_detail jsonb) TO ledger_admin;


--
-- Name: FUNCTION staff_password(new_hash text); Type: ACL; Schema: app; Owner: -
--

REVOKE ALL ON FUNCTION app.staff_password(new_hash text) FROM PUBLIC;
GRANT ALL ON FUNCTION app.staff_password(new_hash text) TO ledger_admin;


--
-- Name: FUNCTION staff_suspend(person uuid, suspend boolean); Type: ACL; Schema: app; Owner: -
--

REVOKE ALL ON FUNCTION app.staff_suspend(person uuid, suspend boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION app.staff_suspend(person uuid, suspend boolean) TO ledger_admin;


--
-- Name: FUNCTION sweep_expired(OUT sessions bigint, OUT invitations bigint, OUT attempts bigint); Type: ACL; Schema: app; Owner: -
--

REVOKE ALL ON FUNCTION app.sweep_expired(OUT sessions bigint, OUT invitations bigint, OUT attempts bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION app.sweep_expired(OUT sessions bigint, OUT invitations bigint, OUT attempts bigint) TO ledger_keeper;


--
-- Name: TABLE ai_usage; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.ai_usage TO ledger_app;
GRANT SELECT,INSERT,UPDATE ON TABLE public.ai_usage TO ledger_extractor;
GRANT SELECT ON TABLE public.ai_usage TO ledger_admin;


--
-- Name: TABLE confirmations; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT ON TABLE public.confirmations TO ledger_app;


--
-- Name: TABLE countries; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.countries TO ledger_app;
GRANT SELECT ON TABLE public.countries TO ledger_extractor;
GRANT SELECT ON TABLE public.countries TO ledger_admin;


--
-- Name: TABLE currencies; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.currencies TO ledger_app;
GRANT SELECT ON TABLE public.currencies TO ledger_extractor;


--
-- Name: TABLE documents; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT ON TABLE public.documents TO ledger_app;
GRANT SELECT ON TABLE public.documents TO ledger_extractor;


--
-- Name: COLUMN documents.tenant_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(tenant_id) ON TABLE public.documents TO ledger_keeper;


--
-- Name: COLUMN documents.region_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(region_id) ON TABLE public.documents TO ledger_keeper;


--
-- Name: COLUMN documents.country_code; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(country_code) ON TABLE public.documents TO ledger_keeper;


--
-- Name: COLUMN documents.document_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(document_id) ON TABLE public.documents TO ledger_keeper;


--
-- Name: COLUMN documents.storage_key; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(storage_key) ON TABLE public.documents TO ledger_keeper;


--
-- Name: COLUMN documents.state; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(state) ON TABLE public.documents TO ledger_app;
GRANT SELECT(state) ON TABLE public.documents TO ledger_keeper;


--
-- Name: COLUMN documents.delete_after; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(delete_after) ON TABLE public.documents TO ledger_keeper;


--
-- Name: TABLE entry_voids; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT ON TABLE public.entry_voids TO ledger_app;


--
-- Name: TABLE ledger_entries; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT ON TABLE public.ledger_entries TO ledger_app;


--
-- Name: TABLE effective_entries; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.effective_entries TO ledger_app;


--
-- Name: TABLE entry_checks; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT ON TABLE public.entry_checks TO ledger_app;


--
-- Name: TABLE extractions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.extractions TO ledger_app;
GRANT SELECT,INSERT ON TABLE public.extractions TO ledger_extractor;


--
-- Name: TABLE fx_snapshots; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT ON TABLE public.fx_snapshots TO ledger_app;


--
-- Name: TABLE invitations; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE ON TABLE public.invitations TO ledger_app;


--
-- Name: TABLE logins; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE ON TABLE public.logins TO ledger_app;


--
-- Name: TABLE regions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.regions TO ledger_app;
GRANT SELECT ON TABLE public.regions TO ledger_extractor;
GRANT SELECT ON TABLE public.regions TO ledger_admin;


--
-- Name: TABLE sessions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE ON TABLE public.sessions TO ledger_app;


--
-- Name: TABLE sign_in_attempts; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.sign_in_attempts TO ledger_app;


--
-- Name: TABLE staff; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.staff TO ledger_admin;


--
-- Name: TABLE staff_sessions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE ON TABLE public.staff_sessions TO ledger_admin;


--
-- Name: TABLE tenants; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT ON TABLE public.tenants TO ledger_app;


--
-- Name: TABLE users; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT ON TABLE public.users TO ledger_app;


--
-- Name: COLUMN users.tenant_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(tenant_id) ON TABLE public.users TO ledger_admin;


--
-- Name: COLUMN users.region_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(region_id) ON TABLE public.users TO ledger_admin;


--
-- Name: COLUMN users.country_code; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(country_code) ON TABLE public.users TO ledger_admin;


--
-- Name: COLUMN users.user_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(user_id) ON TABLE public.users TO ledger_admin;


--
-- Name: COLUMN users.email; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(email) ON TABLE public.users TO ledger_app;
GRANT SELECT(email) ON TABLE public.users TO ledger_admin;


--
-- Name: COLUMN users.display_name; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(display_name) ON TABLE public.users TO ledger_app;
GRANT SELECT(display_name) ON TABLE public.users TO ledger_admin;


--
-- Name: COLUMN users.phone_e164; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(phone_e164) ON TABLE public.users TO ledger_app;


--
-- Name: COLUMN users.password_hash; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(password_hash) ON TABLE public.users TO ledger_app;


--
-- Name: COLUMN users.role; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(role) ON TABLE public.users TO ledger_admin;


--
-- Name: COLUMN users.anonymized_at; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(anonymized_at) ON TABLE public.users TO ledger_app;
GRANT SELECT(anonymized_at) ON TABLE public.users TO ledger_admin;


--
-- Name: COLUMN users.recovery_sha256; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(recovery_sha256) ON TABLE public.users TO ledger_app;


--
-- Name: COLUMN users.joined_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(joined_at) ON TABLE public.users TO ledger_admin;


--
-- Name: COLUMN users.suspended_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(suspended_at) ON TABLE public.users TO ledger_admin;


--
-- Name: TABLE workspaces; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT ON TABLE public.workspaces TO ledger_app;


--
-- PostgreSQL database dump complete
--


