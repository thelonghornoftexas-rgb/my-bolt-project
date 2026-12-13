# Project memory

## Product intent & audience

- Voting/election platform (CivicPulse) with admin dashboard (tally/decrypt → audit chain log), 3D bull (Nandi/Ijay) intro animation, and social features ("Find Your Friends" directory + chat with Nandi assistant).
- Audience: election admins and student voters; tiered plans (Free / Pro / Campus). Free ≤300 voters; Pro and Campus add unlimited voters, ranked-choice voting, voter segments & sub-ballots, CSV roster upload; Campus adds custom branding only.
- Election creators pick a security level: **High Security** (camera scan, identity verification, live monitoring, screenshot blocking) vs **Simple Voting**. Switchable anytime; applies on voters' next load.
- Completed hardening plan: forgot-password via admin-issued one-time reset codes, Delete Account flow, onboarding slides, custom 404, anonymous analytics + error tracking, Privacy/Terms/Cookie Policy pages, ops doc, HTTP security headers/CSP, and SRI fingerprinting (build-time).
- **Recent compliance/accessibility pass (done):** Refund Policy page (voting free for voters; organizer refunds if canceled pre-invite or platform failure), About CivicPulse page (mission, contacts, open credits for Lucide/Inter/JetBrains Mono), required sign-up consent checkbox linking Terms + Privacy (blocks account creation), full form labeling for screen readers, visible focus rings, reduced-motion support, and corrected outdated encryption wording in the privacy policy. All verified via typecheck + production build.
- Age handling: ranges instead of birthdates; no tracking/ads; camera analysis never uploaded. COPPA parental-consent note exists on sign-up.

## Brand personality & voice

- Production-grade, non-cookie-cutter; premium, cohesive design language. Friendly, encouraging copy in voter-facing screens.
- **User rejects old "ceremonial/government" styling and copy** (dark navy banners, "THE CAPITOL DISPATCH", eagle crests, "SECURE NODE" hashes, civic-duty badges, amendment citations, record-ID footers). Speak plainly: "Search people" not "Search citizens"; security badges belong in the voting flow, not a friends list.

## Visual design & UX direction

- App-wide light glassmorphic style: soft slate backgrounds, white frosted cards/headers/tab bars, blue accent gradients, hover-lift cards; avoid white text on light surfaces. Red reserved for destructive actions only.
- **Reference style: the Settings page** — bright, optimistic blue-gradient welcome card. Profile and Find Your Friends match: blue-gradient heroes, friendly status pill ("Ready to vote" / "Ballot cast & sealed"), "Your progress" checklist, Discover/Requests/Messages tabs.
- Typography: Inter (UI) + JetBrains Mono, self-hosted local variable fonts.
- Admin dashboard: sequential sections (tally/decrypt → audit chain log) plus election setup panel with Security Level choice; "Public Audit Ledger" card walks the ballot hash chain and flags tampering.
- Live Results shows a public audit badge verifying published tally against its decryption proof in real time (or warning loudly).
- Social/chat: blue-gradient outgoing bubbles with glow, white incoming bubbles with subtle borders.
- Voter flow branches on security level: Simple = sign in → pick candidate → submit; High Security keeps camera scan, identity check, capture guard, blur-to-reveal, watermarks.
- All screens have loading/empty/error states; responsive throughout. Onboarding: four skippable slides (ballot secrecy, security levels, receipts, Nandi), shown once. Delete Account requires typing DELETE. Legal pages live in Settings under "Legal & account" (now includes Refund Policy and About).
- Accessibility: labeled forms, visible blue focus rings, reduced-motion support; slate-on-white text passes contrast.

## Decisions, constraints & rationale

- vite-react stack with JSX, Tailwind, React hooks, Lucide icons; `@/` alias → `src/`. Global instructions live in `.bolt/prompt`.
- Architecture: frontend talks directly to Supabase DB; six edge functions (vote tallying, fraud detection, Nandi chat/voice, passkeys, candidate admin, TTS). Supabase RLS on all tables; recursion fixed with security-definer helpers.
- Receipt verification: new-engine ballots in a locked table; tracker code is a slice of the receipt hash; public receipt view exposes only tracker code, timestamp, verified flag.
- Auth: Google SSO gated by election setup toggle; first sign-in auto-creates voter profile. Eligibility modes: domain / roster / open — independent of security level. Ballots anonymous, stored against receipt hash. Password resets use admin-issued one-time codes (30-min expiry, single-use, hashed server-side).
- Sign-in rate limiting: 5 failed attempts → 60s lockout. Usernames 3–24 chars; passwords 8+ with letters and numbers.
- Delete Account removes profile, messages, connections; cast ballots remain anonymous and counted. Analytics/error tracking: admin-read-only, anonymous.
- Crypto engine (ElGamal, verified end-to-end): on-device encryption with 0-or-1 validity proof; ballots stamped into a tamper-evident hash chain; election private key split **3-of-5** across trustees, destroyed after ceremony (ceremony not yet run). Per-election activation: ElGamal when ceremonies complete, else legacy Paillier.
- Live-test election: real vote cast and verified in ledger; poll through Dec 31, single-choice, open eligibility, clean build.
- `docs/API.md` documents all six edge functions; `docs/OPERATIONS.md` covers backups, API-key policy (only public key ships to browsers), rate limits, analytics reading.
- Admin gate (deployed): roster upload, roster wipe, reminders verify caller is a signed-in election admin server-side.
- **Cookie policy (no cookies by design):** sign-in persistence via private on-device session storage clearing on sign-out; no third-party trackers — no cookie banner required.
- **HTTP security hardening:** CSP with no `unsafe-inline`/`data:` in script-src; `nosniff`, frame-blocking, referrer headers via `_headers`; COEP `credentialless`; build-time SRI. **style-src lesson:** full lockdown broke appearance; one `unsafe-inline` in style-src accepted — always verify rendering after CSP changes.
- Fonts self-hosted; app loads nothing outside its origin and Supabase.
- Section components should receive saved flags via props rather than reaching into parent state.
- **Image licensing assessment (done):** user-uploaded avatars fine; bull intro image loads from own storage but provenance unconfirmed (risk only if sourced without license); 9 WhatsApp-named photos flagged as potential copyright + privacy concern (identifiable people) and eagle image flagged as resembling the US Great Seal (impersonation-of-authority risk) — all unused/unreachable so practical risk near zero. Recommended deleting the 10 unused images + 2 legacy screens that reference them; awaiting user go-ahead.

## Open questions & assumptions

- Open: run the trustee key ceremony so tally decryption can be tested (3-of-5 shares setup offered).
- Open: source/provenance of the bull intro image (and 3D bull asset integration approach).
- Open: whether more admin dashboard sections are planned beyond tally/decrypt and audit chain log.
- Open: whether eligibility checks are fully wired end-to-end for SSO users.
- Open: chat backend (Supabase realtime?) and friends data source for the directory.
- Open: whether Simple mode should also relax admin-side monitoring/audit logging.
- Open: confirm target hosting (Netlify?) so security headers/COEP ship; rescan after republish.
- Open: user approval to delete the 10 unused images (WhatsApp-named photos + eagle) and 2 legacy screens — recommended for copyright/privacy/impersonation risk.
- Open: real operator contact email / entity name for privacy policy + About page placeholder; legal review of liability wording and EU/UK data-processing needs if selling to schools.
- Assumption: Candidate Management not needed again; rationale unclear.
- Open: audit remaini…