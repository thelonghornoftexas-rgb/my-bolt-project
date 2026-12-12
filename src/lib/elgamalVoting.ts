/**
 * ============================================================================
 *  EXPONENTIAL ELGAMAL VOTING ENGINE + CHAUM-PEDERSEN ZK PROOFS
 * ============================================================================
 *
 *  TypeScript port of the supplied ElGamal voting algorithm, upgraded to the
 *  2048-bit RFC 3526 MODP safe-prime group (the demo used a 256-bit prime,
 *  which is fine for a laptop demo but not for a production ballot box).
 *
 *  Per-ballot 0/1 proof: each candidate slot is an independent Exponential
 *  ElGamal encryption of 0 or 1 with a Chaum-Pedersen OR-proof that the
 *  encrypted value is strictly 0 or 1 — a stuffed ballot (e.g. 50 votes in
 *  one slot) is rejected before it is ever stored.
 *
 *  Public tally proof: after homomorphic aggregation, decryption publishes a
 *  Chaum-Pedersen proof binding the result to the election private key, so
 *  any voter or auditor can confirm the published count is honest.
 *
 *  Cast-or-spoil audit: the ballot is locked (encrypted) with its randomness
 *  retained in memory only; before casting, the voter may audit/spoil the
 *  locked ballot to verify the app encrypted the claimed choice.
 *
 *  Tamper-evident chain: stored ballots link each new ballot's hash to the
 *  previous one, so deletion/reorder/edit of any stored ballot is detectable.
 * ============================================================================
 */

import { sha256 as nobleSha256 } from '@noble/hashes/sha2.js';

// RFC 3526 2048-bit MODP Group (Group 14). P = 2Q + 1; G = 4 generates the
// prime-order subgroup of size Q.
const P = BigInt('0x' + (
  'FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD1' +
  '29024E088A67CC74020BBEA63B139B22514A08798E3404DD' +
  'EF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245' +
  'E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED' +
  'EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3D' +
  'C2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F' +
  '83655D23DCA3AD961C62F356208552BB9ED529077096966D' +
  '670C354E4ABC9804F1746C08CA237327FFFFFFFFFFFFFFFF'
));

const Q = (P - 1n) / 2n;
const G = 4n;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

function sha256(input: string): string {
  return bytesToHex(nobleSha256(new TextEncoder().encode(input)));
}

function randomBelow(limit: bigint): bigint {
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

export function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  if (mod === 1n) return 0n;
  let result = 1n;
  let b = ((base % mod) + mod) % mod;
  let e = exp;
  while (e > 0n) {
    if (e % 2n === 1n) result = (result * b) % mod;
    e /= 2n;
    b = (b * b) % mod;
  }
  return result;
}

function modInverse(a: bigint, mod: bigint): bigint {
  return modPow(((a % mod) + mod) % mod, mod - 2n, mod);
}

/** Deterministic Fiat-Shamir challenge mod Q from the protocol's public values. */
function fiatShamirChallenge(...values: (bigint | number | string)[]): bigint {
  return BigInt('0x' + sha256(values.map(v => `${v}|`).join(''))) % Q;
}

// ── 1. Shamir Secret Sharing (threshold key split / reconstruction) ────────

export function splitPrivateKey(secretKey: bigint, totalShares: number, threshold: number): { x: number; y: bigint }[] {
  const coeffs: bigint[] = [secretKey % Q];
  for (let i = 0; i < threshold - 1; i++) coeffs.push(randomBelow(Q - 1n) + 1n);

  const shares: { x: number; y: bigint }[] = [];
  for (let x = 1; x <= totalShares; x++) {
    let y = 0n;
    for (let idx = coeffs.length - 1; idx >= 0; idx--) {
      y = (y * BigInt(x) + coeffs[idx]) % Q;
    }
    shares.push({ x, y });
  }
  return shares;
}

export function reconstructPrivateKey(shares: { x: number; y: bigint }[]): bigint {
  let secret = 0n;
  for (let j = 0; j < shares.length; j++) {
    let num = 1n;
    let den = 1n;
    for (let m = 0; m < shares.length; m++) {
      if (m === j) continue;
      const xj = BigInt(shares[m].x);
      const xcur = BigInt(shares[j].x);
      num = (num * ((-xj) % Q + Q)) % Q;
      den = (den * (((xcur - xj) % Q) + Q)) % Q;
    }
    const lagrange = (num * modInverse(den, Q)) % Q;
    secret = (secret + shares[j].y * lagrange) % Q;
  }
  return secret;
}

// ── 2. Exponential ElGamal + Chaum-Pedersen 0/1 proof ──────────────────────

export interface ElectionKeyPairElGamal {
  /** Private key x, decimal string */
  privateX: string;
  /** Public key Y = G^x mod P, decimal string */
  publicY: string;
}

export function generateElectionKeys(): ElectionKeyPairElGamal {
  const privateX = randomBelow(Q - 2n) + 1n;
  return { privateX: privateX.toString(), publicY: modPow(G, privateX, P).toString() };
}

export interface ChaumPedersenProof {
  a0: string; b0: string; a1: string; b1: string;
  d0: string; d1: string; r0: string; r1: string;
}

export interface ElGamalBallot {
  c1: string;
  c2: string;
  proof: ChaumPedersenProof;
  /** SHA-256 receipt over the ciphertext + commitments */
  receipt: string;
}

/** Encrypt vote (0 or 1) for one candidate slot with a disjunctive Chaum-Pedersen proof. */
export function encryptVoteWithZkp(publicY: bigint, vote: 0 | 1): ElGamalBallot {
  return encryptVoteWithZkpK(publicY, vote, randomBelow(Q - 2n) + 1n);
}

/** Core encryption with caller-supplied randomness (shared by cast and audit paths). */
export function encryptVoteWithZkpK(publicY: bigint, vote: 0 | 1, k: bigint): ElGamalBallot {
  const c1 = modPow(G, k, P);
  const c2 = (modPow(G, BigInt(vote), P) * modPow(publicY, k, P)) % P;
  const gInv = modInverse(G, P);
  const c2DivG = (c2 * gInv) % P;

  let a0: bigint, b0: bigint, a1: bigint, b1: bigint;
  let d0: bigint, d1: bigint, r0: bigint, r1: bigint;

  if (vote === 0) {
    // Real proof for 0; simulated proof for 1
    const w0 = randomBelow(Q - 1n) + 1n;
    a0 = modPow(G, w0, P);
    b0 = modPow(publicY, w0, P);

    d1 = randomBelow(Q - 1n) + 1n;
    r1 = randomBelow(Q - 1n) + 1n;
    a1 = (modPow(G, r1, P) * modPow(c1, d1, P)) % P;
    b1 = (modPow(publicY, r1, P) * modPow(c2DivG, d1, P)) % P;

    const challenge = fiatShamirChallenge(publicY, c1, c2, a0, b0, a1, b1);
    d0 = (((challenge - d1) % Q) + Q) % Q;
    r0 = (((w0 - d0 * k) % Q) + Q) % Q;
  } else {
    // Simulated proof for 0; real proof for 1
    d0 = randomBelow(Q - 1n) + 1n;
    r0 = randomBelow(Q - 1n) + 1n;
    a0 = (modPow(G, r0, P) * modPow(c1, d0, P)) % P;
    b0 = (modPow(publicY, r0, P) * modPow(c2, d0, P)) % P;

    const w1 = randomBelow(Q - 1n) + 1n;
    a1 = modPow(G, w1, P);
    b1 = modPow(publicY, w1, P);

    const challenge = fiatShamirChallenge(publicY, c1, c2, a0, b0, a1, b1);
    d1 = (((challenge - d0) % Q) + Q) % Q;
    r1 = (((w1 - d1 * k) % Q) + Q) % Q;
  }

  const receipt = sha256(`${c1}:${c2}:${a0}:${a1}`);

  return {
    c1: c1.toString(),
    c2: c2.toString(),
    proof: { a0: a0.toString(), b0: b0.toString(), a1: a1.toString(), b1: b1.toString(), d0: d0.toString(), d1: d1.toString(), r0: r0.toString(), r1: r1.toString() },
    receipt,
  };
}

/** Verify a ballot's 0/1 proof. Rejects tampered or stuffed (>1 vote) ballots. */
export function verifyBallotZkp(publicY: bigint, ballot: { c1: string; c2: string; proof: ChaumPedersenProof }): boolean {
  try {
    const c1 = BigInt(ballot.c1);
    const c2 = BigInt(ballot.c2);
    const pr = {
      a0: BigInt(ballot.proof.a0), b0: BigInt(ballot.proof.b0),
      a1: BigInt(ballot.proof.a1), b1: BigInt(ballot.proof.b1),
      d0: BigInt(ballot.proof.d0), d1: BigInt(ballot.proof.d1),
      r0: BigInt(ballot.proof.r0), r1: BigInt(ballot.proof.r1),
    };
    const gInv = modInverse(G, P);
    const c2DivG = (c2 * gInv) % P;

    const expected = fiatShamirChallenge(publicY, c1, c2, pr.a0, pr.b0, pr.a1, pr.b1);
    if (((pr.d0 + pr.d1) % Q + Q) % Q !== expected) return false;

    const checkA0 = (modPow(G, pr.r0, P) * modPow(c1, pr.d0, P)) % P === pr.a0;
    const checkB0 = (modPow(publicY, pr.r0, P) * modPow(c2, pr.d0, P)) % P === pr.b0;
    const checkA1 = (modPow(G, pr.r1, P) * modPow(c1, pr.d1, P)) % P === pr.a1;
    const checkB1 = (modPow(publicY, pr.r1, P) * modPow(c2DivG, pr.d1, P)) % P === pr.b1;

    return checkA0 && checkB0 && checkA1 && checkB1;
  } catch {
    return false;
  }
}

// ── 3. Homomorphic tally + decryption proof ────────────────────────────────

export function homomorphicTally(ballots: { c1: string; c2: string }[]): { totalC1: bigint; totalC2: bigint } {
  let totalC1 = 1n;
  let totalC2 = 1n;
  for (const b of ballots) {
    totalC1 = (totalC1 * BigInt(b.c1)) % P;
    totalC2 = (totalC2 * BigInt(b.c2)) % P;
  }
  return { totalC1, totalC2 };
}

export interface TallyDecryptionProof {
  decryptionFactor: string;
  a: string;
  b: string;
  c: string;
  r: string;
}

/**
 * Decrypt ONLY the combined tally and produce a public Chaum-Pedersen proof
 * that the real private key was used and the published number is honest.
 */
export function decryptAndProveTally(
  privateX: bigint,
  publicY: bigint,
  totalC1: bigint,
  totalC2: bigint,
  maxVoters: number,
): { count: number; proof: TallyDecryptionProof } {
  const decryptionFactor = modPow(totalC1, privateX, P);

  const w = randomBelow(Q - 1n) + 1n;
  const a = modPow(G, w, P);
  const b = modPow(totalC1, w, P);
  const c = fiatShamirChallenge(publicY, totalC1, decryptionFactor, a, b);
  const r = (((w - c * privateX) % Q) + Q) % Q;

  const gToSum = (totalC2 * modInverse(decryptionFactor, P)) % P;
  for (let count = 0; count <= maxVoters; count++) {
    if (modPow(G, BigInt(count), P) === gToSum) {
      return {
        count,
        proof: { decryptionFactor: decryptionFactor.toString(), a: a.toString(), b: b.toString(), c: c.toString(), r: r.toString() },
      };
    }
  }
  throw new Error('Tally count out of bounds');
}

/** Public audit: verify a published tally against its decryption proof. */
export function verifyTallyDecryption(
  publicY: bigint,
  totalC1: bigint,
  totalC2: bigint,
  claimedCount: number,
  proof: TallyDecryptionProof,
): boolean {
  try {
    const D = BigInt(proof.decryptionFactor);
    const expectedC = fiatShamirChallenge(publicY, totalC1, D, BigInt(proof.a), BigInt(proof.b));
    if (BigInt(proof.c) !== expectedC) return false;

    const validKey = (modPow(G, BigInt(proof.r), P) * modPow(publicY, BigInt(proof.c), P)) % P === BigInt(proof.a);
    const validDec = (modPow(totalC1, BigInt(proof.r), P) * modPow(D, BigInt(proof.c), P)) % P === BigInt(proof.b);
    const validSum = (D * modPow(G, BigInt(claimedCount), P)) % P === totalC2;
    return validKey && validDec && validSum;
  } catch {
    return false;
  }
}

// ── 4. Cast-or-spoil audit ──────────────────────────────────────────────────

export interface LockedBallot extends ElGamalBallot {
  /** Secret randomness k — kept in memory only, revealed on audit/spoil */
  deviceSecretK: string;
  claimedVote: 0 | 1;
}

/** Lock a 0/1 vote with held-back randomness; the voter may audit before casting. */
export function createLockedBallot(publicY: bigint, voteChoice: 0 | 1): LockedBallot {
  const k = randomBelow(Q - 2n) + 1n;
  const ballot = encryptVoteWithZkpK(publicY, voteChoice, k);
  return { ...ballot, deviceSecretK: k.toString(), claimedVote: voteChoice };
}

/**
 * Spoil/audit: reveal k and the locked vote so the voter can verify the app
 * encrypted the claimed choice. Spoiled ballots are never cast or counted.
 */
export function spoilAndAuditBallot(publicY: bigint, locked: LockedBallot): boolean {
  const k = BigInt(locked.deviceSecretK);
  const recomputedC1 = modPow(G, k, P);
  const recomputedC2 = (modPow(G, BigInt(locked.claimedVote), P) * modPow(publicY, k, P)) % P;
  const recomputedReceipt = sha256(`${recomputedC1}:${recomputedC2}:${BigInt(locked.proof.a0)}:${BigInt(locked.proof.a1)}`);
  return (
    recomputedC1 === BigInt(locked.c1) &&
    recomputedC2 === BigInt(locked.c2) &&
    recomputedReceipt === locked.receipt
  );
}

/**
 * After the voter casts (not spoils), re-run the 0/1 proof fresh so the
 * actually-submitted ballot has its own honest proof without any audit leakage.
 */
export function castLockedBallot(publicY: bigint, claimedVote: 0 | 1): ElGamalBallot {
  return encryptVoteWithZkp(publicY, claimedVote);
}

// ── 5. Tamper-evident ballot chain ──────────────────────────────────────────

export interface ChainRecord {
  index: number;
  c1: string;
  c2: string;
  receipt: string;
  prevHash: string;
  chainHash: string;
}

export function genesisHash(electionId: string): string {
  return sha256(`GENESIS:${electionId}`);
}

export function computeChainHash(prevHash: string, receipt: string): string {
  return sha256(`${prevHash}:${receipt}`);
}

/**
 * Verify a sequence of stored ballots (from the database, in chain order):
 * detects deletion, reordering, or edit of any ballot.
 */
export function verifyBallotChain(electionId: string, records: { c1: string; c2: string; receipt: string; prev_hash: string; chain_hash: string }[]): { ok: boolean; message: string } {
  let expectedPrev = genesisHash(electionId);
  for (let idx = 0; idx < records.length; idx++) {
    const record = records[idx];
    const recomputedReceipt = sha256(`${record.c1}:${record.c2}`);
    if (recomputedReceipt !== record.receipt) {
      return { ok: false, message: `Tampering detected: ballot #${idx} ciphertext was modified.` };
    }
    const expectedChain = computeChainHash(expectedPrev, record.receipt);
    if (record.prev_hash !== expectedPrev || record.chain_hash !== expectedChain) {
      return { ok: false, message: `Tampering detected: hash chain broken at ballot #${idx}.` };
    }
    expectedPrev = record.chain_hash;
  }
  return { ok: true, message: 'All stored ballots are intact and untampered.' };
}

/** Deterministic nullifier: same voter + election -> same value, irreversible. */
export function computeNullifier(voterEmail: string, electionId: string): string {
  return sha256(`civicpulse_2026:${voterEmail}:${electionId}`);
}
