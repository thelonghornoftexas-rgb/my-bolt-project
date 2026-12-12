/*
# Performance Indexes for Hot Query Paths

## Summary

Adds indexes for every column the app filters, joins, or sorts by in its
hottest queries, closing gaps left after the earlier index batch.

## New Indexes

1. `profiles(username)` — the directory search and "add collaborator by
   username" lookup filter on lower(username)/username.
2. `connections(requester_id)` — connection lists filter on requester OR
   receiver; only receiver was indexed before.
3. `messages(receiver_id, read)` — the unread-message badge counts rows by
   receiver + read flag.
4. `cast_nullifiers(election_id, nullifier)` — double-vote prevention checks
   this exact pair on every ballot cast.
5. `encrypted_ballots(election_id)` — tally decryption reads all ballots for
   one election.
6. `ranked_ballots(election_id)` — ranked ballot reads and turnout counts
   filter by election.
7. `voter_roster(election_id, voter_key)` — eligibility checks look up a
   voter key within one election.
8. `audit_log(sequence_number)` — the audit chain orders by sequence number.

All statements are idempotent (IF NOT EXISTS). No data is changed.
*/

CREATE INDEX IF NOT EXISTS idx_profiles_username ON public.profiles(username);
CREATE INDEX IF NOT EXISTS idx_connections_requester_id ON public.connections(requester_id);
CREATE INDEX IF NOT EXISTS idx_messages_receiver_read ON public.messages(receiver_id, read);
CREATE INDEX IF NOT EXISTS idx_cast_nullifiers_election_nullifier ON public.cast_nullifiers(election_id, nullifier);
CREATE INDEX IF NOT EXISTS idx_encrypted_ballots_election_id ON public.encrypted_ballots(election_id);
CREATE INDEX IF NOT EXISTS idx_ranked_ballots_election_id ON public.ranked_ballots(election_id);
CREATE INDEX IF NOT EXISTS idx_voter_roster_election_voter_key ON public.voter_roster(election_id, voter_key);
CREATE INDEX IF NOT EXISTS idx_audit_log_sequence ON public.audit_log(sequence_number);
