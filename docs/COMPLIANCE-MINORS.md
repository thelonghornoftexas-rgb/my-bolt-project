# CivicPulse — Minors Compliance & Implementation Package

**Scope:** Users under 13, teens 13–17, adults 18+. US-focused (federal COPPA,
state teen-privacy laws: California, Texas, New York, Maryland, Louisiana),
with EU/UK notes where relevant.

**App profile used (verified against the codebase):**

| Item | CivicPulse |
|---|---|
| Description | Private, verifiable elections for schools and student groups; voters cast encrypted anonymous ballots |
| Core features | Encrypted voting (single-choice + ranked-choice), voter roster upload, Find Your Friends directory, direct 1:1 chat, Nandi voice assistant, admin dashboard with tally/decrypt + public audit ledger, camera/mic environment scan (High Security mode only) |
| Monetization | Free for voters; organizer plans (Free ≤300 voters / Pro / Campus). No ads. No in-app purchases for voters |
| Third-party SDKs | Supabase (auth, database, storage, edge functions), Google Sign-In (optional, election-level toggle). No ad networks, no analytics SDKs (first-party, consent-gated) |
| Target regions | US high schools and colleges |

> **Legal review note:** These drafts are engineering-grade defaults, not legal
> advice. Have counsel review before launch, especially the biometric and
> parental-consent sections for under-13 users.

---

## 1. Legal & Policy Documents

### 1.1 Privacy Policy — Minor & Teen Addendum

Add as a dedicated section in the in-app Privacy Policy page (`/privacy`).

**Draft clauses:**

**A. What we collect about minors.** For accounts we know belong to a student
under 18, we limit collection to what voting strictly requires: a username
chosen by the voter or provided by the school, the election's voter-list entry
(email or access code), and the anonymous cryptographic ballot. We do not
collect precise location, contacts, photos, or browsing history. The High
Security environment scan processes camera and microphone signals **live and
in memory only** — no frames, audio, or biometric templates are stored,
uploaded, or used to identify anyone.

**B. Retention and deletion.**

| Data | Retention | Deletion path |
|---|---|---|
| Voter roster entry (email/access code) | Until the organizer purges the roster or the election closes + 30 days | Organizer "purge roster" (one click) or written request to support |
| Ballot content | Anonymous, cryptographically separated from identity; retained only as needed to tally and audit the election | Not deletable per-ballot (would break the audit chain); never linked back to a voter |
| Chat messages | Until either participant deletes their account, or 12 months, whichever first | Delete Account removes messages and connections |
| Anonymous usage stats | Accepted only after "Allow" on the privacy banner; aggregate, non-identifying | "No thanks" stops collection immediately |
| Account profile | Until the user deletes the account | Delete Account (self-serve), removes profile, messages, connections; ballots stay anonymous and counted |

**C. Third-party SDK disclosures.** We use Supabase (database, sign-in,
storage) and optionally Google Sign-In for school accounts. Neither is used
for advertising. We do not sell data and do not share it with advertisers or
data brokers. No other third-party SDKs ship in the app.

**D. Parent/guardian rights.** A parent or guardian of a child under 13 may:
review what data the child's account holds; request correction; refuse
further collection; and request deletion — by contacting
**ijayvarshan@gmail.com** with the child's username. We respond within 30
days. Deleting a minor's account also deletes their chat history and removes
them from future rosters; their already-cast ballots remain anonymous and
counted, because no identity was ever linked to them.

### 1.2 COPPA — Verifiable Parental Consent (VPC) flow (under 13)

**Position taken (recommended):** CivicPulse is designed for **13+** users.
For school-run elections that include students *under 13* (e.g., a K-8
building), the school — acting as the child's agent — must provide consent.
Enable this with the following flow:

1. **Neutral age gate at sign-up** (see §2.1). If the result is under 13,
   show the **unbundled consent notice**:
   - Screen 1 (required to proceed): *"We keep your ballot anonymous and
     never link it to you. Your school has arranged this election and is
     responsible for verifying parental permission. Continue?"* — Accept /
     Cancel. No core-feature loss if accepted.
   - Screen 2 (optional, bundled separately): analytics permission —
     *"May we collect anonymous stats about which screens are visited?
     Nothing that identifies you."* — Allow / No thanks. Declining does not
     block voting.
   - No third-party sharing or targeted ads exist in the app, so no unbundled
     toggle is offered for them (offering one would imply it exists).
2. **School-side verification:** the organizer account includes an
   attestation checkbox at election creation: *"I confirm parental consent
   has been obtained for voters under 13, per the school's records."* Stored
   with the election record (auditable).
3. **Biometric consent:** COPPA treats photos/biometric identifiers as
   personal information. Because the High Security scan retains nothing
   (§1.1-A), disclose it as *transient processing*, and exclude under-13
   elections from High Security mode by default (Simple Voting scans
   nothing).
4. **Parental access channel:** support email above; keep a ticket log with
   timestamps to demonstrate 30-day response compliance.

### 1.3 Teen Protections (13–17) — US state-law defaults

**Draft clause for the Privacy Policy:**

> **Teen accounts (under 18).** If we know from the sign-up age signal that a
> user is under 18, their account is a Teen Account with these defaults,
> which cannot be opted out:
> - **No targeted advertising** — CivicPulse shows no ads to anyone.
> - **No sale or sharing of personal information** — we never sell data, and
>   for teen accounts we do not share personal information with third
>   parties for cross-context behavioral advertising, as defined by
>   California CPRA, Texas TDPSA, New York SHIELD-era teen provisions, and
>   Maryland Online Data Privacy Act.
> - **No precise geolocation** — we do not collect or infer precise location
>   for any user.
> - **Default private profile** — teen accounts are hidden from the Find
>   Your Friends directory unless the teen chooses to appear.
> - **DM restriction** — adults 18+ cannot initiate chats with accounts we
>   know are under 18 (see §2.3).

State-law operationally: because the app collects no precise geolocation and
runs no ads, the remaining obligations are the **age-signal ingestion** (§2.2)
and the **directory/DM defaults** (§2.3). Maryland's designation-of-minor
rules are satisfied by the same age flag.

### 1.4 Terms of Service — Minor Eligibility Clause

**Draft clause:**

> **Eligibility and minors.**
> (a) You must be at least 13 years old to hold a CivicPulse account. Users
> under 13 may vote only in elections organized by a school or similar
> institution that has verified parental consent, using accounts provisioned
> or approved by that organizer.
> (b) If you are under 18, your parent or guardian must agree to these Terms
> on your behalf; by using CivicPulse you affirm that this agreement has been
> obtained. Organizers of elections open to under-18 voters represent that
> they have obtained any parental or guardian consent required by their state
> (including, for Louisiana-organized elections, verifiable parental consent
> to the Terms as required by La. R.S. 9:355.108) and by their school's
> policies.
> (c) Teen accounts have privacy protections that cannot be disabled (see
> our Privacy Policy, "Teen accounts"). These protections are provided by us
> and cannot be waived by election organizers.
> (d) Elections are the responsibility of the organizer. CivicPulse supplies
> the voting infrastructure; ballot content, voter eligibility decisions, and
> school-appropriateness are the organizer's responsibility.

---

## 2. Technical & In-App Architecture

### 2.1 Neutral age gate

**Placement:** after account creation (`CreateAccountModal` / first sign-in),
before the home screen. Store the result on the profile
(`age_band: 'under13' | 'teen' | 'adult'`, plus a boolean `age_self_reported`).

**Neutral (non-leading) input rules:**

- Input = three separate fields or a date picker, never "Are you 13+?" yes/no.
- Do **not** show today's date; accept plausible dates only (not future,
  not before 1900).
- **No back-bypass:** once set, the band is saved server-side on the profile
  row and locked (column privilege already blocks user edits to protected
  columns — add `age_band` to that set). If the user presses browser Back
  after the gate, the app reads the saved band and skips the gate.
- If a user later signs in with **Google SSO**, prefer the platform age
  signal (§2.2) over self-report; if the platform signal is *more
  restrictive* (e.g., platform says under-18, self-report said adult), the
  stricter wins. Never downgrade protections on a conflict.

**Tier routing:**

| Band | Protections applied |
|---|---|
| under13 | VPC flow (§1.2), Simple Voting only, hidden from directory, cannot receive chat |
| teen | Teen defaults (§1.3): hidden directory unless opted in, no DMs from 18+, no geolocation/ads (global anyway) |
| adult | Standard; cannot initiate DMs to teen accounts |

### 2.2 Platform age-signal APIs

**Apple — Declared Age Range (iOS):**

1. Add the `com.apple.developer.declared-age-range` capability in the iOS
   project; enable it in App Store Connect under the app's Age Range
   entitlement.
2. At first sign-in on iOS, call `AgeRangeService.requestAgeRange(...)`
   (Framework: `DeclaredAgeRange`) with the age bands you need
   (`child = <13`, `teen = 13–17`, `adult = 18+`).
3. The system prompt is shown by Apple; the app receives only the bracket
   plus (for minors) whether a parent approved. Send the bracket to your
   backend and store it as `age_band` with `age_source: 'apple_dar'`.
4. Map: `0–12 → under13`, `13–17 → teen`, `18+ → adult`. Cache per user id;
   re-request only if unset.

**Google — Play Age Signals (Android):**

1. Enroll in the Play Age Signals API in Play Console; add the Play Integrity
   linkage (the project already ships `PlayIntegrityChecker.kt`).
2. Call `AgeSignalsManager.checkAgeSignals()` (Play Services) at first
   sign-in; the response carries `ageBracket` (`UNKNOWN`, `MINOR`, `ADULT`)
   and, when the user is supervised, `userPreferenceStatus` / parental
   approval state.
3. Store as `age_band` with `age_source: 'play_signals'`; `MINOR → teen`
   (13–17) unless a finer signal says otherwise; treat `UNKNOWN` as
   self-report from §2.1.

**Cross-platform rule:** the band lives on the server profile, so a teen who
switches devices keeps protections. Edge functions must read the band from
the DB, never from client-supplied fields.

### 2.3 Safety & interaction guardrails

Implementation checklist (in order):

1. **DM gate (server-enforced):** in the chat/connections edge function path,
   before creating a conversation or accepting a connection request, read
   both profiles' `age_band`. If initiator band is `adult` and target is
   `teen` or `under13`, reject with a generic error ("This person can't
   receive new chat requests"). Teen→teen and teen→adult initiation stays
   allowed; under13 receives nothing. The existing `connections` RLS is not
   sufficient for this — it must be in the function or an RPC.
2. **Directory default:** `show_in_directory` defaults to `false` for
   `teen`/`under13` bands; the Find Your Friends query already filters on
   this flag, so no query change needed.
3. **Content filtering:** CivicPulse has no user-generated public feed;
   chat is 1:1 between connected users only. Add a lightweight profanity/
   contact-info filter at message send (client + function) for messages
   involving minor accounts; Nandi chat goes through the `nandi-chat`
   function, which already constrains topic to voting help.
4. **Reporting & blocking:** add `block` (writes a `blocked_users` row, which
   the connections/queries must exclude) and `report` (writes to the
   existing service-only `security_alerts` table with
   `kind='user_report'`). Report confirmation screen tells minors to also
   tell a trusted adult; escalate to the organizer account for
   school-run elections.
5. **Live monitoring opt-out for minors:** High Security mode's live
   monitoring requires consent screens worded for teens ("your school can
   see that the scan is running, not your screen"). For `under13`, force
   Simple Voting (§1.2-3).

### 2.4 Parental Supervision Dashboard (Texas SCOPE Act and general)

Scope for v1 (school-run elections are already supervised environments — lean
on the organizer rather than building a separate parent portal first):

1. **Organizer dashboard = supervision surface.** The election admin panel
   already shows roster status, turnout, and audit logs. Extend with a
   "Minor accounts" section: count of under-13/teen voters, confirmation of
   the parental-consent attestation, and a per-election data-retention
   summary. (SCOPE Act duties for schools fall on the LEA; this supplies
   their evidence.)
2. **Parental contact channel:** support email + a "Parent or guardian?"
   entry on the Privacy page that starts the review/delete request flow
   (§1.1-D). Log all requests with timestamps.
3. **Screen time:** CivicPulse sessions are short and task-based (voting);
   no infinite-scroll surfaces exist. For under-13 accounts add an idle
   auto-logout after 10 minutes (matches the existing capture-guard
   timeouts).
4. **Purchase approvals:** no purchases are possible from voter accounts;
   organizer plans are paid by the school/organizer. Nothing to gate.

If a standalone parent portal is later required (consumer-style accounts),
build it as organizer-linked accounts with a separate `guardian_links`
table — do not improvise it into chat/social features.

---

## 3. App Store Submission Checklist

### 3.1 Apple App Store Connect

1. **Age-rating questionnaire** (App Store Connect → App Information → Age
   Rating): answer for the *worst case* across all election modes:
   - Medical/tobacco/gambling/contests: **None**.
   - Unrestricted web access: **No** (no webview browsing).
   - User-generated content with sharing: **Yes — chat between connected
     users** → this triggers the moderation questions. Answer:
     *Yes* to "block abusive users" (blocking, per §2.3-4), *Yes* to
     "report content" (report flow), *No* to "unrestricted UGC exposure"
     (1:1 connected-only).
   - Expected result: **9+** (because of mature-mild chat risk) — **13+ if
     under-13 elections are enabled**, so decide §1.2 before submitting.
2. **Privacy "nutrition label"** (App Privacy section): declare
   *Identifiers* (user id — authentication), *Contact Info* (email —
   app functionality), *Usage Data* (analytics — app functionality, only
   with consent). Mark **"Data Not Collected"** for: location, biometrics
   (transient processing, never stored — say this in the review notes),
   browsing, purchases. Third-party declarations: Supabase (processing,
   not tracking), Google Sign-In per their policy.
3. **Age-assurance note for review:** in App Review notes, explain the age
   gate (§2.1), Declared Age Range integration (§2.2), and teen defaults
   (§2.3). Reviewers explicitly look for these on minor-accessible apps.
4. **Kids Category:** do **not** submit to the Kids Category unless you
   build a dedicated under-13 experience (separate binary, no chat, no
   external links) — the current app with chat/roster-upload cannot qualify.

### 3.2 Google Play Console

1. **Content rating questionnaire:** similar answers; chat exists → expect
   **Everyone 10+ / Teen** depending on under-13 support.
2. **Data safety form:** matches Apple label; note encryption in transit and
   deletion mechanism (Delete Account + roster purge).
3. **Target audience section:** if you declare the app targets children
   (under-13 elections enabled), **Families Policy applies in full:**
   - All SDKs must be families-policy compliant — Supabase must be reviewed:
     no ads, no data sale; document it in the SDK certification list.
   - Google Sign-In must not require a Google account with ads
     personalization for minors — it complies by default for child accounts.
   - You must complete the ** Families Self-Declaration** and may be
     asked for a policy-compliance demo video (age gate, no off-screen
     links, no chat-with-strangers).
   - **Recommendation:** declare target audience **13+** on Play ("Teens"
     minimum) and handle under-13 elections through school-provisioned
     accounts only if the Families review is undertaken deliberately. This
     avoids the strictest Families requirements while still serving
     high-school users.
4. **Age Signals enrollment:** done per §2.2; declare it in Play Console →
   Age Signals so the signal status appears on the listing.

### 3.3 Significant-change workflow (re-consent triggers)

Maintain this as a standing ops procedure (add to `docs/OPERATIONS.md`):

1. **Trigger list — any of these requires a privacy re-review AND new
   parental consent for minor accounts:**
   - New data category collected (e.g., storing scan frames, phone number).
   - New third-party SDK (especially anything analytics or ads).
   - New social surface (public feeds, group chat, media sharing).
   - Changing the age gate, DM rules, or directory defaults.
   - New monetization in voter-facing surfaces.
2. **Workflow:** (a) update Privacy Policy page + this doc; (b) bump the
   in-app "Privacy updates" notice — show the banner again to *minor*
   accounts only; (c) for under-13, re-run the VPC attestation with the
   organizer; (d) re-answer both store questionnaires; (e) submit the update
   with a "What's new" note describing the change.
3. **Track consent version:** store `consent_version` (integer) on the
   profile next to `age_band`; increment on every trigger event. Features
   gated on consent check `consent_version >= CURRENT`.

---

## 4. Implementation priority for this codebase

Sequenced so each step is shippable on its own:

1. **Now (zero-risk):** publish the Privacy Addendum + ToS clause text into
   the in-app legal pages; add the "Parent or guardian?" support entry.
2. **Next:** server-side age gate + `age_band` column (needs a migration)
   and the DM guard in the connection path (§2.3-1).
3. **Then:** Apple Declared Age Range + Play Age Signals ingestion (needs
   the Capacitor shells rebuilt).
4. **Optional/last:** standalone parental portal — only if school districts
   request it; §2.4's organizer-based approach covers SCOPE Act duties in
   most deployments.

*Prepared 2026-12-24. Review with counsel before relying on any clause.*
