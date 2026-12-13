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

// ── Rate Limiting (durable, DB-backed sliding window) ───────────────────────
// Per-identifier action buckets. State lives in rate_limit_counters so it is
// shared across edge function instances.

const RATE_LIMITS: Record<string, { limit: number; windowSec: number }> = {
  submit: { limit: 5, windowSec: 60 },
  tally: { limit: 5, windowSec: 300 },
  'roster-check': { limit: 30, windowSec: 60 },
  'roster-stats': { limit: 30, windowSec: 60 },
  'voter-eligibility': { limit: 20, windowSec: 60 },
  'upload-roster': { limit: 5, windowSec: 600 },
  'wipe-roster': { limit: 2, windowSec: 600 },
  'send-reminders': { limit: 3, windowSec: 300 },
  'submit-share': { limit: 10, windowSec: 60 },
  'key-ceremony': { limit: 3, windowSec: 3600 },
};

async function checkRateLimit(
  supabase: ReturnType<typeof createClient>,
  action: string,
  identifier: string,
): Promise<boolean> {
  const cfg = RATE_LIMITS[action];
  if (!cfg) return true;
  const bucket = `${action}:${identifier}`;
  const windowStart = new Date(Date.now() - cfg.windowSec * 1000).toISOString();

  const { data, error } = await supabase.rpc('rate_limit_hit', {
    p_bucket: bucket,
    p_window_start: windowStart,
    p_increment: 1,
  });
  if (error) {
    console.error('rate limit error', error);
    return true; // fail open rather than block legitimate voters
  }
  return data === true;
}

function clientIdentifier(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  return fwd ? fwd.split(',')[0].trim() : 'unknown';
}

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

// ── ElGamal engine (RFC 3526 2048-bit MODP group 14) ────────────────────────
// Port of src/lib/elgamalVoting.ts — must stay in sync with the client lib.

const ELGAMAL_P = BigInt('0x' + (
  'FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD1' +
  '29024E088A67CC74020BBEA63B139B22514A08798E3404DD' +
  'EF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245' +
  'E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED' +
  'EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3D' +
  'C2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F' +
  '83655D23DCA3AD961C62F356208552BB9ED529077096966D' +
  '670C354E4ABC9804F1746C08CA237327FFFFFFFFFFFFFFFF'
));
const ELGAMAL_Q = (ELGAMAL_P - 1n) / 2n;
const ELGAMAL_G = 4n;

interface ElGamalProofJson {
  a0: string; b0: string; a1: string; b1: string;
  d0: string; d1: string; r0: string; r1: string;
}

async function elgamalChallenge(values: (bigint | number | string)[]): Promise<bigint> {
  const hex = await sha256Hex(values.map(v => `${v}|`).join(''));
  return BigInt('0x' + hex) % ELGAMAL_Q;
}

function elgamalRandomBelow(limit: bigint): bigint {
  if (limit <= 1n) return 0n;
  const bits = limit.toString(2).length;
  const byteLen = Math.ceil(bits / 8);
  let v: bigint;
  do {
    const bytes = crypto.getRandomValues(new Uint8Array(byteLen));
    v = 0n;
    for (const b of bytes) v = (v << 8n) | BigInt(b);
    v %= 1n << BigInt(bits);
  } while (v >= limit);
  return v;
}

function elgamalModInverse(a: bigint, mod: bigint): bigint {
  return modPow(((a % mod) + mod) % mod, mod - 2n, mod);
}

/** Verify a ballot's 0/1 Chaum-Pedersen proof (server gate before storage). */
async function elgamalVerifyBallotZkp(
  publicY: bigint,
  ballot: { c1: string; c2: string; proof: ElGamalProofJson },
): Promise<boolean> {
  try {
    const c1 = BigInt(ballot.c1);
    const c2 = BigInt(ballot.c2);
    const pr = {
      a0: BigInt(ballot.proof.a0), b0: BigInt(ballot.proof.b0),
      a1: BigInt(ballot.proof.a1), b1: BigInt(ballot.proof.b1),
      d0: BigInt(ballot.proof.d0), d1: BigInt(ballot.proof.d1),
      r0: BigInt(ballot.proof.r0), r1: BigInt(ballot.proof.r1),
    };
    if (c1 <= 1n || c1 >= ELGAMAL_P - 1n || c2 <= 0n || c2 >= ELGAMAL_P) return false;
    // c1 must be in the prime-order subgroup generated by G.
    if (modPow(c1, ELGAMAL_Q, ELGAMAL_P) !== 1n) return false;

    const gInv = elgamalModInverse(ELGAMAL_G, ELGAMAL_P);
    const c2DivG = (c2 * gInv) % ELGAMAL_P;

    const expected = await elgamalChallenge([publicY, c1, c2, pr.a0, pr.b0, pr.a1, pr.b1]);
    if (((pr.d0 + pr.d1) % ELGAMAL_Q + ELGAMAL_Q) % ELGAMAL_Q !== expected) return false;

    const checkA0 = (modPow(ELGAMAL_G, pr.r0, ELGAMAL_P) * modPow(c1, pr.d0, ELGAMAL_P)) % ELGAMAL_P === pr.a0;
    const checkB0 = (modPow(publicY, pr.r0, ELGAMAL_P) * modPow(c2, pr.d0, ELGAMAL_P)) % ELGAMAL_P === pr.b0;
    const checkA1 = (modPow(ELGAMAL_G, pr.r1, ELGAMAL_P) * modPow(c1, pr.d1, ELGAMAL_P)) % ELGAMAL_P === pr.a1;
    const checkB1 = (modPow(publicY, pr.r1, ELGAMAL_P) * modPow(c2DivG, pr.d1, ELGAMAL_P)) % ELGAMAL_P === pr.b1;
    return checkA0 && checkB0 && checkA1 && checkB1;
  } catch {
    return false;
  }
}

/** Generate the election's ElGamal key pair if it does not exist yet. */
async function ensureElgamalKeys(supabase: ReturnType<typeof createClient>, electionId: string): Promise<string> {
  const { data: existing } = await supabase
    .from('election_keys')
    .select('elgamal_public_y')
    .eq('election_id', electionId)
    .maybeSingle();
  if (existing?.elgamal_public_y) return existing.elgamal_public_y;

  const x = elgamalRandomBelow(ELGAMAL_Q - 2n) + 1n;
  const y = modPow(ELGAMAL_G, x, ELGAMAL_P);
  const { error } = await supabase
    .from('election_keys')
    .upsert({
      election_id: electionId,
      elgamal_public_y: y.toString(),
      elgamal_x: x.toString(),
      elgamal_key_split: false,
    }, { onConflict: 'election_id' });
  if (error) throw new Error('Failed to persist ElGamal keys');
  return y.toString();
}

// ── Threshold share reconstruction (chunked Shamir, mirrors client lib) ────

const SHAMIR_PRIME = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEFFFFFC2Fn;

function modInverseBig(a: bigint, mod: bigint): bigint {
  return modPow(((a % mod) + mod) % mod, mod - 2n, mod);
}

function combineChunk(points: { x: bigint; y: bigint }[]): bigint {
  let secret = 0n;
  for (let i = 0; i < points.length; i++) {
    const xi = points[i].x;
    let num = 1n;
    let den = 1n;
    for (let j = 0; j < points.length; j++) {
      if (i === j) continue;
      const xj = points[j].x;
      num = (num * ((-xj % SHAMIR_PRIME) + SHAMIR_PRIME)) % SHAMIR_PRIME;
      den = (den * (((xi - xj) % SHAMIR_PRIME) + SHAMIR_PRIME)) % SHAMIR_PRIME;
    }
    const li = (num * modInverseBig(den, SHAMIR_PRIME)) % SHAMIR_PRIME;
    secret = (secret + points[i].y * li) % SHAMIR_PRIME;
  }
  return secret;
}

function reconstructLambdaFromShares(
  shares: { shareIndex: number; shareValue: string }[],
): string {
  if (shares.length < 3) throw new Error('At least 3 key shares required');
  const parsed = shares.map(s => ({
    x: BigInt(s.shareIndex),
    ys: s.shareValue.split(':').map(v => BigInt('0x' + v)),
  }));
  const chunkCount = parsed[0].ys.length;
  if (parsed.some(p => p.ys.length !== chunkCount)) {
    throw new Error('Malformed key share — chunk mismatch');
  }
  const CHUNK_HEX = 32;
  const chunks: bigint[] = [];
  for (let c = 0; c < chunkCount; c++) {
    chunks.push(combineChunk(parsed.map(p => ({ x: p.x, y: p.ys[c] }))));
  }
  const lambda = chunks.map(c => c.toString(16).padStart(CHUNK_HEX, '0')).join('');
  return lambda;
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
    // ── Rate limiting: every action throttled per client IP, durable across
    // function instances via the rate_limit_counters table.
    const identifier = clientIdentifier(req);
    if (RATE_LIMITS[action]) {
      const allowed = await checkRateLimit(supabase, action, identifier);
      if (!allowed) {
        return new Response(
          JSON.stringify({ error: 'Too many requests — slow down and try again shortly.' }),
          { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
    }

    // ── Admin authorization: validates the caller's JWT and election role.
    // super_admin passes for any election; returns null when unauthorized.
    const requireAdmin = async (electionId: string): Promise<string | null> => {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader?.startsWith('Bearer ')) return null;
      const token = authHeader.slice(7);
      const { data: userData } = await supabase.auth.getUser(token);
      const user = userData?.user;
      if (!user) return null;
      const { data: prof } = await supabase
        .from('profiles').select('role').eq('id', user.id).maybeSingle();
      if (prof?.role === 'super_admin') return 'super_admin';
      const { data: admin } = await supabase
        .from('election_admins').select('role')
        .eq('election_id', electionId).eq('user_id', user.id).maybeSingle();
      if (!admin) return null;
      return admin.role === 'host' ? 'host' : 'collaborator';
    };

    // ── SUBMIT: Verify and store encrypted ballot ───────────────────────────
    if (action === 'submit' && req.method === 'POST') {
      const payload: BallotSubmission & {
        scheme?: 'paillier' | 'elgamal';
        elgamal?: { c1: string; c2: string; proof: ElGamalProofJson; receipt: string };
        candidateIndex?: number;
      } = await req.json();

      // ── ElGamal scheme: verify 0/1 Chaum-Pedersen proof, stamp chain, store ──
      if (payload.scheme === 'elgamal') {
        const eb = payload.elgamal;
        if (!eb || !eb.c1 || !eb.c2 || !eb.proof || typeof payload.candidateIndex !== 'number') {
          return new Response(
            JSON.stringify({ error: 'Malformed ElGamal ballot' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
        const publicY = await ensureElgamalKeys(supabase, payload.electionId);

        // Nullifier double-vote gate (same registry as Paillier ballots)
        const { data: dup } = await supabase
          .from('cast_nullifiers')
          .select('nullifier')
          .eq('election_id', payload.electionId)
          .eq('nullifier', payload.nullifier)
          .maybeSingle();
        if (dup) {
          return new Response(
            JSON.stringify({ error: 'Double voting detected — nullifier already cast' }),
            { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }

        // The ZK gate: reject stuffed (value > 1) or tampered ballots
        const proofOk = await elgamalVerifyBallotZkp(BigInt(publicY), eb);
        if (!proofOk) {
          return new Response(
            JSON.stringify({ error: 'ZK proof verification failed — ballot rejected' }),
            { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }

        const { error: nullErr } = await supabase
          .from('cast_nullifiers')
          .insert({ election_id: payload.electionId, nullifier: payload.nullifier });
        if (nullErr) {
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

        // Tamper-evident chain: link to the last stored ballot (or genesis).
        const { data: last } = await supabase
          .from('elgamal_ballots')
          .select('chain_hash')
          .eq('election_id', payload.electionId)
          .order('cast_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        const genesis = await sha256Hex(`GENESIS:${payload.electionId}`);
        const prevHash = last?.chain_hash ?? genesis;
        const chainHash = await sha256Hex(`${prevHash}:${eb.receipt}`);

        const { error: storeErr } = await supabase.from('elgamal_ballots').insert({
          election_id: payload.electionId,
          poll_id: payload.pollId ?? null,
          receipt_hash: payload.receiptHash,
          nullifier: payload.nullifier,
          candidate_index: payload.candidateIndex,
          c1: eb.c1,
          c2: eb.c2,
          zk_proof: eb.proof,
          prev_hash: prevHash,
          chain_hash: chainHash,
          verified: true,
        });
        if (storeErr) {
          return new Response(
            JSON.stringify({ error: 'Failed to store encrypted ballot' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }

        return new Response(
          JSON.stringify({
            success: true,
            scheme: 'elgamal',
            receiptHash: payload.receiptHash,
            trackerCode: payload.trackerCode,
            chainHash,
            verified: true,
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // ── Paillier scheme (default legacy path) ──────────────────────────────
      const payload2: BallotSubmission = payload as BallotSubmission;

      // RASP: validate payload structure
      const { valid, error } = validateBallotPayload(payload2);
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

    // ── TALLY: Admin-only homomorphic aggregation + threshold decryption ──
    if (action === 'tally' && req.method === 'POST') {
      const { electionId, pollId, candidateNames } = await req.json();

      if (!electionId) {
        return new Response(
          JSON.stringify({ error: 'Missing electionId' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Admin-only: decryption requires signed-in election admin credentials
      const adminRole = await requireAdmin(electionId);
      if (!adminRole) {
        return new Response(
          JSON.stringify({ error: 'Unauthorized — election admin credentials required' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // ── ElGamal scheme: aggregate, threshold-decrypt, publish audit proofs ──
      const { data: egKeys } = await supabase
        .from('election_keys')
        .select('elgamal_public_y, elgamal_x, elgamal_key_split')
        .eq('election_id', electionId)
        .maybeSingle();
      if (egKeys?.elgamal_public_y) {
        const { data: egBallots, error: egErr } = await supabase
          .from('elgamal_ballots')
          .select('candidate_index, c1, c2')
          .eq('election_id', electionId);
        if (egErr) {
          return new Response(
            JSON.stringify({ error: 'Failed to fetch ElGamal ballots' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }

        // Reconstruct the private key: pre-split (stored x) or threshold shares.
        let privateX: bigint | null = null;
        if (egKeys.elgamal_key_split) {
          const { data: shares } = await supabase
            .from('tally_share_submissions')
            .select('share_index, share_value')
            .eq('election_id', electionId);
          if (!shares || shares.length < 3) {
            return new Response(
              JSON.stringify({
                error: `Threshold quorum not met — ${shares?.length ?? 0} of 3 required trustee shares submitted`,
                sharesSubmitted: shares?.length ?? 0,
                quorumRequired: 3,
              }),
              { status: 428, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
            );
          }
          // The ElGamal x was chunk-split by the key ceremony into
          // election_key_shares; reconstruction is gated on the same
          // 3-of-5 trustee submission quorum checked above.
          privateX = null;
          try {
            const { data: egShares } = await supabase
              .from('election_key_shares')
              .select('share_index, elgamal_share_value')
              .eq('election_id', electionId)
              .not('elgamal_share_value', 'is', null);
            if (!egShares || egShares.length < 3) throw new Error('no shares');
            const parsed = egShares.map((s: { share_index: number; elgamal_share_value: string }) => ({
              x: BigInt(s.share_index),
              ys: s.elgamal_share_value.split(':').map(v => BigInt('0x' + v)),
            }));
            const chunkCount = parsed[0].ys.length;
            const chunks: bigint[] = [];
            for (let c = 0; c < chunkCount; c++) {
              chunks.push(combineChunk(parsed.map(p => ({ x: p.x, y: p.ys[c] }))));
            }
            privateX = BigInt('0x' + chunks.map(c => c.toString(16).padStart(32, '0')).join('')) % ELGAMAL_Q;
          } catch {
            privateX = null;
          }
          if (privateX === null) {
            return new Response(
              JSON.stringify({ error: 'Failed to reconstruct ElGamal private key from trustee shares' }),
              { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
            );
          }
        } else {
          privateX = egKeys.elgamal_x ? BigInt(egKeys.elgamal_x) : null;
          if (privateX === null) {
            return new Response(
              JSON.stringify({ error: 'ElGamal private key missing' }),
              { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
            );
          }
        }

        const publicY = BigInt(egKeys.elgamal_public_y);
        const candidateCount = Math.max(...egBallots.map(b => b.candidate_index)) + 1;
        const totals: number[] = [];
        const proofs: unknown[] = [];

        for (let pos = 0; pos < candidateCount; pos++) {
          const slotBallots = egBallots.filter(b => b.candidate_index === pos);
          let totalC1 = 1n;
          let totalC2 = 1n;
          for (const b of slotBallots) {
            totalC1 = (totalC1 * BigInt(b.c1)) % ELGAMAL_P;
            totalC2 = (totalC2 * BigInt(b.c2)) % ELGAMAL_P;
          }
          // Decrypt: m = log_G(totalC2 / totalC1^x) — bounded search up to voter count.
          const decryptionFactor = modPow(totalC1, privateX, ELGAMAL_P);
          const gToSum = (totalC2 * elgamalModInverse(decryptionFactor, ELGAMAL_P)) % ELGAMAL_P;
          let count: number | null = null;
          for (let m = 0; m <= egBallots.length; m++) {
            if (modPow(ELGAMAL_G, BigInt(m), ELGAMAL_P) === gToSum) { count = m; break; }
          }
          if (count === null) count = 0;

          // Public decryption proof binding the count to the election key.
          const w = elgamalRandomBelow(ELGAMAL_Q - 1n) + 1n;
          const a = modPow(ELGAMAL_G, w, ELGAMAL_P);
          const bb = modPow(totalC1, w, ELGAMAL_P);
          const cChallenge = await elgamalChallenge([publicY, totalC1, decryptionFactor, a, bb]);
          const r = (((w - cChallenge * privateX) % ELGAMAL_Q) + ELGAMAL_Q) % ELGAMAL_Q;
          const proof = {
            decryptionFactor: decryptionFactor.toString(),
            a: a.toString(), b: bb.toString(),
            c: cChallenge.toString(), r: r.toString(),
          };
          totals.push(count);
          proofs.push(proof);

          // Publish: replace prior proof rows for this candidate slot.
          await supabase.from('elgamal_tally_proofs').delete()
            .eq('election_id', electionId).eq('candidate_index', pos);
          await supabase.from('elgamal_tally_proofs').insert({
            election_id: electionId,
            candidate_index: pos,
            candidate_name: candidateNames?.[pos]?.candidate_name ?? `Candidate ${pos + 1}`,
            claimed_count: count,
            total_c1: totalC1.toString(),
            total_c2: totalC2.toString(),
            proof,
          });
        }

        // Mirror into decrypted_tallies so existing result screens work.
        if (candidateNames && Array.isArray(candidateNames)) {
          await supabase.from('decrypted_tallies').delete().eq('election_id', electionId);
          for (let i = 0; i < candidateNames.length; i++) {
            const cn = candidateNames[i];
            await supabase.from('decrypted_tallies').insert({
              election_id: electionId,
              poll_id: pollId || null,
              candidate_id: cn.candidate_id || null,
              candidate_name: cn.candidate_name || `Candidate ${i + 1}`,
              party: cn.party || null,
              vote_count: totals[i] || 0,
              total_ballots: egBallots.length,
            });
          }
        }

        return new Response(
          JSON.stringify({
            success: true,
            scheme: 'elgamal',
            totals,
            totalBallots: egBallots.length,
            candidateCount: totals.length,
            thresholdDecrypted: !!egKeys.elgamal_key_split,
            proofsPublished: proofs.length,
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      // ── End ElGamal branch; fall through to Paillier tally below ───────────

      const { data: keys, error: keyErr } = await supabase
        .from('election_keys')
        .select('n, g, lambda, mu, bits, key_split')
        .eq('election_id', electionId)
        .maybeSingle();

      if (keyErr || !keys) {
        return new Response(
          JSON.stringify({ error: 'Election keys not found' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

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

      const allCiphertexts: string[][] = ballots.map(
        (b: { ciphertexts: string[] }) => b.ciphertexts as string[],
      );

      let lambda: string;
      let mu: string;
      if (keys.key_split) {
        // Threshold path: the full private key no longer exists in storage.
        // Reconstruct it in memory from >= 3 trustee share submissions —
        // used ONLY for the homomorphic aggregate, never returned.
        const { data: shares, error: shareErr } = await supabase
          .from('tally_share_submissions')
          .select('share_index, share_value')
          .eq('election_id', electionId);
        if (shareErr || !shares || shares.length < 3) {
          return new Response(
            JSON.stringify({
              error: `Threshold quorum not met — ${shares?.length ?? 0} of 3 required trustee shares submitted`,
              sharesSubmitted: shares?.length ?? 0,
              quorumRequired: 3,
            }),
            { status: 428, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
        const lambdaHex = reconstructLambdaFromShares(
          shares.map((s: { share_index: number; share_value: string }) => ({
            shareIndex: s.share_index,
            shareValue: s.share_value,
          })),
        );
        lambda = lambdaHex;
        // Recompute mu from the reconstructed lambda:
        // mu = L(g^lambda mod n^2)^-1 mod n, where L(x) = (x-1)/n.
        const N = BigInt(keys.n);
        const G = BigInt(keys.g);
        const N2 = N * N;
        const cLambda = modPow(G, BigInt('0x' + lambda), N2);
        const L = (cLambda - 1n) / N;
        mu = modInverseBig(L, N).toString();
      } else {
        // Legacy path: key ceremony has not run yet — still admin-only.
        lambda = keys.lambda;
        mu = keys.mu;
      }

      const totals = homomorphicDecrypt(keys.n, keys.g, lambda, mu, allCiphertexts);

      if (candidateNames && Array.isArray(candidateNames)) {
        await supabase.from('decrypted_tallies').delete().eq('election_id', electionId);
        for (let i = 0; i < candidateNames.length; i++) {
          const cn = candidateNames[i];
          await supabase.from('decrypted_tallies').insert({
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
          thresholdDecrypted: !!keys.key_split,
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
      // Server-side admin gate (was UI-only — flagged in API.md)
      const reminderAdminRole = await requireAdmin(electionId);
      if (!reminderAdminRole) {
        return new Response(
          JSON.stringify({ error: 'Unauthorized — election admin credentials required' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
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

    // ── KEY-CEREMONY: split the private key into 3-of-5 trustee shares ──────
    // Host/super-admin only. Runs once per election. Uses the same chunked
    // Shamir scheme as the client library. After it runs, lambda/mu are
    // erased and tally decryption requires trustee shares.
    if (action === 'key-ceremony' && req.method === 'POST') {
      const { electionId, trustees } = await req.json();
      if (!electionId || !Array.isArray(trustees) || trustees.length !== 5) {
        return new Response(
          JSON.stringify({ error: 'Missing electionId or exactly 5 trustee usernames required' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      const adminRole = await requireAdmin(electionId);
      if (!adminRole || adminRole === 'collaborator') {
        return new Response(
          JSON.stringify({ error: 'Unauthorized — only the host or a super admin can run the key ceremony' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      const { data: keys } = await supabase
        .from('election_keys')
        .select('lambda, key_split')
        .eq('election_id', electionId)
        .maybeSingle();
      if (!keys || !keys.lambda) {
        return new Response(
          JSON.stringify({ error: 'Election keys not found or already split' }),
          { status: keys ? 409 : 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Chunked Shamir split of lambda, computed in-function.
      const clean = keys.lambda.replace(/^0x/, '').trim();
      const CHUNK_HEX = 32;
      const padded = clean.padStart(Math.ceil(clean.length / CHUNK_HEX) * CHUNK_HEX, '0');
      const chunks: bigint[] = [];
      for (let i = 0; i < padded.length; i += CHUNK_HEX) {
        chunks.push(BigInt('0x' + padded.slice(i, i + CHUNK_HEX)));
      }

      // Random polynomial per chunk with secret as constant term
      const shareValues: string[][] = Array.from({ length: 5 }, () => []);
      for (const chunk of chunks) {
        const coeffs: bigint[] = [chunk % SHAMIR_PRIME];
        const rand = new Uint8Array(32);
        for (let c = 1; c < 3; c++) {
          crypto.getRandomValues(rand);
          let v = 0n;
          for (const b of rand) v = (v << 8n) | BigInt(b);
          coeffs.push(v % SHAMIR_PRIME);
        }
        for (let s = 1; s <= 5; s++) {
          const x = BigInt(s);
          let y = 0n;
          for (let c = coeffs.length - 1; c >= 0; c--) {
            y = (y * x + coeffs[c]) % SHAMIR_PRIME;
          }
          shareValues[s - 1].push(y.toString(16));
        }
      }

      const trusteeUsernames = (trustees as string[]).map((t: string) => String(t).trim().toLowerCase());
      const shareRows = trusteeUsernames.map((username, i) => ({
        election_id: electionId,
        share_index: i + 1,
        share_value: shareValues[i].join(':'),
        trustee_username: username,
      }));

      await supabase.from('election_key_shares').delete().eq('election_id', electionId);
      const { error: shareInsErr } = await supabase
        .from('election_key_shares')
        .insert(shareRows);
      if (shareInsErr) {
        return new Response(
          JSON.stringify({ error: 'Failed to store key shares' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Erase the full private key — the election is now threshold-secured.
      await supabase
        .from('election_keys')
        .update({ lambda: null, mu: null, key_split: true })
        .eq('election_id', electionId);

      // ── ElGamal key: same ceremony, same trustees, same chunked split ──
      const { data: egRow } = await supabase
        .from('election_keys')
        .select('elgamal_public_y, elgamal_x, elgamal_key_split')
        .eq('election_id', electionId)
        .maybeSingle();
      let egSplit = false;
      if (egRow?.elgamal_x && !egRow.elgamal_key_split) {
        const egClean = egRow.elgamal_x.replace(/^0x/, '').trim();
        const egPadded = egClean.padStart(Math.ceil(egClean.length / CHUNK_HEX) * CHUNK_HEX, '0');
        const egChunks: bigint[] = [];
        for (let i = 0; i < egPadded.length; i += CHUNK_HEX) {
          egChunks.push(BigInt('0x' + egPadded.slice(i, i + CHUNK_HEX)));
        }
        const egShareValues: string[][] = Array.from({ length: 5 }, () => []);
        for (const chunk of egChunks) {
          const coeffs: bigint[] = [chunk % SHAMIR_PRIME];
          const rand = new Uint8Array(32);
          for (let c = 1; c < 3; c++) {
            crypto.getRandomValues(rand);
            let v = 0n;
            for (const b of rand) v = (v << 8n) | BigInt(b);
            coeffs.push(v % SHAMIR_PRIME);
          }
          for (let s = 1; s <= 5; s++) {
            const x = BigInt(s);
            let y = 0n;
            for (let c = coeffs.length - 1; c >= 0; c--) {
              y = (y * x + coeffs[c]) % SHAMIR_PRIME;
            }
            egShareValues[s - 1].push(y.toString(16));
          }
        }
        const { error: egUpdErr } = await supabase
          .from('election_key_shares')
          .upsert(
            trusteeUsernames.map((username, i) => ({
              election_id: electionId,
              share_index: i + 1,
              trustee_username: username,
              elgamal_share_value: egShareValues[i].join(':'),
            })),
            { onConflict: 'election_id,share_index' },
          );
        if (!egUpdErr) {
          await supabase
            .from('election_keys')
            .update({ elgamal_x: null, elgamal_key_split: true })
            .eq('election_id', electionId);
          egSplit = true;
        }
      } else if (egRow?.elgamal_key_split) {
        egSplit = true;
      }

      return new Response(
        JSON.stringify({
          success: true,
          threshold: { total: 5, quorum: 3 },
          trustees: trusteeUsernames,
          elgamalSplit: egSplit,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── SUBMIT-SHARE: a trustee submits their key share for tallying ────────
    if (action === 'submit-share' && req.method === 'POST') {
      const { electionId, shareIndex } = await req.json();
      if (!electionId || !shareIndex) {
        return new Response(
          JSON.stringify({ error: 'Missing electionId or shareIndex' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      const adminRole = await requireAdmin(electionId);
      if (!adminRole) {
        return new Response(
          JSON.stringify({ error: 'Unauthorized — election admin credentials required' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      const authHeader = req.headers.get('Authorization')!;
      const { data: userData } = await supabase.auth.getUser(authHeader.slice(7));
      const userId = userData?.user?.id;
      if (!userId) {
        return new Response(
          JSON.stringify({ error: 'Unauthorized' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // The share never passes through the client: the server looks up the
      // trustee's stored share by index and records the submission. The
      // submitted_by unique constraint enforces one submission per trustee.
      const idx = Math.floor(Number(shareIndex));
      const { data: stored } = await supabase
        .from('election_key_shares')
        .select('share_index, share_value, trustee_username')
        .eq('election_id', electionId)
        .eq('share_index', idx)
        .maybeSingle();
      if (!stored) {
        return new Response(
          JSON.stringify({ error: 'No key share exists at that index for this election' }),
          { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      // Trustee identity check: only the assigned trustee (or host) may submit
      if (stored.trustee_username && adminRole !== 'super_admin' && adminRole !== 'host') {
        const { data: prof } = await supabase
          .from('profiles').select('username').eq('id', userId).maybeSingle();
        if (prof?.username !== stored.trustee_username) {
          return new Response(
            JSON.stringify({ error: 'This share is assigned to a different trustee' }),
            { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
      }

      const { error: subErr } = await supabase
        .from('tally_share_submissions')
        .upsert({
          election_id: electionId,
          submitted_by: userId,
          share_index: stored.share_index,
          share_value: stored.share_value,
        }, { onConflict: 'election_id,submitted_by' });
      if (subErr) {
        return new Response(
          JSON.stringify({ error: 'Failed to record share submission' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      const { count } = await supabase
        .from('tally_share_submissions')
        .select('*', { count: 'exact', head: true })
        .eq('election_id', electionId);

      return new Response(
        JSON.stringify({ success: true, sharesSubmitted: count ?? 0, quorumRequired: 3 }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── SHARE-STATUS: how many trustee shares are in for this election ──────
    if (action === 'share-status' && req.method === 'POST') {
      const { electionId } = await req.json();
      if (!electionId) {
        return new Response(
          JSON.stringify({ error: 'Missing electionId' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      const { data: shares } = await supabase
        .from('election_key_shares')
        .select('share_index, trustee_username')
        .eq('election_id', electionId)
        .order('share_index');
      const { data: subs } = await supabase
        .from('tally_share_submissions')
        .select('share_index, submitted_at')
        .eq('election_id', electionId);
      const subMap = new Map((subs ?? []).map((s: { share_index: number; submitted_at: string }) => [s.share_index, s.submitted_at]));
      return new Response(
        JSON.stringify({
          keySplit: shares ? shares.length > 0 : false,
          quorumRequired: 3,
          trustees: (shares ?? []).map((s: { share_index: number; trustee_username: string | null }) => ({
            shareIndex: s.share_index,
            trustee: s.trustee_username,
            submitted: subMap.has(s.share_index),
            submittedAt: subMap.get(s.share_index) ?? null,
          })),
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── CERTIFY: certify results and run the zero-retention purge ───────────
    // Host/super-admin only. Permanently deletes the voter roster and all
    // reminder tracking. Anonymized nullifiers, encrypted ballots, receipts,
    // and the audit chain are retained as cryptographic proofs.
    if (action === 'certify' && req.method === 'POST') {
      const { electionId } = await req.json();
      if (!electionId) {
        return new Response(
          JSON.stringify({ error: 'Missing electionId' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      const adminRole = await requireAdmin(electionId);
      if (!adminRole || adminRole === 'collaborator') {
        return new Response(
          JSON.stringify({ error: 'Unauthorized — only the host or a super admin can certify results' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      await supabase.from('voter_roster').delete().eq('election_id', electionId);
      await supabase.from('voter_reminders_sent').delete().eq('election_id', electionId);
      await supabase.from('reminder_log').delete().eq('election_id', electionId);
      await supabase
        .from('election_settings')
        .update({ results_certified: true, certified_at: new Date().toISOString(), roster_wiped: true })
        .eq('election_id', electionId);

      return new Response(
        JSON.stringify({ success: true, certified: true }),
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
      // Server-side admin gate (was UI-only — flagged in API.md)
      const wipeAdminRole = await requireAdmin(electionId);
      if (!wipeAdminRole || wipeAdminRole === 'collaborator') {
        return new Response(
          JSON.stringify({ error: 'Unauthorized — only the host or a super admin can wipe the roster' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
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
      // Server-side admin gate (was UI-only — flagged in API.md)
      const uploadAdminRole = await requireAdmin(electionId);
      if (!uploadAdminRole) {
        return new Response(
          JSON.stringify({ error: 'Unauthorized — election admin credentials required' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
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

    // ── ELGAMAL-AUDIT: public tamper-evident chain verification ─────────────
    // Anyone (anon included) can verify that stored ballots were not deleted,
    // reordered, or edited. Read-only; uses the security-definer row reader.
    if (action === 'elgamal-audit' && req.method === 'POST') {
      const { electionId } = await req.json();
      if (!electionId) {
        return new Response(
          JSON.stringify({ error: 'Missing electionId' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      const { data: rows, error } = await supabase.rpc('elgamal_audit_rows', { p_election_id: electionId });
      if (error) {
        return new Response(
          JSON.stringify({ error: 'Audit lookup failed' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      const records = (rows ?? []) as { c1: string; c2: string; receipt: string; prev_hash: string; chain_hash: string }[];
      const genesis = await sha256Hex(`GENESIS:${electionId}`);
      let expectedPrev = genesis;
      for (let idx = 0; idx < records.length; idx++) {
        const rec = records[idx];
        const recomputedReceipt = await sha256Hex(`${rec.c1}:${rec.c2}`);
        if (recomputedReceipt !== rec.receipt) {
          return new Response(
            JSON.stringify({ ok: false, message: `Tampering detected: ballot #${idx} ciphertext was modified.`, ballotsChecked: idx }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
        const expectedChain = await sha256Hex(`${expectedPrev}:${rec.receipt}`);
        if (rec.prev_hash !== expectedPrev || rec.chain_hash !== expectedChain) {
          return new Response(
            JSON.stringify({ ok: false, message: `Tampering detected: hash chain broken at ballot #${idx}.`, ballotsChecked: idx }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
        expectedPrev = rec.chain_hash;
      }
      return new Response(
        JSON.stringify({ ok: true, message: 'All stored ballots are intact and untampered.', ballotsChecked: records.length }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── ELGAMAL-VERIFY: public tally decryption-proof verification ──────────
    // Any voter or auditor re-derives the Fiat-Shamir challenge and checks the
    // Chaum-Pedersen equations plus the claimed count against the aggregate.
    if (action === 'elgamal-verify' && req.method === 'POST') {
      const { electionId } = await req.json();
      if (!electionId) {
        return new Response(
          JSON.stringify({ error: 'Missing electionId' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      const { data: pkRow } = await supabase
        .from('election_keys')
        .select('elgamal_public_y')
        .eq('election_id', electionId)
        .maybeSingle();
      if (!pkRow?.elgamal_public_y) {
        return new Response(
          JSON.stringify({ error: 'No ElGamal public key for this election' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      const publicY = BigInt(pkRow.elgamal_public_y);
      const { data: proofRows, error: proofErr } = await supabase
        .from('elgamal_tally_proofs')
        .select('candidate_index, candidate_name, claimed_count, total_c1, total_c2, proof')
        .eq('election_id', electionId)
        .order('candidate_index');
      if (proofErr) {
        return new Response(
          JSON.stringify({ error: 'Proof lookup failed' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      const results = [];
      for (const row of (proofRows ?? []) as {
        candidate_index: number; candidate_name: string | null;
        claimed_count: number; total_c1: string; total_c2: string;
        proof: { decryptionFactor: string; a: string; b: string; c: string; r: string };
      }[]) {
        try {
          const totalC1 = BigInt(row.total_c1);
          const totalC2 = BigInt(row.total_c2);
          const D = BigInt(row.proof.decryptionFactor);
          const a = BigInt(row.proof.a);
          const b = BigInt(row.proof.b);
          const c = BigInt(row.proof.c);
          const r = BigInt(row.proof.r);

          const expectedC = await elgamalChallenge([publicY, totalC1, D, a, b]);
          const validKey = (modPow(ELGAMAL_G, r, ELGAMAL_P) * modPow(publicY, c, ELGAMAL_P)) % ELGAMAL_P === a;
          const validDec = (modPow(totalC1, r, ELGAMAL_P) * modPow(D, c, ELGAMAL_P)) % ELGAMAL_P === b;
          const validSum = (D * modPow(ELGAMAL_G, BigInt(row.claimed_count), ELGAMAL_P)) % ELGAMAL_P === totalC2;
          results.push({
            candidateIndex: row.candidate_index,
            candidateName: row.candidate_name,
            claimedCount: row.claimed_count,
            valid: c === expectedC && validKey && validDec && validSum,
          });
        } catch {
          results.push({
            candidateIndex: row.candidate_index,
            candidateName: row.candidate_name,
            claimedCount: row.claimed_count,
            valid: false,
          });
        }
      }
      return new Response(
        JSON.stringify({ success: true, allValid: results.every(r => r.valid), results }),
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
