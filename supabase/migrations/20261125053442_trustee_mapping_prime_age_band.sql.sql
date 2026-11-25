/*
# Trustee assignment, Shamir prime storage, and age-band field

1. Modified Tables
- `election_key_shares`: new column `trustee_username` (text) — records which
  election admin holds each of the 5 key shares, so share submission can be
  verified server-side at tally time.
- `election_keys`: new columns `threshold_prime` (text, hex-encoded Shamir
  prime field) and `key_split` (boolean, default false) — set by the key
  ceremony after the full private key is split into 5 shares and erased.
- `profiles`: new column `age_band` (text, nullable) — FERPA-safe coarse age
  band ('under-13', '13-17', '18+'), provided by Apple Declared Age Range /
  Google Play Age Signals where available or self-declared at signup. No
  exact birthdate is ever stored (data minimization).

2. Security
- No new grants: all three tables keep their existing lockdown. age_band on
  profiles follows the table's existing column-privilege model and is never
  used for authorization.
*/

ALTER TABLE election_key_shares ADD COLUMN IF NOT EXISTS trustee_username text;
ALTER TABLE election_keys ADD COLUMN IF NOT EXISTS threshold_prime text;
ALTER TABLE election_keys ADD COLUMN IF NOT EXISTS key_split boolean NOT NULL DEFAULT false;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS age_band text;
