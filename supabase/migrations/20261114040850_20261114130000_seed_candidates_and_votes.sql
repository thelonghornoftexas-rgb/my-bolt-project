/*
# Seed Candidates and Sample Votes

## Problem
Both `ballot_candidates` and `candidates` tables are empty. The
`anonymous_ballot_box` table is also empty. The live tally shows
nothing because there are no candidates to display and no votes counted.

The `anonymous_ballot_box.candidate_id` has a foreign key to
`candidates.id` (not `ballot_candidates.candidate_id`), so we must
insert into `candidates` first, reuse those IDs in `ballot_candidates`,
then insert votes into `anonymous_ballot_box` referencing those IDs.

## Changes
1. Insert 4 candidates into `candidates` (referenced by ballot box FK).
2. Insert the same 4 candidates into `ballot_candidates` using the
   same UUIDs, so the app can display them and the live tally join works.
3. Insert 8 sample votes into `anonymous_ballot_box` spread across
   the 4 candidates so the live tally bar graph shows meaningful data.

## Security
- No schema changes. Uses existing tables, constraints, and policies.
- All inserts respect foreign key constraints.
- Sample votes are anonymous (no voter identity attached).
*/

DO $$
DECLARE
  active_poll_id uuid;
  c1 uuid;
  c2 uuid;
  c3 uuid;
  c4 uuid;
  candidate_count integer;
  vote_count integer;
BEGIN
  SELECT id INTO active_poll_id FROM polls WHERE status = 'active' LIMIT 1;
  SELECT COUNT(*) INTO candidate_count FROM ballot_candidates;
  SELECT COUNT(*) INTO vote_count FROM anonymous_ballot_box;

  IF candidate_count = 0 AND active_poll_id IS NOT NULL THEN
    -- Insert into candidates one at a time to capture each ID
    INSERT INTO candidates (poll_id, name, description) VALUES
      (active_poll_id, 'Jane Doe', 'Champion of student welfare and cafeteria reform.')
    RETURNING id INTO c1;

    INSERT INTO candidates (poll_id, name, description) VALUES
      (active_poll_id, 'John Smith', 'Advocate for fiscal responsibility and streamlined school events.')
    RETURNING id INTO c2;

    INSERT INTO candidates (poll_id, name, description) VALUES
      (active_poll_id, 'Alex Rivera', 'Defending individual student freedoms and minimal administration.')
    RETURNING id INTO c3;

    INSERT INTO candidates (poll_id, name, description) VALUES
      (active_poll_id, 'Taylor Vance', 'Leading the charge on campus sustainability and eco-friendly policies.')
    RETURNING id INTO c4;

    -- Insert into ballot_candidates using same IDs so the live tally join works
    INSERT INTO ballot_candidates (candidate_id, candidate_name, party, contest_name, precinct_scope, description) VALUES
      (c1, 'Jane Doe', 'Democratic'::political_party, 'Presidential Election', 'all', 'Champion of student welfare and cafeteria reform.'),
      (c2, 'John Smith', 'Republican'::political_party, 'Presidential Election', 'all', 'Advocate for fiscal responsibility and streamlined school events.'),
      (c3, 'Alex Rivera', 'Libertarian'::political_party, 'Presidential Election', 'all', 'Defending individual student freedoms and minimal administration.'),
      (c4, 'Taylor Vance', 'Green'::political_party, 'Presidential Election', 'all', 'Leading the charge on campus sustainability and eco-friendly policies.');

    -- Insert sample votes if ballot box is nearly empty
    IF vote_count < 5 THEN
      INSERT INTO anonymous_ballot_box (poll_id, candidate_id, receipt_hash) VALUES
        (active_poll_id, c1, md5(random()::text || clock_timestamp()::text || '1')),
        (active_poll_id, c1, md5(random()::text || clock_timestamp()::text || '2')),
        (active_poll_id, c1, md5(random()::text || clock_timestamp()::text || '3')),
        (active_poll_id, c2, md5(random()::text || clock_timestamp()::text || '4')),
        (active_poll_id, c2, md5(random()::text || clock_timestamp()::text || '5')),
        (active_poll_id, c3, md5(random()::text || clock_timestamp()::text || '6')),
        (active_poll_id, c4, md5(random()::text || clock_timestamp()::text || '7')),
        (active_poll_id, c2, md5(random()::text || clock_timestamp()::text || '8'));
    END IF;
  END IF;
END $$;
