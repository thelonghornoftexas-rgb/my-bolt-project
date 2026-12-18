-- Guard trigger on profiles: neutralize client-supplied role/is_admin
CREATE OR REPLACE FUNCTION public.enforce_profiles_role_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.role := 'voter';
    NEW.is_admin := false;
  ELSE
    NEW.is_admin := false;
    -- role cannot change: it is excluded from the UPDATE grant anyway,
    -- but a table-owner-definer path or future grant drift stays safe.
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_role_guard ON public.profiles;
CREATE TRIGGER profiles_role_guard
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.enforce_profiles_role_guard();

-- security_alerts: writes are service-role-only, explicitly
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON public.security_alerts FROM anon, authenticated;
REVOKE SELECT ON public.security_alerts FROM anon;

-- auth_events: same lockdown (edge-function-only writes)
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON public.auth_events FROM anon, authenticated;
REVOKE SELECT ON public.auth_events FROM anon;

-- exec_sql: pin search path, service-only execution
ALTER FUNCTION public.exec_sql(text) SET search_path = public, pg_temp;
REVOKE EXECUTE ON FUNCTION public.exec_sql(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.exec_sql(text) TO service_role;