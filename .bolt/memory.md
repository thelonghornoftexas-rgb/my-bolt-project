# Project memory

## Product intent & audience

- Voting/election platform with admin dashboard (tally/decrypt → audit chain log), 3D bull (Nandi/Ijay) intro animation, and social features ("Find Your Friends" directory + chat with Nandi assistant).
- Audience includes election admins and student voters; tiered plans (Free / Pro / Campus) target different org sizes.
- Plan tiers: Free (≤300 voters), Pro and Campus both add unlimited voters, ranked-choice voting, voter segments & sub-ballots, CSV roster upload; Campus additionally adds custom branding (logo/colors). No other functional difference between Pro and Campus.
- Election creator chooses a security level: **High Security** (camera scan, identity verification, live monitoring, screenshot blocking) vs **Simple Voting** (no security scans). Switchable anytime during the election's life; changes apply to voters on next load.
- API documentation now exists at `docs/API.md`, covering all six edge functions (requested and delivered).

## Brand personality & voice

- Production-grade, non-cookie-cutter presentation; polished and purposeful.
- Premium aesthetic with cohesive design language across all screens.

## Visual design & UX direction

- Admin dashboard is section-based with sequential flow (tally/decrypt → audit chain log) plus election setup panel containing the Security Level choice.
- 3D intro uses provided bull assets as a hero animation.
- Social/chat screens use a cohesive premium theme:
  - Soft slate backgrounds, white glassmorphic panels, blue accent gradients.
  - Frosted glass (blur + semi-transparent white) for headers, tab bars, input docks.
  - Directory cards: white, soft shadows, hover-lift. Message bubbles: outgoing = blue gradient with glow; incoming = white with subtle borders.
  - Consistent hover/transition micro-interactions (avatar scale, button glow, hover-lift).
  - Proper text contrast — avoid white text on light surfaces.
- Voter flow branches on security level: Simple Voting = sign in → pick candidate → submit (no camera scan, identity check, capture guard, blur-to-reveal overlay, watermarks, or anti-capture layers). High Security keeps all of these. Encryption and double-vote prevention remain in both modes.
- Login screen conditionally shows "Sign in with Google" only when SSO is enabled for that election.

## Decisions, constraints & rationale

- vite-react stack with JSX, Tailwind CSS, React hooks, Lucide React icons; `@/` alias maps to `src/`.
- Candidate Management UI removed; admin flow goes directly tally/decrypt → audit chain log (a candidate admin edge function still exists).
- Architecture: frontend talks directly to Supabase DB (no traditional REST API); six Supabase edge functions act as the de facto API: vote tallying, fraud detection, Nandi chat/voice assistant, passkeys, candidate admin, TTS.
- `docs/API.md` created documenting all six functions: purpose, request/response formats, error cases, and permissions.
- Security finding (documented in API.md, flagged to user): admin actions — roster upload, roster wipe, reminders — do not verify the caller's auth token server-side; only hidden in UI. User offered fix; awaiting go-ahead.
- Build is clean; only performance warnings about bundle size (unrelated to docs).
- Supabase backend; all tables have RLS. Tables: election_settings, voter_roster, voter_reminders_sent, ballot_races, ranked_ballots, reminder_log. RLS policy recursion between `elections` and `election_admins` fixed with security-definer helper functions.
- Auth model for student voting via Google SSO:
  - SSO toggle in election setup gates the Google sign-in button.
  - First Google sign-in auto-creates a voter profile; Google email is the identity, no separate registration.
  - Eligibility modes: domain (email suffix), roster (email/student ID), open (any signed-in user). Independent of security level.
  - Ballots anonymous — stored against a receipt hash, never tied to email.
- Google OAuth provider must be enabled in Supabase auth settings (client ID + secret).
- Security level lives in election settings so creators can flip it anytime; "security scans" vs "who can vote" kept as separate concerns.
- Key ceremony detail from vote-tally function: election private key is split among 5 trustees.
- Fraud detection raises four alert types: brute-force logins, impossible travel, votes from new devices after password reset, device fan-out across accounts.
- Passkey flow: device registration + sign-in verification with single-use 5-minute-expiry challenges.
- Nandi assistant rule: can never skip voting steps for the user.

## Open questions & assumptions

- Open: whether to lock down the ungated admin actions (roster upload, wipe, reminders) server-side — offered, awaiting user decision.
- Assumption: Candidate Management will not be needed again; rationale unclear.
- Open: source/format of the 3D bull assets and integration approach (Three.js, model loader).
- Open: whether more admin dashboard sections are planned beyond tally/decrypt and audit chain log.
- Open: whether eligibility checks are fully wired end-to-end for SSO users (unverified).
- Open: chat backend (Supabase realtime?) and friends data source for the directory.
- Open: whether Simple mode should also relax monitoring/audit logging on the admin side.