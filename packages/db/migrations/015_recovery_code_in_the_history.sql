-- A new recovery code opens the account, so making one leaves an event. With a new password it is part of that step.
CREATE OR REPLACE FUNCTION app.audit_person() RETURNS trigger LANGUAGE plpgsql AS $$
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
