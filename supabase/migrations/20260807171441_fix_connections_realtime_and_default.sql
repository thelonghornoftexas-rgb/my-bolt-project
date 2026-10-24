/*
# Fix Connections Realtime + Status Default

## Overview
Two fixes for the connection-request feature:

1. The `connections` table was missing from the `supabase_realtime`
   publication. Only `profiles` had been added, so the Connect page
   never received live INSERT/UPDATE events for connection requests —
   the Requests screen appeared empty and WhatsApp-style toast
   notifications never fired. This adds `connections` to the
   publication so realtime events flow to the client.

2. The `status` column on `connections` had a default of `'accepted'`
   instead of `'pending'`. This meant any insert that omitted the
   status would skip the request flow entirely. The default is
   corrected to `'pending'` so new connection rows start as pending
   requests, matching the application's expected behavior.

## Changes
- ALTER PUBLICATION supabase_realtime ADD TABLE connections
- ALTER TABLE connections ALTER COLUMN status SET DEFAULT 'pending'

## Notes
- Both changes are idempotent and safe to re-run.
- Realtime respects RLS: clients only receive events for rows they
  are allowed to SELECT (requester or receiver).
*/

ALTER PUBLICATION supabase_realtime ADD TABLE connections;
ALTER TABLE connections ALTER COLUMN status SET DEFAULT 'pending';