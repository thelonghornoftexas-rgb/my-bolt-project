# Project memory

## Product intent & audience

- Voting/election system with an admin dashboard for election oversight.
- Features a 3D intro scene with a bull animation using provided assets.
- Admin dashboard includes tally/decrypt operations and an audit chain log.
- App includes a social/connectivity feature: "Find Your Friends" directory and chat messaging screen.

## Brand personality & voice

- Production-grade, non-cookie-cutter presentation; polished and purposeful.
- Premium aesthetic with cohesive design language across all screens.

## Visual design & UX direction

- Admin dashboard is section-based with sequential flow (e.g., tally/decrypt → audit chain log).
- 3D intro uses provided bull assets as a hero animation.
- Social/chat screens use a cohesive premium theme:
  - Soft slate backgrounds, white glassmorphic panels, blue accent gradients.
  - Frosted glass effect (blur + semi-transparent white) for headers, tab bars, and input docks.
  - Directory cards: clean white with soft shadows and hover-lift animation.
  - Message bubbles: outgoing = blue gradient with soft glow; incoming = white cards with subtle borders.
  - Consistent hover/transition micro-interactions (avatar scale, button glow, hover-lift).
  - Proper text contrast against backgrounds — avoid white text on light surfaces.
  - Components: ConnectPeople (directory), chat screen with typing indicator, attachment sheet, upload overlay, date separators.

## Decisions, constraints & rationale

- vite-react stack with JSX, Tailwind CSS, React hooks, and Lucide React icons.
- `@/` path alias maps to `src/` for module imports.
- Candidate Management section and its component file were removed; no remaining references, build passes cleanly.
- Admin dashboard flow now goes directly from tally/decrypt to audit chain log.
- Supabase is connected as the backend; all tables have row-level security enabled.
- Database tables: election_settings, voter_roster, voter_reminders_sent, ballot_races, ranked_ballots, reminder_log.
- A `vote-tally` function is deployed to Supabase.
- ConnectPeople and chat screen were redesigned to fix contrast issues (white text on light backgrounds, dark cards clashing with light page) and unify visual language.

## Open questions & assumptions

- Assumption: Candidate Management will not be needed again; rationale for removal unclear.
- Open: exact election/voting domain (e.g., secure ballots, election administration) and end-user roles.
- Open: source/format of provided 3D bull assets and how they integrate (e.g., Three.js, model loader).
- Open: whether additional admin dashboard sections are planned beyond tally/decrypt and audit chain log.
- Open: Supabase connection details (project URL, keys, client setup location) and whether a local env config is needed.
- Open: chat backend (Supabase realtime? separate service?) and friends data source for the directory.