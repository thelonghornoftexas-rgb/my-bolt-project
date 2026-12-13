# Project memory

## Product intent & audience

- Voting/election platform (CivicPulse) with admin dashboard (tally/decrypt → audit chain log) and social features ("Find Your Friends" directory + chat with Nandi assistant). The 3D bull (Nandi/Ijay) intro and its photo were removed; intro screen now uses a blue-gradient panel with an icon and tagline "Private · Fair · Verifiable" (user may tweak).
- Audience: election admins and student voters; tiered plans (Free / Pro / Campus). Free ≤300 voters; Pro/Campus add unlimited voters, ranked-choice voting, voter segments & sub-ballots, CSV roster upload; Campus adds custom branding only.
- Election creators pick a security level: **High Security** (camera scan, identity verification, live monitoring, screenshot blocking) vs **Simple Voting**. Switchable anytime; applies on voters' next load.
- Completed hardening: forgot-password via admin-issued one-time reset codes, Delete Account flow, onboarding slides, custom 404, anonymous analytics + error tracking, Privacy/Terms/Cookie/Refund Policy pages, About page, ops doc, HTTP security headers/CSP, build-time SRI.
- Accessibility/compliance pass done: sign-up consent checkbox linking Terms + Privacy, full form labeling, visible focus rings, reduced-motion support, corrected encryption wording in privacy policy. Age ranges instead of birthdates; no tracking/ads; camera analysis never uploaded; COPPA note on sign-up.
- Voting is free for voters; organizer refunds if canceled pre-invite or platform failure.

## Brand personality & voice

- Production-grade, non-cookie-cutter; premium, cohesive design. Friendly, encouraging voter-facing copy.
- **User rejects ceremonial/government styling and copy**: dark navy banners, eagle crests, "Student Council Election Authority", clearance/agency jargon, mono "ENCRYPTED" labels, civic-duty badges. Speak plainly: "Search people", "Private" not "Encrypted", "Securing your ballot" not crypto specs, "Private messages" in chat. Security badges belong in voting flow, not a friends list. Jargon cleanup is complete app-wide (typecheck + build pass).

## Visual design & UX direction

- App-wide light glassmorphic style: soft slate backgrounds, white frosted cards/headers/tab bars, blue accent gradients, hover-lift cards; avoid white text on light surfaces. Red reserved for destructive actions.
- **Reference style: Settings page** — bright blue-gradient welcome card. Profile and Find Your Friends match: gradient heroes, friendly status pill ("Ready to vote" / "Ballot cast & sealed"), progress checklist, Discover/Requests/Messages tabs.
- Typography: Inter (UI) + JetBrains Mono, self-hosted local variable fonts.
- **All images and drawn artwork removed** (bull photo, eagle seal, flag backdrops, legacy files). Image slots are now clean blue-gradient panels with a Lucide icon — ready-made places to drop new assets later. No image files remain in the project.
- Admin dashboard: sequential sections (tally/decrypt → audit chain log) plus election setup panel with Security Level choice; "Public Audit Ledger" card walks the ballot hash chain and flags tampering.
- Live Results shows a public audit badge verifying tally against its decryption proof in real time (or warning loudly).
- Social/chat: blue-gradient outgoing bubbles with glow, white incoming bubbles with subtle borders; no clearance color rings.
- Voter flow branches on security level: Simple = sign in → pick candidate → submit; High Security keeps camera scan, identity check, capture guard, blur-to-reveal, watermarks.
- Friends directory simplified: search + VOTED badge only (clearance/agency/encryption filters removed).
- All screens have loading/empty/error states; responsive. Onboarding: four skippable slides shown once (wording de-jargoned). Delete Account requires typing DELETE. Legal pages in Settings under "Legal & account".
- Accessibility: labeled forms, visible blue focus rings, reduced-motion support; slate-on-white contrast passes.

## Decisions, constraints & rationale

- vite-react, JSX, Tailwind, React hooks, Lucide icons; `@/` alias → `src/`. Global instructions live in `.bolt/prompt`.
- Architecture: frontend talks directly to Supabase DB; six edge functions (vote tallying, fraud detection, Nandi chat/voice, passkeys, candidate admin, TTS). RLS on all tables; recursion fixed with security-definer helpers.
- Receipt verification: new-engine ballots in a locked table; tracker code is a slice of the receipt hash; public receipt view exposes only tracker code, timestamp, verified flag.
- Auth: Google SSO gated by election setup toggle; first sign-in auto-creates voter profile. Eligibility modes (domain / roster / open) are independent of security level. Ballots anonymous, stored against receipt hash. Password resets: admin-issued one-time codes (30-min expiry, single-use, hashed server-side). Sign-in rate limiting: 5 failures → 60s lockout. Passwords 8+ with letters and numbers.
- **Remember me (new):** sign-in dialog checkbox, default on. Unchecked = session-only (clears when tab closes); checked = persists across visits as before.
- Delete Account removes profile, messages, connections; ballots remain anonymous and counted. Analytics/error tracking: admin-read-only, anonymous.
- Crypto engine (ElGamal, verified end-to-end): on-device encryption with 0-or-1 validity proof; ballots stamped into a tamper-evident hash chain; election private key split **3-of-5** across trustees, destroyed after ceremony (not yet run). Per-election activation: ElGamal when ceremonies complete, else legacy Paillier. Note: on-screen wording was softened to plain language, but the security mechanics are unchanged.
- Live-test election: real vote cast and verified in ledger; poll through Dec 31, single-choice, open eligibility.
- `docs/API.md` documents all six edge functions; `docs/OPERATIONS.md` covers backups, API-key policy (only public key ships to browsers), rate limits, analytics reading.
- Admin gate (deployed): roster upload, roster wipe, reminders verify caller is a signed-in election admin server-side.
- **Cookie policy (no cookies by design):** session persistence via private on-device storage; no third-party trackers — no cookie banner required.
- **HTTP hardening:** CSP with no `unsafe-inline`/`data:` in script-src; `nosniff`, frame-blocking, referrer headers via `_headers`; COEP `credentialless`; build-time SRI. **Lesson:** don't lock down style-src (broke appearance; one `unsafe-inline` accepted) — always verify rendering after CSP changes.
- Fonts self-hosted; app loads nothing outside its origin and Supabase.
- Section components receive saved flags via props rather than reaching into parent state.
- Old patriotic backdrop file was fully deleted in this pass (previously kept for drawn shapes; all its screens now use gradient panels).

## Open questions & assumptions

- Open: run the trustee key ceremony so tally decryption can be tested (3-of-5 shares setup offered).
- Open: user to supply new images for the prepared gradient/icon slots; confirm rights.
- Open: whether more admin dashboard sections are planned beyond tally/decrypt and audit chain log.
- Open: whether eligibility checks are fully wired end-to-end for SSO users.
- Open: chat backend (Supabase realtime?) and friends data source for the directory.
- Open: whether Simple mode should also relax admin-side monitoring/audit logging.
- Open: confirm target hosting (Netlify?) so security headers/COEP ship; rescan after republish.
- Open: real operator contact email / entity name for privacy policy + About placeholders; legal review of liability wording and EU/UK data-processing needs if selling to schools.
- Open: confirm final intro tagline wording ("Private · Fair · Verifiable") — offered as tweakable.
- Assumption: Candidate Management not needed again; rationale unclear.