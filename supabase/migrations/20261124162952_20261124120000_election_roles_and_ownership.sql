/*
# Election Roles, Ownership, and Collaborators

## Purpose
Replaces the flat is_admin boolean with a 3-tier permission model:
  1. super_admin — sees and edits ALL elections (the default THEONE account)
  2. host — any signed-in user who creates an election; can edit/run their own
  3. collaborator — a user the host adds by username; can edit/run that election

Regular voters see no admin UI at all.

## Changes

### 1. profiles table
- Add `role` column: text, NOT NULL, default 'voter'.
  Values: 'voter', 'host', 'super_admin'.
- Backfill: any profile with is_admin = true gets role = 'super_admin'.
- Re-grant UPDATE on profiles excluding role and is_admin columns.

### 2. New table: elections
- Tracks election metadata + who created it.
- RLS enabled, policies for super_admin / creator / collaborator access.

### 3. New table: election_admins
- Collaborators added by a host to help run an election.
- RLS enabled: super_admin or election host can manage; collaborators can read.

### 4. View: my_election_access
- security_invoker view returning election_ids the current user can administer.

### 5. SECURITY DEFINER functions
- promote_user_role(): super_admin can upgrade a user to host/super_admin.
- set_election_creator(): super_admin can assign election ownership.

## Security
- RLS on elections and election_admins.
- Grants to authenticated only (app requires sign-in).
- The `role` column on profiles is NOT user-editable.
*/

-- ═══════════════════════════════════════════════════════════════════════
-- 1. profiles: add role column
-- ═══════════════════════════════════════════════════════════════════════

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'voter';

-- Backfill: existing is_admin = true → super_admin
UPDATE profiles SET role = 'super_admin' WHERE is_admin = true AND role = 'voter';

-- Lock down role column: re-grant UPDATE excluding role and is_admin
REVOKE UPDATE ON profiles FROM authenticated;
GRANT UPDATE (nickname, party_affiliation, bio, has_voted, avatar_url, full_legal_name, agency_id, clearance_level, official_title, key_fingerprint)
ON profiles TO authenticated;

-- ═══════════════════════════════════════════════════════════════════════
-- 2. elections table
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS elections (
  election_id text PRIMARY KEY,
  title text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'draft',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE elections ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON elections TO authenticated;

-- ═══════════════════════════════════════════════════════════════════════
-- 3. election_admins table (collaborators)
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS election_admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id text NOT NULL REFERENCES elections(election_id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'collaborator',
  added_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(election_id, user_id)
);

ALTER TABLE election_admins ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON election_admins TO authenticated;

-- ═══════════════════════════════════════════════════════════════════════
-- 4. RLS Policies for elections
-- ═══════════════════════════════════════════════════════════════════════

DROP POLICY IF EXISTS "select_elections" ON elections;
CREATE POLICY "select_elections"
ON elections FOR SELECT
TO authenticated
USING (
  (SELECT role FROM profiles WHERE id = auth.uid()) = 'super_admin'
  OR created_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM election_admins ea
    WHERE ea.election_id = elections.election_id
    AND ea.user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "insert_elections" ON elections;
CREATE POLICY "insert_elections"
ON elections FOR INSERT
TO authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "update_elections" ON elections;
CREATE POLICY "update_elections"
ON elections FOR UPDATE
TO authenticated
USING (
  (SELECT role FROM profiles WHERE id = auth.uid()) = 'super_admin'
  OR created_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM election_admins ea
    WHERE ea.election_id = elections.election_id
    AND ea.user_id = auth.uid()
  )
)
WITH CHECK (
  (SELECT role FROM profiles WHERE id = auth.uid()) = 'super_admin'
  OR created_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM election_admins ea
    WHERE ea.election_id = elections.election_id
    AND ea.user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "delete_elections" ON elections;
CREATE POLICY "delete_elections"
ON elections FOR DELETE
TO authenticated
USING (
  (SELECT role FROM profiles WHERE id = auth.uid()) = 'super_admin'
  OR created_by = auth.uid()
);

-- ═══════════════════════════════════════════════════════════════════════
-- 5. RLS Policies for election_admins
-- ═══════════════════════════════════════════════════════════════════════

DROP POLICY IF EXISTS "select_election_admins" ON election_admins;
CREATE POLICY "select_election_admins"
ON election_admins FOR SELECT
TO authenticated
USING (
  (SELECT role FROM profiles WHERE id = auth.uid()) = 'super_admin'
  OR EXISTS (
    SELECT 1 FROM elections e
    WHERE e.election_id = election_admins.election_id
    AND e.created_by = auth.uid()
  )
  OR user_id = auth.uid()
);

DROP POLICY IF EXISTS "insert_election_admins" ON election_admins;
CREATE POLICY "insert_election_admins"
ON election_admins FOR INSERT
TO authenticated
WITH CHECK (
  (SELECT role FROM profiles WHERE id = auth.uid()) = 'super_admin'
  OR EXISTS (
    SELECT 1 FROM elections e
    WHERE e.election_id = election_admins.election_id
    AND e.created_by = auth.uid()
  )
);

DROP POLICY IF EXISTS "delete_election_admins" ON election_admins;
CREATE POLICY "delete_election_admins"
ON election_admins FOR DELETE
TO authenticated
USING (
  (SELECT role FROM profiles WHERE id = auth.uid()) = 'super_admin'
  OR EXISTS (
    SELECT 1 FROM elections e
    WHERE e.election_id = election_admins.election_id
    AND e.created_by = auth.uid()
  )
  OR user_id = auth.uid()
);

-- ═══════════════════════════════════════════════════════════════════════
-- 6. my_election_access view
-- ═══════════════════════════════════════════════════════════════════════

DROP VIEW IF EXISTS my_election_access;
CREATE VIEW my_election_access
WITH (security_invoker = true)
AS
SELECT e.election_id, e.title, e.status, e.created_by,
       CASE
         WHEN p.role = 'super_admin' THEN 'super_admin'
         WHEN e.created_by = auth.uid() THEN 'host'
         ELSE 'collaborator'
       END AS access_role
FROM elections e
CROSS JOIN profiles p
WHERE p.id = auth.uid()
  AND (
    p.role = 'super_admin'
    OR e.created_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM election_admins ea
      WHERE ea.election_id = e.election_id
      AND ea.user_id = auth.uid()
    )
  );

GRANT SELECT ON my_election_access TO authenticated;

-- ═══════════════════════════════════════════════════════════════════════
-- 7. SECURITY DEFINER functions
-- ═══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION promote_user_role(target_username text, new_role text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_role text;
  target_id uuid;
BEGIN
  SELECT role INTO caller_role FROM profiles WHERE id = auth.uid();
  IF caller_role IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Only super admins can change user roles';
  END IF;

  IF new_role NOT IN ('voter', 'host', 'super_admin') THEN
    RAISE EXCEPTION 'Invalid role';
  END IF;

  SELECT id INTO target_id FROM profiles WHERE lower(username) = lower(target_username);
  IF target_id IS NULL THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  UPDATE profiles SET role = new_role WHERE id = target_id;
  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION promote_user_role(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION promote_user_role(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION set_election_creator(election_id_arg text, creator_username text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_role text;
  creator_id uuid;
BEGIN
  SELECT role INTO caller_role FROM profiles WHERE id = auth.uid();
  IF caller_role IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Only super admins can assign election ownership';
  END IF;

  SELECT id INTO creator_id FROM profiles WHERE lower(username) = lower(creator_username);
  IF creator_id IS NULL THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  UPDATE elections SET created_by = creator_id, updated_at = now() WHERE election_id = election_id_arg;
  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION set_election_creator(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION set_election_creator(text, text) TO authenticated;

-- ═══════════════════════════════════════════════════════════════════════
-- 8. Seed existing election
-- ═══════════════════════════════════════════════════════════════════════

INSERT INTO elections (election_id, title, description, status)
SELECT 'student-council-2026', 'Student Council Election 2026', 'Default student council election', 'open'
WHERE NOT EXISTS (SELECT 1 FROM elections WHERE election_id = 'student-council-2026');