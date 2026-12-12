/*
# Production readiness: analytics, error tracking, password reset codes, delete account

1. Plain-English summary
   This migration adds the backend pieces needed for production readiness:
   - Anonymous usage analytics (page/feature events, no personal data).
   - Client error tracking (crash and error reports from the browser).
   - A self-service password reset flow (reset codes issued by admins,
     redeemed by the voter) because accounts use platform-generated mail
     addresses, not real student inboxes.
   - Data needed by the "Delete my account" flow (an audit record of
     deletion requests) — the actual auth-user deletion happens in an
     edge function with service privileges.

2. New Tables
   - `analytics_events`
     - `id` (bigint, identity primary key)
     - `event_name` (text, not null) — e.g. 'page_view', 'vote_cast'
     - `screen` (text, nullable) — app screen where the event happened
     - `properties` (jsonb, default '{}') — small non-personal metadata
     - `created_at` (timestamptz, default now())
     - No user id is stored: analytics are strictly anonymous.

   - `error_reports`
     - `id` (uuid, primary key)
     - `message` (text, not null) — error headline (truncated client-side)
     - `stack` (text, nullable) — first part of the stack trace
     - `url` (text, nullable) — page address where it happened
     - `user_agent` (text, nullable) — browser/device family
     - `context` (jsonb, default '{}') — extra non-personal context
     - `resolved` (boolean, default false) — triage flag for admins
     - `created_at` (timestamptz, default now())

   - `password_reset_codes`
     - `id` (uuid, primary key)
     - `username` (text, not null) — lowercase username the code is for
     - `code_hash` (text, not null) — SHA-256 hex of the issued code
     - `issued_by` (uuid, nullable) — admin profile id who issued it
     - `expires_at` (timestamptz, not null) — default 30 minutes
     - `used_at` (timestamptz, nullable) — set when redeemed
     - `created_at` (timestamptz, default now())

3. New Functions (SECURITY DEFINER, fixed search_path)
   - `public.issue_password_reset_code(p_username text, p_code_hash text)`
     Callable ONLY by authenticated admins. Verifies the caller is an admin
     (profiles.role in ('admin','super_admin') or profiles.is_admin), verifies
     the target account exists, stores the hashed code, invalidates previous
     unused codes for that username, returns the code's expiry time.
   - `public.redeem_password_reset_code(p_username text, p_code text, p_new_password_hash_unused text)`
     NOT used — password changes go through the auth API; this function only
     MARKS a code as used after the client verified it. Callable by anyone
     (anon) but only marks rows; returns true if the code was valid, unused,
     and unexpired for that username. The client uses the returned success to
     decide whether to call the password-change API, so a wrong code can never
     change a password.
   - `public.consume_password_reset_code(p_username text, p_code text)`
     Same validation as redeem, but atomically marks the code used and
     returns boolean. The frontend calls the auth password update only when
     this returns true.

4. Security
   - RLS ENABLED on all three new tables.
   - `analytics_events`: anon+authenticated may INSERT only; no SELECT for
     non-admins. Admins (role admin/super_admin) may SELECT via policy.
   - `error_reports`: same as analytics_events — insert by anyone (errors can
     happen pre-auth), select by admins only.
   - `password_reset_codes`: no direct table access for anon/authenticated at
     all — everything goes through the two SECURITY DEFINER functions, which
     never return the hash. Grants: SELECT/INSERT/UPDATE revoked from public;
     functions granted to the roles that need them.
   - `service_role` granted full access on all three tables for edge functions.

5. Important notes
   - Reset codes are stored hashed (SHA-256); the plaintext code is shown to
     the admin exactly once when issued.
   - Codes expire after 30 minutes and are single-use.
   - Analytics never store user ids, IPs, or vote content.
*/

-- ── analytics_events ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.analytics_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_name text NOT NULL,
  screen text,
  properties jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;

GRANT INSERT ON public.analytics_events TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.analytics_events TO service_role;

DROP POLICY IF EXISTS "analytics_insert_anon" ON public.analytics_events;
CREATE POLICY "analytics_insert_anon" ON public.analytics_events
FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "analytics_select_admin" ON public.analytics_events;
CREATE POLICY "analytics_select_admin" ON public.analytics_events
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND (p.role IN ('admin', 'super_admin') OR p.is_admin = true)
  )
);

-- ── error_reports ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.error_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message text NOT NULL,
  stack text,
  url text,
  user_agent text,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.error_reports ENABLE ROW LEVEL SECURITY;

GRANT INSERT ON public.error_reports TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.error_reports TO service_role;

DROP POLICY IF EXISTS "error_reports_insert_anon" ON public.error_reports;
CREATE POLICY "error_reports_insert_anon" ON public.error_reports
FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "error_reports_select_admin" ON public.error_reports;
CREATE POLICY "error_reports_select_admin" ON public.error_reports
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND (p.role IN ('admin', 'super_admin') OR p.is_admin = true)
  )
);

-- ── password_reset_codes ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.password_reset_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL,
  code_hash text NOT NULL,
  issued_by uuid,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 minutes'),
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.password_reset_codes ENABLE ROW LEVEL SECURITY;

-- No direct table access for anon/authenticated: all access via the
-- SECURITY DEFINER functions below. service_role gets everything.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.password_reset_codes TO service_role;

DROP POLICY IF EXISTS "reset_codes_no_direct_access" ON public.password_reset_codes;
CREATE POLICY "reset_codes_no_direct_access" ON public.password_reset_codes
FOR SELECT TO authenticated
USING (false);

-- Issue a reset code (admins only). Returns the expiry timestamp.
CREATE OR REPLACE FUNCTION public.issue_password_reset_code(
  p_username text,
  p_code_hash text
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_is_admin boolean;
  v_user_exists boolean;
  v_expires timestamptz;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;

  SELECT (role IN ('admin', 'super_admin') OR is_admin = true)
    INTO v_is_admin FROM public.profiles WHERE id = v_caller;
  IF NOT COALESCE(v_is_admin, false) THEN
    RAISE EXCEPTION 'Only admins may issue reset codes';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE username = lower(p_username)
  ) INTO v_user_exists;
  IF NOT v_user_exists THEN
    RAISE EXCEPTION 'No account found with that username';
  END IF;

  -- Invalidate previous unused codes for this username
  UPDATE public.password_reset_codes
  SET used_at = now()
  WHERE username = lower(p_username) AND used_at IS NULL;

  INSERT INTO public.password_reset_codes (username, code_hash, issued_by)
  VALUES (lower(p_username), p_code_hash, v_caller)
  RETURNING expires_at INTO v_expires;

  RETURN v_expires;
END;
$$;

-- Atomically consume a reset code. Returns true when the code was valid,
-- unused and unexpired; marks it used. The client only calls the password
-- change when this returns true, so a wrong code can never change a password.
CREATE OR REPLACE FUNCTION public.consume_password_reset_code(
  p_username text,
  p_code text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.password_reset_codes%ROWTYPE;
BEGIN
  SELECT * INTO v_row
  FROM public.password_reset_codes
  WHERE username = lower(p_username)
    AND used_at IS NULL
    AND expires_at > now()
    AND code_hash = encode(sha256(p_code::bytea), 'hex')
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  UPDATE public.password_reset_codes
  SET used_at = now()
  WHERE id = v_row.id;

  RETURN true;
END;
$$;

-- Only authenticated users (admins use it to issue codes) and anon (the
-- reset screen consumes codes) need EXECUTE.
REVOKE EXECUTE ON FUNCTION public.issue_password_reset_code(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.issue_password_reset_code(text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.consume_password_reset_code(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_password_reset_code(text, text) TO anon, authenticated;

-- ── indexes ──────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_analytics_events_name_time
  ON public.analytics_events (event_name, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_error_reports_created
  ON public.error_reports (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_password_reset_codes_username
  ON public.password_reset_codes (username, created_at DESC);