# Project memory

## Product intent & audience

- Voting/election platform with admin dashboard (tally/decrypt → audit chain log), 3D bull (Nandi/Ijay) intro animation, and social features ("Find Your Friends" directory + chat with Nandi assistant).
- Audience: election admins and student voters; tiered plans (Free / Pro / Campus). Free ≤300 voters; Pro and Campus add unlimited voters, ranked-choice voting, voter segments & sub-ballots, CSV roster upload; Campus adds custom branding only.
- Election creators pick a security level: **High Security** (camera scan, identity verification, live monitoring, screenshot blocking) vs **Simple Voting**. Switchable anytime; applies on voters' next load.
- Completed hardening plan: forgot-password via admin-issued one-time reset codes, Delete Account flow, onboarding slides, custom 404, anonymous analytics + error tracking, Privacy/Terms/Cookie Policy pages, ops doc, HTTP security headers/CSP, and SRI fingerprinting (build-time).

## Brand personality & voice

- Production-grade, non-cookie-cutter; premium, cohesive design language across all screens. Friendly, encouraging copy in voter-facing screens.
- **User rejects old "ceremonial/government" styling and copy** (dark navy banners, "THE CAPITOL DISPATCH", eagle crests, "SECURE NODE" hashes, "OFFICIAL RECORD", civic-duty badges, amendment citations, record-ID hash footers). Modern sites should speak plainly: "Search people" not "Search citizens", "Voter/Verified/conversations" not "CITIZEN NETWORK / E2EE ACTIVE / SECURE THREADS". Security badges belong in the voting flow, not a friends list.

## Visual design & UX direction

- App-wide light glassmorphic style: soft slate backgrounds, white frosted cards/headers/tab bars, blue accent gradients, hover-lift cards; avoid white text on light surfaces. Red reserved for destructive actions only.
- **Reference style: the Settings page** — bright, optimistic blue-gradient welcome card treatment. Profile and Find Your Friends were redesigned (2025) to match: Profile gets a blue-gradient hero with photo, name, friendly status pill ("Ready to vote" / "Ballot cast & sealed") and encouraging line; "Your progress" checklist (identity added, agency connected, ballot cast…), Details/About/Security sections. Find Your Friends gets a blue-gradient hero whose subtitle adapts to connection count; Discover/Requests/Messages tabs unchanged.
- Typography: Inter (UI) and a code font — self-hosted local variable font files.
- Admin dashboard: sequential sections (tally/decrypt → audit chain log) plus election setup panel with Security Level choice; "Public Audit Ledger" card walks the ballot hash chain and flags tampering.
- Live Results shows a public audit badge verifying published tally against its decryption proof in real time (or warning loudly).
- Social/chat: blue-gradient outgoing bubbles with glow, white incoming bubbles with subtle borders.
- Voter flow branches on security level: Simple = sign in → pick candidate → submit; High Security keeps camera scan, identity check, capture guard, blur-to-reveal, watermarks.
- All screens have loading/empty/error states; responsive patterns throughout.
- Onboarding: four short slides (ballot secrecy, security levels, receipts, Nandi), shown once, skippable. Delete Account requires typing DELETE.
- Legal pages live in Settings under "Legal & account".

## Decisions, constraints & rationale

- vite-react stack with JSX, Tailwind, React hooks, Lucide icons; `@/` alias → `src/`. Global instructions live in `.bolt/prompt`.
- Architecture: frontend talks directly to Supabase DB; six edge functions (vote tallying, fraud detection, Nandi chat/voice, passkeys, candidate admin, TTS). Supabase RLS on all tables; recursion fixed with security-definer helpers.
- Receipt verification: new-engine ballots in a locked table; tracker code is a slice of the receipt hash; public receipt view exposes only tracker code, timestamp, verified flag.
- Auth: Google SSO gated by election setup toggle; first sign-in auto-creates voter profile. Eligibility modes: domain / roster / open — independent of security level. Ballots anonymous, stored against receipt hash. Password resets use admin-issued one-time codes (30-min expiry, single-use, hashed server-side).
- Sign-in rate limiting: 5 failed attempts → 60s lockout. Usernames 3–24 chars; passwords 8+ with letters and numbers.
- Delete Account removes profile, messages, connections; cast ballots remain anonymous and counted.
- Analytics/error tracking: admin-read-only, anonymous.
- Crypto engine (ElGamal, verified end-to-end): on-device encryption with 0-or-1 validity proof; ballots stamped into a tamper-evident hash chain; election private key split **3-of-5** across trustees, destroyed after ceremony (ceremony not yet run). Per-election activation: ElGamal when ceremonies complete, else legacy Paillier.
- Live-test election: real vote cast and verified in ledger; poll through Dec 31, single-choice, open eligibility, clean build.
- `docs/API.md` documents all six edge functions; `docs/OPERATIONS.md` covers backups, API-key policy (only public key ships to browsers), rate limits, analytics reading.
- Admin gate (deployed): roster upload, roster wipe, reminders verify caller is a signed-in election admin server-side.
- **Cookie policy (no cookies by design):** sign-in persistence via private on-device session storage clearing on sign-out; device-kept display preferences; no third-party trackers — no cookie banner.
- **HTTP security hardening:** CSP with no `unsafe-inline`/`data:` in script-src; `nosniff`, frame-blocking, referrer headers via `_headers`; COEP `credentialless`; build-time SRI on bundle + stylesheet. Header delivery depends on host (Netlify via Bolt one-click).
- **style-src lesson:** full `style-src` lockdown broke the app's appearance (compiled stylesheet blocked). Fix restored one `unsafe-inline` in style-src — accepted trade-off of usability over scanner score. Always verify visual rendering after CSP changes.
- Fonts self-hosted locally; app loads nothing outside its origin and Supabase.
- Section components should receive saved flags via props rather than reaching into parent state.

## Open questions & assumptions

- Open: run the trustee key ceremony so tally decryption can be tested (3-of-5 shares setup offered).
- Open: fix outdated encryption copy on the ballot screen (pending).
- Open: source/format of 3D bull assets and integration approach.
- Open: whether more admin dashboard sections are planned beyond tally/decrypt and audit chain log.
- Open: whether eligibility checks are fully wired end-to-end for SSO users.
- Open: chat backend (Supabase realtime?) and friends data source for the directory.
- Open: whether Simple mode should also relax admin-side monitoring/audit logging.
- Open: confirm target hosting (Netlify?) so security headers/COEP ship; rescan after republish.
- Assumption: Candidate Management not needed again; rationale unclear.
- Open: audit remaining screens for leftover ceremonial copy/dark banners now that Profile and Connect are migrated to the Settings look.