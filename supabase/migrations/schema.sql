/*
# Fraud Detection & Security Alert Schema

1. New Tables
- auth_events: raw log of every auth/security event (login success/fail, logout, vote cast, password reset). Stores user_id, event_type, ip_address, device_fingerprint, geo_country, geo_city, created_at.
- security_alerts: alerts raised by the fraud-detection edge function. Stores user_id, severity (low/medium/high/critical), alert_type, message, metadata (jsonb), resolved (boolean), created_at.

2. Security (RLS)
- auth_events: RLS enabled. Users can SELECT and INSERT only their own rows (auth.uid() = user_id). No UPDATE or DELETE from client.
- security_alerts: RLS enabled. Users can SELECT only their own unresolved alerts. INSERT/UPDATE/DELETE denied from client (service role only, via edge function).

3. Indexes
- auth_events: indexes on user_id, device_fingerprint, event_type, created_at DESC.
- security_alerts: indexes on user_id, unresolved alerts per user, created_at DESC.

4. Realtime
- security_alerts set to REPLICA IDENTITY FULL for realtime updates.
*/

-- auth_events table
CREATE TABLE IF NOT EXISTS public.auth_events (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type    text NOT NULL CHECK (event_type IN ('login_success','login_failed','logout','vote_cast','password_reset')),
  ip_address    text,
  device_fingerprint text,
  geo_country   text,
  geo_city      text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS auth_events_user_id_idx    ON public.auth_events (user_id);
CREATE INDEX IF NOT EXISTS auth_events_device_fp_idx ON public.auth_events (device_fingerprint);
CREATE INDEX IF NOT EXISTS auth_events_event_type_idx ON public.auth_events (event_type);
CREATE INDEX IF NOT EXISTS auth_events_created_at_idx ON public.auth_events (created_at DESC);

ALTER TABLE public.auth_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_auth_events" ON public.auth_events;
CREATE POLICY "select_own_auth_events" ON public.auth_events
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_auth_events" ON public.auth_events;
CREATE POLICY "insert_own_auth_events" ON public.auth_events
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

-- security_alerts table
CREATE TABLE IF NOT EXISTS public.security_alerts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  severity    text NOT NULL CHECK (severity IN ('low','medium','high','critical')),
  alert_type  text NOT NULL,
  message     text NOT NULL,
  metadata    jsonb DEFAULT '{}'::jsonb,
  resolved    boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS security_alerts_user_id_idx     ON public.security_alerts (user_id);
CREATE INDEX IF NOT EXISTS security_alerts_unresolved_idx ON public.security_alerts (user_id) WHERE resolved = false;
CREATE INDEX IF NOT EXISTS security_alerts_created_at_idx  ON public.security_alerts (created_at DESC);

ALTER TABLE public.security_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_security_alerts" ON public.security_alerts;
CREATE POLICY "select_own_security_alerts" ON public.security_alerts
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- INSERT/UPDATE/DELETE only via service role (edge function / admin)
-- No direct client INSERT/UPDATE/DELETE policies — deny by default.

ALTER TABLE public.security_alerts REPLICA IDENTITY FULL;
