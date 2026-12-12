/*
# Roster stats via secure database function (replaces flaky edge-function call)

1. Purpose
- The admin dashboard's roster turnout panel previously fetched its counts
  (eligible voters on the roster, ballots cast) by calling the vote-tally
  edge function over the network. That call failed with network-level
  "Failed to fetch" errors in the preview, showing zeros.
- This migration adds a secure Postgres function, `get_roster_stats`, that
  the signed-in admin's browser can call directly through the database API —
  one less network hop, no separate endpoint to fail.

2. New Functions
- `public.get_roster_stats(p_election_id text)`
  - Returns exactly one row: `eligible` (count of voter_roster rows for the
    election) and `ballots_cast` (count of cast_nullifiers rows for the
    election). Named ballots_cast because `cast` is a reserved SQL word.
  - SECURITY DEFINER so the counts work even though voter_roster itself is
    service-role only (no client grants).
  - Caller check inside the function: the current session must be a
    super admin or an admin of that election, otherwise it raises
    "Not authorized". The actor is always derived from auth.uid(), never
    from caller-supplied parameters.
  - Fixed `SET search_path = public` per security policy.

3. Security / Grants
- RLS is unchanged on voter_roster and cast_nullifiers (still service-role
  only for direct access).
- EXECUTE revoked from PUBLIC and anon; granted to authenticated only.
- No tables, columns, or existing policies are modified.
*/

CREATE OR REPLACE FUNCTION public.get_roster_stats(p_election_id text)
RETURNS TABLE (eligible bigint, ballots_cast bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() AND NOT public.is_election_admin(p_election_id) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN QUERY
  SELECT
    (SELECT count(*) FROM public.voter_roster vr WHERE vr.election_id = p_election_id),
    (SELECT count(*) FROM public.cast_nullifiers cn WHERE cn.election_id = p_election_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_roster_stats(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_roster_stats(text) TO authenticated;
