/*
# Add SSO (Single Sign-On) support to election settings

1. Purpose
   High school students increasingly use Google Workspace for Education accounts
   (e.g. student@school.edu). This migration lets an election organizer enable
   Google SSO for their election so voters can sign in with their school-issued
   Google account instead of creating a separate CivicPulse username/password.

2. New Columns on `election_settings`
   - `sso_enabled` (boolean, default false) — when true, the voter login screen
     shows a "Sign in with Google" button alongside the existing username/password
     and fingerprint options.
   - `sso_provider` (text, default null) — which SSO provider is active.
     Currently 'google' is the only supported value. Null means SSO is off.

3. Security
   - No new tables. RLS already exists on `election_settings` from prior migrations.
   - The new columns are read by the anon/authenticated roles through the existing
     SELECT policy, and written by authenticated admins through the existing
     UPDATE policy. No additional policies or grants are needed — the existing
     grants already cover the new columns.
   - SSO authentication itself is handled by Supabase Auth's built-in OAuth provider
     (google), which stores the user in `auth.users` just like email/password users.
     No custom auth tables are created.

4. Notes
   - Idempotent: uses DO $$ ... IF NOT EXISTS ... END $$ guards.
   - Safe to re-run.
*/

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'election_settings' AND column_name = 'sso_enabled'
  ) THEN
    ALTER TABLE election_settings ADD COLUMN sso_enabled boolean NOT NULL DEFAULT false;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'election_settings' AND column_name = 'sso_provider'
  ) THEN
    ALTER TABLE election_settings ADD COLUMN sso_provider text;
  END IF;
END $$;
