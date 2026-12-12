/*
# Expose ElGamal public key to voters + audit verifier helper

1. Purpose
- Voters' browsers need the election's ElGamal public key Y to encrypt
  ballots; auditors need to verify published tally proofs. Neither needs
  (or may see) the private key.

2. Modified Views
- `election_public_keys`: add `elgamal_public_y` so the browser can fetch
  it alongside the Paillier key. The view stays SELECT-only and never
  exposes elgamal_x (private) or lambda/mu.

3. New Functions
- `public.elgamal_audit_rows(p_election_id text)` — returns the ballot
  chain in order (c1, c2, receipt, prev_hash, chain_hash) for the
  tamper-evident chain audit. SECURITY DEFINER (the underlying
  elgamal_ballots table is service-role only) with a fixed search_path,
  and callable by anon + authenticated so any auditor can run the check.

4. Security
- No new tables. No policy changes on existing tables.
- elgamal_audit_rows: REVOKE from PUBLIC/anon then GRANT to anon,
  authenticated (intentionally public audit surface, read-only).
*/

CREATE OR REPLACE VIEW public.election_public_keys AS
SELECT election_id, n, g, bits, elgamal_public_y
FROM election_keys
WHERE (n IS NOT NULL);

ALTER VIEW public.election_public_keys SET (security_invoker = true);

GRANT SELECT ON public.election_public_keys TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.elgamal_audit_rows(p_election_id text)
RETURNS TABLE (
  c1 text,
  c2 text,
  receipt text,
  prev_hash text,
  chain_hash text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.c1, b.c2, b.receipt_hash, b.prev_hash, b.chain_hash
  FROM public.elgamal_ballots b
  WHERE b.election_id = p_election_id
  ORDER BY b.cast_at, b.id;
$$;

REVOKE EXECUTE ON FUNCTION public.elgamal_audit_rows(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.elgamal_audit_rows(text) TO anon, authenticated;
