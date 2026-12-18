/*
# Lock down profiles role-guard trigger function

1. Summary
   - The previous migration created `enforce_profiles_role_guard()` for use
     only as a trigger. Postgres grants EXECUTE to PUBLIC by default, so the
     API exposed it as an RPC. It is harmless to call (it only manipulates a
     row in flight) but should not be reachable. Revoking EXECUTE from
     PUBLIC/anon/authenticated; triggers do not need EXECUTE grants.

2. Notes
   - Idempotent; no data changes.
*/
REVOKE EXECUTE ON FUNCTION public.enforce_profiles_role_guard()
  FROM PUBLIC, anon, authenticated;