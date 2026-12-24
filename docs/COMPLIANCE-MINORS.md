# CivicPulse — Teen Compliance & Age Verification Package

**Scope:** CivicPulse is for **users 13 and older** (high school and college
students). Accounts for users under 13 are **not permitted**. US-focused
(California, Texas, New York, Maryland, Louisiana teen-privacy laws), with
EU/UK notes where relevant.

**App profile used (verified against the codebase):**

| Item | CivicPulse |
|---|---|
| Description | Private, verifiable elections for schools and student groups; voters cast encrypted anonymous ballots |
| Core features | Encrypted voting (single-choice + ranked-choice), voter roster upload, Find Your Friends directory, direct 1:1 chat, Nandi voice assistant, admin dashboard with tally/decrypt + public audit ledger, camera/mic environment scan (High Security mode only) |
| Monetization | Free for voters; organizer plans (Free ≤300 voters / Pro / Campus). No ads. No in-app purchases for voters |
| Third-party SDKs | Supabase (auth, database, storage, edge functions), Google Sign-In (optional, election-level toggle). No ad networks, no analytics SDKs (first-party, consent-gated) |
| Target regions | US high schools and colleges |

> **Legal review note:** These drafts are engineering-grade defaults, not legal
> advice. Have counsel review before launch.

---

## 1. Legal & Policy Documents

### 1.1 Privacy Policy — Teen Addendum (under 18)

Add as a dedicated section in the in-app Privacy Policy page (`/privacy`).

**Draft clauses:**

**A. Age requirement.** CivicPulse is intended for users 13 and older. We do
not create accounts for children under 13, and we delete any account we
learn belongs to a child under 13.

**B. What we collect about teens.** For accounts we know belong to a student
under 18, collection is limited to what voting strictly requires: a username
chosen by the voter or provided by the school, the election's voter-list
entry (email or access code), and the anonymous cryptographic ballot. We do
not collect precise location, contacts, photos, or browsing history. The
High Security environment scan processes camera and microphone signals
**live and in memory only** — no frames, audio, or biometric templates are
stored, uploaded, or used to identify anyone.

**C. Retention and deletion.**

| Data | Retention | Deletion path |
|---|---|---|
| Voter roster entry (email/access code) | Until the organizer purges the roster or the election closes + 30 days | Organizer "purge roster" (one click) or written request to support |
| Ballot content | Anonymous, cryptographically separated from identity; retained only as needed to tally and audit the election | Not deletable per-ballot (would break the audit chain); never linked back to a voter |
| Chat messages | Until either participant deletes their account, or 12 months, whichever first | Delete Account removes messages and connections |
| Anonymous usage stats | Accepted only after "Allow" on the privacy banner; aggregate, non-identifying | "No thanks" stops collection immediately |
| Account profile | Until the user deletes the account | Delete Account (self-serve) removes profile, messages, connections; ballots stay anonymous and counted |
| Birthdate (verification, §2.1) | Stored as a **year of birth only** after verification completes; the full date is never persisted | Removed when the account is deleted |

**D. Third-party SDK disclosures.** We use Supabase (database, sign-in,
storage) and optionally Google Sign-In for school accounts. Neither is used
for advertising. We do not sell data and do not share it with advertisers or
data brokers. No other third-party SDKs ship in the app.

**E. Parent/guardian rights for teen accounts.** A parent or guardian of a
user under 18 may: review what data the account holds; request correction;
and request deletion — by contacting **ijayvarshan@gmail.com** with the
account's username. We respond within 30 days. Deleting the account removes
its messages and connections; already-cast ballots remain anonymous and
counted, because no identity was ever linked to them.

### 1.2 Teen Protections (13–17) — US state-law defaults

**Draft clause for the Privacy Policy:**

> **Teen accounts (under 18).** If we know from the sign-up age check or a
> platform age signal that a user is under 18, their account is a Teen
> Account with these defaults, which cannot be opted out:
> - **No targeted advertising** — CivicPulse shows no ads to anyone.
> - **No sale or sharing of personal information** — we never sell data, and
>   for teen accounts we do not share personal information with third
>   parties for cross-context behavioral advertising, as defined by
>   California CPRA, Texas TDPSA, New York SHIELD-era teen provisions, and
>   the Maryland Online Data Privacy Act.
> - **No precise geolocation** — we do not collect or infer precise location
>   for any user.
> - **Default private profile** — teen accounts are hidden from the Find
>   Your Friends directory unless the teen chooses to appear.
> - **DM restriction** — adults 18+ cannot initiate chats with accounts we
>   know are under 18 (see §2.3).

State-law operationally: because the app collects no precise geolocation and
runs no ads, the remaining obligations are the **age check** (§2.1), the
**platform age-signal ingestion** (§2.2), and the **directory/DM defaults**
(§2.3). Maryland's designation-of-minor rules are satisfied by the same age
flag.

### 1.3 Terms of Service — Minor Eligibility Clause

**Draft clause:**

> **Eligibility and minors.**
> (a) You must be at least 13 years old to hold a CivicPulse account. We do
> not knowingly provide service to children under 13.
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
> (e) Age verification. As part of account creation we ask for your date of
> birth to confirm you are at least 13 and to apply teen protections where
> required. We store only your year of birth after the check, never the full
> date, and we may also receive your age bracket from your device's platform
> age-signal API where available (§ "Age verification" in our Privacy
> Policy). Providing a false date of birth is a violation of these Terms and
> may result in account suspension.

---

## 2. Technical & In-App Architecture

### 2.1 Age verification gate (13+)

**Goal:** verify (not just ask) that a new user is at least 13, and flag
13–17 accounts for teen protections.

**Placement:** after account creation (`CreateAccountModal`) and on first
Google-SSO sign-in, before the home screen. Store the result on the profile:
`age_band: 'teen' | 'adult'`, `birth_year smallint`, `age_source`.

**Flow (three layers, strictest available wins):**

1. **Platform age signal first (when available).** On iOS and Android
   (§2.2), query the platform age-signal API before asking anything. If the
   platform returns a verified bracket, use it — no birthdate entry needed.
   - Signal under 13 → block sign-up with: "CivicPulse is for ages 13
     and up." No account is created; nothing about the attempt is stored
     beyond the error.
2. **Birthdate check (web / no platform signal).** Neutral, non-leading
   input: three fields (month / day / year) or a date picker; no
   "Are you 13?" yes/no, no pre-filled defaults.
   - Compute the age against today's date **on the server** (the edge
     function compares the birthdate, not the client). Client-side checks
     are advisory only.
   - Under 13 → same block message. The attempt is rejected server-side;
     the profile is created only after the check passes.
   - 13–17 → `age_band = 'teen'`. 18+ → `adult`.
3. **Persist minimal data.** After verification store `birth_year` and
   `age_band` only — never the full birthdate — so a data leak cannot
   expose a minor's exact birthdate.

**No back-bypass:** once set, `age_band` is locked server-side (add it to
the protected-columns set the profiles role-guard already enforces). If the
user presses browser Back after the gate, the app reads the saved band and
skips the gate. If a user later signs in with a **platform signal that is
more restrictive** than their self-report (e.g., platform says teen,
self-report said adult), the stricter band wins; bands never downgrade.

**Re-verification:** if `birth_year` implies the user has since turned 18,
the band can be upgraded to `adult` automatically. Bands are never
downgraded without a platform signal.

### 2.2 Platform age-signal APIs

**Apple — Declared Age Range (iOS):**

1. Add the `com.apple.developer.declared-age-range` capability in the iOS
   project; enable it in App Store Connect under the app's Age Range
   entitlement.
2. At first sign-in on iOS, call `AgeRangeService.requestAgeRange(...)`
   (Framework: `DeclaredAgeRange`) requesting the `13-17` and `18+` bands.
3. The system prompt is shown by Apple; the app receives only the bracket.
   Send it to the backend and store `age_band` with
   `age_source: 'apple_dar'`.
4. Map: `12-and-under → blocked (13+ requirement)`, `13-17 → teen`,
   `18+ → adult`. Cache per user id; re-request only if unset.

**Google — Play Age Signals (Android):**

1. Enroll in the Play Age Signals API in Play Console; add the Play
   Integrity linkage (the project already ships `PlayIntegrityChecker.kt`).
2. Call `AgeSignalsManager.checkAgeSignals()` (Play Services) at first
   sign-in; the response carries `ageBracket` (`UNKNOWN`, `MINOR`, `ADULT`)
   and, when the user is supervised, `userPreferenceStatus` / parental
   approval state.
3. Store as `age_band` with `age_source: 'play_signals'`;
   `MINOR → teen` (13–17). Play blocks under-13 accounts per its own
   policy before your API is reached. Treat `UNKNOWN` as "fall back to the
   birthdate check" from §2.1.

**Cross-platform rule:** the band lives on the server profile, so a teen who
switches devices keeps protections. Edge functions must read the band from
the DB, never from client-supplied fields.

### 2.3 Safety & interaction guardrails

Implementation checklist (in order):

1. **DM gate (server-enforced):** in the chat/connections path, before
   creating a conversation or accepting a connection request, read both
   profiles' `age_band`. If the initiator band is `adult` and the target is
   `teen`, reject with a generic error ("This person can't receive new chat
   requests"). Teen→teen and teen→adult initiation stays allowed. The
   existing `connections` RLS is not sufficient for this — it must be in
   the function or an RPC.
2. **Directory default:** `show_in_directory` defaults to `false` for
   `teen` band; the Find Your Friends query already filters on this flag,
   so no query change needed.
3. **Content filtering:** CivicPulse has no user-generated public feed;
   chat is 1:1 between connected users only. Add a lightweight
   profanity/contact-info filter at message send (client + function) for
   messages involving teen accounts; Nandi chat goes through the
   `nandi-chat` function, which already constrains topic to voting help.
4. **Reporting & blocking:** add `block` (writes a `blocked_users` row,
   which the connections/queries must exclude) and `report` (writes to the
   existing service-only `security_alerts` table with
   `kind='user_report'`). Report confirmation screen tells teens to also
   tell a trusted adult; escalate to the organizer account for school-run
   elections.
5. **Live monitoring disclosure:** High Security mode's live monitoring
   requires consent screens worded for teens ("your school can see that
   the scan is running, not your screen").

### 2.4 School supervision surface (Texas SCOPE Act and general)

Scope for v1 (school-run elections are already supervised environments —
lean on the organizer rather than building a separate parent portal first):

1. **Organizer dashboard = supervision surface.** The election admin panel
   already shows roster status, turnout, and audit logs. Extend with a
   "Teen accounts" section: count of 13–17 voters, confirmation of the
   parental-consent attestation (below), and a per-election data-retention
   summary. (SCOPE Act duties for schools fall on the LEA; this supplies
   their evidence.)
2. **Organizer attestation:** at election creation, an organizer checkbox:
   *"I confirm any required parental or guardian consent has been obtained
   for voters under 18, per the school's records."* Stored with the
   election record (auditable).
3. **Parental contact channel:** support email + a "Parent or guardian?"
   entry on the Privacy page that starts the review/delete request flow
   (§1.1-E). Log all requests with timestamps.
4. **Screen time:** CivicPulse sessions are short and task-based (voting);
   no infinite-scroll surfaces exist. No changes needed.
5. **Purchase approvals:** no purchases are possible from voter accounts;
   organizer plans are paid by the school/organizer. Nothing to gate.

If a standalone parent portal is later required, build it as
organizer-linked accounts with a separate `guardian_links` table — do not
improvise it into chat/social features.

---

## 3. App Store Submission Checklist

### 3.1 Apple App Store Connect

1. **Age-rating questionnaire** (App Store Connect → App Information → Age
   Rating): answer for the worst case across all election modes:
   - Medical/tobacco/gambling/contests: **None**.
   - Unrestricted web access: **No** (no webview browsing).
   - User-generated content with sharing: **Yes — chat between connected
     users** → this triggers the moderation questions. Answer: *Yes* to
     "block abusive users" (blocking, per §2.3-4), *Yes* to "report
     content" (report flow), *No* to "unrestricted UGC exposure"
     (1:1 connected-only).
   - Expected result: **9+ or 12+** — with chat present, plan for the
     reviewer to scrutinize moderation; the block/report answers above
     support a lower rating.
2. **Privacy "nutrition label"** (App Privacy section): declare
   *Identifiers* (user id — authentication), *Contact Info* (email — app
   functionality), *Usage Data* (analytics — app functionality, only with
   consent). Mark **"Data Not Collected"** for: location, biometrics
   (transient processing, never stored — say this in the review notes),
   browsing, purchases. Third-party declarations: Supabase (processing,
   not tracking), Google Sign-In per their policy.
3. **Age-assurance note for review:** in App Review notes, explain the age
   gate (§2.1), Declared Age Range integration (§2.2), and teen defaults
   (§2.3). Reviewers explicitly look for these on apps teens will use.
4. **Kids Category:** do **not** submit to the Kids Category (it is for
   under-13 apps; CivicPulse is 13+).

### 3.2 Google Play Console

1. **Content rating questionnaire:** similar answers; chat exists → expect
   **Everyone 10+ / Teen**.
2. **Data safety form:** matches Apple label; note encryption in transit
   and the deletion mechanism (Delete Account + roster purge).
3. **Target audience section:** declare **Teens (13+) as the target
   audience** — do **not** declare "children (under 13)". Because under-13
   users are blocked by the age gate, the full **Families Policy** (SDK
   certification, Families self-declaration, ads restrictions) does not
   apply. Keep the age-gate evidence (screenshots, server-side rejection)
   ready in case Play's review requests it.
4. **Age Signals enrollment:** per §2.2; declare it in Play Console → Age
   Signals so the signal status appears on the listing.

### 3.3 Significant-change workflow (re-consent triggers)

Maintain this as a standing ops procedure (add to `docs/OPERATIONS.md`):

1. **Trigger list — any of these requires a privacy re-review AND notice to
   teen accounts:**
   - New data category collected (e.g., storing scan frames, phone number).
   - New third-party SDK (especially anything analytics or ads).
   - New social surface (public feeds, group chat, media sharing).
   - Changing the age gate, DM rules, or directory defaults.
   - New monetization in voter-facing surfaces.
2. **Workflow:** (a) update Privacy Policy page + this doc; (b) bump the
   in-app "Privacy updates" notice — show the banner again to *teen*
   accounts; (c) re-answer both store questionnaires; (d) submit the update
   with a "What's new" note describing the change.
3. **Track consent version:** store `consent_version` (integer) on the
   profile next to `age_band`; increment on every trigger event. Features
   gated on consent check `consent_version >= CURRENT`.

---

## 4. Implementation priority for this codebase

Sequenced so each step is shippable on its own:

1. **Now (zero-risk):** publish the Teen Addendum + ToS eligibility clause
   into the in-app legal pages; add the "Parent or guardian?" support
   entry.
2. **Next:** server-side age gate — `age_band` + `birth_year` columns with
   the protected-column lock, server-side under-13 rejection in the
   account-creation path (§2.1).
3. **Then:** the teen DM guard in the connection path (§2.3-1) and
   directory default for teens.
4. **Then:** Apple Declared Age Range + Play Age Signals ingestion (needs
   the Capacitor shells rebuilt).
5. **Optional/last:** organizer attestation UI and the "Teen accounts"
   dashboard section.

*Prepared 2026-12-24. Review with counsel before relying on any clause.*

Individual accounts are strictly for users aged 13 and older. If we learn that a user under 13 has created an individual account without verified school authorization, we will immediately delete the account and all associated data