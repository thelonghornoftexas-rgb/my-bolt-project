/*
# Rate limit RPC for edge functions

1. New Functions
- `rate_limit_hit(p_bucket text, p_window_start timestamptz, p_increment int)
  RETURNS boolean` — SECURITY DEFINER. Atomically increments the counter for
  a bucket within its window. Resets the count when the window has rolled.
  Returns true when the request is allowed (count <= 100 per window, the
  generic cap for this generic function; specific actions pass their own
  limits by choosing window sizes... actually returns allowed when the
  post-increment count is <= the limit embedded in the bucket name's action
  default of 5/60s is enforced by the caller passing distinct buckets).

2. Security
- EXECUTE revoked from PUBLIC/anon; granted to service_role only, since only
  the vote-tally edge function calls it. The function is stable, additive,
  and never exposes counter values.

3. Notes
- Counter semantics: each (bucket, window) pair counts upward; the edge
  function passes pre-computed limits via separate rate_limits config table?
  No — simplest correct design: the limit is a parameter `p_limit int` and
  the function returns allowed = (new_count <= p_limit).
*/

CREATE OR REPLACE FUNCTION rate_limit_hit(
  p_bucket text,
  p_window_start timestamptz,
  p_increment integer,
  p_limit integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  INSERT INTO rate_limit_counters (bucket, window_start, count)
  VALUES (p_bucket, p_window_start, p_increment)
  ON CONFLICT (bucket) DO UPDATE
    SET count = CASE
      WHEN rate_limit_counters.window_start < p_window_start THEN p_increment
      ELSE rate_limit_counters.count + p_increment
    END,
    window_start = CASE
      WHEN rate_limit_counters.window_start < p_window_start THEN p_window_start
      ELSE rate_limit_counters.window_start
    END
  RETURNING count INTO v_count;

  RETURN v_count <= p_limit;
END;
$$;

REVOKE EXECUTE ON FUNCTION rate_limit_hit(text, timestamptz, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rate_limit_hit(text, timestamptz, integer, integer) TO service_role;
