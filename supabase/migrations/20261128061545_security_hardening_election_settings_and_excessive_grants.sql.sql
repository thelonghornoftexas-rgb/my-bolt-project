/*
# Security Hardening: Election Settings, Excessive Grants, and View Permissions

## Summary

This migration closes confirmed public-access gaps in the database. It restricts
writes to election configuration, removes excessive anonymous grants on tables
that don't need them, limits views to SELECT-only, and tightens the elections
INSERT policy to prevent forged ownership.

## Changes

### 1. election_settings — restrict writes to authorized election managers
- Revokes anon INSERT, UPDATE, DELETE (anon retains SELECT only, which voters
  need to read voting mode, SSO config, eligibility rules).
- Drops the existing broad anon INSERT/UPDATE policies.
- Adds authenticated INSERT and UPDATE policies that check whether the caller
  is a super_admin, the election creator, or a collaborator (via election_admins).
- Adds an authenticated DELETE policy with the same ownership check.

### 2. elections — tighten INSERT to prevent forged created_by
- Drops the existing INSERT policy (WITH CHECK true).
- Adds a new INSERT policy requiring created_by = auth.uid().

### 3. ballot_races — restrict INSERT to authenticated admins
- Revokes anon INSERT, UPDATE, DELETE.
- Drops the broad anon INSERT policy.
- Adds authenticated INSERT policy with ownership check (super_admin or election
  creator or collaborator).

### 4. Revoke excessive anon grants on admin/management tables
- ballot_candidates: revoke anon INSERT, UPDATE, DELETE (public SELECT only)
- candidates: revoke anon INSERT, UPDATE, DELETE (public SELECT only)
- decrypted_tallies: revoke anon INSERT, UPDATE, DELETE (public SELECT only;
  writes happen via edge function with service role)
- polls: revoke anon INSERT, UPDATE, DELETE (public SELECT only)
- auth_events: revoke anon all (authenticated-only)
- security_alerts: revoke anon all (authenticated-only)
- voter_registry: revoke anon all (authenticated-only)
- voter_tokens: revoke anon all (authenticated-only)
- profiles: revoke anon all (authenticated-only)
- messages: revoke anon all (authenticated-only)
- connections: revoke anon all (authenticated-only)
- reminder_log: revoke anon all (authenticated-only; the SELECT policy targets
  anon,authenticated but the grant is authenticated-only already — remove anon
  from the policy)

### 5. Ballot tables — keep anon INSERT, remove anon UPDATE/DELETE
- anonymous_ballot_box: revoke anon UPDATE, DELETE (keep anon INSERT + SELECT)
- encrypted_ballots: revoke anon UPDATE, DELETE (keep anon INSERT + SELECT)
- cast_nullifiers: revoke anon UPDATE, DELETE (keep anon INSERT + SELECT)
- ranked_ballots: revoke anon UPDATE, DELETE (keep anon INSERT + SELECT)

### 6. Views — restrict to SELECT only
- admin_check: revoke INSERT, UPDATE, DELETE from all roles
- election_public_keys: revoke INSERT, UPDATE, DELETE from all roles
- my_election_access: revoke INSERT, UPDATE, DELETE from all roles

### 7. reminder_log — fix policy role mismatch
- Drop the anon,authenticated SELECT policy and recreate as authenticated-only
  to match the existing authenticated-only grant.

## Security Impact
- Closes the highest-risk gap: public modification of election configuration.
- Removes attack surface from 12 tables that had anon CRUD grants but no anon
  policies.
- Ensures views (which can bypass table RLS if misconfigured) are read-only.
- Preserves all legitimate app flows: anonymous ballot submission, public
  receipt verification, public election settings reads, authenticated election
  management.
*/

-- ── 1. election_settings ────────────────────────────────────────────────────

REVOKE INSERT, UPDATE, DELETE ON election_settings FROM anon;

DROP POLICY IF EXISTS "anon_insert_election_settings" ON election_settings;
DROP POLICY IF EXISTS "anon_update_election_settings" ON election_settings;

CREATE POLICY "auth_insert_election_settings"
ON election_settings FOR INSERT
TO authenticated
WITH CHECK (
  (SELECT p.role FROM profiles p WHERE p.id = (SELECT auth.uid())) = 'super_admin'
  OR EXISTS (
    SELECT 1 FROM elections e
    WHERE e.election_id = election_settings.election_id
    AND e.created_by = (SELECT auth.uid())
  )
  OR EXISTS (
    SELECT 1 FROM election_admins ea
    WHERE ea.election_id = election_settings.election_id
    AND ea.user_id = (SELECT auth.uid())
  )
);

CREATE POLICY "auth_update_election_settings"
ON election_settings FOR UPDATE
TO authenticated
USING (
  (SELECT p.role FROM profiles p WHERE p.id = (SELECT auth.uid())) = 'super_admin'
  OR EXISTS (
    SELECT 1 FROM elections e
    WHERE e.election_id = election_settings.election_id
    AND e.created_by = (SELECT auth.uid())
  )
  OR EXISTS (
    SELECT 1 FROM election_admins ea
    WHERE ea.election_id = election_settings.election_id
    AND ea.user_id = (SELECT auth.uid())
  )
)
WITH CHECK (
  (SELECT p.role FROM profiles p WHERE p.id = (SELECT auth.uid())) = 'super_admin'
  OR EXISTS (
    SELECT 1 FROM elections e
    WHERE e.election_id = election_settings.election_id
    AND e.created_by = (SELECT auth.uid())
  )
  OR EXISTS (
    SELECT 1 FROM election_admins ea
    WHERE ea.election_id = election_settings.election_id
    AND ea.user_id = (SELECT auth.uid())
  )
);

CREATE POLICY "auth_delete_election_settings"
ON election_settings FOR DELETE
TO authenticated
USING (
  (SELECT p.role FROM profiles p WHERE p.id = (SELECT auth.uid())) = 'super_admin'
  OR EXISTS (
    SELECT 1 FROM elections e
    WHERE e.election_id = election_settings.election_id
    AND e.created_by = (SELECT auth.uid())
  )
  OR EXISTS (
    SELECT 1 FROM election_admins ea
    WHERE ea.election_id = election_settings.election_id
    AND ea.user_id = (SELECT auth.uid())
  )
);

-- ── 2. elections — tighten INSERT ───────────────────────────────────────────

DROP POLICY IF EXISTS "elections_insert" ON elections;

CREATE POLICY "elections_insert_own"
ON elections FOR INSERT
TO authenticated
WITH CHECK (created_by = (SELECT auth.uid()));

-- ── 3. ballot_races — restrict INSERT to authenticated admins ───────────────

REVOKE INSERT, UPDATE, DELETE ON ballot_races FROM anon;

DROP POLICY IF EXISTS "anon_insert_ballot_races" ON ballot_races;

CREATE POLICY "auth_insert_ballot_races"
ON ballot_races FOR INSERT
TO authenticated
WITH CHECK (
  (SELECT p.role FROM profiles p WHERE p.id = (SELECT auth.uid())) = 'super_admin'
  OR EXISTS (
    SELECT 1 FROM elections e
    WHERE e.election_id = ballot_races.election_id
    AND e.created_by = (SELECT auth.uid())
  )
  OR EXISTS (
    SELECT 1 FROM election_admins ea
    WHERE ea.election_id = ballot_races.election_id
    AND ea.user_id = (SELECT auth.uid())
  )
);

-- ── 4. Revoke excessive anon grants on management tables ────────────────────

REVOKE INSERT, UPDATE, DELETE ON ballot_candidates FROM anon;
REVOKE INSERT, UPDATE, DELETE ON candidates FROM anon;
REVOKE INSERT, UPDATE, DELETE ON decrypted_tallies FROM anon;
REVOKE INSERT, UPDATE, DELETE ON polls FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON auth_events FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON security_alerts FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON voter_registry FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON voter_tokens FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON profiles FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON messages FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON connections FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON reminder_log FROM anon;

-- ── 5. Ballot tables — remove anon UPDATE/DELETE, keep INSERT ───────────────

REVOKE UPDATE, DELETE ON anonymous_ballot_box FROM anon;
REVOKE UPDATE, DELETE ON encrypted_ballots FROM anon;
REVOKE UPDATE, DELETE ON cast_nullifiers FROM anon;
REVOKE UPDATE, DELETE ON ranked_ballots FROM anon;

-- ── 6. Views — restrict to SELECT only ───────────────────────────────────────

REVOKE INSERT, UPDATE, DELETE ON admin_check FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON election_public_keys FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON my_election_access FROM anon, authenticated;

-- ── 7. reminder_log — fix policy to match authenticated-only grant ──────────

DROP POLICY IF EXISTS "public_read_reminder_log" ON reminder_log;

CREATE POLICY "auth_read_reminder_log"
ON reminder_log FOR SELECT
TO authenticated
USING (true);
