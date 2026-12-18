# Project memory

## Product intent & audience

- Voting/election platform (CivicPulse) with admin dashboard (tally/decrypt → audit chain log) and social features ("Find Your Friends" directory + chat with Nandi assistant). Intro screen uses a blue-gradient panel with icon and tagline "Private · Fair · Verifiable" (user may tweak).
- Audience: election admins and student voters; tiered plans (Free ≤300 voters / Pro / Campus). Pro/Campus add unlimited voters, ranked-choice, segments & sub-ballots, CSV roster; Campus adds custom branding.
- Election security level: **High Security** (camera scan, identity verification, live monitoring, screenshot blocking) vs **Simple Voting**; switchable anytime, applies on voters' next load.
- Completed: forgot-password via admin-issued one-time codes, Delete Account, onboarding slides, custom 404, consent-gated analytics/error tracking, legal pages (Privacy/Terms/Cookie/Refund), About page, ops doc, HTTP security headers/CSP, build-time SRI, accessibility/compliance pass (consent checkbox, form labels, focus rings, reduced motion; age ranges not birthdates; camera analysis never uploaded; COPPA note).
- Voting free for voters; organizer refunds if canceled pre-invite or platform failure.
- Project is **not connected to git/GitHub** from Bolt's side; no pushes happen — users rely on Bolt Version History or connect a repo themselves from the Bolt UI.

## Brand personality & voice

- Production-grade, premium, cohesive; friendly voter-facing copy.
- **User rejects ceremonial/government styling**: navy banners, eagle crests, agency jargon, mono "ENCRYPTED" labels, civic-duty badges. Plain language app-wide ("Search people", "Private", "Securing your ballot"). Cleanup complete.

## Visual design & UX direction

- Light glassmorphic style: soft slate backgrounds, frosted white cards/headers/tab bars, blue accent gradients, hover-lift cards; no white text on light surfaces; red reserved for destructive actions.
- Settings page is the reference style; Profile and Find Your Friends match (gradient heroes, status pills "Ready to vote"/"Ballot cast & sealed", progress checklist, Discover/Requests/Messages tabs).
- Typography: Inter (UI) + JetBrains Mono, self-hosted variable fonts.
- **All images/artwork removed**; slots are blue-gradient panels with Lucide icons.
- Admin: sequential sections (tally/decrypt → audit chain log), Security Level setup panel, "Public Audit Ledger" card walking the hash chain. Live Results shows public audit badge verifying tally vs decryption proof (or warning loudly).
- Chat: blue-gradient outgoing bubbles with glow, white incoming bubbles; no clearance rings. Friends directory: search + VOTED badge only.
- Voter flow branches on security level (Simple = sign in → pick → submit; High keeps camera scan, identity check, capture guard, blur-to-reveal, watermarks).
- Loading/empty/error states everywhere; responsive. Onboarding: four skippable slides, shown once. Delete Account requires typing DELETE. Cookie banner: glassmorphic bottom card "Your privacy, your choice." with Allow / No thanks + policy link.

## Decisions, constraints & rationale

- vite-react, JSX, Tailwind, hooks, Lucide; `@/` alias → `src/`; global instructions in `.bolt/prompt`.
- Architecture: frontend → Supabase DB directly; six edge functions (tallying, fraud detection, Nandi chat/voice, passkeys, candidate admin, TTS). RLS everywhere; recursion fixed via security-definer helpers.
- **Database hardening (migration applied & verified):** signup trigger forces every new profile to plain voter (blocks client-side role/is_admin injection); security_alerts/login-event tables service-only incl. revoked TRUNCATE; unused `exec_sql` execute-locked to service role with pinned search_path. Remaining scanner warnings are by-design (anonymous ballot inserts, public tally reads) or Supabase dashboard settings (leaked-password check).
- **External DB audits (Nov 2026):** user pastes third-party audit findings; four of five were stale/false (get_live_tally EXECUTE grant present for anon/authenticated; audit_log INSERT policy + grants correctly paired; fraud edge function uses service_role token so security_alerts writes safe). **Real finding fixed:** schema drift — DB candidates renamed to contest "Student Council President" (Maya Thompson, Jordan Brooks, Aisha Patel, Diego Ramirez; party enum: Progressivists, Inclusivists, Pragmatists, Innovators) while tally function and app filtered old "Presidential Election" contest (only junk test row). Tally function + app + ballot setup panel defaults now point at the correct contest. **Lesson: verify every external audit claim against the live DB before acting; schema drift from DB-side edits can silently break ballot/results.**
- Duplicate-vote defense: three layers (tally pre-check on `cast_nullifiers`, unique index, app pre-check) — no fourth needed. Role vs election-creator drift documented as intentional; both set only via super-admin-only functions.
- Receipt verification: ballots in locked table; tracker code is a slice of receipt hash; public receipt view exposes only tracker, timestamp, verified flag.
- Auth: Google SSO gated by election toggle; auto-create voter profile on first sign-in. Eligibility modes (domain/roster/open) independent of security level. Ballots anonymous against receipt hash. Password resets: admin-issued one-time codes (30-min, single-use, hashed server-side); rate limiting 5 failures → 60s lockout; passwords 8+ letters+numbers. Remember me (default on): unchecked = session-only.
- Delete Account removes profile/messages/connections; ballots stay anonymous and counted.
- Consent-gated analytics: no third-party scripts; nothing writes until Allow; choice persisted; GDPR-friendly trade-off (fewer error reports from decliners).
- Crypto: ElGamal on-device with 0-or-1 validity proof; ballots in tamper-evident hash chain; key split **3-of-5** trustees, destroyed after ceremony (not yet run); per-election activation (ElGamal if ceremonies done, else legacy Paillier).
- Live-test election: verified vote in ledger; poll through Dec 31, single-choice, open eligibility.
- `docs/API.md` (six edge functions), `docs/OPERATIONS.md` (backups, API-key policy — only public key ships, rate limits, analytics reading). Admin-gated edge functions (roster upload/wipe, reminders) verified server-side.
- HTTP hardening: CSP without `unsafe-inline`/`data:` in script-src, `nosniff`, frame-blocking, referrer headers, COEP `credentialless`, build-time SRI. **Lesson:** don't lock style-src (broke rendering); always verify rendering after CSP changes.
- Fonts self-hosted; nothing loads outside origin + Supabase. Section components get saved flags via props.

## Open questions & assumptions

- Open: run the trustee key ceremony so tally decryption can be tested (3-of-5 shares setup offered).
- Open: user to supply new images for prepared gradient/icon slots; confirm rights.
- Open: more admin dashboard sections beyond tally/decrypt and audit chain log?
- Open: eligibility checks fully wired end-to-end for SSO users?
- Open: chat backend (Supabase realtime?) and friends data source for directory.
- Open: should Simple mode relax admin-side monitoring/audit logging?
- Open: confirm hosting (Netlify?) so security headers/COEP ship; rescan after republish.
- Open: operator contact email / entity name for privacy policy + About; legal review for schools (EU/UK data processing).
- Open: confirm intro tagline and cookie banner copy; consent persistence location acceptable long-term.
- Assumption: Candidate Management not needed again; rationale unclear.
- Open: user may want GitHub connection (must be done from Bolt UI; not possible from assistant side).