/*
# Live Polling Tally & Ballot Insert Policy

## Overview
Enables the Votenandi voting app to:
1. Cast anonymous ballots (INSERT into `anonymous_ballot_box`).
2. Display a live polling bar graph by reading aggregated vote counts
   WITHOUT ever exposing individual ballot rows — ballot secrecy is preserved.

## 1. Security changes — RLS policies
### `anonymous_ballot_box`
- Existing SELECT policy (`USING (false)`) keeps individual ballots UNREADABLE
  through the standard API. This is intentional and unchanged — it protects
  voter secrecy.
- NEW INSERT policy: allows `anon` + `authenticated` to INSERT a ballot row.
  Ballots are submitted with only `candidate_id`, `precinct_id`, and
  `contest_name`. No voter identity is stored on a ballot, preserving anonymity.
- No UPDATE or DELETE policies — ballots are immutable once cast (append-only).

## 2. New SQL function — `get_live_tally()`
- SECURITY DEFINER function that bypasses RLS to COUNT ballots per candidate.
- Returns one row per candidate: `candidate_id`, `candidate_name`, `party`,
  `vote_count`, and `contest_name`.
- Joins `anonymous_ballot_box` → `ballot_candidates` so the app gets names
  alongside counts in a single round-trip.
- Granted EXECUTE to `anon` and `authenticated` so the anon-key frontend can
  call it via `.rpc('get_live_tally')`.
- This is the ONLY way the app can see counts — individual rows stay sealed.

## 3. Seed data
- Inserts a handful of additional sample ballots across all four candidates so
  the live bar graph shows a meaningful spread on first load (not a single bar).
- Uses ON CONFLICT DO NOTHING idempotency via a unique constraint is not
  possible here (no natural key), so seeding is guarded by a count check.

## 4. Index
- Adds an index on `anonymous_ballot_box.candidate_id` to speed up the tally.
*/

-- ── INSERT policy for casting ballots ──────────────────────────────────────
ALTER TABLE anonymous_ballot_box ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_insert_ballot" ON anonymous_ballot_box;
CREATE POLICY "anon_insert_ballot"
ON anonymous_ballot_box FOR INSERT
TO anon, authenticated
WITH CHECK (true);

-- ── Index for fast tally aggregation ───────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_ballot_box_candidate
ON anonymous_ballot_box (candidate_id);

-- ── Live tally function (SECURITY DEFINER bypasses RLS safely) ─────────────
DROP FUNCTION IF EXISTS get_live_tally();
CREATE OR REPLACE FUNCTION get_live_tally()
RETURNS TABLE (
  candidate_id uuid,
  candidate_name text,
  party text,
  contest_name text,
  vote_count bigint
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    bc.candidate_id,
    bc.candidate_name,
    bc.party::text AS party,
    bc.contest_name,
    COUNT(*)::bigint AS vote_count
  FROM ballot_candidates bc
  LEFT JOIN anonymous_ballot_box ab
    ON ab.candidate_id = bc.candidate_id
  WHERE bc.contest_name = 'Presidential Election'
  GROUP BY bc.candidate_id, bc.candidate_name, bc.party, bc.contest_name
  ORDER BY vote_count DESC;
$$;

GRANT EXECUTE ON FUNCTION get_live_tally() TO anon, authenticated;

-- ── Seed additional ballots so the bar graph is meaningful ─────────────────
-- Only seed if fewer than 10 ballots exist (idempotent-ish guard).
DO $$
DECLARE
  current_count integer;
  c_rep uuid;
  c_dem uuid;
  c_lib uuid;
  c_grn uuid;
BEGIN
  SELECT COUNT(*) INTO current_count FROM anonymous_ballot_box;

  IF current_count < 10 THEN
    SELECT candidate_id INTO c_rep FROM ballot_candidates WHERE candidate_name = 'John Smith';
    SELECT candidate_id INTO c_dem FROM ballot_candidates WHERE candidate_name = 'Jane Doe';
    SELECT candidate_id INTO c_lib FROM ballot_candidates WHERE candidate_name = 'Alex Rivera';
    SELECT candidate_id INTO c_grn FROM ballot_candidates WHERE candidate_name = 'Taylor Vance';

    -- Spread of sample votes
    INSERT INTO anonymous_ballot_box (precinct_id, contest_name, candidate_id) VALUES
      ('P-014', 'Presidential Election', c_rep),
      ('P-014', 'Presidential Election', c_rep),
      ('P-014', 'Presidential Election', c_dem),
      ('P-031', 'Presidential Election', c_rep),
      ('P-031', 'Presidential Election', c_lib),
      ('P-031', 'Presidential Election', c_dem),
      ('P-052', 'Presidential Election', c_grn),
      ('P-052', 'Presidential Election', c_rep),
      ('P-052', 'Presidential Election', c_dem);
  END IF;
END $$;
