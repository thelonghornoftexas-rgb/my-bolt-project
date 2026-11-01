DROP POLICY IF EXISTS "anon_insert_ballot" ON anonymous_ballot_box;
CREATE POLICY "anon_insert_ballot"
ON anonymous_ballot_box FOR INSERT
TO anon, authenticated
WITH CHECK (true);