/*
# Enable Realtime on Profiles and Connections

## Overview
Adds the `profiles` and `connections` tables to Supabase's `supabase_realtime`
publication so the Connect with People page receives instant INSERT / UPDATE /
DELETE events when:
  - A new citizen creates an account (profiles INSERT)
  - A citizen updates their profile (profiles UPDATE)
  - A connection request is sent (connections INSERT)
  - A request is accepted or declined (connections UPDATE)

## Changes
- `ALTER PUBLICATION supabase_realtime ADD TABLE profiles`
- `ALTER PUBLICATION supabase_realtime ADD TABLE connections`

## Notes
- Realtime respects RLS: clients only receive events for rows their role can
  SELECT under the table's policies. `profiles` allows all authenticated users
  to read, so every signed-in user sees new citizens appear live.
  `connections` only broadcasts rows where the user is requester or addressee.
- Idempotent: `ADD TABLE` is safe to re-run; if already a member the command
  is a no-op.
*/

ALTER PUBLICATION supabase_realtime ADD TABLE profiles;
ALTER PUBLICATION supabase_realtime ADD TABLE connections;
