/*
# Student Election Upgrade: RCV, Eligibility Rosters, Segments, Tiers

Purely additive — no existing table, column, or policy is modified or dropped.
Existing single-choice Paillier elections continue to work unchanged.

New tables:
- election_settings: per-election config (voting mode, eligibility, tier, cap)
- voter_roster: uploaded eligible voters (service-role only, no anon access)
- voter_reminders_sent: dedup tracking for reminders (service-role only)
- ballot_races: optional sub-races with segment restrictions
- ranked_ballots: anonymous ranked-choice ballots (receipt-keyed)
- reminder_log: counts only, no recipient identities
*/

-- ── 1. Election settings ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS election_settings (
  election_id      text PRIMARY KEY,
  voting_mode      text NOT NULL DEFAULT 'standard'
                   CHECK (voting_mode IN ('standard','ranked_choice')),
  eligibility_mode text NOT NULL DEFAULT 'open'
                   CHECK (eligibility_mode IN ('open','domain','roster')),
  allowed_domain   text,
  tier             text NOT NULL DEFAULT 'free'
                   CHECK (tier IN ('free','pro','campus')),
  max_voters       int,
  roster_wiped     boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE election_settings ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON election_settings TO anon, authenticated;

DROP POLICY IF EXISTS "public_read_election_settings" ON election_settings;
CREATE POLICY "public_read_election_settings"
  ON election_settings FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_election_settings" ON election_settings;
CREATE POLICY "anon_insert_election_settings"
  ON election_settings FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_election_settings" ON election_settings;
CREATE POLICY "anon_update_election_settings"
  ON election_settings FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

-- ── 2. Voter roster (service-role only — no anon/authenticated grants) ────────

CREATE TABLE IF NOT EXISTS voter_roster (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id text NOT NULL,
  voter_key   text NOT NULL,
  segment     text,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (election_id, voter_key)
);

CREATE INDEX IF NOT EXISTS idx_voter_roster_election ON voter_roster (election_id);

ALTER TABLE voter_roster ENABLE ROW LEVEL SECURITY;

GRANT ALL ON voter_roster TO service_role;

-- ── 2b. Reminder tracking (service-role only) ─────────────────────────────────

CREATE TABLE IF NOT EXISTS voter_reminders_sent (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id text NOT NULL,
  voter_key   text NOT NULL,
  reminded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (election_id, voter_key)
);

CREATE INDEX IF NOT EXISTS idx_reminders_sent_election ON voter_reminders_sent (election_id);

ALTER TABLE voter_reminders_sent ENABLE ROW LEVEL SECURITY;

GRANT ALL ON voter_reminders_sent TO service_role;

-- ── 3. Ballot races (sub-races with optional segment restriction) ─────────────

CREATE TABLE IF NOT EXISTS ballot_races (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id   text NOT NULL,
  title         text NOT NULL,
  segment_tag   text,
  display_order int NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE ballot_races ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON ballot_races TO anon, authenticated;
GRANT DELETE ON ballot_races TO service_role;

DROP POLICY IF EXISTS "public_read_ballot_races" ON ballot_races;
CREATE POLICY "public_read_ballot_races"
  ON ballot_races FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_ballot_races" ON ballot_races;
CREATE POLICY "anon_insert_ballot_races"
  ON ballot_races FOR INSERT
  TO anon, authenticated WITH CHECK (true);

-- ── 4. Ranked ballots (anonymous, receipt-keyed) ──────────────────────────────

CREATE TABLE IF NOT EXISTS ranked_ballots (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id  text NOT NULL,
  receipt_hash text NOT NULL UNIQUE,
  rankings     jsonb NOT NULL,
  cast_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ranked_ballots_election ON ranked_ballots (election_id);

ALTER TABLE ranked_ballots ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON ranked_ballots TO anon, authenticated;

DROP POLICY IF EXISTS "public_read_ranked_ballots" ON ranked_ballots;
CREATE POLICY "public_read_ranked_ballots"
  ON ranked_ballots FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_ranked_ballot" ON ranked_ballots;
CREATE POLICY "anon_insert_ranked_ballot"
  ON ranked_ballots FOR INSERT
  TO anon, authenticated WITH CHECK (true);

-- ── 5. Reminder log (counts only, no identities) ──────────────────────────────

CREATE TABLE IF NOT EXISTS reminder_log (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id    text NOT NULL,
  reminded_count int NOT NULL DEFAULT 0,
  triggered_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE reminder_log ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON reminder_log TO anon, authenticated;
GRANT INSERT ON reminder_log TO service_role;

DROP POLICY IF EXISTS "public_read_reminder_log" ON reminder_log;
CREATE POLICY "public_read_reminder_log"
  ON reminder_log FOR SELECT
  TO anon, authenticated USING (true);
