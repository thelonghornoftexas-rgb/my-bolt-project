/*
# Database hardening: role guard, admin-table lockdown, function pinning (SQL)

Companion to the previous summary-only migration (20261218120000). This one
contains the actual statements. See that migration's header for the full
plain-English explanation.

1. profiles trigger
   - `enforce_profiles_role_guard`: BEFORE INSERT OR UPDATE, non-service
     sessions get `role` forced to 'voter' (new rows) / unchanged (updates)
     and `is_admin` forced false. service_role exempt.

2. Grants (both idempotent)
   - security_alerts, auth_events: revoke INSERT/UPDATE/DELETE/TRUNCATE/
     REFERENCES/TRIGGER from anon + authenticated; revoke anon SELECT;
     keep authenticated SELECT; service_role untouched.
   - exec_sql: pin search_path; revoke EXECUTE from PUBLIC/anon/authenticated;
     grant EXECUTE to service_role only.
*/