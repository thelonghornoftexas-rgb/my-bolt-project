# Project memory

## Product intent & audience

- Voting/election platform with admin dashboard (tally/decrypt → audit chain log), 3D bull (Nandi/Ijay) intro animation, and social features ("Find Your Friends" directory + chat with Nandi assistant).
- Audience: election admins and student voters; tiered plans (Free / Pro / Campus). Free ≤300 voters; Pro and Campus add unlimited voters, ranked-choice voting, voter segments & sub-ballots, CSV roster upload; Campus adds custom branding only.
- Election creators pick a security level: **High Security** (camera scan, identity verification, live monitoring, screenshot blocking) vs **Simple Voting**. Switchable anytime; applies on voters' next load.
- Completed hardening plan (19 items): forgot-password via admin-issued one-time reset codes, Delete Account flow, onboarding slides, custom 404, anonymous analytics + error tracking, Privacy/Terms pages, ops doc.

## Brand personality & voice

- Production-grade, non-cookie-cutter; premium, cohesive design language across all screens.

## Visual design & UX direction

- Admin dashboard: sequential sections (tally/decrypt → audit chain log) plus election setup panel with Security Level choice; "Public Audit Ledger" card walks the ballot hash chain on each refresh and flags tampering.
- Live Results shows a public audit badge verifying published tally against its decryption proof in real time (or warning loudly).
- Social/chat screens: soft slate backgrounds, white glassmorphic panels, blue accent gradients; frosted-glass headers/tab bars/input docks; hover-lift cards; outgoing bubbles = blue gradient with glow, incoming = white with subtle borders; avoid white text on light surfaces.
- Voter flow branches on security level: Simple = sign in → pick candidate → submit; High Security keeps camera scan, identity check, capture guard, blur-to-reveal, watermarks, anti-capture layers.
- All screens (directory, chat, results) have loading/empty/error states (spinners, retry buttons, "no conversations yet"); new screens follow existing responsive patterns (viewport meta, responsive grids, mobile-friendly modals).
- Onboarding: four short slides (ballot secrecy, security levels, receipts, Nandi), shown once, skippable. Delete Account requires typing DELETE to confirm.
- Password Reset Codes card lives in the Team & Access tab: enter username → one-time code shown once in green, never retrievable again (stored as irreversible hashes).

## Decisions, constraints & rationale

- vite-react stack with JSX, Tailwind, React hooks, Lucide React icons; `@/` alias → `src/`. Global design/global instructions live in `.bolt/prompt`.
- Candidate Management UI removed; admin flow is tally/decrypt → audit chain log (candidate admin edge function still exists).
- "Test your election" (cast-or-spoil dry-run) removed; practice-ballot code stripped.
- Architecture: frontend talks directly to Supabase DB; six Supabase edge functions: vote tallying, fraud detection, Nandi chat/voice, passkeys, candidate admin, TTS. Supabase RLS on all tables; recursion between `elections`/`election_admins` fixed with security-definer helpers.
- Receipt verification: new-engine ballots live in their own table (deliberately locked for secrecy); tracker code is a short slice of the receipt hash. Minimal public receipt view exposes only tracker code, timestamp, verified flag — never ballot contents. Verified end-to-end with a real cast ballot.
- Auth: Google SSO gated by election setup toggle; first sign-in auto-creates voter profile. Eligibility modes: domain / roster / open — independent of security level. Ballots anonymous, stored against receipt hash. Google OAuth provider must be enabled in Supabase auth settings. Accounts don't use real emails; password resets use admin-issued one-time codes (30-min expiry, single-use, hashed server-side).
- Password reset code issuance is now an admin dashboard control (Team & Access tab), wired to the existing server-side function; type check and build verified.
- Sign-in rate limiting: 5 failed attempts → 60s lockout with countdown. Form validation: usernames 3–24 chars (letters/numbers/underscores), passwords 8+ with letters and numbers.
- Delete Account permanently removes profile, messages, connections; cast ballots remain anonymous and counted.
- Analytics/error tracking tables locked down so only admins can read; analytics are anonymous (screens visited, never identities).
- Crypto engine (ElGamal, integrated and verified end-to-end; server deployed):
  - Ballots encrypted on-device with ElGamal plus a 0-or-1 validity proof; server rejects invalid ballots (anti-stuffing).
  - Every sealed ballot stamped into a tamper-evident hash chain.
  - Election private key split **3-of-5** across trustees; key destroyed after ceremony. Key ceremony not yet run for the active test election.
  - Per-election activation: ceremonies-completed elections use ElGamal; others keep legacy Paillier path.
- Live-test election: real vote cast with new engine (recorded and verified in ledger); poll through Dec 31, single-choice, open eligibility, clean build.
- `docs/API.md` documents all six edge functions; `docs/OPERATIONS.md` covers backups, API-key policy (only public key ships to browsers), rate limits, reading analytics/error reports.
- Security finding (documented in API.md, flagged): admin actions — roster upload, roster wipe, reminders — don't verify caller's auth token server-side (UI-hidden only). Fix offered; awaiting go-ahead.

## Open questions & assumptions

- Open: run the trustee key ceremony so tally decryption can be tested (3-of-5 shares setup offered).
- Open: server-side lock-down of ungated admin actions (roster upload, wipe, reminders) — offered, awaiting decision.
- Open: fix outdated encryption copy on the ballot screen (pending).
- Open: source/format of 3D bull assets and integration approach.
- Open: whether more admin dashboard sections are planned beyond tally/decrypt and audit chain log.
- Open: whether eligibility checks are fully wired end-to-end for SSO users.
- Open: chat backend (Supabase realtime?) and friends data source for the directory.
- Open: whether Simple mode should also relax admin-side monitoring/audit logging.
- Assumption: Candidate Management not needed again; rationale unclear.