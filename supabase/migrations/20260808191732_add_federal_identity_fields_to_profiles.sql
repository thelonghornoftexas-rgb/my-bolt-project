/*
# Add Federal Identity Fields to Profiles

## Purpose
Extends the `profiles` table with fields required for the USWDS-style Official Identity Profile:
full legal name, agency/department ID, security clearance level, official title,
and a public key fingerprint for the Service & Verification Ledger.

## New Columns on `profiles`
1. `full_legal_name` (text, nullable) — The citizen's full legal name, displayed in the Official Identity Block.
2. `agency_id` (text, nullable) — Agency or department identifier (e.g., "DHS-74231").
3. `clearance_level` (text, nullable) — Security clearance level: one of 'Public Trust', 'Confidential', 'Secret', 'Top Secret'.
4. `official_title` (text, nullable) — Official role or title (e.g., "Election Integrity Officer").
5. `key_fingerprint` (text, nullable) — Public key fingerprint (SHA-256 hex) for the Verification Ledger.

## Security
- No RLS policy changes. Existing policies on `profiles` already allow authenticated users
  to SELECT all profiles and UPDATE their own row. The new columns are covered by those
  existing policies (column-level privileges are not restricted).

## Notes
1. All columns are nullable so existing profile rows remain valid.
2. `clearance_level` is free-text (not an enum constraint) to allow future expansion without a migration.
3. No destructive operations — only additive ALTER TABLE ADD COLUMN.
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'full_legal_name') THEN
    ALTER TABLE profiles ADD COLUMN full_legal_name text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'agency_id') THEN
    ALTER TABLE profiles ADD COLUMN agency_id text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'clearance_level') THEN
    ALTER TABLE profiles ADD COLUMN clearance_level text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'official_title') THEN
    ALTER TABLE profiles ADD COLUMN official_title text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'key_fingerprint') THEN
    ALTER TABLE profiles ADD COLUMN key_fingerprint text;
  END IF;
END $$;