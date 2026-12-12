/*
# ElGamal voting engine: ballot storage + public tally proofs

1. Purpose
- Integrates the Exponential ElGamal voting scheme with Chaum-Pedersen
  zero-knowledge proofs alongside the existing Paillier engine:
  - Every ballot slot carries a 0/1 ZK proof the server verifies BEFORE
    accepting the ballot (blocks vote stuffing).
  - Every published tally carries a public decryption proof any voter or
    auditor can verify (blocks a faked final count).
  - Ballots are stored in a SHA-256 hash chain so deletion, reordering, or
    editing of any stored ballot is detectable.

2. Modified Tables
- `election_keys`: three new nullable columns:
  - `elgamal_public_y` (text) — the election's ElGamal public key Y = G^x mod P.
  - `elgamal_x` (text) — the private key; erased when the threshold split runs.
  - `elgamal_key_split` (boolean, default false) — set true by the key ceremony.

3. New Tables
- `elgamal_ballots` — one row per cast ballot:
  - `election_id`, `poll_id`, `receipt_hash` (unique), `nullifier`
  - `candidate_index` (which candidate this ballot's one-hot vector selects)
  - `c1`, `c2` (ElGamal ciphertext of the selected slot), `zk_proof` (jsonb)
  - `prev_hash`, `chain_hash` (tamper-evident chain links)
  - `verified`, `cast_at`
  - Service-role only (written/read exclusively by the vote-tally function).
- `elgamal_tally_proofs` — one row per candidate per published tally:
  - `election_id`, `candidate_index`, `candidate_name`, `claimed_count`
  - `total_c1`, `total_c2` (homomorphic aggregates), `proof` (jsonb:
    decryption factor + Chaum-Pedersen commitment/challenge/response)
  - Publicly readable (anon + authenticated SELECT): every value is public
    by design — that is what makes the tally independently auditable.

4. Security
- RLS enabled on both new tables.
- `elgamal_ballots`: no client policies or grants — service-role only.
- `elgamal_tally_proofs`: SELECT-only policy for anon + authenticated.
- Existing tables, columns, and policies are otherwise untouched.
*/

ALTER TABLE election_keys ADD COLUMN IF NOT EXISTS elgamal_public_y text;
ALTER TABLE election_keys ADD COLUMN IF NOT EXISTS elgamal_x text;
ALTER TABLE election_keys ADD COLUMN IF NOT EXISTS elgamal_key_split boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.elgamal_ballots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id text NOT NULL,
  poll_id text,
  receipt_hash text NOT NULL UNIQUE,
  nullifier text NOT NULL,
  candidate_index integer NOT NULL,
  c1 text NOT NULL,
  c2 text NOT NULL,
  zk_proof jsonb NOT NULL,
  prev_hash text NOT NULL,
  chain_hash text NOT NULL,
  verified boolean NOT NULL DEFAULT true,
  cast_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_elgamal_ballots_election ON public.elgamal_ballots(election_id);
CREATE INDEX IF NOT EXISTS idx_elgamal_ballots_election_nullifier ON public.elgamal_ballots(election_id, nullifier);

ALTER TABLE public.elgamal_ballots ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.elgamal_ballots FROM anon, authenticated;
GRANT SELECT, INSERT ON public.elgamal_ballots TO service_role;

CREATE TABLE IF NOT EXISTS public.elgamal_tally_proofs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id text NOT NULL,
  candidate_index integer NOT NULL,
  candidate_name text,
  claimed_count integer NOT NULL,
  total_c1 text NOT NULL,
  total_c2 text NOT NULL,
  proof jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_elgamal_tally_proofs_election ON public.elgamal_tally_proofs(election_id);

ALTER TABLE public.elgamal_tally_proofs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.elgamal_tally_proofs FROM anon, authenticated;
GRANT SELECT ON public.elgamal_tally_proofs TO anon, authenticated;

DROP POLICY IF EXISTS "Anyone can read tally proofs" ON public.elgamal_tally_proofs;
CREATE POLICY "Anyone can read tally proofs"
ON public.elgamal_tally_proofs FOR SELECT
TO anon, authenticated
USING (true);
