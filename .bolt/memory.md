# Project memory

## Product intent & audience

- Voting/election platform with admin dashboard (tally/decrypt → audit chain log), 3D bull (Nandi/Ijay) intro animation, and social features ("Find Your Friends" directory + chat with Nandi assistant).
- Audience: election admins and student voters; tiered plans (Free / Pro / Campus). Free ≤300 voters; Pro and Campus add unlimited voters, ranked-choice voting, voter segments & sub-ballots, CSV roster upload; Campus adds custom branding only.
- Election creators pick a security level: **High Security** (camera scan, identity verification, live monitoring, screenshot blocking) vs **Simple Voting**. Switchable anytime; applies on voters' next load.
- Completed hardening plan (19 items): forgot-password via admin-issued one-time reset codes, Delete Account flow, onboarding slides, custom 404, anonymous analytics + error tracking, Privacy/Terms/Cookie Policy pages, ops doc, HTTP security headers/CSP, and SRI fingerprinting (build-time).

## Brand personality & voice

- Production-grade, non-cookie-cutter; premium, cohesive design language across all screens. Friendly, encouraging copy in voter-facing screens (e.g., "Ready to vote", "See you soon!" on sign-out).

## Visual design & UX direction

- App-wide light glassmorphic style: soft slate backgrounds, white frosted cards/headers/tab bars, blue accent gradients, hover-lift cards; avoid white text on light surfaces. Red reserved for destructive actions only. Avoid dark ceremonial styling.
- Typography: Inter (UI) and a code font — both self-hosted as local variable font files (one file per family covers all weights).
- Admin dashboard: sequential sections (tally/decrypt → audit chain log) plus election setup panel with Security Level choice; "Public Audit Ledger" card walks the ballot hash chain and flags tampering.
- Live Results shows a public audit badge verifying published tally against its decryption proof in real time (or warning loudly).
- Social/chat: blue-gradient outgoing bubbles with glow, white incoming bubbles with subtle borders.
- Voter flow branches on security level: Simple = sign in → pick candidate → submit; High Security keeps camera scan, identity check, capture guard, blur-to-reveal, watermarks.
- All screens have loading/empty/error states; responsive patterns throughout.
- Onboarding: four short slides (ballot secrecy, security levels, receipts, Nandi), shown once, skippable. Delete Account requires typing DELETE.
- Legal pages (Privacy/Terms/Cookie Policy) live in Settings under "Legal & account".

## Decisions, constraints & rationale

- vite-react stack with JSX, Tailwind, React hooks, Lucide icons; `@/` alias → `src/`. Global instructions live in `.bolt/prompt`.
- Architecture: frontend talks directly to Supabase DB; six edge functions (vote tallying, fraud detection, Nandi chat/voice, passkeys, candidate admin, TTS). Supabase RLS on all tables; recursion fixed with security-definer helpers.
- Receipt verification: new-engine ballots in a locked table; tracker code is a slice of the receipt hash; public receipt view exposes only tracker code, timestamp, verified flag. Verified end-to-end.
- Auth: Google SSO gated by election setup toggle; first sign-in auto-creates voter profile. Eligibility modes: domain / roster / open — independent of security level. Ballots anonymous, stored against receipt hash. Password resets use admin-issued one-time codes (30-min expiry, single-use, hashed server-side).
- Sign-in rate limiting: 5 failed attempts → 60s lockout. Usernames 3–24 chars; passwords 8+ with letters and numbers.
- Delete Account removes profile, messages, connections; cast ballots remain anonymous and counted.
- Analytics/error tracking: admin-read-only, anonymous.
- Crypto engine (ElGamal, verified end-to-end): on-device encryption with 0-or-1 validity proof; ballots stamped into a tamper-evident hash chain; election private key split **3-of-5** across trustees, destroyed after ceremony (ceremony not yet run). Per-election activation: ElGamal when ceremonies complete, else legacy Paillier.
- Live-test election: real vote cast and verified in ledger; poll through Dec 31, single-choice, open eligibility, clean build.
- `docs/API.md` documents all six edge functions; `docs/OPERATIONS.md` covers backups, API-key policy (only public key ships to browsers), rate limits, analytics reading.
- Admin gate (deployed): roster upload, roster wipe, reminders verify caller is a signed-in election admin server-side. Public browser API key is by design; real protection via DB rules + server-side checks.
- **Cookie policy (no cookies by design):** app sets no cookies; Cookie Policy page explains this, sign-in persistence via private on-device session storage that clears on sign-out, device-kept display preferences, and absence of third-party trackers — hence no cookie banner. No actual credentials are stored in memory or code.
- **HTTP security hardening (complete):** CSP with no `unsafe-inline`/`data:` in script-src (no inline scripts or runtime style injection; one external bundle); `X-Content-Type-Options: nosniff`, frame-blocking, referrer headers via `_headers` file (`/*` rule). CSP fix lives in the page and works everywhere; header delivery depends on host.
- **style-src locked down:** removed the last `unsafe-inline` plus `data:` and broad sources; verified all styling goes through the one compiled stylesheet and React's style property. Google Fonts import replaced with self-hosted local fonts (also a privacy win — no third-party font fetches). App confirmed to load nothing from outside its origin and Supabase.
- **COEP set to `credentialless`** (page + headers file): cross-origin isolation against side-channel attacks like Spectre; safe because no external resources are loaded.
- **Subresource Integrity (implemented):** build step stamps integrity hashes onto bundled app and stylesheet; confirmed present in built page. SRI + headers + COEP take effect on republish; headers require a host serving custom headers (Netlify via Bolt one-click).
- Security posture: SRI was previously optional/bonus — now fully implemented; Supabase, camera access, and encrypted ballot protections kept intact.
- Section components should receive saved flags via props rather than reaching into parent state.

## Open questions & assumptions

- Open: run the trustee key ceremony so tally decryption can be tested (3-of-5 shares setup offered).
- Open: fix outdated encryption copy on the ballot screen (pending).
- Open: source/format of 3D bull assets and integration approach.
- Open: whether more admin dashboard sections are planned beyond tally/decrypt and audit chain log.
- Open: whether eligibility checks are fully wired end-to-end for SSO users.
- Open: chat backend (Supabase realtime?) and friends data source for the directory.
- Open: whether Simple mode should also relax admin-side monitoring/audit logging.
- Open: confirm target hosting (Netlify?) so security headers/COEP ship; rescan after republish to verify Observatory score.
- Assumption: Candidate Management not needed again; rationale unclear.