-- A sign-in that succeeds takes its own try back, so an office where thirty people sign in is not locked out by being busy.
CREATE FUNCTION app.take_back_try(subject bytea, free_tries integer) RETURNS void LANGUAGE sql AS $$
  UPDATE sign_in_attempts SET tries = greatest(tries - 1, 0), wait_until = CASE WHEN tries - 1 < free_tries THEN clock_timestamp() ELSE wait_until END WHERE subject_sha256 = subject
$$;
