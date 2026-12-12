-- election_public_keys exposes ONLY public key material (n, g, bits,
-- elgamal_public_y). These are safe to publish: the private halves
-- (lambda, mu, elgamal_x) live in election_keys and are never selected.
-- The view runs with owner rights (security_invoker = false) so voters can
-- read the public key without any grant on the locked-down election_keys
-- table, while column selection guarantees private material stays unreachable.
CREATE OR REPLACE VIEW public.election_public_keys AS
SELECT election_id, n, g, bits, elgamal_public_y
FROM public.election_keys
WHERE n IS NOT NULL;

GRANT SELECT ON public.election_public_keys TO anon, authenticated;