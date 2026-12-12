-- Public receipt ledger for ElGamal ballots. Exposes ONLY the receipt hash,
-- cast time, and verified flag — never the ciphertext, nullifier, or proof.
-- This is intentionally public: tracker codes are derived from the receipt
-- hash, and voters verify their ballot's existence through it.
CREATE OR REPLACE VIEW public.elgamal_ballot_receipts AS
SELECT receipt_hash, cast_at, verified
FROM public.elgamal_ballots;

GRANT SELECT ON public.elgamal_ballot_receipts TO anon, authenticated;