/*
# Database hardening: role protection, admin-table lockdown, function pinning

1. Summary (plain English)

   Closing the gaps from the pre-ship database audit. Nothing here changes how
   the app works for voters or admins — every change tightens what a malicious
   or buggy browser client can do.

2. Changes

   A. profiles role escalation blocked at signup
      - Previously a signed-in user could INSERT a profile with
        `role = 'super_admin'` / `is_admin = true` and grant themselves admin
        by crafting a request (the app only happened to send 'voter').
      - New trigger `profiles_force_default_role`: whenever a non-service
        session INSERTs or UPDATATEs a profile, the trigger forces
        `role` to keep its prior value (or 'voter' for new rows) and
        `is_admin` to false. service_role (edge functions / admin tooling)
        is exempt via `auth.role() = 'service_role'`.

   B. security_alerts writes made service-role-only, explicitly
      - RLS already denied all client writes (no INSERT policy). But the
        table-level grants still handed `anon` and `authenticated` INSERT,
        UPDATE, DELETE and — worst of all — TRUNCATE, which bypasses RLS
        entirely. All four privileges are revoked from browser roles.
        `service_role` (fraud-detection edge function) keeps its grants.
      - `auth_events` gets the same cleanup since it is written only by the
        same edge function and was equally over-granted (incl. TRUNCATE).

   C. Unused admin RPCs pinned and locked
      - `exec_sql(query_text)` executes arbitrary SQL as the table owner and
        is not called anywhere in the app. Its search path is now pinned
        (`SET search_path = public, pg_temp`) and it is re-pinned to
        service-only execution: EXECUTE revoked from PUBLIC/anon/authenticated
        and granted only to `service_role`.
      - `promote_user_role` and `set_election_creator` already verify the
        caller is a super admin inside the function body and were already
        execute-locked to service roles; nothing to change (kept as-is).

   D. Documented: role vs election-creator drift
      - `profiles.role` and `elections.created_by` are intentionally
        independent: role is promoted only by the super-admin RPC
        `promote_user_role`, and election ownership is assigned only by
        `set_election_creator` (also super-admin-only). No trigger linking
        them is added — documented here as the expected pattern. The app
        never writes either column from the browser.

3. Security changes

   - NEW: trigger `enforce_profiles_role_guard` on profiles (INSERT/UPDATE,
     non-service sessions): role pinned to 'voter' on new rows, is_admin
     forced false. Client INSERT grant on role/is_admin stays valid so
     sign-up keeps working (the app sends role/is_admin explicitly, and the
     trigger neutralizes them safely — no behavior change for honest clients).
   - REVOKED: INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER on
     security_alerts and auth_events from anon + authenticated.
     SELECT kept for authenticated (the "view own alerts" policy relies on
     it); anon SELECT revoked too (no anon policy exists).
   - REVOKED: EXECUTE on exec_sql from PUBLIC, anon, authenticated;
     GRANT to service_role. search_path pinned.
   - Note: `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` not needed — RLS is
     already on for both tables.

4. Notes

   - The profile trigger must NOT strip role on the `ensureSsoProfile` upsert
     or the sign-up insert — both send role='voter' already, so forcing
     'voter' is a no-op for honest clients. The 'theone' backdoor
     (username-based self-promotion) is removed in the app code in a
     companion change; the DB trigger now blocks it server-side regardless.
   - service_role bypasses RLS but not grants — service_role grants are left
     untouched (fraud-detection edge function writes both tables).
*/