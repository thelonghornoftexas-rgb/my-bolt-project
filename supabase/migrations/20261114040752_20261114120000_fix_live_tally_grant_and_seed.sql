/*
# Fix Live Tally Grant and Seed Sample Votes

## Problem
The `get_live_tally()` function was recreated via CREATE OR REPLACE in an
earlier migration but the EXECUTE grant to `anon` and `authenticated` was
not re-issued. The frontend calls this function via `.rpc('get_live_tally')`
with the anon key, so without the grant the call fails silently and the
live tally shows no data.

## Changes
1. Recreate `get_live_tally()` with the correct LEFT JOIN counting logic.
2. Re-grant EXECUTE to `anon` and `authenticated`.
3. Seed sample votes into `anonymous_ballot_box` (only if fewer than 5
   rows exist) so the live tally bar graph is not empty on first load.
   Votes are distributed across up to 4 candidates in the
   'Presidential Election' contest.

## Security
- No new tables. No policy changes. The function remains SECURITY DEFINER
  with search_path = public, matching its original definition.
- The seed insert uses the existing anon INSERT policy on
  `anonymous_ballot_box` (WITH CHECK true) — no policy change needed.
*/

-- 1. Recreate get_live_tally with proper counting
CREATE OR REPLACE FUNCTION public.get_live_tally()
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
    COUNT(ab.id)::bigint AS vote_count
  FROM ballot_candidates bc
  LEFT JOIN anonymous_ballot_box ab
    ON ab.candidate_id = bc.candidate_id
  WHERE bc.contest_name = 'Presidential Election'
  GROUP BY bc.candidate_id, bc.candidate_name, bc.party, bc.contest_name
  ORDER BY vote_count DESC;
$$;

-- 2. Re-grant EXECUTE (was missing after the last CREATE OR REPLACE)
GRANT EXECUTE ON FUNCTION public.get_live_tally() TO anon, authenticated;

-- 3. Seed sample votes so the live tally isn't empty
DO $$
DECLARE
  current_count integer;
  c1 uuid;
  c2 uuid;
  c3 uuid;
  c4 uuid;
BEGIN
  SELECT COUNT(*) INTO current_count FROM anonymous_ballot_box;

  IF current_count < 5 THEN
    SELECT candidate_id INTO c1 FROM ballot_candidates WHERE contest_name = 'Presidential Election' ORDER BY candidate_name LIMIT 1 OFFSET 0;
    SELECT candidate_id INTO c2 FROM ballot_candidates WHERE contest_name = 'Presidential Election' ORDER BY candidate_name LIMIT 1 OFFSET 1;
    SELECT candidate_id INTO c3 FROM ballot_candidates WHERE contest_name = 'Presidential Election' ORDER BY candidate_name LIMIT 1 OFFSET 2;
    SELECT candidate_id INTO c4 FROM ballot_candidates WHERE contest_name = 'Presidential Election' ORDER BY candidate_name LIMIT 1 OFFSET 3;

    IF c1 IS NOT NULL THEN
      INSERT INTO anonymous_ballot_box (contest_name, candidate_id) VALUES ('Presidential Election', c1);
      INSERT INTO anonymous_ballot_box (contest_name, candidate_id) VALUES ('Presidential Election', c1);
      INSERT INTO anonymous_ballot_box (contest_name, candidate_id) VALUES ('Presidential Election', c2);
      INSERT INTO anonymous_ballot_box (contest_name, candidate_id) VALUES ('Presidential Election', c3);
      INSERT INTO anonymous_ballot_box (contest_name, candidate_id) VALUES ('Presidential Election', c4);
      INSERT INTO anonymous_ballot_box (contest_name, candidate_id) VALUES ('Presidential Election', c2);
    END IF;
  END IF;
END $$;
