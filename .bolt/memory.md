# Project memory

## Product intent & audience

- Voting/election platform with admin dashboard (tally/decrypt → audit chain log), 3D bull intro animation, and social features ("Find Your Friends" directory + chat).
- Audience includes election admins and student voters; tiered plans (Free / Pro / Campus) target different org sizes.
- Plan tiers: Free (≤300 voters), Pro and Campus both add unlimited voters, ranked-choice voting, voter segments & sub-ballots, CSV roster upload; Campus additionally adds custom branding (logo/colors). No other functional difference between Pro and Campus.

## Brand personality & voice

- Production-grade, non-cookie-cutter presentation; polished and purposeful.
- Premium aesthetic with cohesive design language across all screens.

## Visual design & UX direction

- Admin dashboard is section-based with sequential flow (tally/decrypt → audit chain log).
- 3D intro uses provided bull assets as a hero animation.
- Social/chat screens use a cohesive premium theme:
  - Soft slate backgrounds, white glassmorphic panels, blue accent gradients.
  - Frosted glass (blur + semi-transparent white) for headers, tab bars, input docks.
  - Directory cards: white, soft shadows, hover-lift. Message bubbles: outgoing = blue gradient with glow; incoming = white with subtle borders.
  - Consistent hover/transition micro-interactions (avatar scale, button glow, hover-lift).
  - Proper text contrast — avoid white text on light surfaces.
  - Components: ConnectPeople (directory), chat screen with typing indicator, attachment sheet, upload overlay, date separators.
- Login screen conditionally shows a "Sign in with Google" button only when SSO is enabled for that election (SSO toggle with Google provider in election setup).

## Decisions, constraints & rationale

- vite-react stack with JSX, Tailwind CSS, React hooks, Lucide React icons; `@/` alias maps to `src/`.
- Candidate Management section removed; no remaining references, build clean. Admin flow goes directly tally/decrypt → audit chain log.
- Supabase backend; all tables have RLS. Tables: election_settings, voter_roster, voter_reminders_sent, ballot_races, ranked_ballots, reminder_log. Deployed `vote-tally` function.
- Auth model for student voting via Google SSO:
  - Election setup has an SSO toggle (Google provider) gating the Google sign-in button on the voter login screen.
  - First Google sign-in auto-creates a voter profile; Google email is the identity, no separate registration.
  - Eligibility modes checked against that email: domain mode (email suffix, e.g. `@school.edu`), roster mode (email/student ID vs uploaded list), open mode (any signed-in user).
  - Ballots remain anonymous — stored against a receipt hash, never tied to email.
- Google OAuth provider must be enabled in Supabase auth settings (client ID + secret) for sign-in to work.
- ConnectPeople/chat redesigned to fix contrast issues and unify visual language.

## Open questions & assumptions

- Assumption: Candidate Management will not be needed again; rationale unclear.
- Open: source/format of the 3D bull assets and integration approach (Three.js, model loader).
- Open: whether more admin dashboard sections are planned beyond tally/decrypt and audit chain log.
- Open: whether eligibility checks are fully wired end-to-end for SSO users (unverified).
- Open: chat backend (Supabase realtime?) and friends data source for the directory.
- Open: exact end-user roles and deployment context for the election domain.