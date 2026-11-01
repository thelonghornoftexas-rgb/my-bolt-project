/*
# Fix live tally counting

1. Modified Functions
- `get_live_tally` now counts ballots using the ballot box's real `id` column. It previously referenced `ballot_id`, which does not exist, so every call failed and the live results page could not load.

2. Security
- No change to access. The function keeps its existing definition style and grants.

3. Notes
- Only the body of the counting expression changes. Return shape and contest filter are unchanged.
*/

CREATE OR REPLACE FUNCTION public.get_live_tally()
 RETURNS TABLE(candidate_id uuid, candidate_name text, party text, contest_name text, vote_count bigint)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;
