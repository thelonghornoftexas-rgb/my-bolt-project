// ============================================================================
//  Threshold Decryption — Shamir Secret Sharing over the Paillier key
// ============================================================================
//  3-of-5 threshold: the election's Paillier private exponent is split into
//  5 shares distributed to election trustees. Reconstructing the tally
//  decryption key requires any 3 shares. Individual ballots are NEVER
//  decrypted — only the homomorphic aggregate.
// ============================================================================
//  Implementation notes:
//   - lambda (up to 2048 bits) exceeds any comfortable single field, so it is
//     chunked into 16-byte pieces; each chunk is shared independently across
//     the SAME 5 trustees. Any 3 shares reconstruct every chunk.
//   - Lagrange interpolation at x = 0 recovers each chunk secret.
//   - Field prime is the secp256k1 base field (2^256 - 2^32 - 977), a known
//     prime far larger than any chunk.
// ============================================================================

const SHAMIR_PRIME = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEFFFFFC2Fn;

export const THRESHOLD_TOTAL = 5;
export const THRESHOLD_QUORUM = 3;
export const PRIME_HEX = SHAMIR_PRIME.toString(16);

function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  if (mod === 1n) return 0n;
  let result = 1n;
  let b = ((base % mod) + mod) % mod;
  let e = exp;
  while (e > 0n) {
    if (e % 2n === 1n) result = (result * b) % mod;
    e = e / 2n;
    b = (b * b) % mod;
  }
  return result;
}

function modInverse(a: bigint, mod: bigint): bigint {
  return modPow(((a % mod) + mod) % mod, mod - 2n, mod);
}

function randomScalar(): bigint {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let v = 0n;
  for (const b of bytes) v = (v << 8n) | BigInt(b);
  return v % SHAMIR_PRIME;
}

function splitScalar(secret: bigint, quorum: number, total: number): { x: bigint; y: bigint }[] {
  if (quorum < 1 || quorum > total) throw new Error('Invalid threshold parameters');
  const coeffs: bigint[] = [secret % SHAMIR_PRIME];
  for (let i = 1; i < quorum; i++) coeffs.push(randomScalar());

  const shares: { x: bigint; y: bigint }[] = [];
  for (let i = 1; i <= total; i++) {
    const x = BigInt(i);
    let y = 0n;
    for (let c = coeffs.length - 1; c >= 0; c--) {
      y = (y * x + coeffs[c]) % SHAMIR_PRIME;
    }
    shares.push({ x, y });
  }
  return shares;
}

function combineShares(points: { x: bigint; y: bigint }[]): bigint {
  let secret = 0n;
  for (let i = 0; i < points.length; i++) {
    const xi = points[i].x;
    let num = 1n;
    let den = 1n;
    for (let j = 0; j < points.length; j++) {
      if (i === j) continue;
      const xj = points[j].x;
      num = (num * ((-xj % SHAMIR_PRIME) + SHAMIR_PRIME)) % SHAMIR_PRIME;
      den = (den * ((xi - xj) % SHAMIR_PRIME + SHAMIR_PRIME)) % SHAMIR_PRIME;
    }
    const li = (num * modInverse(den, SHAMIR_PRIME)) % SHAMIR_PRIME;
    secret = (secret + points[i].y * li) % SHAMIR_PRIME;
  }
  return secret;
}

const CHUNK_BYTES = 16;
const CHUNK_HEX = CHUNK_BYTES * 2;

function hexToChunks(hex: string): bigint[] {
  const clean = hex.replace(/^0x/, '').trim();
  const padded = clean.padStart(Math.ceil(clean.length / CHUNK_HEX) * CHUNK_HEX, '0');
  const chunks: bigint[] = [];
  for (let i = 0; i < padded.length; i += CHUNK_HEX) {
    chunks.push(BigInt('0x' + padded.slice(i, i + CHUNK_HEX)));
  }
  return chunks;
}

function chunksToHex(chunks: bigint[]): string {
  return chunks.map(c => c.toString(16).padStart(CHUNK_HEX, '0')).join('');
}

export interface TrusteeShare {
  shareIndex: number;   // 1..5, the Shamir x-coordinate
  shareValue: string;   // per-chunk share values, hex, ':'-joined
  trusteeUsername: string;
}

export interface SharePiece {
  shareIndex: number;
  chunkShares: string[];  // hex y-values, one per chunk
}

// Split lambda (hex) into THRESHOLD_TOTAL trustee shares.
export function splitKeyIntoShares(lambdaHex: string, trusteeUsernames: string[]): TrusteeShare[] {
  if (trusteeUsernames.length !== THRESHOLD_TOTAL) {
    throw new Error(`Exactly ${THRESHOLD_TOTAL} trustees required`);
  }
  const chunks = hexToChunks(lambdaHex);
  const perChunkShares = chunks.map(c => splitScalar(c, THRESHOLD_QUORUM, THRESHOLD_TOTAL));

  return trusteeUsernames.map((trusteeUsername, s) => ({
    shareIndex: s + 1,
    trusteeUsername,
    shareValue: perChunkShares.map(pcs => pcs[s].y.toString(16)).join(':'),
  }));
}

// Reconstruct lambda from >= THRESHOLD_QUORUM submitted shares. x-coordinates
// come from each share's index, so any subset of trustees works.
export function combineKeyShares(
  shares: { shareIndex: number; shareValue: string }[],
): string {
  if (shares.length < THRESHOLD_QUORUM) {
    throw new Error(`At least ${THRESHOLD_QUORUM} key shares required`);
  }
  const parsed = shares.map(s => ({
    x: BigInt(s.shareIndex),
    ys: s.shareValue.split(':').map(v => BigInt('0x' + v)),
  }));
  const chunkCount = parsed[0].ys.length;
  if (parsed.some(p => p.ys.length !== chunkCount)) {
    throw new Error('Malformed key share — chunk mismatch');
  }

  const reconstructed: bigint[] = [];
  for (let c = 0; c < chunkCount; c++) {
    reconstructed.push(combineShares(parsed.map(p => ({ x: p.x, y: p.ys[c] }))));
  }
  return chunksToHex(reconstructed);
}
