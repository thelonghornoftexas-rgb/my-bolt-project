# CivicPulse (Votenandi) API Documentation

The app talks to its Supabase database directly for most data (candidates, profiles, election settings, chat messages). The endpoints documented here are the **six Supabase Edge Functions** — the server-side API. All of them:

- Run at `https://cxukwedsntkirckddosw.supabase.co/functions/v1/<function-name>`
- Accept JSON bodies (except where noted) and return JSON (except `nandi-voice`, which returns audio)
- Answer an `OPTIONS` preflight with CORS headers
- Return `{ "error": "..." }` on failure; check the HTTP status code before using the body

**Authentication.** Endpoints that require a signed-in user expect an HTTP header:

```
Authorization: Bearer <supabase-access-token>
```

The token comes from the app's sign-in flow (email/password, Google SSO, or passkey). Requests without a valid token get `401`.

**Rate limiting.** `vote-tally` throttles every action per client IP using a durable database-backed sliding window. Exceeding a limit returns `429` with `{ "error": "Too many requests — slow down and try again shortly." }`. Limits per action are listed in that section.

---

## 1. `vote-tally`

The core election service. Ballot submission, homomorphic tally, voter eligibility, roster management, threshold key ceremony, and result certification. Each action is a route on the function path; all are `POST` unless noted.

### Route table

| Action | Method | Auth | Rate limit | Purpose |
|---|---|---|---|---|
| `submit` | POST | none (public) | 5 / 60s | Submit an encrypted ballot with ZK proof |
| `tally` | POST | election admin | 5 / 300s | Homomorphic aggregate + decrypt final tally |
| `status` | POST | none (public) | — | Has a nullifier (voter) already cast? |
| `roster-check` | POST | none (public) | 30 / 60s | Is a specific email/ID on the voter list? |
| `voter-eligibility` | POST | none (public) | 20 / 60s | Registration gate used before voting |
| `upload-roster` | POST | none (public)* | 5 / 600s | Bulk CSV roster import |
| `wipe-roster` | POST | none (public)* | 2 / 600s | Permanently delete the voter list |
| `send-reminders` | POST | none (public)* | 3 / 300s | Record reminders for non-voters |
| `key-ceremony` | POST | host / super admin | 3 / 3600s | Split the private key into 3-of-5 trustee shares |
| `submit-share` | POST | election admin / trustee | 10 / 60s | A trustee submits their key share for tallying |
| `share-status` | POST | none (public) | — | How many trustee shares are in |
| `certify` | POST | host / super admin | — | Certify results, purge roster + reminder data |
| `roster-stats` | POST | none (public) | — | Eligible vs cast counts for turnout bars |

\* The app gates these behind the admin dashboard UI; the function itself currently accepts the request without a JWT. Treat them as admin-only operationally.

### `POST /submit` — submit a ballot

Verifies a zero-knowledge validity proof, prevents double voting via a 64-character nullifier, and stores the encrypted ballot. Individual ballots are **never** decrypted — only the homomorphic sum at tally time.

Request:

```json
{
  "electionId": "student-council-2026",
  "pollId": "poll-123",
  "ciphertexts": ["1234567890...", "..."],   // 1 Paillier ciphertext per candidate, max 50, digits only
  "zkProof": {
    "commitments": [{ "a": "...", "b": "..." }],
    "challenge": "<sha256 hex>",
    "responses": ["..."],
    "claimedSum": 1
  },
  "nullifier": "<64 hex chars>",
  "commitment": "...",
  "receiptHash": "<64 hex chars>",
  "trackerCode": "ABCD-1234",
  "candidateCount": 4,
  "candidateIds": ["c1", "c2", "c3", "c4"]
}
```

Validation (RASP): election ID ≤ 100 chars, injection-pattern screening, ciphertext format, proof/ciphertext count match, `claimedSum` must be exactly 1.

Responses:
- `200` — `{ success: true, receiptHash, trackerCode, verified: true }`
- `400` — payload validation failure (`blocked: true`)
- `404` — election key not found
- `409` — double voting detected (nullifier already cast, checked pre- and post-insert for race conditions)
- `422` — ZK proof verification failed

### `POST /tally` — decrypt the final count

Admin-only (signed-in host, collaborator, or super admin). Multiplies every ballot's ciphertexts together (Paillier homomorphic addition), then decrypts only the aggregate. If the key ceremony has run, the private key is reconstructed in memory from at least **3 of 5** trustee share submissions — the full private key no longer exists in storage.

Request: `{ "electionId": "...", "pollId": "...", "candidateNames": [{ "candidate_id", "candidate_name", "party" }] }`

Responses:
- `200` — `{ success: true, totals: [n, n, ...], totalBallots, candidateCount, thresholdDecrypted }`. When `candidateNames` is provided, results are also written to the `decrypted_tallies` table.
- `401` — not an election admin
- `404` — keys not found
- `428` — threshold quorum not met (fewer than 3 trustee shares submitted); body includes `sharesSubmitted` and `quorumRequired: 3`

### Other actions (all `POST`, JSON in / JSON out)

- **`status`** — `{ electionId, nullifier }` → `{ hasVoted, castAt }`
- **`roster-check`** — `{ electionId, voterKey }` → `{ onRoster, segment }`. The voter list is private (no direct client grants); this is the only way to ask.
- **`voter-eligibility`** — `{ electionId?, voterKey }` → `{ eligible, reason, electionId?, segment? }`. Resolves the requested election or the most recent open one. `reason` is `no-election`, `not-on-roster`, or `ok`. Used as the "you must be registered" gate.
- **`upload-roster`** — `{ electionId, voters: [{ voterKey, segment? }] }` → `{ success, uploaded }`. Upserts (case-normalized, trimmed). Max 20,000 per call.
- **`wipe-roster`** — `{ electionId }` → `{ success: true }`. Deletes roster rows + reminder tracking; anonymized ballots and the audit chain are kept. Sets `roster_wiped: true`.
- **`send-reminders`** — `{ electionId }` → `{ success, reminded }`. Records reminder entries for roster members who have not voted. Never links an identity to a ballot — the count of non-voters is derived without ballot linkage.
- **`key-ceremony`** — `{ electionId, trustees: [5 usernames] }` → `{ success, threshold: { total: 5, quorum: 3 }, trustees }`. Host/super-admin only, runs once. Splits the Paillier private key into 5 Shamir shares (3 needed to reconstruct), stores them, then erases `lambda`/`mu` from the keys table. `409` if already split.
- **`submit-share`** — `{ electionId, shareIndex }` → `{ success, sharesSubmitted, quorumRequired: 3 }`. The server looks up the stored share by index (the share value never passes through the client); only the assigned trustee, host, or super admin may submit. One submission per trustee (unique constraint).
- **`share-status`** — `{ electionId }` → `{ keySplit, quorumRequired, trustees: [{ shareIndex, trustee, submitted, submittedAt }] }`
- **`certify`** — `{ electionId }` → `{ success: true, certified: true }`. Host/super-admin only. Permanently deletes the voter roster, reminder tracking, and reminder log; marks settings `results_certified: true` with a timestamp. Anonymized nullifiers, encrypted ballots, receipts, and the audit chain are retained as cryptographic proof.
- **`roster-stats`** — `{ electionId }` → `{ eligible, cast }`

---

## 2. `candidate-admin`

Candidate and collaborator management. All routes require a signed-in user. The caller must be able to manage the election: a **super admin** (profile `role = 'super_admin'` or `is_admin`), the election's **creator**, or a listed **collaborator** (`election_admins`). Everyone else gets `403`.

Elections default to `student-council-2026` when `election_id` is omitted.

| Route | Method | Request | Response |
|---|---|---|---|
| `/list?election_id=` | GET | — | `{ candidates: [...] }` |
| `/elections` | GET | — | `{ elections: [{ election_id, title, status, created_by, access_role }] }` (from `my_election_access`) |
| `/admins?election_id=` | GET | — | `{ admins: [...], each with username + nickname }` |
| `/create` | POST | `{ candidate_name, party, contest_name, precinct_scope?, description?, election_id? }` | `201 { candidate }` — name, party, contest required |
| `/update` | POST | `{ id, ...fields, election_id? }` | `200 { candidate }` — only provided fields are updated |
| `/delete` | POST | `{ id, election_id? }` | `200 { success: true }` — also deletes the candidate's ballots |
| `/add-admin` | POST | `{ election_id, username }` | `201 { admin }` — `404` if user not found, `409` if already a collaborator |
| `/remove-admin` | POST | `{ admin_id, election_id }` | `200 { success: true }` |

Unknown route → `404 { error: "Unknown action" }`.

---

## 3. `fraud-detection`

Records authentication events and raises security alerts. Called by the app on login/logout/vote events. No JWT required.

Request:

```json
{
  "user_id": "uuid",
  "event_type": "login_success" | "login_failed" | "logout" | "vote_cast" | "password_reset",
  "ip_address": "...",            // optional
  "device_fingerprint": "...",    // optional
  "geo_country": "...",           // optional
  "geo_city": "..."               // optional
}
```

The event is always inserted into `auth_events`. Detection rules run afterwards; each triggered rule writes a row to `security_alerts` and is listed in the response.

Responses:
- `200` — `{ ok: true, alerts_raised: ["brute_force", ...] }` (array may be empty)
- `400` — missing `user_id` or `event_type`
- `500` — `{ error: "internal_error" }`

Detection rules:

| Alert | Severity | Trigger |
|---|---|---|
| `brute_force` | critical | 5+ failed logins for the account within 10 minutes |
| `impossible_travel` | critical | Successful logins from different countries less than 90 minutes apart |
| `new_device_vote` | critical | Vote from a device never seen before (24h lookback) within 1 hour of a password reset |
| `device_fanout` | high | 8+ distinct accounts signed in from one device within 1 hour |

The `new_device_vote` alert is also surfaced to the voter — the app blocks ballot submission when it fires.

---

## 4. `passkey`

Fingerprint / face sign-in (WebAuthn). One endpoint, `POST` with an `action` field. The relying party (domain) is derived from the request's `Origin` header — HTTPS required except on localhost. Single-use challenges are stored in `passkey_challenges` and expire after **5 minutes**; used challenges are deleted on take.

| Action | Auth | Request | Response |
|---|---|---|---|
| `register-options` | signed in | `{}` | `{ options, challengeId }` — WebAuthn creation options |
| `register-verify` | signed in | `{ challengeId, response }` | `{ verified: true }` — stores the credential |
| `login-options` | none | `{ username }` | `{ options, challengeId }` — `404` if the account has no passkey |
| `login-verify` | none | `{ challengeId, response }` | `{ token_hash, type: "magiclink" }` — the app exchanges this hash for a session |

Responses: `400` bad origin / expired challenge / unknown action, `401` not signed in or verification failed, `404` no passkey set up, `500` unexpected error (generic message).

Sign-in flow: the client calls `login-options`, runs the browser WebAuthn ceremony, calls `login-verify`, then completes sign-in with the returned token hash.

---

## 5. `nandi-chat`

The "Ijay" AI assistant. Answers general questions and guides voters through the platform. No JWT required.

Request:

```json
{
  "message": "Take me to the ballot",
  "step": "scan",
  "history": [{ "role": "user" | "assistant", "content": "..." }]  // optional, last 6 kept
}
```

Response:

```json
{
  "spoken_response": "...",          // text to speak/show
  "ui_state": "LISTENING" | "PROCESSING" | "SPEAKING" | "SUCCESS" | "ERROR",
  "tool_call": { "name": "...", "parameters": {} },  // or null
  "reply": "..."                     // legacy alias of spoken_response
}
```

Possible tool calls: `navigate_to_screen(screen_name)`, `cast_ballot_draft(candidate_id, election_id)`, `confirm_and_submit_ballot(receipt_hash)`.

**Protocol enforcement.** The server enforces the voting step order (`home → scan → login → otp → fingerprint → ballot → sealed`) on every response: a navigation tool call that skips forward is stripped and replaced with a spoken refusal, and ballot draft/submit calls are blocked unless `step` is `ballot`. This is a safety net that holds even if the AI model misbehaves.

If the NVIDIA API key is missing or the model call fails, a keyword-based fallback responder answers locally with the same protocol rules.

Always returns HTTP 200 with a spoken response body except on unexpected errors (`500`).

---

## 6. `nandi-voice`

Text-to-speech for the assistant. Converts text (max 500 characters, silently truncated) to a WAV audio file via NVIDIA Magpie TTS. No JWT required.

Request: `{ "text": "Hello voter" }`

Responses:
- `200` — binary `audio/wav` (not JSON)
- `400` — missing/empty `text`
- `500` — TTS API key not configured
- `502` — upstream synthesis failure

---

## Error conventions

- CORS headers are on every response, including errors.
- `4xx` = the request was rejected (bad input, unauthorized, duplicate); `5xx` = server-side failure. Treat any non-2xx as an error and show a message — do not parse error bodies as success data.
- Error messages are deliberately generic for auth failures ("Not authorized") and passkey failures; validation errors name the failing field.
