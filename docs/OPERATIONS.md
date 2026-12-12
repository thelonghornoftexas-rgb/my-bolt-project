# CivicPulse — Production Operations Guide

Covers: database backups, API key policy, rate limits, error tracking, analytics.

## 1. Database backups

Supabase runs automated daily backups on paid plans; on the free plan, export
manually before any risky change:

- Dashboard → Database → Backups (paid plans: daily backups + point-in-time recovery).
- Manual export: Dashboard → Database → Backups → download, or use `pg_dump`
  against the connection string in the project settings.

Data safety rules already enforced in this project:

- Ballots are anonymous and chain-stamped; deleting a user never deletes a cast ballot.
- `profiles` cascades to `connections` only; messages are cleaned explicitly by
  the account-admin function before auth deletion.

## 2. API keys off the frontend

The browser bundle only ever contains the **anon key** (`VITE_SUPABASE_ANON_KEY`).
This is safe and intentional: the anon key is a public identifier, and real
protection comes from Row Level Security, which is enabled on every table.

Secrets that must NEVER appear in frontend code or `.env` files used by Vite:

- `SUPABASE_SERVICE_ROLE_KEY` — server only (edge functions).
- Trustee key shares / election private keys — stored only in `election_key_shares`
  (service-role locked) and destroyed after the key ceremony.
- Any third-party API keys — add them as Supabase Edge Function secrets
  (Dashboard → Edge Functions → Secrets), never as `VITE_*` variables.

Before publishing, search the bundle for accidental leaks:
`grep -r "service_role\|SUPABASE_SERVICE" dist/` must return nothing.

## 3. Rate limiting

| Surface | Limit | Where |
|---|---|---|
| Sign-in (frontend) | 5 failures → 60s lockout | `CreateAccountModal` |
| Vote submission | per-user window via `rate_limit_hit` RPC | `vote-tally` edge function |
| Password reset codes | single-use, 30-minute expiry, server-consumed | `password_reset_codes` |
| Supabase Auth | built-in per-IP limits on password grant | platform |

Reset codes are issued by election admins (Settings of an admin account →
issue code), stored only as SHA-256 hashes, and consumed atomically in the
`account-admin` edge function.

## 4. Error tracking

Browser errors (uncaught exceptions and promise rejections) are written to the
`error_reports` table by `src/lib/analytics.ts`. Admins can query:

```sql
select message, count(*), max(created_at) from error_reports
where not resolved group by 1 order by 3 desc;
```

Mark triaged rows `resolved = true`.

## 5. Analytics

Anonymous page/feature events land in `analytics_events` (no user ids, no IPs,
no vote content). Useful rollups:

```sql
select screen, count(*) from analytics_events
where event_name = 'page_view' and created_at > now() - interval '7 days'
group by 1 order by 2 desc;
```

## 6. Account deletion

Users delete their own account at Settings → Delete Account (requires typing
DELETE). The `account-admin` edge function verifies the caller's own token,
removes messages and passkeys, then deletes the auth user (cascading to the
profile and connections). Cast ballots are never touched.
