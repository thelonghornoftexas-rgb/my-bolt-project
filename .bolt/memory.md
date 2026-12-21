# Project memory

## Product intent & audience

- Voting/election platform (CivicPulse) with admin dashboard (tally/decrypt → audit chain log) and social features ("Find Your Friends" directory + chat with Nandi assistant). Intro screen uses a blue-gradient panel with icon and tagline "Private · Fair · Verifiable" (user may tweak).
- Audience: election admins and student voters; tiered plans (Free ≤300 voters / Pro / Campus). Pro/Campus add unlimited voters, ranked-choice, segments & sub-ballots, CSV roster; Campus adds custom branding.
- Election security level: **High Security** (camera scan, identity verification, live monitoring, screenshot blocking) vs **Simple Voting**; switchable anytime, applies on voters' next load.
- Completed: forgot-password via admin-issued one-time codes, Delete Account, onboarding slides, custom 404, consent-gated analytics/error tracking, legal pages (Privacy/Terms/Cookie/Refund), About page, ops doc, HTTP security headers/CSP, build-time SRI, accessibility pass; voting free for voters; organizer refunds if canceled pre-invite or platform failure.
- Project is **not connected to git/GitHub** from Bolt's side; users rely on Bolt Version History or connect a repo from the Bolt UI.

## Brand personality & voice

- Production-grade, premium, cohesive; friendly voter-facing copy.
- **User rejects ceremonial/government styling**: navy banners, eagle crests, agency jargon, mono "ENCRYPTED" labels, civic-duty badges. Plain language app-wide.

## Visual design & UX direction

- Light glassmorphic style: soft slate backgrounds, frosted white cards/headers/tab bars, blue accent gradients, hover-lift cards; red reserved for destructive actions.
- Settings page is the reference style; Profile and Find Your Friends match (gradient heroes, status pills, progress checklist, Discover/Requests/Messages tabs).
- Typography: Inter (UI) + JetBrains Mono, self-hosted variable fonts.
- **All images/artwork removed**; slots are blue-gradient panels with Lucide icons.
- **Home hero is now two-column on desktop**: text/buttons/trust badges left, interactive 3D ballot box right (stacks below on mobile). Box rotates to follow pointer with easing back to rest; floating bobbing ballot slip shows "Your ballot" (blue check) pre-vote and "Ballot counted" (green check) post-vote. Skipped under reduced-motion; hidden from screen readers (headline carries meaning). User was offered: bigger box, drop-in animation on vote cast, or darker panel style.
- Admin: sequential sections (tally/decrypt → audit chain log), Security Level setup panel, "Public Audit Ledger" card. Live Results shows public audit badge verifying tally vs decryption proof (or warning loudly).
- Chat: blue-gradient outgoing bubbles with glow, white incoming. Friends directory: search + VOTED badge only.
- Voter flow branches on security level (Simple = sign in → pick → submit; High keeps camera scan, identity check, capture guard, blur-to-reveal, watermarks).
- Loading/empty/error states everywhere; responsive. Onboarding: four skippable slides, shown once. Delete Account requires typing DELETE. Cookie banner: glassmorphic bottom card with Allow / No thanks + policy link.

## Decisions, constraints & rationale

- vite-react, JSX, Tailwind, hooks, Lucide; `@/` alias → `src/`; global instructions in `.bolt/prompt`.
- Architecture: frontend → Supabase DB directly; six edge functions (tallying, fraud detection, Nandi chat/voice, passkeys, candidate admin, TTS). RLS everywhere; recursion fixed via security-definer helpers.
- **DB hardening applied & verified:** signup trigger forces new profiles to plain voter (blocks role injection); security_alerts/login-event tables service-only; `exec_sql` execute-locked to service role. Remaining scanner warnings are by-design (anonymous ballot inserts, public tally reads) or dashboard settings.
- **External DB audit lesson (Nov 2026):** verify every third-party audit claim against live DB before acting. Real fix was schema drift — DB contest renamed to "Student Council President" (Maya Thompson, Jordan Brooks, Aisha Patel, Diego Ramirez; parties: Progressivists, Inclusivists, Pragmatists, Innovators) while tally/app pointed at old contest; now aligned.
- Duplicate-vote defense: three layers (tally pre-check on `cast_nullifiers`, unique index, app pre-check). Role vs election-creator drift documented as intentional; both set only via super-admin-only functions.
- Receipt verification: ballots in locked table; tracker code is a slice of receipt hash; public receipt view exposes only tracker, timestamp, verified flag.
- Auth: Google SSO gated by election toggle; auto-create voter profile on first sign-in. Eligibility modes (domain/roster/open) independent of security level. Ballots anonymous against receipt hash. Password resets: admin-issued one-time codes (30-min, single-use, hashed server-side); rate limiting 5 failures → 60s lockout; 8+ letters+numbers. Remember me default on; unchecked = session-only.
- Delete Account removes profile/messages/connections; ballots stay anonymous and counted.
- Consent-gated analytics: no third-party scripts; nothing writes until Allow; choice persisted.
- Crypto: ElGamal on-device with 0-or-1 validity proof; tamper-evident hash chain; key split **3-of-5** trustees, ceremony not yet run; per-election activation (ElGamal if done, else Paillier).
- Live-test election: verified vote in ledger; poll through Dec 31, single-choice, open eligibility.
- `docs/API.md`, `docs/OPERATIONS.md` (backups, API-key policy — only public key ships, rate limits). Admin-gated edge functions verified server-side.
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
- Open: confirm intro tagline and cookie banner copy.
- Open (from 3D hero): does user want a drop-in animation on vote cast, a bigger box, or a darker panel style?
- Assumption: Candidate Management not needed again; rationale unclear.