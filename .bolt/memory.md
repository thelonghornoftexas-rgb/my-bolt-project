# Project memory

## Product intent & audience

- Voting/election system with an admin dashboard for election oversight.
- Features a 3D intro scene with a bull animation using provided assets.
- Admin dashboard includes tally/decrypt operations and an audit chain log.

## Brand personality & voice

- Production-grade, non-cookie-cutter presentation; polished and purposeful.

## Visual design & UX direction

- Admin dashboard is section-based with sequential flow (e.g., tally/decrypt → audit chain log).
- 3D intro uses provided bull assets as a hero animation.

## Decisions, constraints & rationale

- vite-react stack with JSX, Tailwind CSS, React hooks, and Lucide React icons.
- `@/` path alias maps to `src/` for module imports.
- Candidate Management section and its component file were removed; no remaining references, build passes cleanly.
- Admin dashboard flow now goes directly from tally/decrypt to audit chain log.

## Open questions & assumptions

- Assumption: Candidate Management will not be needed again; rationale for removal unclear.
- Open: exact election/voting domain (e.g., secure ballots, election administration) and end-user roles.
- Open: source/format of provided 3D bull assets and how they integrate (e.g., Three.js, model loader).
- Open: whether additional admin dashboard sections are planned beyond tally/decrypt and audit chain log.