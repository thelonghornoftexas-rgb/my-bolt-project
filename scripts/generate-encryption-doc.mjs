import PDFDocument from 'pdfkit';
import fs from 'fs';

const doc = new PDFDocument({ size: 'A4', margins: { top: 60, bottom: 60, left: 60, right: 60 } });
doc.pipe(fs.createWriteStream('public/CivicPulse-Encryption-Overview.pdf'));

const NAVY = '#0a2540', BLUE = '#0066ff', SLATE = '#486581', LIGHT = '#627d98', GREEN = '#00aa7a', RED = '#ff4000';

function h1(t) { doc.font('Helvetica-Bold').fontSize(20).fillColor(NAVY).text(t, { paragraphGap: 8 }); }
function h2(t) { doc.moveDown(0.6).font('Helvetica-Bold').fontSize(13).fillColor(BLUE).text(t, { paragraphGap: 6 }); }
function p(t, opts = {}) { doc.font('Helvetica').fontSize(9.5).fillColor(opts.color || '#243b53').text(t, { lineGap: 3, paragraphGap: 6 }); }
function bullets(items) {
  doc.font('Helvetica').fontSize(9.5).fillColor('#243b53');
  items.forEach(it => doc.text(it, { indent: 14, bullet: { char: '•', color: BLUE }, lineGap: 2.5, paragraphGap: 3 }));
  doc.moveDown(0.4);
}
function mono(t, color = SLATE) { doc.font('Courier').fontSize(8).fillColor(color).text(t, { lineGap: 2, paragraphGap: 6 }); }

// ── Cover ──
doc.rect(0, 0, doc.page.width, 200).fill(NAVY);
doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(30).text('CivicPulse', 60, 80);
doc.font('Helvetica').fontSize(14).fillColor('#9fb3c8').text('Encryption & Cryptographic Verification', 60, 118);
doc.font('Helvetica').fontSize(10).fillColor('#9fb3c8').text('Technical overview of how ballots are sealed, counted, and audited', 60, 142);
doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(18);
doc.y = 260;
h1('Contents');
doc.font('Helvetica').fontSize(11).fillColor('#243b53');
[
  '1.  The ElGamal Voting Engine (active scheme)',
  '2.  Zero-Knowledge Proofs: the 0/1 ballot validity gate',
  '3.  The Tamper-Evident Ballot Hash Chain',
  '4.  Threshold Decryption: 3-of-5 trustee key ceremony',
  '5.  Public Tally Verification (decryption proofs)',
  '6.  The Legacy Paillier Engine (per-election fallback)',
  '7.  Hashing & Randomness Building Blocks',
  '8.  Privacy Guarantees and Threat Coverage',
].forEach(l => doc.text(l, 60, doc.y, { paragraphGap: 8 }));
doc.font('Helvetica').fontSize(9).fillColor(LIGHT)
  .text('Audience: election administrators and technical reviewers. All values are as implemented in the CivicPulse codebase.', 60, 700, { width: 475 });

doc.addPage();

// ── 1. ElGamal ──
h1('1. The ElGamal Voting Engine');
p('The active engine. Each ballot choice is encrypted on the voter\'s device — the server only ever sees sealed ciphertext and can only compute on it, never read it.');
h2('Parameters (RFC 3526, 2048-bit MODP Group 14)');
mono('P  = 0xFFFFFFFF FFFFFFFF C90FDAA2 2168C234 ... FFFFFFFF FFFFFFFF  (2048-bit safe prime)');
mono('Q  = (P − 1) / 2                              (prime-order subgroup size)');
mono('G  = 4                                        (generator of the order-Q subgroup)');
p('Why this group: it is a standardized, widely reviewed prime (RFC 3526 Group 14). Working in the prime-order subgroup of size Q blocks small-subgroup attacks, and discrete logarithms in a 2048-bit group are computationally infeasible with current technology.');
h2('Ballot encryption (exponential ElGamal)');
mono('k   = random secret in [1, Q−1]        (fresh randomness per ballot, never stored)');
mono('c1  = G^k mod P');
mono('c2  = G^vote · Y^k mod P               (vote is 0 or 1; Y = G^x is the public key)');
p('Because the vote is in the exponent, ciphertexts are homomorphic: multiplying all c1 values together and all c2 values together produces a ciphertext that encrypts the SUM of the votes — without ever decrypting a single ballot. Decrypting only that aggregate reveals the final count, e.g. "011010…→ 4 votes for this candidate" and nothing else.');
h2('Key generation');
mono('private key  x = random in [1, Q−1]');
mono('public key   Y = G^x mod P');
p('The public key Y is published to every voter before the election starts. The private key x never exists in one place once the key ceremony (section 4) has run.');
doc.addPage();

// ── 2. ZKP ──
h1('2. Zero-Knowledge Proofs: the 0/1 validity gate');
p('A malicious client could encrypt "vote = 9" and inflate a candidate\'s total. Every ballot therefore arrives with a disjunctive Chaum-Pedersen proof (a 0-or-1 OR proof) that the encrypted value is exactly 0 or 1 — without revealing which.');
h2('How the OR proof is built');
bullets([
  'For the encrypted value (say 1): a real Chaum-Pedersen proof of knowledge is constructed from fresh randomness.',
  'For the other value (0): the proof is simulated — computationally indistinguishable from real, but proves nothing.',
  'A Fiat-Shamir challenge binds the two halves: d0 + d1 ≡ H(Y ‖ c1 ‖ c2 ‖ a0 ‖ b0 ‖ a1 ‖ b1) mod Q. Because the challenge depends on both statements, a cheating prover cannot fake one side without breaking the hash function.',
]);
h2('Server-side verification (every ballot, before acceptance)');
bullets([
  'Range/structure checks on all eight proof values.',
  'Subgroup check: c1^Q mod P must equal 1 — rejects values not in the prime-order subgroup (blocks stuffed votes and substitution attacks).',
  'Challenge recomputation must match, and all four Chaum-Pedersen equations must hold.',
  'A ballot failing any check is rejected outright: it never enters the tally or the audit chain.',
]);
mono('Verifier equations (per side i):  G^r_i · c1^d_i ≡ a_i   and   Y^r_i · (c2 / G^vote_i)^d_i ≡ b_i');
p('The net effect: the server can prove to any observer that every accepted ballot contains a legal vote, while learning nothing about the vote itself.', { color: GREEN });

doc.addPage();

// ── 3. Hash chain ──
h1('3. The Tamper-Evident Ballot Hash Chain');
p('Every accepted ballot is stamped into a linear hash chain at ingestion time, making deletion, reordering, or editing of any ballot detectable by anyone.');
h2('Chain construction');
mono('genesis     = SHA-256("GENESIS:" + electionId)');
mono('receipt     = SHA-256(c1 + ":" + c2)                (per ballot)');
mono('chain_hash  = SHA-256(prev_hash + ":" + receipt)    (per ballot)');
p('Each stored ballot carries the chain hash of its predecessor. The chain is recomputed from the genesis link on every audit walk.');
h2('What tampering is detected');
bullets([
  'Editing a ballot\'s ciphertext — its receipt no longer matches the recomputed hash.',
  'Deleting a ballot — the successor\'s prev_hash link no longer lines up.',
  'Reordering ballots — intermediate links break at the first transposed pair.',
  'Injecting a fake ballot — it must produce a valid link, which requires breaking SHA-256 preimage resistance.',
]);
p('The chain is walked automatically on each refresh of the admin dashboard\'s Public Audit Ledger and flags any breakage loudly. Any member of the public can perform the same walk — the data needed is published read-only.');

doc.addPage();

// ── 4. Threshold ──
h1('4. Threshold Decryption: the 3-of-5 trustee ceremony');
p('No single person — not even the system operator — can decrypt a tally alone. The election private key is split at a key ceremony into 5 shares using Shamir\'s Secret Sharing with a 3-of-5 threshold, and the original key is then destroyed.');
h2('How the split works');
bullets([
  'A random degree-2 polynomial f(t) is generated with f(0) = x (the private key) over a secp256k1 base-field prime.',
  'Share i (for trustee i = 1..5) is the value f(i) — a point on the polynomial.',
  'Shares are stored chunk-wise (16-byte chunks, hex-encoded) so even the shares at rest do not reveal the full key length or structure.',
  'The plaintext key x is erased from storage after the split; only the public key remains.',
]);
h2('Decryption day');
bullets([
  'At least 3 of the 5 trustees must submit their shares (an in-app quorum gate enforces this).',
  'Lagrange interpolation reconstructs x = Σ y_j · λ_j mod Q in memory only.',
  'The reconstructed key decrypts ONLY the homomorphic aggregate — never individual ballots.',
  'The in-memory key is discarded after the run; shares stay valid for the next ceremony only if re-issued.',
]);
p('Collusion resistance: fewer than 3 trustees leaking shares reveals mathematically zero information about the key — every key value is equally consistent with 2 shares.', { color: GREEN });
doc.addPage();

// ── 5. Public tally verification ──
h1('5. Public Tally Verification (decryption proofs)');
p('Publishing a number is not the same as proving it. After decryption, the system publishes a Chaum-Pedersen decryption proof for each candidate slot so any observer can re-verify the count without trusting the server or the admins.');
h2('What is published (public table elgamal_tally_proofs)');
mono('total_c1          = product of all c1 (public)');
mono('total_c2          = product of all c2 (public)');
mono('claimed_count     = the published vote total for this candidate');
mono('decryption_factor D = total_c1^x mod P');
mono('proof (a, b, c, r)  — one Chaum-Pedersen proof of equality of logs');
p('The proof demonstrates log_G(Y) = log_totalC1(D) — i.e. the same honest private key was used, not an invented number. Auditors additionally check the consistency equation D · G^claimed_count ≡ total_c2, which ties the claimed count to the actual encrypted ballots.');
h2('Where this runs');
bullets([
  'Live Results page: an audit badge verifies the published tally against its proofs in real time and warns loudly on failure.',
  'elgamal-verify server action: recomputes every proof row independently.',
  'Any member of the public with the published values can run the same check offline.',
]);

doc.addPage();

// ── 6. Paillier ──
h1('6. The Legacy Paillier Engine (per-election fallback)');
p('Elections that predate the ElGamal engine, or have not completed the ElGamal key ceremony, continue to run on an additive homomorphic Paillier scheme. The two engines coexist; each election uses exactly one.');
h2('Paillier parameters and encryption');
mono('public key   (n, g)   n = RSA-class composite, 2048-bit');
mono('vote vector  each candidate slot m_i ∈ {0, 1}');
mono('ciphertext   c_i = g^m_i · r^n mod n^2     r random per slot');
p('Paillier is additively homomorphic: multiplying ciphertexts adds plaintexts mod n. Decryption of the aggregate uses the private key λ (Carmichael of n) and the helper value μ.');
h2('Why ElGamal is now preferred');
bullets([
  'Standardized 2048-bit prime group (RFC 3526) rather than app-generated moduli.',
  'Exponential form keeps ciphertexts small and the discrete-log search bounded by the voter count.',
  'Public decryption proofs (section 5) fit naturally into the same group.',
  'Threshold splitting is uniform with the existing 3-of-5 ceremony (section 4).',
]);

// ── 7. Building blocks ──
h1('7. Hashing & Randomness Building Blocks');
h2('SHA-256 (@noble/hashes)');
bullets([
  'Receipt hashes, chain links, Fiat-Shamir challenges, nullifiers, and tally commitments.',
  'Used synchronously on the client for Fiat-Shamir; via crypto.subtle in the edge function (same output).',
]);
h2('Cryptographic randomness');
mono('randomBelow(limit): rejection-sampled crypto.getRandomValues');
p('No Math.random() anywhere in the voting path — every secret (key shares, encryption randomness, proof nonces) comes from the platform CSPRNG with rejection sampling to avoid modulo bias.');
h2('Nullifiers (double-vote prevention, anonymously)');
mono('nullifier = SHA-256("civicpulse_2026:" + voterSecret + ":" + electionId)');
p('Deterministic per voter per election, so the same voter voting twice produces the same nullifier and is blocked — yet the hash is one-way, so the nullifier cannot be traced back to any identity. Election-bound (the electionId is hashed in) so nullifiers cannot be correlated across elections.');

doc.addPage();

// ── 8. Guarantees ──
h1('8. Privacy Guarantees and Threat Coverage');
h2('What an observer (including the server) can learn');
bullets([
  'That a ballot exists, was validly formed (0-or-1 proof), and entered the chain.',
  'The homomorphic aggregate — decryptable only with 3-of-5 trustee shares.',
  'Nothing linkable to any voter identity. Ballots are stored against receipt hashes, never user IDs.',
]);
h2('Attack coverage');
const attacks = [
  ['Ballot stuffing', '0/1 ZK proof + subgroup check; invalid ballots rejected before storage.'],
  ['Double voting', 'Election-bound nullifiers enforced atomically (unique constraint + pre-check).'],
  ['Ballot tampering / deletion / reorder', 'SHA-256 hash chain walked on every audit refresh.'],
  ['Fake tally publication', 'Published decryption proof must verify against public values.'],
  ['Single-admin decryption', '3-of-5 threshold; plaintext key destroyed at ceremony.'],
  ['Vote tracing', 'Ballots keyed by one-way receipt hashes; no identity columns.'],
  ['Weak randomness', 'CSPRNG + rejection sampling only; no PRNG in the voting path.'],
];
doc.font('Helvetica').fontSize(9.5);
attacks.forEach(([atk, mit]) => {
  doc.fillColor(RED).font('Helvetica-Bold').text(atk, { continued: false });
  doc.fillColor('#243b53').font('Helvetica').text(mit, { indent: 14, lineGap: 2, paragraphGap: 8 });
});
doc.moveDown(1);
h2('Data minimization');
p('At certification, voter rosters and reminder data are purged; only anonymized cryptographic proofs are retained. Personal identity data (e.g. birthdate) is stored only as a coarse band, per data-minimization policy.');

// Footer
doc.font('Helvetica').fontSize(8).fillColor(LIGHT)
  .text('CivicPulse Encryption Overview · generated from the implemented codebase · December 2026', 60, 780);

doc.end();
console.log('PDF written to public/CivicPulse-Encryption-Overview.pdf');
