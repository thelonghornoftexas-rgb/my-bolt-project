/*
# Fix infinite recursion in elections / election_admins RLS policies

1. Problem
- The `elections` policies query `election_admins`, and the `election_admins`
  policies query `elections`. When a query on `election_settings` (whose
  write policies also reference both tables) runs as a non-admin role,
  Postgres detects a circular policy evaluation and fails with
  "infinite recursion detected in policy for relation elections" (42P17).
- This broke saving election settings (plan, security level, SSO) from the
  admin dashboard.

2. Fix
- Add three SECURITY DEFINER helper functions that run with owner rights
  (bypassing RLS) so policy checks no longer recurse:
  - `public.is_super_admin()` — is the caller's profile role 'super_admin'
  - `public.is_election_creator(p_election_id)` — did the caller create the election
  - `public.is_election_admin(p_election_id)` — is the caller an admin row for the election
- Rewrite the RLS policies on `elections`, `election_admins`, and
  `election_settings` to use these helpers. Same access rules as before,
  just recursion-free.
- Functions are STABLE and pin search_path to public. EXECUTE is revoked
  from PUBLIC/anon and granted to authenticated (only authenticated
  policies use them).

3. Security
- No access rules are widened or narrowed; only the evaluation mechanism
  changes. RLS stays enabled on all three tables.
*/

CREATE OR REPLACE FUNCTION public.is_super_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'super_admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_election_creator(p_election_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM elections
    WHERE election_id = p_election_id AND created_by = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_election_admin(p_election_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM election_admins
    WHERE election_id = p_election_id AND user_id = auth.uid()
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_super_admin() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_election_creator(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_election_admin(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_election_creator(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_election_admin(text) TO authenticated;

-- elections
DROP POLICY IF EXISTS "elections_select" ON elections;
CREATE POLICY "elections_select" ON elections FOR SELECT TO authenticated
USING (public.is_super_admin() OR created_by = auth.uid() OR public.is_election_admin(election_id));

DROP POLICY IF EXISTS "elections_insert_own" ON elections;
CREATE POLICY "elections_insert_own" ON elections FOR INSERT TO authenticated
WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "elections_update" ON elections;
CREATE POLICY "elections_update" ON elections FOR UPDATE TO authenticated
USING (public.is_super_admin() OR created_by = auth.uid() OR public.is_election_admin(election_id))
WITH CHECK (public.is_super_admin() OR created_by = auth.uid() OR public.is_election_admin(election_id));

DROP POLICY IF EXISTS "elections_delete" ON elections;
CREATE POLICY "elections_delete" ON elections FOR DELETE TO authenticated
USING (public.is_super_admin() OR created_by = auth.uid());

-- election_admins
DROP POLICY IF EXISTS "election_admins_select" ON election_admins;
CREATE POLICY "election_admins_select" ON election_admins FOR SELECT TO authenticated
USING (public.is_super_admin() OR public.is_election_creator(election_id) OR user_id = auth.uid());

DROP POLICY IF EXISTS "election_admins_insert" ON election_admins;
CREATE POLICY "election_admins_insert" ON election_admins FOR INSERT TO authenticated
WITH CHECK (public.is_super_admin() OR public.is_election_creator(election_id));

DROP POLICY IF EXISTS "election_admins_delete" ON election_admins;
CREATE POLICY "election_admins_delete" ON election_admins FOR DELETE TO authenticated
USING (public.is_super_admin() OR public.is_election_creator(election_id) OR user_id = auth.uid());

-- election_settings
DROP POLICY IF EXISTS "public_read_election_settings" ON election_settings;
CREATE POLICY "public_read_election_settings" ON election_settings FOR SELECT TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "auth_insert_election_settings" ON election_settings;
CREATE POLICY "auth_insert_election_settings" ON election_settings FOR INSERT TO authenticated
WITH CHECK (public.is_super_admin() OR public.is_election_creator(election_id) OR public.is_election_admin(election_id));

DROP POLICY IF EXISTS "auth_update_election_settings" ON election_settings;
CREATE POLICY "auth_update_election_settings" ON election_settings FOR UPDATE TO authenticated
USING (public.is_super_admin() OR public.is_election_creator(election_id) OR public.is_election_admin(election_id))
WITH CHECK (public.is_super_admin() OR public.is_election_creator(election_id) OR public.is_election_admin(election_id));

DROP POLICY IF EXISTS "auth_delete_election_settings" ON election_settings;
CREATE POLICY "auth_delete_election_settings" ON election_settings FOR DELETE TO authenticated
USING (public.is_super_admin() OR public.is_election_creator(election_id) OR public.is_election_admin(election_id));
