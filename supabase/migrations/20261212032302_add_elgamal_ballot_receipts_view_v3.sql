DROP VIEW IF EXISTS public.elgamal_ballot_receipts;

CREATE VIEW public.elgamal_ballot_receipts AS
SELECT
  receipt_hash,
  (upper(substr(receipt_hash, 1, 4)) || '-' || upper(substr(receipt_hash, 61, 4))) AS receipt_code,
  cast_at,
  verified
FROM public.elgamal_ballots;

GRANT SELECT ON public.elgamal_ballot_receipts TO anon, authenticated;