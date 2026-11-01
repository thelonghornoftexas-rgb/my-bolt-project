/*
# Add passkey (fingerprint) sign-in storage

1. New Tables
- `passkey_credentials`: one row per fingerprint or device passkey a voter registers. Stores the public key, the signature counter and the transport hints. Each row belongs to one account.
- `passkey_challenges`: short-lived one-time random values used while a voter registers or signs in with a fingerprint. Rows expire after five minutes and are deleted when used.

2. Security
- Row level security is enabled on both tables.
- No policies are granted to anon or authenticated, so the browser can never read or write these tables directly.
- Only the server-side passkey function (service role) reads and writes them.

3. Notes
- Fingerprint sign-in is optional. Password sign-in is unchanged.
*/

CREATE TABLE IF NOT EXISTS passkey_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  credential_id text NOT NULL UNIQUE,
  public_key text NOT NULL,
  counter bigint NOT NULL DEFAULT 0,
  transports text[],
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS passkey_credentials_user_id_idx ON passkey_credentials (user_id);

CREATE TABLE IF NOT EXISTS passkey_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge text NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('register', 'login')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE passkey_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE passkey_challenges ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON passkey_credentials FROM PUBLIC, anon, authenticated;
REVOKE ALL ON passkey_challenges FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON passkey_credentials TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON passkey_challenges TO service_role;
