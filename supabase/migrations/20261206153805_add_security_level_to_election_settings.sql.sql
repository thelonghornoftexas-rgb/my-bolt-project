/*
# Add Security Level to Election Settings

## Summary

Lets each election choose between two voting experiences when it is set up:
a high-security mode (the current full pipeline) and a simple mode (a faster,
friendlier flow without the camera/microphone scan or live monitoring).

## Changes

### 1. New column
- `election_settings.security_level` (text, default 'high'): either 'high' or
  'simple'. A database check constraint keeps the value valid.

### 2. Security
- No policy changes: reads remain public (voters need to know which flow to
  use) and writes remain restricted to election managers (super admins,
  the election creator, and collaborators) by the existing policies.
- Grants are unchanged; anon already holds SELECT.

## Notes
- Idempotent: safe to re-run.
*/

ALTER TABLE election_settings
  ADD COLUMN IF NOT EXISTS security_level text NOT NULL DEFAULT 'high';

DO $$
BEGIN
  -- Add the check constraint only if it does not already exist.
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'election_settings_security_level_check'
    AND conrelid = 'election_settings'::regclass
  ) THEN
    ALTER TABLE election_settings
      ADD CONSTRAINT election_settings_security_level_check
      CHECK (security_level IN ('high', 'simple'));
  END IF;
END $$;
