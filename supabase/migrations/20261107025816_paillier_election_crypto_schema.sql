/*
# Paillier Homomorphic Voting Schema

## Overview
Adds the cryptographic infrastructure for end-to-end verifiable,
homomorphic voting:
- Election key pairs (Paillier public key published to voters, private
  key stored securely for tally decryption only).
- Encrypted ballot ciphertexts (one Paillier ciphertext per candidate
  position, stored as a JSON array).
- Nullifier registry to prevent double-voting without linking identity
  to ballot choice.
- Decrypted tally results table (admin-only write).

## New Tables
1. `election_keys` — Paillier key pair per election. Public columns
   (n, g, bits) are readable by all voters. Private columns (lambda,
   mu) are restricted so only the service_role / admin can read them.
2. `encrypted_ballots` — Anonymous ballot storage. Stores the Paillier
   ciphertext vector, ZK validity proof, nullifier, commitment, and
   receipt hash. No voter identity is stored here.
3. `cast_nullifiers` — Deduplication table. A row is inserted when a
   voter casts a ballot. The nullifier is a hash, not the identity.
4. `decrypted_tallies` — Final decrypted aggregate per candidate.
   Written only by the admin edge function after election close.

## Security
- RLS enabled on all new tables.
- `election_keys`: public SELECT on (id, election_id, n, g, bits,
  created_at) so voters can encrypt. Private key columns (lambda, mu)
  have NO grant to anon/authenticated — only service_role can read them.
- `encrypted_ballots`: public INSERT (voters submit ballots) and public
  SELECT (audit ledger — anyone can verify a receipt hash exists).
- `cast_nullifiers`: public INSERT + SELECT (voters check if they've
  already voted via their nullifier). No UPDATE/DELETE.
- `decrypted_tallies`: public SELECT (results are public), no public
  INSERT (only the edge function with service_role writes results).

## Important Notes
1. The private key (lambda, mu) columns are never granted to anon or
   authenticated. Only service_role can access them, and service_role
   is only used inside edge functions.
2. The nullifier is a hash of (voter_secret || election_id). It is
   deterministic per voter per election, enabling double-vote prevention
   without storing the voter's identity with their ballot.
3. Individual ballots are NEVER decrypted. Only the homomorphic
   aggregate is decrypted, after the election closes.
*/

-- ── 1. Election Key Pairs ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS election_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id text NOT NULL,
  n text NOT NULL,
  g text NOT NULL,
  lambda text NOT NULL,
  mu text NOT NULL,
  bits int NOT NULL DEFAULT 2048,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(election_id)
);

ALTER TABLE election_keys ENABLE ROW LEVEL SECURITY;

-- Public can read only the public key columns (via a view below).
-- Direct table: only service_role gets full access.
GRANT SELECT ON election_keys TO service_role;

-- Public view exposing only the public key components
CREATE OR REPLACE VIEW election_public_keys AS
SELECT id, election_id, n, g, bits, created_at
FROM election_keys;

ALTER VIEW election_public_keys OWNER TO postgres;
GRANT SELECT ON election_public_keys TO anon, authenticated;

-- ── 2. Encrypted Ballots (Anonymous) ───────────────────────────────────────

CREATE TABLE IF NOT EXISTS encrypted_ballots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id text NOT NULL,
  poll_id uuid REFERENCES polls(id) ON DELETE CASCADE,
  ciphertexts jsonb NOT NULL,
  zk_proof jsonb NOT NULL,
  nullifier text NOT NULL,
  commitment text NOT NULL,
  receipt_hash text NOT NULL UNIQUE,
  tracker_code text NOT NULL,
  candidate_count int NOT NULL,
  cast_at timestamptz NOT NULL DEFAULT now(),
  verified boolean NOT NULL DEFAULT false
);

ALTER TABLE encrypted_ballots ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON encrypted_ballots TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON encrypted_ballots TO service_role;

DROP POLICY IF EXISTS "public_read_encrypted_ballots" ON encrypted_ballots;
CREATE POLICY "public_read_encrypted_ballots"
ON encrypted_ballots FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_encrypted_ballot" ON encrypted_ballots;
CREATE POLICY "anon_insert_encrypted_ballot"
ON encrypted_ballots FOR INSERT
TO anon, authenticated WITH CHECK (true);

-- Index for receipt lookups
CREATE INDEX IF NOT EXISTS idx_encrypted_ballots_receipt
ON encrypted_ballots (receipt_hash);

CREATE INDEX IF NOT EXISTS idx_encrypted_ballots_tracker
ON encrypted_ballots (tracker_code);

CREATE INDEX IF NOT EXISTS idx_encrypted_ballots_election
ON encrypted_ballots (election_id);

-- ── 3. Cast Nullifiers (Double-Vote Prevention) ────────────────────────────

CREATE TABLE IF NOT EXISTS cast_nullifiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id text NOT NULL,
  nullifier text NOT NULL,
  cast_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(election_id, nullifier)
);

ALTER TABLE cast_nullifiers ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON cast_nullifiers TO anon, authenticated;
GRANT SELECT, INSERT, DELETE ON cast_nullifiers TO service_role;

DROP POLICY IF EXISTS "public_read_nullifiers" ON cast_nullifiers;
CREATE POLICY "public_read_nullifiers"
ON cast_nullifiers FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_nullifier" ON cast_nullifiers;
CREATE POLICY "anon_insert_nullifier"
ON cast_nullifiers FOR INSERT
TO anon, authenticated WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_cast_nullifiers_lookup
ON cast_nullifiers (election_id, nullifier);

-- ── 4. Decrypted Tallies (Admin-Only Write, Public Read) ───────────────────

CREATE TABLE IF NOT EXISTS decrypted_tallies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id text NOT NULL,
  poll_id uuid REFERENCES polls(id) ON DELETE CASCADE,
  candidate_id uuid REFERENCES ballot_candidates(candidate_id) ON DELETE CASCADE,
  candidate_name text NOT NULL,
  party text,
  vote_count int NOT NULL,
  total_ballots int NOT NULL,
  decrypted_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE decrypted_tallies ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON decrypted_tallies TO anon, authenticated;
GRANT SELECT, INSERT, DELETE ON decrypted_tallies TO service_role;

DROP POLICY IF EXISTS "public_read_tallies" ON decrypted_tallies;
CREATE POLICY "public_read_tallies"
ON decrypted_tallies FOR SELECT
TO anon, authenticated USING (true);

-- ── 5. Function to check if a nullifier has already voted ───────────────────

CREATE OR REPLACE FUNCTION has_voted(election text, nul text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM cast_nullifiers
    WHERE election_id = election AND nullifier = nul
  );
$$;

REVOKE EXECUTE ON FUNCTION has_voted(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION has_voted(text, text) TO anon, authenticated;
