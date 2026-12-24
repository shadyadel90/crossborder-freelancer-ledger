-- Staff can see who has an account. Until this file, a look left no mark in staff_log.
-- The log still holds ids and counts only: no email, no name, no search text.
-- The table grants and staff_read policies from 008 stay, so a stolen ledger_admin password
-- can still SELECT without this function. Closing that hole is a later change: revoke the
-- grants and let staff read only through functions that write the log first.

CREATE FUNCTION app.staff_note_read(p_action text, p_detail jsonb DEFAULT '{}') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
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

REVOKE ALL ON FUNCTION app.staff_note_read(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.staff_note_read(text, jsonb) TO ledger_admin;
