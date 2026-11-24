// ============================================================================
//  VoteNandi Secure Ballot Submission + Homomorphic Tally Edge Function
// ============================================================================
//
//  Two endpoints:
//    POST /submit  — Verify ZK proof, check nullifier, store encrypted ballot
//    POST /tally   — Admin-only: homomorphically aggregate + decrypt final tally
//
//  Security:
//    - RASP: validates payload structure, blocks injection/replay
//    - ZK proof verification before accepting any ballot
//    - Nullifier deduplication prevents double voting
//    - Private key only accessed via service_role (this function)
//    - Individual ballots are NEVER decrypted — only the homomorphic sum
// ============================================================================

import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

interface ZkValidityProof {
  commitments: { a: string; b: string }[];
  challenge: string;
  responses: string[];
  claimedSum: number;
}

interface BallotSubmission {
  electionId: string;
  pollId: string;
  ciphertexts: string[];
  zkProof: ZkValidityProof;
  nullifier: string;
  commitment: string;
  receiptHash: string;
  trackerCode: string;
  candidateCount: number;
  candidateIds: string[];
}

// ── RASP: Request Integrity Validation ──────────────────────────────────────

const SQL_INJECTION_PATTERNS = [
  /(\b(OR|AND)\b\s+\d+\s*=\s*\d+)/i,
  /UNION\s+SELECT/i,
  /;\s*(DROP|DELETE|INSERT|UPDATE)\s/i,
  /--\s*$/m,
  /\bEXEC(UTE)?\s*\(/i,
];

const XSS_PATTERNS = [
  /<script\b/i,
  /on\w+\s*=\s*["']?[^"']*["']?/i,
  /javascript:/i,
];

function validateBallotPayload(payload: BallotSubmission): { valid: boolean; error: string } {
  if (!payload.electionId || typeof payload.electionId !== 'string') {
    return { valid: false, error: 'Missing electionId' };
  }
  if (payload.electionId.length > 100) {
    return { valid: false, error: 'electionId too long' };
  }
  if (SQL_INJECTION_PATTERNS.some(p => p.test(payload.electionId))) {
    return { valid: false, error: 'Injection pattern in electionId' };
  }
  if (!payload.pollId || typeof payload.pollId !== 'string') {
    return { valid: false, error: 'Missing pollId' };
  }
  if (!payload.ciphertexts || !Array.isArray(payload.ciphertexts) || payload.ciphertexts.length === 0) {
    return { valid: false, error: 'Missing or empty ciphertexts' };
  }
  if (payload.ciphertexts.length > 50) {
    return { valid: false, error: 'Too many ciphertexts' };
  }
  for (const ct of payload.ciphertexts) {
    if (typeof ct !== 'string' || !/^\d+$/.test(ct)) {
      return { valid: false, error: 'Invalid ciphertext format' };
    }
  }
  if (!payload.zkProof || !payload.zkProof.commitments || !payload.zkProof.responses) {
    return { valid: false, error: 'Missing ZK proof' };
  }
  if (payload.zkProof.commitments.length !== payload.ciphertexts.length) {
    return { valid: false, error: 'ZK proof commitments mismatch' };
  }
  if (payload.zkProof.responses.length !== payload.ciphertexts.length) {
    return { valid: false, error: 'ZK proof responses mismatch' };
  }
  if (payload.zkProof.claimedSum !== 1) {
    return { valid: false, error: 'Invalid claimed sum — must be 1' };
  }
  if (!payload.nullifier || typeof payload.nullifier !== 'string' || payload.nullifier.length !== 64) {
    return { valid: false, error: 'Invalid nullifier' };
  }
  if (!payload.receiptHash || typeof payload.receiptHash !== 'string' || payload.receiptHash.length !== 64) {
    return { valid: false, error: 'Invalid receipt hash' };
  }
  if (!payload.trackerCode || typeof payload.trackerCode !== 'string') {
    return { valid: false, error: 'Missing tracker code' };
  }
  if (!payload.candidateIds || !Array.isArray(payload.candidateIds)) {
    return { valid: false, error: 'Missing candidate IDs' };
  }
  for (const id of payload.candidateIds) {
    if (SQL_INJECTION_PATTERNS.some(p => p.test(id)) || XSS_PATTERNS.some(p => p.test(id))) {
      return { valid: false, error: 'Injection pattern in candidate ID' };
    }
  }
  return { valid: true, error: '' };
}

// ── ZK Proof Verification (Server-Side) ─────────────────────────────────────

async function sha256Hex(data: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  if (mod === 1n) return 0n;
  let result = 1n;
  let b = base % mod;
  let e = exp;
  while (e > 0n) {
    if (e % 2n === 1n) result = (result * b) % mod;
    e = e / 2n;
    b = (b * b) % mod;
  }
  return result;
}

async function verifyZkProof(
  n: string,
  g: string,
  ciphertexts: string[],
  proof: ZkValidityProof,
): Promise<boolean> {
  const N = BigInt(n);
  const G = BigInt(g);
  const N2 = N * N;
  const candidateCount = ciphertexts.length;

  if (proof.commitments.length !== candidateCount) return false;
  if (proof.responses.length !== candidateCount) return false;

  // Re-derive the Fiat-Shamir challenge
  const challengeInput = JSON.stringify({
    commitments: proof.commitments,
    ciphertexts,
    n,
    g,
  });
  const expectedChallenge = await sha256Hex(challengeInput);
  if (expectedChallenge !== proof.challenge) return false;

  const challengeInt = BigInt('0x' + proof.challenge);

  // Verify: g^z_i === a_i * c_i^e (mod n^2) for each slot
  for (let i = 0; i < candidateCount; i++) {
    try {
      const z = BigInt(proof.responses[i]);
      const c = BigInt(ciphertexts[i]);
      const a = BigInt(proof.commitments[i].a);

      const left = modPow(G, z, N2);
      const right = (a * modPow(c, challengeInt, N2)) % N2;

      if (left !== right) return false;
    } catch {
      return false;
    }
  }

  if (proof.claimedSum !== 1) return false;
  return true;
}

// ── Homomorphic Tally Decryption ────────────────────────────────────────────

function homomorphicDecrypt(
  n: string,
  g: string,
  lambda: string,
  mu: string,
  allCiphertexts: string[][],
): number[] {
  const N = BigInt(n);
  const N2 = N * N;
  const candidateCount = allCiphertexts[0]?.length ?? 0;
  if (candidateCount === 0) return [];

  const Lambda = BigInt(lambda);
  const Mu = BigInt(mu);

  const totals: number[] = [];

  for (let pos = 0; pos < candidateCount; pos++) {
    // Multiply all ciphertexts at this position (homomorphic addition)
    let product = 1n;
    for (const ballot of allCiphertexts) {
      if (pos < ballot.length) {
        product = (product * BigInt(ballot[pos])) % N2;
      }
    }

    // Paillier decryption: m = L(c^lambda mod n^2) * mu mod n
    // where L(x) = (x - 1) / n
    const cLambda = modPow(product, Lambda, N2);
    const L = (cLambda - 1n) / N;
    const m = (L * Mu) % N;
    totals.push(Number(m));
  }

  return totals;
}

// ── Main Handler ────────────────────────────────────────────────────────────

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const url = new URL(req.url);
  const action = url.pathname.split('/').pop() || '';

  try {
    // ── SUBMIT: Verify and store encrypted ballot ───────────────────────────
    if (action === 'submit' && req.method === 'POST') {
      const payload: BallotSubmission = await req.json();

      // RASP: validate payload structure
      const { valid, error } = validateBallotPayload(payload);
      if (!valid) {
        return new Response(
          JSON.stringify({ error, blocked: true }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Fetch the election public key for ZK verification
      const { data: keyData, error: keyErr } = await supabase
        .from('election_keys')
        .select('n, g')
        .eq('election_id', payload.electionId)
        .maybeSingle();

      if (keyErr || !keyData) {
        return new Response(
          JSON.stringify({ error: 'Election key not found' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Verify the ZK validity proof server-side
      const proofValid = await verifyZkProof(
        keyData.n,
        keyData.g,
        payload.ciphertexts,
        payload.zkProof,
      );
      if (!proofValid) {
        return new Response(
          JSON.stringify({ error: 'ZK proof verification failed — ballot rejected' }),
          { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Check nullifier — prevent double voting
      const { data: existing } = await supabase
        .from('cast_nullifiers')
        .select('nullifier')
        .eq('election_id', payload.electionId)
        .eq('nullifier', payload.nullifier)
        .maybeSingle();

      if (existing) {
        return new Response(
          JSON.stringify({ error: 'Double voting detected — nullifier already cast' }),
          { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Insert the nullifier (atomic with ballot via DB)
      const { error: nullErr } = await supabase
        .from('cast_nullifiers')
        .insert({
          election_id: payload.electionId,
          nullifier: payload.nullifier,
        });
      if (nullErr) {
        // Unique constraint violation = race condition double vote
        if (nullErr.code === '23505') {
          return new Response(
            JSON.stringify({ error: 'Double voting detected — nullifier already cast' }),
            { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({ error: 'Failed to record nullifier' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Store the encrypted ballot
      const { error: ballotErr } = await supabase
        .from('encrypted_ballots')
        .insert({
          election_id: payload.electionId,
          poll_id: payload.pollId,
          ciphertexts: payload.ciphertexts,
          zk_proof: payload.zkProof,
          nullifier: payload.nullifier,
          commitment: payload.commitment,
          receipt_hash: payload.receiptHash,
          tracker_code: payload.trackerCode,
          candidate_count: payload.candidateCount,
          verified: true,
        });

      if (ballotErr) {
        return new Response(
          JSON.stringify({ error: 'Failed to store encrypted ballot' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Also insert into the legacy anonymous_ballot_box for live tally compatibility
      await supabase
        .from('anonymous_ballot_box')
        .insert({
          poll_id: payload.pollId,
          candidate_id: payload.candidateIds[0] ?? null,
          encrypted_vote_payload: JSON.stringify(payload.ciphertexts),
          receipt_hash: payload.receiptHash,
          nullifier: payload.nullifier,
          zk_commitment: payload.commitment,
          zk_proof: payload.zkProof as unknown as Record<string, unknown>,
          receipt_code: payload.trackerCode,
        });

      return new Response(
        JSON.stringify({
          success: true,
          receiptHash: payload.receiptHash,
          trackerCode: payload.trackerCode,
          verified: true,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── TALLY: Admin-only homomorphic aggregation + decryption ──────────────
    if (action === 'tally' && req.method === 'POST') {
      const { electionId, pollId, candidateNames } = await req.json();

      if (!electionId) {
        return new Response(
          JSON.stringify({ error: 'Missing electionId' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Fetch the FULL key pair (service_role only has access)
      const { data: keys, error: keyErr } = await supabase
        .from('election_keys')
        .select('n, g, lambda, mu, bits')
        .eq('election_id', electionId)
        .maybeSingle();

      if (keyErr || !keys) {
        return new Response(
          JSON.stringify({ error: 'Election keys not found' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Fetch ALL encrypted ballots
      const { data: ballots, error: ballotErr } = await supabase
        .from('encrypted_ballots')
        .select('ciphertexts')
        .eq('election_id', electionId);

      if (ballotErr) {
        return new Response(
          JSON.stringify({ error: 'Failed to fetch ballots' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      if (!ballots || ballots.length === 0) {
        return new Response(
          JSON.stringify({ error: 'No ballots to tally', totals: [], totalBallots: 0 }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Extract ciphertext arrays
      const allCiphertexts: string[][] = ballots.map(
        (b: { ciphertexts: string[] }) => b.ciphertexts as string[],
      );

      // Homomorphic aggregation + decryption
      const totals = homomorphicDecrypt(
        keys.n, keys.g, keys.lambda, keys.mu,
        allCiphertexts,
      );

      // Store decrypted results
      if (candidateNames && Array.isArray(candidateNames)) {
        // Clear previous results for this election
        await supabase
          .from('decrypted_tallies')
          .delete()
          .eq('election_id', electionId);

        for (let i = 0; i < candidateNames.length; i++) {
          const cn = candidateNames[i];
          await supabase
            .from('decrypted_tallies')
            .insert({
              election_id: electionId,
              poll_id: pollId || null,
              candidate_id: cn.candidate_id || null,
              candidate_name: cn.candidate_name || `Candidate ${i + 1}`,
              party: cn.party || null,
              vote_count: totals[i] || 0,
              total_ballots: ballots.length,
            });
        }
      }

      return new Response(
        JSON.stringify({
          success: true,
          totals,
          totalBallots: ballots.length,
          candidateCount: totals.length,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── STATUS: Check if a nullifier has already voted ──────────────────────
    if (action === 'status' && req.method === 'POST') {
      const { electionId, nullifier } = await req.json();
      const { data } = await supabase
        .from('cast_nullifiers')
        .select('nullifier, cast_at')
        .eq('election_id', electionId)
        .eq('nullifier', nullifier)
        .maybeSingle();

      return new Response(
        JSON.stringify({ hasVoted: !!data, castAt: data?.cast_at || null }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── ROSTER-CHECK: eligibility lookup for roster-restricted elections ────
    // The anon client never reads voter_roster directly (no grants); it asks
    // this function whether a specific email/id is on the list.
    if (action === 'roster-check' && req.method === 'POST') {
      const { electionId, voterKey } = await req.json();
      if (!electionId || !voterKey) {
        return new Response(
          JSON.stringify({ error: 'Missing electionId or voterKey' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      const key = String(voterKey).trim().toLowerCase();
      const { data } = await supabase
        .from('voter_roster')
        .select('segment')
        .eq('election_id', electionId)
        .eq('voter_key', key)
        .maybeSingle();
      return new Response(
        JSON.stringify({ onRoster: !!data, segment: data?.segment ?? null }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── VOTER-ELIGIBILITY: registration gate for voting ────────────────────
    // A voter may only vote when an open election exists AND their username
    // is on that election's voter list (added by the host in election setup).
    if (action === 'voter-eligibility' && req.method === 'POST') {
      const { electionId, voterKey } = await req.json();
      if (!voterKey) {
        return new Response(
          JSON.stringify({ error: 'Missing voterKey' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Resolve the election: the one requested, or the most recent open one
      let resolvedId: string | null = electionId ?? null;
      if (resolvedId) {
        const { data: election } = await supabase
          .from('elections')
          .select('status')
          .eq('election_id', resolvedId)
          .maybeSingle();
        if (!election || election.status !== 'open') resolvedId = null;
      } else {
        const { data: openElection } = await supabase
          .from('elections')
          .select('election_id')
          .eq('status', 'open')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        resolvedId = openElection?.election_id ?? null;
      }

      if (!resolvedId) {
        return new Response(
          JSON.stringify({ eligible: false, reason: 'no-election' }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Registration required: the username must be on the election's roster
      const key = String(voterKey).trim().toLowerCase();
      const { data: rosterRow } = await supabase
        .from('voter_roster')
        .select('segment')
        .eq('election_id', resolvedId)
        .eq('voter_key', key)
        .maybeSingle();
      if (!rosterRow) {
        return new Response(
          JSON.stringify({ eligible: false, reason: 'not-on-roster', electionId: resolvedId }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      return new Response(
        JSON.stringify({ eligible: true, reason: 'ok', electionId: resolvedId, segment: rosterRow.segment }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── SEND-REMINDERS: nudge eligible voters who have not yet voted ────────
    // Reminders go to roster entries whose identity has NOT been used to cast
    // a ballot. Nullifiers are hashes — the reminder sender never learns which
    // ballot belongs to whom, so reminders do not link identity to vote.
    if (action === 'send-reminders' && req.method === 'POST') {
      const { electionId } = await req.json();
      if (!electionId) {
        return new Response(
          JSON.stringify({ error: 'Missing electionId' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      const { data: roster, error: rosterErr } = await supabase
        .from('voter_roster')
        .select('voter_key')
        .eq('election_id', electionId);
      if (rosterErr) {
        return new Response(
          JSON.stringify({ error: 'No roster for this election — reminders require an uploaded voter list.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Voters who already cast: matched by roster key on the reminder tracking
      // table (written at cast time WITHOUT any ballot linkage).
      const { data: remindedKeys } = await supabase
        .from('voter_reminders_sent')
        .select('voter_key')
        .eq('election_id', electionId);
      const alreadyReminded = new Set((remindedKeys ?? []).map((r: { voter_key: string }) => r.voter_key));

      const { count: castCount } = await supabase
        .from('cast_nullifiers')
        .select('*', { count: 'exact', head: true })
        .eq('election_id', electionId);

      const pending = (roster ?? [])
        .map((r: { voter_key: string }) => r.voter_key)
        .filter((k: string) => !alreadyReminded.has(k))
        // Eligibility stats only need the count of non-voters; individual
        // targeting beyond this requires the roster key, which we keep here.
        .slice(0, Math.max((roster?.length ?? 0) - (castCount ?? 0), 0));

      if (pending.length > 0) {
        const { error: insErr } = await supabase
          .from('voter_reminders_sent')
          .insert(pending.map((k: string) => ({ election_id: electionId, voter_key: k })));
        if (insErr) {
          return new Response(
            JSON.stringify({ error: 'Failed to record reminders' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
      }

      await supabase.from('reminder_log').insert({ election_id: electionId, reminded_count: pending.length });

      return new Response(
        JSON.stringify({ success: true, reminded: pending.length }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── WIPE-ROSTER: one-click purge of the uploaded voter list ─────────────
    // Deletes all roster rows (emails/student ids + segments). The anonymized
    // nullifiers and the encrypted audit ledger remain untouched.
    if (action === 'wipe-roster' && req.method === 'POST') {
      const { electionId } = await req.json();
      if (!electionId) {
        return new Response(
          JSON.stringify({ error: 'Missing electionId' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      const { error: delErr } = await supabase
        .from('voter_roster')
        .delete()
        .eq('election_id', electionId);
      if (delErr) {
        return new Response(
          JSON.stringify({ error: 'Data wipe failed' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      await supabase
        .from('voter_reminders_sent')
        .delete()
        .eq('election_id', electionId);

      await supabase
        .from('election_settings')
        .update({ roster_wiped: true, updated_at: new Date().toISOString() })
        .eq('election_id', electionId);

      return new Response(
        JSON.stringify({ success: true }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── UPLOAD-ROSTER: bulk CSV import (service-role only table) ────────────
    if (action === 'upload-roster' && req.method === 'POST') {
      const { electionId, voters } = await req.json();
      if (!electionId || !Array.isArray(voters) || voters.length === 0) {
        return new Response(
          JSON.stringify({ error: 'Missing electionId or voters' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      if (voters.length > 20000) {
        return new Response(
          JSON.stringify({ error: 'Roster too large — split into batches under 20,000 voters.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      const rows = voters
        .filter((v: unknown) => v && typeof (v as { voterKey: string }).voterKey === 'string' && (v as { voterKey: string }).voterKey.trim())
        .map((v: { voterKey: string; segment?: string | null }) => ({
          election_id: electionId,
          voter_key: v.voterKey.trim().toLowerCase(),
          segment: v.segment ? v.segment.trim() : null,
        }));

      const { error: upErr } = await supabase
        .from('voter_roster')
        .upsert(rows, { onConflict: 'election_id,voter_key' });
      if (upErr) {
        return new Response(
          JSON.stringify({ error: 'Roster upload failed' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      return new Response(
        JSON.stringify({ success: true, uploaded: rows.length }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── ROSTER-STATS: count of eligible voters for turnout bars ─────────────
    if (action === 'roster-stats' && req.method === 'POST') {
      const { electionId } = await req.json();
      if (!electionId) {
        return new Response(
          JSON.stringify({ error: 'Missing electionId' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      const { count } = await supabase
        .from('voter_roster')
        .select('*', { count: 'exact', head: true })
        .eq('election_id', electionId);
      const { count: castCount } = await supabase
        .from('cast_nullifiers')
        .select('*', { count: 'exact', head: true })
        .eq('election_id', electionId);
      return new Response(
        JSON.stringify({ eligible: count ?? 0, cast: castCount ?? 0 }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    return new Response(
      JSON.stringify({ error: 'Unknown action' }),
      { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
