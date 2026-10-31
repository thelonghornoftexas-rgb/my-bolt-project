REVOKE EXECUTE ON FUNCTION public.cast_anonymous_vote(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cast_secure_ballot(uuid, text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_anonymous_voter_token(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_election_results(text) FROM PUBLIC, anon, authenticated;

ALTER FUNCTION public.cast_anonymous_vote(uuid, uuid, text) SET search_path = public;
ALTER FUNCTION public.cast_secure_ballot(uuid, text, text, uuid) SET search_path = public;
ALTER FUNCTION public.get_anonymous_voter_token(uuid, text) SET search_path = public;
ALTER FUNCTION public.get_election_results(text) SET search_path = public;
ALTER FUNCTION public.block_ballot_tampering() SET search_path = public;
ALTER FUNCTION public.generate_citation_hash(text) SET search_path = public;
