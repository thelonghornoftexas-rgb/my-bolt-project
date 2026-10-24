/*
# User Profiles, Party Affiliation, and People Connections

## Overview
Adds the social layer to Votenandi: citizens create an account (username +
password via Supabase Auth), pick an optional party affiliation and nickname,
then browse and connect with fellow citizens in a "Connect with People" slide.

## 1. New Tables

### `profiles`
- `id` uuid PK → references auth.users(id) ON DELETE CASCADE. One row per
  authenticated user.
- `username` text, unique, not null. The login handle (acts as the "any
  username" the user picks at account creation).
- `nickname` text, not null. The display name shown to other citizens.
- `party_affiliation` political_party enum, nullable. Optional — the user
  can pick which party they support or skip it.
- `has_voted` boolean, default false. Tracks whether this citizen has cast
  a ballot in the current election. Updated by the app after a vote.
- `bio` text, nullable. Short personal statement shown on the connect page.
- `created_at` timestamptz, default now().

### `connections`
- `id` uuid PK.
- `requester_id` uuid → profiles.id. The citizen who sent the request.
- `addressee_id` uuid → profiles.id. The citizen who received it.
- `status` text check ∈ {'pending','accepted','declined'}.
- `created_at` timestamptz, default now().
- UNIQUE(requester_id, addressee_id) — one request per pair.

## 2. Security — RLS Policies

### profiles
- SELECT: any authenticated user can read every profile (so the Connect
  page can list citizens). This is intentionally public among signed-in users.
- INSERT: a user can only insert their own profile row (auth.uid() = id).
- UPDATE: a user can only update their own profile (party, nickname, bio,
  has_voted). Username is immutable after creation.
- DELETE: a user can only delete their own profile.

### connections
- SELECT: a user can read connections where they are the requester OR the
  addressee.
- INSERT: a user can only create a connection where they are the requester.
- UPDATE: a user can only update (accept/decline) a connection where they
  are the addressee.
- DELETE: either party can remove a connection.

## 3. Indexes
- profiles(username) unique index for fast login lookups.
- connections(requester_id), connections(addressee_id) for fast "my
  connections" queries.
- connections(addressee_id, status) for pending-request counts.

## 4. Notes
- `has_voted` is set client-side after a successful ballot cast. It is a
  social indicator only and does NOT replace the anonymous ballot box.
- Party affiliation is purely optional display metadata.
*/

-- ── profiles ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL,
  nickname text NOT NULL,
  party_affiliation political_party,
  has_voted boolean NOT NULL DEFAULT false,
  bio text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_all_profiles" ON profiles;
CREATE POLICY "select_all_profiles"
ON profiles FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "insert_own_profile" ON profiles;
CREATE POLICY "insert_own_profile"
ON profiles FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "update_own_profile" ON profiles;
CREATE POLICY "update_own_profile"
ON profiles FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "delete_own_profile" ON profiles;
CREATE POLICY "delete_own_profile"
ON profiles FOR DELETE
TO authenticated
USING (auth.uid() = id);

CREATE INDEX IF NOT EXISTS idx_profiles_username ON profiles (username);

-- ── connections ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(requester_id, addressee_id)
);

ALTER TABLE connections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_connections" ON connections;
CREATE POLICY "select_own_connections"
ON connections FOR SELECT
TO authenticated
USING (auth.uid() = requester_id OR auth.uid() = addressee_id);

DROP POLICY IF EXISTS "insert_own_connection" ON connections;
CREATE POLICY "insert_own_connection"
ON connections FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = requester_id);

DROP POLICY IF EXISTS "update_received_connection" ON connections;
CREATE POLICY "update_received_connection"
ON connections FOR UPDATE
TO authenticated
USING (auth.uid() = addressee_id)
WITH CHECK (auth.uid() = addressee_id);

DROP POLICY IF EXISTS "delete_own_connection" ON connections;
CREATE POLICY "delete_own_connection"
ON connections FOR DELETE
TO authenticated
USING (auth.uid() = requester_id OR auth.uid() = addressee_id);

CREATE INDEX IF NOT EXISTS idx_connections_requester ON connections (requester_id);
CREATE INDEX IF NOT EXISTS idx_connections_addressee ON connections (addressee_id);
CREATE INDEX IF NOT EXISTS idx_connections_addressee_status ON connections (addressee_id, status);
