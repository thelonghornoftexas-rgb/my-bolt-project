/*
# Immutable Audit Log + ZKP Ballot Columns

## Purpose
Creates a tamper-evident, hash-chained audit log table for logging
administrative actions and encrypted tally states. Also adds ZKP
(Zero-Knowledge Proof) and receipt columns to the existing
anonymous_ballot_box table.

## New Tables
1. `audit_log` — append-only hash-chained log of all administrative
   actions, ballot events, and tally states. Each entry's hash
   references the previous entry's hash, forming a tamper-evident chain.

## Modified Tables
1. `anonymous_ballot_box` — added columns:
   - `nullifier` (text, unique): ZK nullifier to prevent double-voting
   - `zk_commitment` (text): public commitment for the voter
   - `zk_proof` (jsonb): serialized zero-knowledge proof
   - `merkle_root` (text): Merkle tree root at time of submission
   - `receipt_code` (text): short tracker code for voter verification

## Security
- RLS enabled on `audit_log`.
- Only `authenticated` role can read audit logs.
- Only `service_role` (edge functions) can insert audit entries.
- No UPDATE or DELETE on audit_log (enforced by policy + column privileges).
- The `anonymous_ballot_box` new columns inherit existing RLS policies.

## Notes
1. The audit_log uses a sequence_number + prev_hash chain for tamper detection.
2. The nullifier on anonymous_ballot_box has a unique constraint to prevent
   the same voter from casting two ballots in the same election.
3. All new columns on anonymous_ballot_box are nullable for backward
   compatibility with existing rows.
*/

-- ── 1. Audit Log Table ─────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL,
  actor text NOT NULL,
  detail text NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb,
  prev_hash text NOT NULL,
  entry_hash text NOT NULL,
  sequence_number integer NOT NULL,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;

-- Only authenticated users can read audit logs (read-only)
GRANT SELECT ON audit_log TO authenticated;

-- Only service_role can insert (via edge functions)
GRANT INSERT ON audit_log TO service_role;

-- No UPDATE or DELETE grants — the table is append-only by design.

DROP POLICY IF EXISTS "Authenticated can read audit_log" ON audit_log;
CREATE POLICY "Authenticated can read audit_log"
ON audit_log FOR SELECT
TO authenticated USING (true);

-- No INSERT/UPDATE/DELETE policies for authenticated/anon — only service_role
-- can insert (it bypasses RLS), and nobody can update or delete.

-- Index for chain verification queries
CREATE INDEX IF NOT EXISTS idx_audit_log_sequence ON audit_log(sequence_number);
CREATE INDEX IF NOT EXISTS idx_audit_log_action ON audit_log(action);
CREATE INDEX IF NOT EXISTS idx_audit_log_created ON audit_log(created_at);

-- ── 2. ZKP Columns on anonymous_ballot_box ────────────────────────────

ALTER TABLE anonymous_ballot_box
  ADD COLUMN IF NOT EXISTS nullifier text,
  ADD COLUMN IF NOT EXISTS zk_commitment text,
  ADD COLUMN IF NOT EXISTS zk_proof jsonb,
  ADD COLUMN IF NOT EXISTS merkle_root text,
  ADD COLUMN IF NOT EXISTS receipt_code text;

-- Unique constraint on nullifier prevents double-voting
CREATE UNIQUE INDEX IF NOT EXISTS idx_ballot_nullifier
  ON anonymous_ballot_box(nullifier)
  WHERE nullifier IS NOT NULL;

-- Index for receipt lookups
CREATE INDEX IF NOT EXISTS idx_ballot_receipt_code
  ON anonymous_ballot_box(receipt_code)
  WHERE receipt_code IS NOT NULL;
