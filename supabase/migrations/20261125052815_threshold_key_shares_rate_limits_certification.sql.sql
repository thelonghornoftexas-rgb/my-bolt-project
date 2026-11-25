/*
# Threshold decryption, rate limiting, and election certification

1. New Tables
- `election_key_shares`: 5 Shamir secret-sharing pieces of the Paillier
  decryption key per election (3-of-5 threshold). Each row holds one share
  (share_index 1-5, share_value). The full private key is deleted from
  `election_keys` after splitting, so no single stored secret can decrypt.
- `tally_share_submissions`: trustee submissions at tally time. Each election
  admin may submit their share once; decryption requires >= 3 valid shares.
- `rate_limit_counters`: sliding-window counters used by the edge function to
  rate-limit ballot submission, roster lookups, tally, and roster upload.

2. Modified Tables
- `election_settings`: new columns `results_certified` (boolean, default
  false) and `certified_at` (timestamptz). Certification triggers the
  zero-retention purge of voter identity data.

3. Security
- All three new tables are service-role only: RLS enabled, no client policies,
  and privileges revoked from anon/authenticated. The browser can never read
  key shares, submissions, or rate-limit counters directly.
- `service_role` (used by the vote-tally edge function) gets full DML grants.

4. Notes
- No backfill of existing keys here: hosts run the "key ceremony" action in
  the admin dashboard, which splits the existing key into shares server-side.
*/

CREATE TABLE IF NOT EXISTS election_key_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id text NOT NULL,
  share_index integer NOT NULL CHECK (share_index BETWEEN 1 AND 5),
  share_value text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (election_id, share_index)
);

CREATE TABLE IF NOT EXISTS tally_share_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id text NOT NULL,
  submitted_by uuid NOT NULL,
  share_index integer NOT NULL CHECK (share_index BETWEEN 1 AND 5),
  share_value text NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (election_id, submitted_by)
);

CREATE TABLE IF NOT EXISTS rate_limit_counters (
  bucket text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  count integer NOT NULL DEFAULT 0
);

ALTER TABLE election_settings ADD COLUMN IF NOT EXISTS results_certified boolean NOT NULL DEFAULT false;
ALTER TABLE election_settings ADD COLUMN IF NOT EXISTS certified_at timestamptz;

ALTER TABLE election_key_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE tally_share_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limit_counters ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON election_key_shares FROM anon, authenticated;
REVOKE ALL ON tally_share_submissions FROM anon, authenticated;
REVOKE ALL ON rate_limit_counters FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON election_key_shares TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON tally_share_submissions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON rate_limit_counters TO service_role;
