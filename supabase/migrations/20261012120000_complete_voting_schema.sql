/*
# Complete Digital Voting Schema

## Overview
This migration adds all missing tables needed for a full-featured digital voting
application. The existing schema already covers: profiles, connections, messages,
anonymous_ballot_box, ballot_candidates, auth_events, and security_alerts.

## 1. New Tables

### elections
- Master record for each election (e.g., "2026 General Election").
- Tracks voting window (start/end), status (draft/open/closed/certified).

### precincts
- Master list of voting precincts with location metadata.

### ballot_measures
- Ballot questions that are NOT candidate races (e.g., bond initiatives).
- Supports yes/no and multi-option measures.

### measure_options
- The selectable options for a ballot measure (e.g., "Yes", "No").

### vote_receipts
- Cryptographic receipt issued to each voter after casting a ballot.
- Contains a random receipt_hash NOT linked to ballot content.
- One receipt per user per election.

### election_officials
- Designates which users are election officials/admins for a given election.

### audit_log
- Append-only audit trail for sensitive actions. Service role only.

### voter_eligibility
- Tracks whether a registered user is eligible to vote in a specific election.

### vote_verifications
- Public verification table. Anyone with a receipt hash can verify a ballot was counted.

### chat_conversations
- Groups messages into conversation threads for last-message previews and unread badges.

## 2. Security (RLS)
- elections, precincts, ballot_measures, measure_options, vote_verifications: public read.
- vote_receipts: authenticated read own + insert own.
- election_officials: authenticated read.
- audit_log: no client access (service role only).
- voter_eligibility: authenticated read own only.
- chat_conversations: authenticated read/insert/update where participant.

## 3. Functions/Triggers
- generate_vote_receipt(): SECURITY DEFINER that creates receipt hash + verification record.
- update_conversation_timestamp(): trigger on messages INSERT to maintain chat_conversations.
*/

-- ── Elections ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.elections (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title         text NOT NULL,
  description   text,
  start_date    timestamptz NOT NULL,
  end_date      timestamptz NOT NULL,
  status        text NOT NULL DEFAULT 'draft'
                CHECK (status IN ('draft','open','closed','certified')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_elections_status ON public.elections (status);
CREATE INDEX IF NOT EXISTS idx_elections_start  ON public.elections (start_date);
CREATE INDEX IF NOT EXISTS idx_elections_end    ON public.elections (end_date);

ALTER TABLE public.elections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_elections" ON public.elections;
CREATE POLICY "public_read_elections"
  ON public.elections FOR SELECT
  TO anon, authenticated USING (true);

-- ── Precincts ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.precincts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  precinct_code text UNIQUE NOT NULL,
  name          text NOT NULL,
  state         text NOT NULL,
  county        text,
  address       text,
  latitude      double precision,
  longitude     double precision,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_precincts_code ON public.precincts (precinct_code);

ALTER TABLE public.precincts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_precincts" ON public.precincts;
CREATE POLICY "public_read_precincts"
  ON public.precincts FOR SELECT
  TO anon, authenticated USING (true);

-- ── Ballot Measures (non-candidate questions) ────────────────────────────────

CREATE TABLE IF NOT EXISTS public.ballot_measures (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id   uuid NOT NULL REFERENCES public.elections(id) ON DELETE CASCADE,
  title         text NOT NULL,
  description   text,
  measure_type  text NOT NULL DEFAULT 'yes_no'
                CHECK (measure_type IN ('yes_no','multi_choice','approval')),
  precinct_scope text,
  display_order integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_measures_election ON public.ballot_measures (election_id);
CREATE INDEX IF NOT EXISTS idx_measures_type     ON public.ballot_measures (measure_type);

ALTER TABLE public.ballot_measures ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_ballot_measures" ON public.ballot_measures;
CREATE POLICY "public_read_ballot_measures"
  ON public.ballot_measures FOR SELECT
  TO anon, authenticated USING (true);

-- ── Measure Options ───────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.measure_options (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  measure_id    uuid NOT NULL REFERENCES public.ballot_measures(id) ON DELETE CASCADE,
  label         text NOT NULL,
  display_order integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_measure_options_measure ON public.measure_options (measure_id);
CREATE INDEX IF NOT EXISTS idx_measure_options_order   ON public.measure_options (display_order);

ALTER TABLE public.measure_options ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_measure_options" ON public.measure_options;
CREATE POLICY "public_read_measure_options"
  ON public.measure_options FOR SELECT
  TO anon, authenticated USING (true);

-- ── Vote Receipts ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.vote_receipts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  election_id   uuid NOT NULL REFERENCES public.elections(id) ON DELETE CASCADE,
  receipt_hash  text NOT NULL UNIQUE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, election_id)
);

CREATE INDEX IF NOT EXISTS idx_receipts_user      ON public.vote_receipts (user_id);
CREATE INDEX IF NOT EXISTS idx_receipts_election  ON public.vote_receipts (election_id);
CREATE INDEX IF NOT EXISTS idx_receipts_hash      ON public.vote_receipts (receipt_hash);

ALTER TABLE public.vote_receipts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_receipts" ON public.vote_receipts;
CREATE POLICY "select_own_receipts"
  ON public.vote_receipts FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_receipt" ON public.vote_receipts;
CREATE POLICY "insert_own_receipt"
  ON public.vote_receipts FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

-- ── Public Vote Verifications ─────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.vote_verifications (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_hash  text NOT NULL UNIQUE,
  election_id   uuid NOT NULL REFERENCES public.elections(id) ON DELETE CASCADE,
  verified      boolean NOT NULL DEFAULT true,
  verified_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_verifications_hash ON public.vote_verifications (receipt_hash);

ALTER TABLE public.vote_verifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_verifications" ON public.vote_verifications;
CREATE POLICY "public_read_verifications"
  ON public.vote_verifications FOR SELECT
  TO anon, authenticated USING (true);

-- ── Election Officials ────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.election_officials (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id   uuid NOT NULL REFERENCES public.elections(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role          text NOT NULL DEFAULT 'admin'
                CHECK (role IN ('admin','auditor')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE(election_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_officials_election ON public.election_officials (election_id);
CREATE INDEX IF NOT EXISTS idx_officials_user     ON public.election_officials (user_id);

ALTER TABLE public.election_officials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read_election_officials" ON public.election_officials;
CREATE POLICY "read_election_officials"
  ON public.election_officials FOR SELECT
  TO authenticated USING (true);

-- ── Audit Log (service-role only) ─────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.audit_log (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id   uuid REFERENCES public.elections(id) ON DELETE SET NULL,
  user_id       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action_type   text NOT NULL,
  description   text,
  metadata      jsonb DEFAULT '{}'::jsonb,
  ip_address    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_election ON public.audit_log (election_id);
CREATE INDEX IF NOT EXISTS idx_audit_action   ON public.audit_log (action_type);
CREATE INDEX IF NOT EXISTS idx_audit_created  ON public.audit_log (created_at DESC);

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log REPLICA IDENTITY FULL;

-- ── Voter Eligibility ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.voter_eligibility (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  election_id   uuid NOT NULL REFERENCES public.elections(id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'eligible'
                CHECK (status IN ('eligible','voted','ineligible')),
  registered_at timestamptz NOT NULL DEFAULT now(),
  voted_at      timestamptz,
  UNIQUE(user_id, election_id)
);

CREATE INDEX IF NOT EXISTS idx_eligibility_user      ON public.voter_eligibility (user_id);
CREATE INDEX IF NOT EXISTS idx_eligibility_election  ON public.voter_eligibility (election_id);
CREATE INDEX IF NOT EXISTS idx_eligibility_status    ON public.voter_eligibility (status);

ALTER TABLE public.voter_eligibility ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_eligibility" ON public.voter_eligibility;
CREATE POLICY "select_own_eligibility"
  ON public.voter_eligibility FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

-- ── Chat Conversations ────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.chat_conversations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_a   uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  participant_b   uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE(participant_a, participant_b),
  CHECK (participant_a <> participant_b)
);

CREATE INDEX IF NOT EXISTS idx_conv_participant_a ON public.chat_conversations (participant_a);
CREATE INDEX IF NOT EXISTS idx_conv_participant_b ON public.chat_conversations (participant_b);
CREATE INDEX IF NOT EXISTS idx_conv_last_message  ON public.chat_conversations (last_message_at DESC);

ALTER TABLE public.chat_conversations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_conversations" ON public.chat_conversations;
CREATE POLICY "select_own_conversations"
  ON public.chat_conversations FOR SELECT
  TO authenticated
  USING (auth.uid() = participant_a OR auth.uid() = participant_b);

DROP POLICY IF EXISTS "insert_own_conversation" ON public.chat_conversations;
CREATE POLICY "insert_own_conversation"
  ON public.chat_conversations FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = participant_a OR auth.uid() = participant_b);

DROP POLICY IF EXISTS "update_own_conversation" ON public.chat_conversations;
CREATE POLICY "update_own_conversation"
  ON public.chat_conversations FOR UPDATE
  TO authenticated
  USING (auth.uid() = participant_a OR auth.uid() = participant_b)
  WITH CHECK (auth.uid() = participant_a OR auth.uid() = participant_b);

-- ── SECURITY DEFINER: Generate vote receipt ───────────────────────────────────

CREATE OR REPLACE FUNCTION public.generate_vote_receipt(
  p_user_id      uuid,
  p_election_id  uuid
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hash     text;
  v_exists   boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM vote_receipts
    WHERE user_id = p_user_id AND election_id = p_election_id
  ) INTO v_exists;

  IF v_exists THEN
    SELECT receipt_hash INTO v_hash
    FROM vote_receipts
    WHERE user_id = p_user_id AND election_id = p_election_id;
    RETURN v_hash;
  END IF;

  v_hash := encode(gen_random_bytes(32), 'hex');

  INSERT INTO vote_receipts (user_id, election_id, receipt_hash)
  VALUES (p_user_id, p_election_id, v_hash);

  INSERT INTO vote_verifications (receipt_hash, election_id, verified, verified_at)
  VALUES (v_hash, p_election_id, true, now());

  UPDATE voter_eligibility
  SET status = 'voted', voted_at = now()
  WHERE user_id = p_user_id AND election_id = p_election_id;

  RETURN v_hash;
END;
$$;

GRANT EXECUTE ON FUNCTION public.generate_vote_receipt(uuid, uuid) TO authenticated;

-- ── Trigger: Update chat conversation on new message ──────────────────────────

CREATE OR REPLACE FUNCTION public.update_conversation_timestamp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_a uuid;
  v_b uuid;
BEGIN
  v_a := LEAST(NEW.sender_id, NEW.receiver_id);
  v_b := GREATEST(NEW.sender_id, NEW.receiver_id);

  INSERT INTO chat_conversations (participant_a, participant_b, last_message_at)
  VALUES (v_a, v_b, NEW.created_at)
  ON CONFLICT (participant_a, participant_b)
  DO UPDATE SET last_message_at = EXCLUDED.last_message_at;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_update_conversation ON public.messages;
CREATE TRIGGER trg_update_conversation
  AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.update_conversation_timestamp();

-- ── Enable realtime on new tables ─────────────────────────────────────────────

ALTER PUBLICATION supabase_realtime ADD TABLE public.elections;
ALTER PUBLICATION supabase_realtime ADD TABLE public.ballot_measures;
ALTER PUBLICATION supabase_realtime ADD TABLE public.vote_verifications;
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_conversations;
ALTER PUBLICATION supabase_realtime ADD TABLE public.voter_eligibility;

-- ── Seed: Default election and precincts ──────────────────────────────────────

DO $$
DECLARE
  v_election_id uuid;
BEGIN
  INSERT INTO elections (title, description, start_date, end_date, status)
  VALUES (
    '2026 General Election',
    'Federal, state, and local offices including the Presidential Election.',
    '2026-10-01T06:00:00Z',
    '2026-11-04T23:59:59Z',
    'open'
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_election_id;

  IF v_election_id IS NULL THEN
    SELECT id INTO v_election_id FROM elections ORDER BY created_at LIMIT 1;
  END IF;

  INSERT INTO precincts (precinct_code, name, state, county, address)
  VALUES
    ('P-014', 'Precinct 14 — Riverside', 'FL', 'Miami-Dade', '1234 Riverside Dr, Miami, FL'),
    ('P-031', 'Precinct 31 — Downtown',  'FL', 'Miami-Dade', '5678 Downtown Blvd, Miami, FL'),
    ('P-052', 'Precinct 52 — Coral Gables', 'FL', 'Miami-Dade', '910 Coral Way, Coral Gables, FL')
  ON CONFLICT (precinct_code) DO NOTHING;

  INSERT INTO ballot_measures (election_id, title, description, measure_type, display_order)
  VALUES
    (v_election_id, 'State Bond Initiative', 'Shall the state authorize $2 billion in general obligation bonds for infrastructure improvements?', 'yes_no', 10)
  ON CONFLICT DO NOTHING;

  INSERT INTO measure_options (measure_id, label, display_order)
  SELECT id, 'Yes', 1 FROM ballot_measures WHERE title = 'State Bond Initiative'
  ON CONFLICT DO NOTHING;
  INSERT INTO measure_options (measure_id, label, display_order)
  SELECT id, 'No', 2 FROM ballot_measures WHERE title = 'State Bond Initiative'
  ON CONFLICT DO NOTHING;
END $$;
