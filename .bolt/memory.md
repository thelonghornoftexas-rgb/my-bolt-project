# Project memory

## Product intent & audience

- Voting/election platform with admin dashboard (tally/decrypt → audit chain log), 3D bull (Nandi/Ijay) intro animation, and social features ("Find Your Friends" directory + chat with Nandi assistant).
- Audience: election admins and student voters; tiered plans (Free / Pro / Campus). Free ≤300 voters; Pro and Campus add unlimited voters, ranked-choice voting, voter segments & sub-ballots, CSV roster upload; Campus adds custom branding only.
- Election creators pick a security level: **High Security** (camera scan, identity verification, live monitoring, screenshot blocking) vs **Simple Voting**. Switchable anytime; applies on voters' next load.
- Completed hardening plan (19 items): forgot-password via admin-issued one-time reset codes, Delete Account flow, onboarding slides, custom 404, anonymous analytics + error tracking, Privacy/Terms pages, ops doc.

## Brand personality & voice

- Production-grade, non-cookie-cutter; premium, cohesive design language across all screens. Friendly, encouraging copy in voter-facing screens (e.g., "Ready to vote", "See you soon!" on sign-out).

## Visual design & UX direction

- App-wide style is light glassmorphic: soft slate backgrounds, white frosted cards/headers/tab bars/input docks, blue accent gradients, hover-lift cards; avoid white text on light surfaces. Reserve red for destructive actions only (Delete Account); avoid dark ceremonial styling (old dark settings screen was redesigned away).
- Settings screen (redesigned): blue-gradient welcome card with photo + friendly status line ("Ready to vote" / "Ballot cast & sealed"), animated toggles, gentle red only for Delete Account; keeps profile edit, photo upload, notifications, accessibility, session info, legal links.
- Admin dashboard: sequential sections (tally/decrypt → audit chain log) plus election setup panel with Security Level choice; "Public Audit Ledger" card walks the ballot hash chain on each refresh and flags tampering.
- Live Results shows a public audit badge verifying published tally against its decryption proof in real time (or warning loudly).
- Social/chat screens: blue-gradient outgoing bubbles with glow, white incoming bubbles with subtle borders.
- Voter flow branches on security level: Simple = sign in → pick candidate → submit; High Security keeps camera scan, identity check, capture guard, blur-to-reveal, watermarks, anti-capture layers.
- All screens have loading/empty/error states (spinners, retry buttons, "no conversations yet"); responsive patterns (viewport meta, responsive grids, mobile-friendly modals).
- Onboarding: four short slides (ballot secrecy, security levels, receipts, Nandi), shown once, skippable. Delete Account requires typing DELETE to confirm.
- Password Reset Codes card in Team & Access tab: one-time code shown once in green, never retrievable again (stored as irreversible hashes).

## Decisions, constraints & rationale

- vite-react stack with JSX, Tailwind, React hooks, Lucide React icons; `@/` alias → `src/`. Global design/global instructions live in `.bolt/prompt`.
- Candidate Management UI removed; admin flow is tally/decrypt → audit chain log. "Test your election" dry-run removed; practice-ballot code stripped.
- Architecture: frontend talks directly to Supabase DB; six Supabase edge functions: vote tallying, fraud detection, Nandi chat/voice, passkeys, candidate admin, TTS. Supabase RLS on all tables; recursion between `elections`/`election_admins` fixed with security-definer helpers.
- Receipt verification: new-engine ballots live in their own table (locked for secrecy); tracker code is a short slice of the receipt hash. Minimal public receipt view exposes only tracker code, timestamp, verified flag — never ballot contents. Verified end-to-end with a real cast ballot.
- Auth: Google SSO gated by election setup toggle; first sign-in auto-creates voter profile. Eligibility modes: domain / roster / open — independent of security level. Ballots anonymous, stored against receipt hash. Accounts don't use real emails; password resets use admin-issued one-time codes (30-min expiry, single-use, hashed server-side).
- Sign-in rate limiting: 5 failed attempts → 60s lockout with countdown. Validation: usernames 3–24 chars, passwords 8+ with letters and numbers.
- Delete Account removes profile, messages, connections; cast ballots remain anonymous and counted.
- Analytics/error tracking: admin-read-only, anonymous (screens visited, never identities).
- Crypto engine (ElGamal, integrated and verified end-to-end): on-device encryption with 0-or-1 validity proof (anti-stuffing); every sealed ballot stamped into a tamper-evident hash chain; election private key split **3-of-5** across trustees, key destroyed after ceremony (ceremony not yet run for active test election). Per-election activation: ElGamal when ceremonies complete, otherwise legacy Paillier.
- Live-test election: real vote cast with new engine (recorded and verified in ledger); poll through Dec 31, single-choice, open eligibility, clean build.
- `docs/API.md` documents all six edge functions; `docs/OPERATIONS.md` covers backups, API-key policy (only public key ships to browsers), rate limits, reading analytics/error reports.
- **Admin gate fix (completed & deployed):** the three previously ungated admin actions (roster upload, roster wipe, reminders) now verify caller is a signed-in election admin server-side. Public browser API key is by design; real protection comes from DB rules + these server-side checks.
- Section components should receive saved flags via props rather than reaching into parent state (fix applied in settings rewrite).

## Open questions & assumptions

- Open: run the trustee key ceremony so tally decryption can be tested (3-of-5 shares setup offered).
- Open: fix outdated encryption copy on the ballot screen (pending).
- Open: source/format of 3D bull assets and integration approach.
- Open: whether more admin dashboard sections are planned beyond tally/decrypt and audit chain log.
- Open: whether eligibility checks are fully wired end-to-end for SSO users.
- Open: chat backend (Supabase realtime?) and friends data source for the directory.
- Open: whether Simple mode should also relax admin-side monitoring/audit logging.
- Assumption: Candidate Management not needed again; rationale unclear.