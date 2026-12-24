-- ─────────────────────────────────────────────────────────────────────────
-- Election Creator Auto-Host
--
-- Fixes "Could not add the voter (401)": elections created through the app
-- never registered their creator in `election_admins`, so the server-side
-- admin gate in the vote-tally edge function rejected every admin action
-- (roster upload, settings upsert, tally) with 401 for non-super-admins.
--
-- Changes:
--   1. New trigger function add_creator_as_host() (SECURITY DEFINER): on
--      election insert, adds `created_by` as a `host` row in
--      `election_admins`. Idempotent via ON CONFLICT DO NOTHING.
--   2. AFTER INSERT trigger `elections_add_creator_host` on `elections`.
--   3. Backfill: every existing election with no host row gets its
--      `created_by` user added as host. A super_admin bypasses the gate
--      anyway, so this only grants missing hosts (currently the new
--      "123456" election created by `theone12`).
--
-- Notes:
--   - election_admins has UNIQUE(election_id, user_id), so the conflict
--     target is safe. No grant changes: the function runs as definer and
--     touches only tables the edge function (service role) already writes.
--   - Idempotent: re-runnable; backfill only fills missing hosts.
-- ─────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION add_creator_as_host()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.created_by IS NOT NULL THEN
    INSERT INTO election_admins (election_id, user_id, role, added_by)
    VALUES (NEW.election_id, NEW.created_by, 'host', NEW.created_by)
    ON CONFLICT (election_id, user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS elections_add_creator_host ON elections;
CREATE TRIGGER elections_add_creator_host
AFTER INSERT ON elections
FOR EACH ROW EXECUTE FUNCTION add_creator_as_host();

-- Backfill: any election whose creator is not yet on its admin list.
INSERT INTO election_admins (election_id, user_id, role, added_by)
SELECT e.election_id, e.created_by, 'host', e.created_by
FROM elections e
WHERE e.created_by IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM election_admins ea
    WHERE ea.election_id = e.election_id AND ea.user_id = e.created_by
  )
ON CONFLICT (election_id, user_id) DO NOTHING;

REVOKE EXECUTE ON FUNCTION add_creator_as_host() FROM PUBLIC, anon;
