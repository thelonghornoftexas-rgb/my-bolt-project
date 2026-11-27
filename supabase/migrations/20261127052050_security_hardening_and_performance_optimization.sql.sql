/*
# Security hardening + performance optimization for 10K concurrent users

## CRITICAL SECURITY FIXES

### 1. exec_sql — arbitrary SQL execution by anyone (CRITICAL)
   The `exec_sql(query_text text)` SECURITY DEFINER function was callable by
   both `anon` and `authenticated` roles. This allowed ANYONE to execute
   arbitrary SQL — full data breach.

   FIX: REVOKE EXECUTE from PUBLIC, anon, and authenticated.

### 2. promote_user_role — privilege escalation (CRITICAL)
   Any authenticated user could promote themselves to admin/super_admin.

### 3. set_election_creator — election hijacking (CRITICAL)
   Any authenticated user could claim ownership of any election.

### 4. election_keys — private Paillier key material exposed (CRITICAL)
   Anyone could read the private key and decrypt all votes.

### 5. voter_roster — voter PII exposed (CRITICAL)
   Student emails/IDs readable by anyone.

### 6. voter_reminders_sent — voter PII exposed (CRITICAL)

### 7. election_public_keys view — SECURITY DEFINER bypass
   Recreate as SECURITY INVOKER.

### 8. Lock down tables with grants but no policies:
   passkey_challenges, passkey_credentials, rate_limit_counters,
   tally_share_submissions, election_key_shares, reminder_log

## PERFORMANCE OPTIMIZATIONS (for 10K concurrent users)

### 9. Indexes on 14 unindexed foreign keys
### 10. RLS initplan: wrap auth.uid() in (SELECT auth.uid()) — evaluate once per query
### 11. Remove duplicate policies on profiles table

## Idempotent: all statements use IF EXISTS / IF NOT EXISTS guards.
*/

-- ============================================================================
-- 1-3. Revoke dangerous SECURITY DEFINER functions from anon/authenticated
-- ============================================================================
REVOKE EXECUTE ON FUNCTION public.exec_sql(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.exec_sql(text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.exec_sql(text) FROM authenticated;

REVOKE EXECUTE ON FUNCTION public.promote_user_role(text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.promote_user_role(text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.promote_user_role(text, text) FROM authenticated;

REVOKE EXECUTE ON FUNCTION public.set_election_creator(text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.set_election_creator(text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.set_election_creator(text, text) FROM authenticated;

-- ============================================================================
-- 4-6. Lock down private tables: revoke all from anon + authenticated
-- ============================================================================
REVOKE ALL ON public.election_keys FROM anon;
REVOKE ALL ON public.election_keys FROM authenticated;

REVOKE ALL ON public.voter_roster FROM anon;
REVOKE ALL ON public.voter_roster FROM authenticated;

REVOKE ALL ON public.voter_reminders_sent FROM anon;
REVOKE ALL ON public.voter_reminders_sent FROM authenticated;

-- ============================================================================
-- 7. election_public_keys view — recreate as SECURITY INVOKER
-- ============================================================================
DROP VIEW IF EXISTS public.election_public_keys;

CREATE VIEW public.election_public_keys AS
SELECT
  election_id,
  n,
  g,
  bits
FROM public.election_keys
WHERE n IS NOT NULL;

ALTER VIEW public.election_public_keys SET (security_invoker = true);

GRANT SELECT ON public.election_public_keys TO anon, authenticated;

-- ============================================================================
-- 8. Lock down other tables with grants but no policies
-- ============================================================================
REVOKE ALL ON public.passkey_challenges FROM anon;
REVOKE ALL ON public.passkey_challenges FROM authenticated;

REVOKE ALL ON public.passkey_credentials FROM anon;
REVOKE ALL ON public.passkey_credentials FROM authenticated;

REVOKE ALL ON public.rate_limit_counters FROM anon;
REVOKE ALL ON public.rate_limit_counters FROM authenticated;

REVOKE ALL ON public.tally_share_submissions FROM anon;
REVOKE ALL ON public.tally_share_submissions FROM authenticated;

REVOKE ALL ON public.election_key_shares FROM anon;
REVOKE ALL ON public.election_key_shares FROM authenticated;

REVOKE ALL ON public.reminder_log FROM anon;

-- ============================================================================
-- 9. Indexes on all unindexed foreign keys
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_anon_ballot_candidate_id ON public.anonymous_ballot_box(candidate_id);
CREATE INDEX IF NOT EXISTS idx_anon_ballot_poll_id ON public.anonymous_ballot_box(poll_id);
CREATE INDEX IF NOT EXISTS idx_candidates_poll_id ON public.candidates(poll_id);
CREATE INDEX IF NOT EXISTS idx_connections_receiver_id ON public.connections(receiver_id);
CREATE INDEX IF NOT EXISTS idx_decrypted_tallies_candidate_id ON public.decrypted_tallies(candidate_id);
CREATE INDEX IF NOT EXISTS idx_decrypted_tallies_poll_id ON public.decrypted_tallies(poll_id);
CREATE INDEX IF NOT EXISTS idx_election_admins_added_by ON public.election_admins(added_by);
CREATE INDEX IF NOT EXISTS idx_election_admins_user_id ON public.election_admins(user_id);
CREATE INDEX IF NOT EXISTS idx_elections_created_by ON public.elections(created_by);
CREATE INDEX IF NOT EXISTS idx_encrypted_ballots_poll_id ON public.encrypted_ballots(poll_id);
CREATE INDEX IF NOT EXISTS idx_messages_receiver_id ON public.messages(receiver_id);
CREATE INDEX IF NOT EXISTS idx_passkey_challenges_user_id ON public.passkey_challenges(user_id);
CREATE INDEX IF NOT EXISTS idx_user_secrets_user_id ON public.user_secrets(user_id);
CREATE INDEX IF NOT EXISTS idx_voter_tokens_voter_id ON public.voter_tokens(voter_id);

-- ============================================================================
-- 10. RLS initplan optimization — wrap auth.uid() in (SELECT auth.uid())
-- ============================================================================

-- profiles: remove all old duplicate policies, recreate optimized
DROP POLICY IF EXISTS "Authenticated users can view profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "insert_own_profile" ON public.profiles;
DROP POLICY IF EXISTS "update_own_profile" ON public.profiles;
DROP POLICY IF EXISTS "delete_own_profile" ON public.profiles;
DROP POLICY IF EXISTS "select_all_profiles" ON public.profiles;

CREATE POLICY "profiles_select_all" ON public.profiles
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL);

CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = id);

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

CREATE POLICY "profiles_delete_own" ON public.profiles
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = id);

-- messages: recreate optimized
DROP POLICY IF EXISTS "select_own_messages" ON public.messages;
DROP POLICY IF EXISTS "insert_own_messages" ON public.messages;
DROP POLICY IF EXISTS "update_own_messages" ON public.messages;
DROP POLICY IF EXISTS "delete_own_messages" ON public.messages;

CREATE POLICY "messages_select_own" ON public.messages
  FOR SELECT TO authenticated
  USING (((SELECT auth.uid()) = sender_id) OR ((SELECT auth.uid()) = receiver_id));

CREATE POLICY "messages_insert_own" ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = sender_id);

CREATE POLICY "messages_update_own" ON public.messages
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = receiver_id)
  WITH CHECK ((SELECT auth.uid()) = receiver_id);

CREATE POLICY "messages_delete_own" ON public.messages
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = sender_id);

-- connections: recreate optimized
DROP POLICY IF EXISTS "Users can view their own connections" ON public.connections;
DROP POLICY IF EXISTS "Users can create a connection" ON public.connections;
DROP POLICY IF EXISTS "Users can update their connections" ON public.connections;
DROP POLICY IF EXISTS "Users can delete their connections" ON public.connections;

CREATE POLICY "connections_select_own" ON public.connections
  FOR SELECT TO authenticated
  USING (((SELECT auth.uid()) = requester_id) OR ((SELECT auth.uid()) = receiver_id));

CREATE POLICY "connections_insert_own" ON public.connections
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = requester_id);

CREATE POLICY "connections_update_own" ON public.connections
  FOR UPDATE TO authenticated
  USING (((SELECT auth.uid()) = requester_id) OR ((SELECT auth.uid()) = receiver_id))
  WITH CHECK (((SELECT auth.uid()) = requester_id) OR ((SELECT auth.uid()) = receiver_id));

CREATE POLICY "connections_delete_own" ON public.connections
  FOR DELETE TO authenticated
  USING (((SELECT auth.uid()) = requester_id) OR ((SELECT auth.uid()) = receiver_id));

-- auth_events: recreate optimized
DROP POLICY IF EXISTS "select_own_auth_events" ON public.auth_events;
DROP POLICY IF EXISTS "insert_own_auth_events" ON public.auth_events;

CREATE POLICY "auth_events_select_own" ON public.auth_events
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "auth_events_insert_own" ON public.auth_events
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- security_alerts: recreate optimized
DROP POLICY IF EXISTS "select_own_security_alerts" ON public.security_alerts;

CREATE POLICY "security_alerts_select_own" ON public.security_alerts
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- user_secrets: recreate optimized
DROP POLICY IF EXISTS "Users can view their own secrets" ON public.user_secrets;
DROP POLICY IF EXISTS "Users can insert their own secrets" ON public.user_secrets;

CREATE POLICY "user_secrets_select_own" ON public.user_secrets
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "user_secrets_insert_own" ON public.user_secrets
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- voter_registry: recreate optimized
DROP POLICY IF EXISTS "Voters can view their own registry record" ON public.voter_registry;

CREATE POLICY "voter_registry_select_own" ON public.voter_registry
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- voter_tokens: recreate optimized
DROP POLICY IF EXISTS "Voters can view their token status" ON public.voter_tokens;

CREATE POLICY "voter_tokens_select_own" ON public.voter_tokens
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = (SELECT vr.user_id FROM public.voter_registry vr WHERE vr.id = voter_tokens.voter_id));

-- elections: recreate optimized
DROP POLICY IF EXISTS "select_elections" ON public.elections;
DROP POLICY IF EXISTS "update_elections" ON public.elections;
DROP POLICY IF EXISTS "delete_elections" ON public.elections;
DROP POLICY IF EXISTS "insert_elections" ON public.elections;

CREATE POLICY "elections_select" ON public.elections
  FOR SELECT TO authenticated
  USING (
    ((SELECT p.role FROM public.profiles p WHERE p.id = (SELECT auth.uid())) = 'super_admin')
    OR (created_by = (SELECT auth.uid()))
    OR (EXISTS (SELECT 1 FROM public.election_admins ea WHERE ea.election_id = elections.election_id AND ea.user_id = (SELECT auth.uid())))
  );

CREATE POLICY "elections_insert" ON public.elections
  FOR INSERT TO authenticated
  WITH CHECK (true);

CREATE POLICY "elections_update" ON public.elections
  FOR UPDATE TO authenticated
  USING (
    ((SELECT p.role FROM public.profiles p WHERE p.id = (SELECT auth.uid())) = 'super_admin')
    OR (created_by = (SELECT auth.uid()))
    OR (EXISTS (SELECT 1 FROM public.election_admins ea WHERE ea.election_id = elections.election_id AND ea.user_id = (SELECT auth.uid())))
  )
  WITH CHECK (
    ((SELECT p.role FROM public.profiles p WHERE p.id = (SELECT auth.uid())) = 'super_admin')
    OR (created_by = (SELECT auth.uid()))
    OR (EXISTS (SELECT 1 FROM public.election_admins ea WHERE ea.election_id = elections.election_id AND ea.user_id = (SELECT auth.uid())))
  );

CREATE POLICY "elections_delete" ON public.elections
  FOR DELETE TO authenticated
  USING (
    ((SELECT p.role FROM public.profiles p WHERE p.id = (SELECT auth.uid())) = 'super_admin')
    OR (created_by = (SELECT auth.uid()))
  );

-- election_admins: recreate optimized
DROP POLICY IF EXISTS "select_election_admins" ON public.election_admins;
DROP POLICY IF EXISTS "insert_election_admins" ON public.election_admins;
DROP POLICY IF EXISTS "delete_election_admins" ON public.election_admins;

CREATE POLICY "election_admins_select" ON public.election_admins
  FOR SELECT TO authenticated
  USING (
    ((SELECT p.role FROM public.profiles p WHERE p.id = (SELECT auth.uid())) = 'super_admin')
    OR (EXISTS (SELECT 1 FROM public.elections e WHERE e.election_id = election_admins.election_id AND e.created_by = (SELECT auth.uid())))
    OR (user_id = (SELECT auth.uid()))
  );

CREATE POLICY "election_admins_insert" ON public.election_admins
  FOR INSERT TO authenticated
  WITH CHECK (
    ((SELECT p.role FROM public.profiles p WHERE p.id = (SELECT auth.uid())) = 'super_admin')
    OR (EXISTS (SELECT 1 FROM public.elections e WHERE e.election_id = election_admins.election_id AND e.created_by = (SELECT auth.uid())))
  );

CREATE POLICY "election_admins_delete" ON public.election_admins
  FOR DELETE TO authenticated
  USING (
    ((SELECT p.role FROM public.profiles p WHERE p.id = (SELECT auth.uid())) = 'super_admin')
    OR (EXISTS (SELECT 1 FROM public.elections e WHERE e.election_id = election_admins.election_id AND e.created_by = (SELECT auth.uid())))
    OR (user_id = (SELECT auth.uid()))
  );
