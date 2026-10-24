/*
# Add Messages Table + Enable Realtime on Ballots and Messages

## Overview
1. Creates a `messages` table for direct citizen-to-citizen chat.
2. Adds `anonymous_ballot_box` and `messages` to the realtime
   publication for instant live results and chat updates.
   (`connections` was already added in a prior migration.)

## 1. New Table: messages
- id, sender_id, receiver_id, body, read, created_at

## 2. Security (RLS)
- SELECT: sender or receiver only.
- INSERT: sender must be auth.uid().
- UPDATE: receiver can mark as read.
- DELETE: sender can delete their own messages.
*/

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  receiver_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL,
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_messages" ON messages;
CREATE POLICY "select_own_messages"
ON messages FOR SELECT
TO authenticated
USING (auth.uid() = sender_id OR auth.uid() = receiver_id);

DROP POLICY IF EXISTS "insert_own_messages" ON messages;
CREATE POLICY "insert_own_messages"
ON messages FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = sender_id);

DROP POLICY IF EXISTS "update_own_messages" ON messages;
CREATE POLICY "update_own_messages"
ON messages FOR UPDATE
TO authenticated
USING (auth.uid() = receiver_id)
WITH CHECK (auth.uid() = receiver_id);

DROP POLICY IF EXISTS "delete_own_messages" ON messages;
CREATE POLICY "delete_own_messages"
ON messages FOR DELETE
TO authenticated
USING (auth.uid() = sender_id);

CREATE INDEX IF NOT EXISTS idx_messages_parties ON messages (sender_id, receiver_id, created_at DESC);

ALTER PUBLICATION supabase_realtime ADD TABLE anonymous_ballot_box;
ALTER PUBLICATION supabase_realtime ADD TABLE messages;