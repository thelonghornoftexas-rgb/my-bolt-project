/*
# ElGamal trustee share column

1. Purpose
- The key ceremony splits both the Paillier lambda and the ElGamal private
  key x among the same 5 trustees. This adds a column to hold each
  trustee's ElGamal share alongside their Paillier share.

2. Modified Tables
- `election_key_shares`: new nullable column `elgamal_share_value` (text) —
  per-chunk hex y-values joined with ':' for the ElGamal private key.

3. Security
- No grant or policy changes; the table remains service-role only.
*/

ALTER TABLE election_key_shares ADD COLUMN IF NOT EXISTS elgamal_share_value text;
