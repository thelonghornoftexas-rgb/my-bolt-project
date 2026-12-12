# Project memory

## Product intent & audience

- Voting/election platform with admin dashboard (tally/decrypt → audit chain log), 3D bull (Nandi/Ijay) intro animation, and social features ("Find Your Friends" directory + chat with Nandi assistant).
- Audience: election admins and student voters; tiered plans (Free / Pro / Campus). Free ≤300 voters; Pro and Campus both add unlimited voters, ranked-choice voting, voter segments & sub-ballots, CSV roster upload; Campus adds custom branding only.
- Election creators pick a security level: **High Security** (camera scan, identity verification, live monitoring, screenshot blocking) vs **Simple Voting**. Switchable anytime; applies on voters' next load.
- `docs/API.md` documents all six edge functions (delivered).

## Brand personality & voice

- Production-grade, non-cookie-cutter; premium, cohesive design language across all screens.

## Visual design & UX direction

- Admin dashboard: sequential sections (tally/decrypt → audit chain log) plus election setup panel with Security Level choice; new "Public Audit Ledger" integrity card walks the ballot hash chain on each refresh and flags tampering.
- Live Results shows a public audit badge verifying published tally against its decryption proof in real time (or warning loudly).
- 3D intro uses provided bull assets as hero animation.
- Social/chat screens: soft slate backgrounds, white glassmorphic panels, blue accent gradients; frosted-glass headers/tab bars/input docks; directory cards with soft shadows and hover-lift; outgoing bubbles = blue gradient with glow, incoming = white with subtle borders; consistent hover/transition micro-interactions; avoid white text on light surfaces.
- Voter flow branches on security level: Simple = sign in → pick candidate → submit; High Security keeps camera scan, identity check, capture guard, blur-to-reveal, watermarks, anti-capture layers. Encryption and double-vote prevention exist in both modes.
- Login screen shows "Sign in with Google" only when SSO is enabled for that election.

## Decisions, constraints & rationale

- vite-react stack with JSX, Tailwind, React hooks, Lucide React icons; `@/` alias → `src/`.
- Candidate Management UI removed; admin flow is tally/decrypt → audit chain log (candidate admin edge function still exists).
- Architecture: frontend talks directly to Supabase DB; six Supabase edge functions: vote tallying, fraud detection, Nandi chat/voice, passkeys, candidate admin, TTS.
- Security finding (documented in API.md, flagged): admin actions — roster upload, roster wipe, reminders — don't verify caller's auth token server-side (UI-hidden only). Fix offered; awaiting go-ahead.
- Supabase backend, RLS on all tables (election_settings, voter_roster, voter_reminders_sent, ballot_races, ranked_ballots, reminder_log). RLS recursion between `elections`/`election_admins` fixed with security-definer helpers.
- Auth: Google SSO gated by election setup toggle; first sign-in auto-creates voter profile (email = identity). Eligibility modes: domain / roster / open — independent of security level. Ballots anonymous, stored against receipt hash.
- Google OAuth provider must be enabled in Supabase auth settings.
- Crypto engine (newly integrated, verified end-to-end):
  - Ballots encrypted on-device with **ElGamal** plus a zero-knowledge-style proof that the vote is a valid 0-or-1 choice; server rejects ballots without valid proof (anti-ballot-stuffing).
  - Every sealed ballot stamped into a tamper-evident hash chain.
  - Election private key split **3-of-5** across trustees (replaces earlier 5-split description); key destroyed after ceremony.
  - Per-election activation: elections that ran the ElGamal key ceremony use the new engine; others keep the legacy Paillier path. Old votes remain readable either way.
- Cast-or-spoil audit (dry-run ballot before real cast) is built into the crypto library but not yet reachable from the ballot screen.
- Known leftover: ballot screen security text still references the old encryption scheme.
- Build is clean (only bundle-size warnings).

## Open questions & assumptions

- Open: server-side lock-down of ungated admin actions (roster upload, wipe, reminders) — offered, awaiting decision.
- Open: add cast-or-spoil option to the ballot screen? (built, not wired).
- Open: fix outdated encryption copy on the ballot screen (pending).
- Open: source/format of 3D bull assets and integration approach.
- Open: whether more admin dashboard sections are planned beyond tally/decrypt and audit chain log.
- Open: whether eligibility checks are fully wired end-to-end for SSO users.
- Open: chat backend (Supabase realtime?) and friends data source for the directory.
- Open: whether Simple mode should also relax admin-side monitoring/audit logging.
- Assumption: Candidate Management not needed again; rationale unclear.