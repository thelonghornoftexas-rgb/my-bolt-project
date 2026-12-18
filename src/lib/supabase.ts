import { createClient } from '@supabase/supabase-js';
import {
  createBallotPackage,
  type ElectionPublicKey,
  type BallotPackage,
} from '@/lib/paillierVoting';
import {
  encryptVoteWithZkp,
  encryptVoteWithZkpK,
  verifyTallyDecryption,
  type ElGamalBallot,
  type TallyDecryptionProof,
} from '@/lib/elgamalVoting';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

const VOTE_TALLY_URL = `${supabaseUrl}/functions/v1/vote-tally`;

// ── Paillier Homomorphic Voting ─────────────────────────────────────────────

export async function fetchElectionPublicKey(electionId: string): Promise<ElectionPublicKey> {
  const { data, error } = await supabase
    .from('election_public_keys')
    .select('n, g, bits')
    .eq('election_id', electionId)
    .maybeSingle();
  if (error || !data) throw new Error('Election public key not found');
  return { n: data.n, g: data.g, bits: data.bits };
}

// ── ElGamal voting engine (Chaum-Pedersen ZK + public tally proofs) ─────────

export interface ElGamalSubmitResult {
  success: boolean;
  receiptHash: string;
  trackerCode: string;
  chainHash: string;
  verified: boolean;
  ballot: ElGamalBallot;
}

/**
 * Encrypt and submit a single-selection ballot through the ElGamal engine.
 * candidateIndex is the one-hot slot; the server verifies the 0/1 proof and
 * stamps the ballot into the tamper-evident chain before confirming.
 */
export async function submitElGamalBallot(params: {
  electionId: string;
  pollId: string;
  candidateIndex: number;
  publicY: string;
  nullifier: string;
  receiptHash: string;
  trackerCode: string;
  vote: 0 | 1;
  randomnessK?: string;
  onProgress?: (step: string, percent: number) => void;
}): Promise<ElGamalSubmitResult> {
  const { electionId, pollId, candidateIndex, publicY, nullifier,
    receiptHash, trackerCode, vote, randomnessK, onProgress } = params;

  onProgress?.('Encrypting vote with ElGamal', 25);
  const ballot = randomnessK
    ? encryptVoteWithZkpK(BigInt(publicY), vote, BigInt(randomnessK))
    : encryptVoteWithZkp(BigInt(publicY), vote);

  onProgress?.('Submitting to secure server', 80);
  const res = await fetch(`${VOTE_TALLY_URL}/submit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${supabaseAnonKey}`,
    },
    body: JSON.stringify({
      scheme: 'elgamal',
      electionId,
      pollId,
      candidateIndex,
      nullifier,
      receiptHash,
      trackerCode,
      elgamal: {
        c1: ballot.c1,
        c2: ballot.c2,
        proof: ballot.proof,
        receipt: ballot.receipt,
      },
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Submission failed' }));
    throw new Error(err.error || `Server rejected ballot (${res.status})`);
  }
  const result = await res.json();
  if (!result.success) throw new Error(result.error || 'Ballot submission failed');

  onProgress?.('Vote confirmed', 100);
  return {
    success: true,
    receiptHash: result.receiptHash,
    trackerCode: result.trackerCode,
    chainHash: result.chainHash,
    verified: result.verified,
    ballot,
  };
}

/** Public audit: verify the tamper-evident ballot chain server-side. */
export async function fetchChainAudit(electionId: string): Promise<{ ok: boolean; message: string; ballotsChecked: number }> {
  try {
    const res = await fetch(`${VOTE_TALLY_URL}/elgamal-audit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supabaseAnonKey}` },
      body: JSON.stringify({ electionId }),
    });
    if (!res.ok) return { ok: false, message: `Audit unavailable (${res.status})`, ballotsChecked: 0 };
    return await res.json();
  } catch {
    return { ok: false, message: 'Audit unavailable — could not reach the server.', ballotsChecked: 0 };
  }
}

export interface TallyProofRow {
  candidateIndex: number;
  candidateName: string | null;
  claimedCount: number;
  totalC1: string;
  totalC2: string;
  proof: TallyDecryptionProof;
}

/** Fetch published tally decryption proofs and verify them in the browser. */
export async function verifyPublishedTally(
  electionId: string,
  elgamalPublicY: string,
): Promise<{ allValid: boolean; rows: { candidateIndex: number; candidateName: string | null; claimedCount: number; valid: boolean }[] }> {
  const { data, error } = await supabase
    .from('elgamal_tally_proofs')
    .select('candidate_index, candidate_name, claimed_count, total_c1, total_c2, proof')
    .eq('election_id', electionId)
    .order('candidate_index');
  if (error || !data) return { allValid: false, rows: [] };

  const publicY = BigInt(elgamalPublicY);
  const rows = data.map(row => {
    try {
      const valid = verifyTallyDecryption(
        publicY,
        BigInt(row.total_c1),
        BigInt(row.total_c2),
        row.claimed_count,
        row.proof as TallyDecryptionProof,
      );
      return {
        candidateIndex: row.candidate_index,
        candidateName: row.candidate_name,
        claimedCount: row.claimed_count,
        valid,
      };
    } catch {
      return { candidateIndex: row.candidate_index, candidateName: row.candidate_name, claimedCount: row.claimed_count, valid: false };
    }
  });
  return { allValid: rows.every(r => r.valid) && rows.length > 0, rows };
}

export async function fetchElgamalPublicY(electionId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('election_public_keys')
    .select('elgamal_public_y')
    .eq('election_id', electionId)
    .maybeSingle();
  if (error || !data) return null;
  return data.elgamal_public_y ?? null;
}

export async function checkHasVoted(electionId: string, nullifier: string): Promise<boolean> {
  const { data } = await supabase
    .from('cast_nullifiers')
    .select('nullifier')
    .eq('election_id', electionId)
    .eq('nullifier', nullifier)
    .maybeSingle();
  return !!data;
}

export interface SubmitBallotParams {
  electionId: string;
  pollId: string;
  candidates: { candidate_id: string }[];
  selectedCandidateId: string;
  voterSecretToken: string;
  voterSalt: string;
  onProgress?: (step: string, percent: number) => void;
}

export async function submitEncryptedBallot(params: SubmitBallotParams): Promise<{
  success: boolean;
  receiptHash: string;
  trackerCode: string;
  verified: boolean;
  ballotPackage: BallotPackage;
}> {
  const { electionId, pollId, candidates, selectedCandidateId,
    voterSecretToken, voterSalt, onProgress } = params;

  onProgress?.('Fetching election public key', 5);
  const publicKey = await fetchElectionPublicKey(electionId);

  onProgress?.('Encrypting vote with Paillier', 15);
  const ballotPackage = await createBallotPackage({
    publicKey,
    electionId,
    candidates,
    selectedCandidateId,
    voterSecretToken,
    voterSalt,
    onProgress,
  });

  onProgress?.('Submitting to secure server', 90);
  const response = await fetch(`${VOTE_TALLY_URL}/submit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${supabaseAnonKey}`,
    },
    body: JSON.stringify({
      electionId,
      pollId,
      ciphertexts: ballotPackage.ciphertexts,
      zkProof: ballotPackage.zkProof,
      nullifier: ballotPackage.nullifier,
      commitment: ballotPackage.commitment,
      receiptHash: ballotPackage.receiptHash,
      trackerCode: ballotPackage.trackerCode,
      candidateCount: candidates.length,
      candidateIds: candidates.map(c => c.candidate_id),
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: 'Submission failed' }));
    throw new Error(err.error || `Server rejected ballot (${response.status})`);
  }

  const result = await response.json();
  if (!result.success) {
    throw new Error(result.error || 'Ballot submission failed');
  }

  onProgress?.('Vote confirmed', 100);
  return {
    success: true,
    receiptHash: result.receiptHash,
    trackerCode: result.trackerCode,
    verified: result.verified,
    ballotPackage,
  };
}

export async function fetchDecryptedTally(electionId: string): Promise<{
  candidate_name: string;
  party: string | null;
  vote_count: number;
  total_ballots: number;
}[]> {
  const { data, error } = await supabase
    .from('decrypted_tallies')
    .select('candidate_name, party, vote_count, total_ballots')
    .eq('election_id', electionId)
    .order('vote_count', { ascending: false });
  if (error) return [];
  return data ?? [];
}

async function authedFetch(path: string, body: unknown): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token ?? supabaseAnonKey;
  return fetch(`${VOTE_TALLY_URL}/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
}

export async function triggerTallyDecryption(
  electionId: string,
  pollId: string,
  candidateNames: { candidate_id: string; candidate_name: string; party: string | null }[],
): Promise<{ totals: number[]; totalBallots: number; thresholdDecrypted?: boolean }> {
  const response = await authedFetch('tally', { electionId, pollId, candidateNames });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: 'Tally failed' }));
    throw new Error(err.error || `Tally decryption failed (${response.status})`);
  }
  const result = await response.json();
  return { totals: result.totals ?? [], totalBallots: result.totalBallots ?? 0, thresholdDecrypted: result.thresholdDecrypted };
}

export interface ShareStatus {
  keySplit: boolean;
  quorumRequired: number;
  trustees: { shareIndex: number; trustee: string | null; submitted: boolean; submittedAt: string | null }[];
}

export async function fetchShareStatus(electionId: string): Promise<ShareStatus | null> {
  const res = await authedFetch('share-status', { electionId });
  if (!res.ok) return null;
  return res.json();
}

export async function runKeyCeremony(electionId: string, trustees: string[]): Promise<{ success: true; trustees: string[] }> {
  const res = await authedFetch('key-ceremony', { electionId, trustees });
  const body = await res.json().catch(() => ({ error: 'Key ceremony failed' }));
  if (!res.ok) throw new Error(body.error || `Key ceremony failed (${res.status})`);
  return body;
}

export async function submitTrusteeShare(electionId: string, shareIndex: number): Promise<{ sharesSubmitted: number; quorumRequired: number }> {
  const res = await authedFetch('submit-share', { electionId, shareIndex });
  const body = await res.json().catch(() => ({ error: 'Share submission failed' }));
  if (!res.ok) throw new Error(body.error || `Share submission failed (${res.status})`);
  return body;
}

export async function certifyElection(electionId: string): Promise<void> {
  const res = await authedFetch('certify', { electionId });
  const body = await res.json().catch(() => ({ error: 'Certification failed' }));
  if (!res.ok) throw new Error(body.error || `Certification failed (${res.status})`);
}

export interface CandidateRow {
  candidate_id: string;
  candidate_name: string;
  party: string;
  contest_name: string;
  precinct_scope: string;
  description: string | null;
}

export interface TallyRow {
  candidate_id: string;
  candidate_name: string;
  party: string;
  contest_name: string;
  vote_count: number;
}

// ── Small TTL caches for rarely-changing reads ──────────────────────────────

interface CacheEntry<T> { value: T; expiresAt: number }
const cacheStore = new Map<string, CacheEntry<unknown>>();

function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cacheStore.get(key);
  if (hit && hit.expiresAt > Date.now()) return Promise.resolve(hit.value as T);
  return load().then(value => {
    cacheStore.set(key, { value, expiresAt: Date.now() + ttlMs });
    return value;
  });
}

function invalidateCache(prefix: string): void {
  for (const key of cacheStore.keys()) {
    if (key.startsWith(prefix)) cacheStore.delete(key);
  }
}

export async function fetchCandidates(): Promise<CandidateRow[]> {
  return cached('candidates', 60_000, async () => {
    const { data, error } = await supabase
      .from('ballot_candidates')
      .select('candidate_id, candidate_name, party, contest_name, precinct_scope, description')
      .eq('contest_name', 'Presidential Election')
      .order('candidate_name');

    if (error) throw error;
    return data ?? [];
  });
}

export async function fetchLiveTally(): Promise<TallyRow[]> {
  const { data, error } = await supabase.rpc('get_live_tally');
  if (error) throw error;
  return (data ?? []) as TallyRow[];
}

export interface ZkpBallotInsert {
  candidate_id: string;
  encrypted_vote_payload: string;
  receipt_hash: string;
  nullifier?: string;
  zk_commitment?: string;
  zk_proof?: Record<string, unknown>;
  merkle_root?: string;
  receipt_code?: string;
}

export async function fetchActivePollId(): Promise<string> {
  const { data, error } = await supabase
    .from('polls')
    .select('id')
    .eq('status', 'active')
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('No active poll is open for voting');
  return data.id;
}

export async function castZkpBallot(ballot: ZkpBallotInsert): Promise<void> {
  const pollId = await fetchActivePollId();
  const { error } = await supabase
    .from('anonymous_ballot_box')
    .insert({
      poll_id: pollId,
      candidate_id: ballot.candidate_id,
      encrypted_vote_payload: ballot.encrypted_vote_payload,
      receipt_hash: ballot.receipt_hash,
      nullifier: ballot.nullifier,
      zk_commitment: ballot.zk_commitment,
      zk_proof: ballot.zk_proof,
      merkle_root: ballot.merkle_root,
      receipt_code: ballot.receipt_code,
    });
  if (error) throw error;
}

export async function fetchBallotByReceipt(receiptHash: string): Promise<{
  receipt_hash: string;
  encrypted_vote_payload: string | null;
  cast_at: string;
  receipt_code: string | null;
  verified: boolean | null;
} | null> {
  // Check the new Paillier encrypted_ballots table first
  const { data: encData, error: encErr } = await supabase
    .from('encrypted_ballots')
    .select('receipt_hash, ciphertexts, cast_at, tracker_code, verified')
    .eq('receipt_hash', receiptHash)
    .maybeSingle();
  if (encData) {
    return {
      receipt_hash: encData.receipt_hash,
      encrypted_vote_payload: JSON.stringify(encData.ciphertexts),
      cast_at: encData.cast_at,
      receipt_code: encData.tracker_code,
      verified: encData.verified,
    };
  }

  // Check the ElGamal public receipt ledger
  const { data: egData } = await supabase
    .from('elgamal_ballot_receipts')
    .select('receipt_hash, receipt_code, cast_at, verified')
    .eq('receipt_hash', receiptHash)
    .maybeSingle();
  if (egData) {
    return {
      receipt_hash: egData.receipt_hash,
      encrypted_vote_payload: 'elgamal-sealed',
      cast_at: egData.cast_at,
      receipt_code: egData.receipt_code,
      verified: egData.verified,
    };
  }
  if (!encErr) {
    // Fall back to legacy table
    const { data, error } = await supabase
      .from('anonymous_ballot_box')
      .select('receipt_hash, encrypted_vote_payload, cast_at, receipt_code')
      .eq('receipt_hash', receiptHash)
      .maybeSingle();
    if (error) return null;
    return data as { receipt_hash: string; encrypted_vote_payload: string | null; cast_at: string; receipt_code: string | null; verified: null } | null;
  }
  return null;
}

function normalizeTrackerCode(code: string): { withHyphen: string; withoutHyphen: string } {
  const stripped = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const withHyphen = stripped.length >= 8
    ? `${stripped.slice(0, 4)}-${stripped.slice(4, 8)}`
    : stripped;
  return { withHyphen, withoutHyphen: stripped };
}

export async function fetchBallotByReceiptCode(code: string): Promise<{
  receipt_hash: string;
  encrypted_vote_payload: string | null;
  cast_at: string;
  receipt_code: string | null;
  verified: boolean | null;
} | null> {
  const { withHyphen, withoutHyphen } = normalizeTrackerCode(code);

  // Try encrypted_ballots with hyphen format first
  const { data: encData } = await supabase
    .from('encrypted_ballots')
    .select('receipt_hash, ciphertexts, cast_at, tracker_code, verified')
    .eq('tracker_code', withHyphen)
    .maybeSingle();
  if (encData) {
    return {
      receipt_hash: encData.receipt_hash,
      encrypted_vote_payload: JSON.stringify(encData.ciphertexts),
      cast_at: encData.cast_at,
      receipt_code: encData.tracker_code,
      verified: encData.verified,
    };
  }

  // Try without hyphen in case it was stored differently
  if (withoutHyphen !== withHyphen) {
    const { data: encData2 } = await supabase
      .from('encrypted_ballots')
      .select('receipt_hash, ciphertexts, cast_at, tracker_code, verified')
      .eq('tracker_code', withoutHyphen)
      .maybeSingle();
    if (encData2) {
      return {
        receipt_hash: encData2.receipt_hash,
        encrypted_vote_payload: JSON.stringify(encData2.ciphertexts),
        cast_at: encData2.cast_at,
        receipt_code: encData2.tracker_code,
        verified: encData2.verified,
      };
    }
  }

  // Try the ElGamal public receipt ledger (tracker code = first4-last4 of
  // the receipt hash, computed in the view)
  const { data: egData } = await supabase
    .from('elgamal_ballot_receipts')
    .select('receipt_hash, receipt_code, cast_at, verified')
    .in('receipt_code', [withHyphen, withoutHyphen])
    .maybeSingle();
  if (egData) {
    return {
      receipt_hash: egData.receipt_hash,
      encrypted_vote_payload: 'elgamal-sealed',
      cast_at: egData.cast_at,
      receipt_code: egData.receipt_code,
      verified: egData.verified,
    };
  }

  // Fall back to legacy table
  const { data, error } = await supabase
    .from('anonymous_ballot_box')
    .select('receipt_hash, encrypted_vote_payload, cast_at, receipt_code')
    .eq('receipt_code', withHyphen)
    .maybeSingle();
  if (error) return null;
  return data as { receipt_hash: string; encrypted_vote_payload: string | null; cast_at: string; receipt_code: string | null; verified: null } | null;
}

export async function fetchAuditLog(limit = 100): Promise<unknown[]> {
  const { data, error } = await supabase
    .from('audit_log')
    .select('*')
    .order('sequence_number', { ascending: false })
    .limit(limit);
  if (error) return [];
  return data ?? [];
}

export async function fetchVoterTurnout(): Promise<{
  totalRegistered: number;
  totalVoted: number;
  turnoutPercent: number;
}> {
  const { count: registered, error: regErr } = await supabase
    .from('voter_registry')
    .select('*', { count: 'exact', head: true });
  if (regErr) return { totalRegistered: 0, totalVoted: 0, turnoutPercent: 0 };

  const { count: voted, error: voteErr } = await supabase
    .from('encrypted_ballots')
    .select('*', { count: 'exact', head: true });
  const regCount = registered ?? 0;
  if (voteErr) {
    // Fall back to legacy table
    const { count: legacyVoted } = await supabase
      .from('anonymous_ballot_box')
      .select('*', { count: 'exact', head: true });
    return { totalRegistered: regCount, totalVoted: legacyVoted ?? 0, turnoutPercent: regCount > 0 ? ((legacyVoted ?? 0) / regCount) * 100 : 0 };
  }

  const totalVot = voted ?? 0;
  return {
    totalRegistered: regCount,
    totalVoted: totalVot,
    turnoutPercent: regCount > 0 ? (totalVot / regCount) * 100 : 0,
  };
}

// ── Election Settings (RCV / eligibility / tiers) ───────────────────────────

type ElectionSettingsResult = {
  voting_mode: 'standard' | 'ranked_choice';
  eligibility_mode: 'open' | 'domain' | 'roster';
  allowed_domain: string | null;
  tier: 'free' | 'pro' | 'campus';
  max_voters: number | null;
  roster_wiped: boolean;
  sso_enabled: boolean;
  sso_provider: 'google' | null;
  security_level: 'high' | 'simple';
} | null;

export async function fetchElectionSettings(electionId: string): Promise<ElectionSettingsResult> {
  return cached(`settings:${electionId}`, 10_000, async () => {
    const { data, error } = await supabase
      .from('election_settings')
      .select('voting_mode, eligibility_mode, allowed_domain, tier, max_voters, roster_wiped, sso_enabled, sso_provider, security_level')
      .eq('election_id', electionId)
      .maybeSingle();
    if (error) return null;
    return data as ElectionSettingsResult;
  });
}

export async function saveElectionSettings(settings: {
  election_id: string;
  voting_mode: 'standard' | 'ranked_choice';
  eligibility_mode: 'open' | 'domain' | 'roster';
  allowed_domain: string | null;
  tier: 'free' | 'pro' | 'campus';
  sso_enabled?: boolean;
  sso_provider?: 'google' | null;
  security_level?: 'high' | 'simple';
}): Promise<{ error: string | null }> {
  invalidateCache('settings:');
  const { error } = await supabase
    .from('election_settings')
    .upsert({ ...settings, updated_at: new Date().toISOString() }, { onConflict: 'election_id' });
  return { error: error?.message ?? null };
}

export async function fetchRankedBallots(electionId: string): Promise<{ receipt_hash: string; rankings: string[]; cast_at: string }[]> {
  const { data, error } = await supabase
    .from('ranked_ballots')
    .select('receipt_hash, rankings, cast_at')
    .eq('election_id', electionId)
    .order('cast_at', { ascending: true });
  if (error) return [];
  return (data ?? []) as { receipt_hash: string; rankings: string[]; cast_at: string }[];
}

export async function submitRankedBallot(params: {
  electionId: string;
  receiptHash: string;
  rankings: string[];
}): Promise<{ error: string | null }> {
  const { error } = await supabase.from('ranked_ballots').insert({
    election_id: params.electionId,
    receipt_hash: params.receiptHash,
    rankings: params.rankings,
  });
  return { error: error?.message ?? null };
}

export async function fetchRankedTurnout(electionId: string): Promise<number> {
  const { count, error } = await supabase
    .from('ranked_ballots')
    .select('*', { count: 'exact', head: true })
    .eq('election_id', electionId);
  if (error) return 0;
  return count ?? 0;
}

export async function fetchRosterCount(electionId: string): Promise<number> {
  const { count, error } = await supabase
    .from('voter_roster')
    .select('*', { count: 'exact', head: true })
    .eq('election_id', electionId);
  if (error) return 0; // roster is service-role only — the anon client reads the count via the admin proxy
  return count ?? 0;
}

export async function fetchRosterStats(electionId: string): Promise<{ eligible: number; cast: number }> {
  const { data, error } = await supabase.rpc('get_roster_stats', { p_election_id: electionId }).maybeSingle();
  if (error || !data) return { eligible: 0, cast: 0 };
  const row = data as { eligible: number; ballots_cast: number };
  return { eligible: Number(row.eligible ?? 0), cast: Number(row.ballots_cast ?? 0) };
}

export async function triggerDataWipe(electionId: string): Promise<{ error: string | null }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { error: 'Sign in as an election admin to wipe data.' };
  const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/vote-tally/wipe-roster`;
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ electionId }),
    });
    if (!res.ok) return { error: `Data wipe failed (${res.status})` };
    const body = await res.json();
    return { error: body.error ?? null };
  } catch {
    return { error: 'Data wipe failed — could not reach the server.' };
  }
}

export async function triggerReminders(electionId: string): Promise<{ reminded: number; error: string | null }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { reminded: 0, error: 'Sign in as an election admin to send reminders.' };
  const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/vote-tally/send-reminders`;
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ electionId }),
    });
    if (!res.ok) return { reminded: 0, error: `Reminder trigger failed (${res.status})` };
    const body = await res.json();
    return { reminded: body.reminded ?? 0, error: body.error ?? null };
  } catch {
    return { reminded: 0, error: 'Reminder trigger failed — could not reach the server.' };
  }
}

// ── Voter eligibility (registration check via secure proxy) ─────────────────

export async function checkVoterEligibility(electionId: string | null, username: string): Promise<{
  eligible: boolean;
  reason: 'no-election' | 'not-on-roster' | 'ok';
  electionId: string | null;
}> {
  const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/vote-tally/voter-eligibility`;
  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ electionId, voterKey: username }),
    });
    if (!res.ok) return { eligible: false, reason: 'no-election', electionId: null };
    const body = await res.json();
    return {
      eligible: !!body.eligible,
      reason: body.reason ?? 'not-on-roster',
      electionId: body.electionId ?? null,
    };
  } catch {
    return { eligible: false, reason: 'no-election', electionId: null };
  }
}

// ── Auth + Profiles + Connections ──────────────────────────────────────────

export type UserRole = 'voter' | 'host' | 'super_admin';

export interface Profile {
  id: string;
  username: string;
  nickname: string;
  party_affiliation: string | null;
  has_voted: boolean;
  bio: string | null;
  avatar_url: string | null;
  created_at: string;
  full_legal_name: string | null;
  agency_id: string | null;
  clearance_level: string | null;
  official_title: string | null;
  key_fingerprint: string | null;
  is_admin: boolean;
  role: UserRole;
}

export interface ConnectionRow {
  id: string;
  requester_id: string;
  receiver_id: string;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
  requester?: Profile;
  addressee?: Profile;
}

export async function signUp(
  username: string,
  password: string,
  nickname: string,
  ageBand?: 'under-13' | '13-17' | '18+' | null,
): Promise<{ user: { id: string } | null; error: string | null }> {
  const fakeEmail = `${username.toLowerCase()}@votenandi.us`;
  const { data, error } = await supabase.auth.signUp({
    email: fakeEmail,
    password,
  });
  if (error) return { user: null, error: error.message };
  if (!data.user) return { user: null, error: 'Account creation failed. Please try again.' };

  const { error: profileErr } = await supabase.from('profiles').insert({
    id: data.user.id,
    username: username.toLowerCase(),
    nickname,
    // role/is_admin are neutralized server-side by a database trigger;
    // every new account is an ordinary voter.
    role: 'voter' as const,
    is_admin: false,
    // Coarse band only — never an exact birthdate (FERPA data minimization).
    // Populated from Apple Declared Age Range / Play Age Signals at the
    // native layer when available, else self-declared at signup.
    age_band: ageBand ?? null,
  });
  if (profileErr) {
    return { user: null, error: profileErr.message };
  }
  return { user: { id: data.user.id }, error: null };
}

export async function signIn(
  username: string,
  password: string,
  remember = true,
): Promise<{ user: { id: string } | null; error: string | null }> {
  const fakeEmail = `${username.toLowerCase()}@votenandi.us`;
  const { data, error } = await supabase.auth.signInWithPassword({
    email: fakeEmail,
    password,
  });
  if (error) return { user: null, error: error.message };
  if (!remember && data.session) {
    // Unchecked "remember me": drop persistence so the session lives only in
    // memory and ends when the tab closes. Supabase keeps its storage key, so
    // remove it explicitly; the in-memory session keeps the user signed in now.
    try { localStorage.removeItem('sb-' + new URL(supabaseUrl).hostname.split('.')[0] + '-auth-token'); } catch { /* ignore */ }
  }
  return { user: data.user ? { id: data.user.id } : null, error: null };
}

/**
 * Sign in with Google SSO. Uses Supabase Auth's built-in OAuth provider.
 * Opens Google's consent screen, then redirects back to the app with a session.
 * The user's Google email becomes their identity — useful for school-domain
 * eligibility checks (e.g. only @school.edu addresses allowed).
 */
export async function signInWithGoogle(): Promise<{ error: string | null }> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
    },
  });
  return { error: error?.message ?? null };
}

/**
 * Fetch whether SSO is enabled for a specific election. Used by the login
 * screen to decide whether to show the "Sign in with Google" button.
 */
export async function fetchSsoEnabled(electionId: string): Promise<{ enabled: boolean; provider: 'google' | null }> {
  const { data, error } = await supabase
    .from('election_settings')
    .select('sso_enabled, sso_provider')
    .eq('election_id', electionId)
    .maybeSingle();
  if (error || !data) return { enabled: false, provider: null };
  return { enabled: data.sso_enabled ?? false, provider: data.sso_provider ?? null };
}

/**
 * Ensure a profile row exists for an SSO-authenticated user. Google OAuth
 * users don't go through the signUp() flow, so their profile must be created
 * on first sign-in. Uses upsert so re-sign-ins are safe.
 */
export async function ensureSsoProfile(): Promise<Profile | null> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return null;
  const email = authData.user.email ?? '';
  // Use the full email as the username for SSO users so domain-based
  // eligibility checks (e.g. @school.edu) match correctly.
  const username = email.toLowerCase() || `sso-${authData.user.id.slice(0, 8)}`;
  const nickname = authData.user.user_metadata?.full_name ?? username.split('@')[0];

  await supabase.from('profiles').upsert({
    id: authData.user.id,
    username,
    nickname,
    role: 'voter',
    is_admin: false,
  }, { onConflict: 'id' });

  return getCurrentProfile();
}

export async function signOutAccount(): Promise<void> {
  await supabase.auth.signOut();
}

// ── Password reset (admin-issued codes — accounts use platform mail) ──

export async function issuePasswordResetCode(
  username: string,
  codeHash: string,
): Promise<{ expiresAt: string | null; error: string | null }> {
  const { data, error } = await supabase.rpc('issue_password_reset_code', {
    p_username: username.toLowerCase(),
    p_code_hash: codeHash,
  });
  if (error) return { expiresAt: null, error: error.message };
  return { expiresAt: data as string, error: null };
}

export async function consumePasswordResetCode(
  username: string,
  code: string,
): Promise<boolean> {
  const { data, error } = await supabase.rpc('consume_password_reset_code', {
    p_username: username.toLowerCase(),
    p_code: code,
  });
  if (error) return false;
  return data === true;
}

/** Changes the password for the currently signed-in user. */
export async function changePassword(
  newPassword: string,
): Promise<{ error: string | null }> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  return { error: error?.message ?? null };
}

// ── Account administration (edge function) ──────────────────────────

const ACCOUNT_ADMIN_URL = `${supabaseUrl}/functions/v1/account-admin`;

/**
 * Self-service password reset with an admin-issued code. The server
 * consumes the code atomically and updates the password in one step.
 */
export async function resetPasswordWithCode(
  username: string,
  code: string,
  newPassword: string,
): Promise<{ error: string | null }> {
  let res: Response;
  try {
    res = await fetch(`${ACCOUNT_ADMIN_URL}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supabaseAnonKey}` },
      body: JSON.stringify({ username, code, newPassword }),
    });
  } catch {
    return { error: 'Could not reach the server. Check your connection and try again.' };
  }
  const body = await res.json().catch(() => ({ error: 'Unexpected server response.' }));
  if (!res.ok) return { error: body.error || `Reset failed (${res.status}).` };
  return { error: null };
}

/**
 * Permanently deletes the signed-in user's account: messages, profile,
 * and sign-in credentials. Requires the caller's own session token.
 */
export async function deleteMyAccount(): Promise<{ error: string | null }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { error: 'Sign in first to delete your account.' };

  let res: Response;
  try {
    res = await fetch(`${ACCOUNT_ADMIN_URL}/delete-account`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    });
  } catch {
    return { error: 'Could not reach the server. Check your connection and try again.' };
  }
  const body = await res.json().catch(() => ({ error: 'Unexpected server response.' }));
  if (!res.ok) return { error: body.error || `Deletion failed (${res.status}).` };
  await supabase.auth.signOut();
  return { error: null };
}

export async function getCurrentProfile(): Promise<Profile | null> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, nickname, party_affiliation, has_voted, bio, avatar_url, created_at, full_legal_name, agency_id, clearance_level, official_title, key_fingerprint, is_admin, role')
    .eq('id', authData.user.id)
    .maybeSingle();
  if (error) return null;
  return data as Profile | null;
}

export async function updateProfile(
  updates: Partial<Pick<Profile, 'nickname' | 'party_affiliation' | 'bio' | 'has_voted' | 'avatar_url' | 'full_legal_name' | 'agency_id' | 'clearance_level' | 'official_title' | 'key_fingerprint'>>,
): Promise<{ error: string | null }> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return { error: 'Not signed in.' };
  const { error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', authData.user.id);
  return { error: error?.message ?? null };
}

export async function uploadAvatar(file: File): Promise<{ url: string | null; error: string | null }> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return { url: null, error: 'Not signed in.' };

  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const filePath = `${authData.user.id}/avatar.${ext}`;

  const { error: upErr } = await supabase.storage
    .from('avatars')
    .upload(filePath, file, { upsert: true, contentType: file.type || `image/${ext}` });
  if (upErr) return { url: null, error: upErr.message };

  const { data: pub } = supabase.storage.from('avatars').getPublicUrl(filePath);
  const url = `${pub.publicUrl}?t=${Date.now()}`;

  const { error: dbErr } = await updateProfile({ avatar_url: url });
  if (dbErr) return { url: null, error: dbErr };

  return { url, error: null };
}

export async function fetchAllProfiles(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, nickname, party_affiliation, has_voted, bio, avatar_url, created_at, full_legal_name, agency_id, clearance_level, official_title, key_fingerprint, is_admin, role')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Profile[];
}

export async function fetchMyConnections(): Promise<ConnectionRow[]> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return [];
  const { data, error } = await supabase
    .from('connections')
    .select('id, requester_id, receiver_id, status, created_at')
    .or(`requester_id.eq.${authData.user.id},receiver_id.eq.${authData.user.id}`);
  if (error) throw error;
  return (data ?? []) as ConnectionRow[];
}

export async function sendConnectionRequest(receiverId: string): Promise<{ error: string | null }> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return { error: 'Not signed in.' };
  if (authData.user.id === receiverId) return { error: 'You cannot connect with yourself.' };

  const { error } = await supabase.from('connections').insert({
    requester_id: authData.user.id,
    receiver_id: receiverId,
    status: 'pending',
  });
  return { error: error?.message ?? null };
}

export async function respondToConnection(
  connectionId: string,
  status: 'accepted' | 'declined',
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('connections')
    .update({ status })
    .eq('id', connectionId);
  return { error: error?.message ?? null };
}

export async function lookupUserIdByUsername(username: string): Promise<string | null> {
  const { data } = await supabase
    .from('profiles')
    .select('id')
    .eq('username', username.toLowerCase())
    .maybeSingle();
  return data?.id ?? null;
}

export async function markHasVoted(): Promise<void> {
  await updateProfile({ has_voted: true });
}

// ── Messages (Chat) ────────────────────────────────────────────────

export interface MessageRow {
  id: string;
  sender_id: string;
  receiver_id: string;
  body: string;
  read: boolean;
  created_at: string;
}

export async function fetchMessages(otherUserId: string): Promise<MessageRow[]> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return [];
  const { data, error } = await supabase
    .from('messages')
    .select('id, sender_id, receiver_id, body, read, created_at')
    .or(`sender_id.eq.${authData.user.id},receiver_id.eq.${authData.user.id}`)
    .or(`sender_id.eq.${otherUserId},receiver_id.eq.${otherUserId}`)
    .order('created_at', { ascending: true });
  if (error) throw error;

  const mine = (data ?? []).filter(
    m => (m.sender_id === authData.user.id && m.receiver_id === otherUserId) ||
         (m.sender_id === otherUserId && m.receiver_id === authData.user.id),
  );
  return mine as MessageRow[];
}

export async function sendMessage(receiverId: string, body: string): Promise<{ error: string | null }> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return { error: 'Not signed in.' };
  if (!body.trim()) return { error: 'Message cannot be empty.' };
  const { error } = await supabase.from('messages').insert({
    sender_id: authData.user.id,
    receiver_id: receiverId,
    body: body.trim(),
  });
  return { error: error?.message ?? null };
}

// ── Chat Attachments ───────────────────────────────────────────────

export interface AttachmentMeta {
  type: 'image' | 'file';
  url: string;
  mimeType: string;
  fileName: string;
}

export async function uploadChatAttachment(file: File): Promise<{ meta: AttachmentMeta | null; error: string | null }> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return { meta: null, error: 'Not signed in.' };

  const ext = file.name.split('.').pop()?.toLowerCase() || 'bin';
  const filePath = `${authData.user.id}/chat/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error: upErr } = await supabase.storage
    .from('avatars')
    .upload(filePath, file, { upsert: false, contentType: file.type || 'application/octet-stream' });
  if (upErr) return { meta: null, error: upErr.message };

  const { data: pub } = supabase.storage.from('avatars').getPublicUrl(filePath);
  const url = `${pub.publicUrl}?t=${Date.now()}`;

  const isImage = file.type.startsWith('image/');
  return {
    meta: { type: isImage ? 'image' : 'file', url, mimeType: file.type || 'application/octet-stream', fileName: file.name },
    error: null,
  };
}

const ATTACHMENT_PREFIX = '[ATTACHMENT]';
export function isAttachmentBody(body: string): boolean {
  return body.startsWith(ATTACHMENT_PREFIX);
}
export function parseAttachmentBody(body: string): AttachmentMeta | null {
  try {
    const json = body.slice(ATTACHMENT_PREFIX.length);
    return JSON.parse(json) as AttachmentMeta;
  } catch {
    return null;
  }
}
export function buildAttachmentBody(meta: AttachmentMeta): string {
  return `${ATTACHMENT_PREFIX}${JSON.stringify(meta)}`;
}

export async function sendAttachmentMessage(
  receiverId: string,
  meta: AttachmentMeta,
): Promise<{ error: string | null }> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return { error: 'Not signed in.' };
  const { error } = await supabase.from('messages').insert({
    sender_id: authData.user.id,
    receiver_id: receiverId,
    body: buildAttachmentBody(meta),
  });
  return { error: error?.message ?? null };
}

export async function markMessagesRead(otherUserId: string): Promise<void> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return;
  await supabase
    .from('messages')
    .update({ read: true })
    .eq('sender_id', otherUserId)
    .eq('receiver_id', authData.user.id)
    .eq('read', false);
}

export async function fetchUnreadMessageCount(): Promise<number> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return 0;
  const { count, error } = await supabase
    .from('messages')
    .select('*', { count: 'exact', head: true })
    .eq('receiver_id', authData.user.id)
    .eq('read', false);
  if (error) return 0;
  return count ?? 0;
}

export async function fetchProfileById(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, nickname, party_affiliation, has_voted, bio, avatar_url, created_at, full_legal_name, agency_id, clearance_level, official_title, key_fingerprint, is_admin, role')
    .eq('id', userId)
    .maybeSingle();
  if (error) return null;
  return data as Profile | null;
}

// ── Elections (ownership + management) ───────────────────────────────────────

export interface ElectionRow {
  election_id: string;
  title: string;
  description: string | null;
  status: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ElectionAccessRow {
  election_id: string;
  title: string;
  status: string;
  created_by: string | null;
  access_role: 'super_admin' | 'host' | 'collaborator';
}

export interface ElectionAdminRow {
  id: string;
  election_id: string;
  user_id: string;
  role: string;
  added_by: string | null;
  created_at: string;
  username?: string;
  nickname?: string;
}

export async function fetchMyElectionAccess(): Promise<ElectionAccessRow[]> {
  const { data, error } = await supabase
    .from('my_election_access')
    .select('election_id, title, status, created_by, access_role')
    .order('title', { ascending: true });
  if (error) return [];
  return (data ?? []) as ElectionAccessRow[];
}

export async function fetchAllElectionsAdmin(): Promise<ElectionRow[]> {
  const { data, error } = await supabase
    .from('elections')
    .select('election_id, title, description, status, created_by, created_at, updated_at')
    .order('created_at', { ascending: false });
  if (error) return [];
  return (data ?? []) as ElectionRow[];
}

export async function createElection(params: {
  electionId: string;
  title: string;
  description?: string;
}): Promise<{ error: string | null }> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return { error: 'Not signed in.' };
  const { error } = await supabase.from('elections').insert({
    election_id: params.electionId,
    title: params.title,
    description: params.description ?? null,
    status: 'open',
    created_by: authData.user.id,
  });
  return { error: error?.message ?? null };
}

export async function updateElectionStatus(electionId: string, status: string): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('elections')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('election_id', electionId);
  return { error: error?.message ?? null };
}

export async function fetchElectionAdmins(electionId: string): Promise<ElectionAdminRow[]> {
  const { data, error } = await supabase
    .from('election_admins')
    .select('id, election_id, user_id, role, added_by, created_at')
    .eq('election_id', electionId)
    .order('created_at', { ascending: true });
  if (error || !data) return [];
  // Fetch usernames for each admin
  const userIds = data.map(a => a.user_id);
  if (userIds.length === 0) return data as ElectionAdminRow[];
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, username, nickname')
    .in('id', userIds);
  const profileMap = new Map((profiles ?? []).map(p => [p.id, p]));
  return (data as ElectionAdminRow[]).map(a => ({
    ...a,
    username: profileMap.get(a.user_id)?.username,
    nickname: profileMap.get(a.user_id)?.nickname,
  }));
}

export async function addElectionAdmin(electionId: string, username: string): Promise<{ error: string | null }> {
  const targetId = await lookupUserIdByUsername(username);
  if (!targetId) return { error: `User "${username}" not found.` };
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return { error: 'Not signed in.' };
  const { error } = await supabase.from('election_admins').insert({
    election_id: electionId,
    user_id: targetId,
    role: 'collaborator',
    added_by: authData.user.id,
  });
  return { error: error?.message ?? null };
}

export async function removeElectionAdmin(adminId: string): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('election_admins')
    .delete()
    .eq('id', adminId);
  return { error: error?.message ?? null };
}

export function canAccessAdmin(profile: Profile | null): boolean {
  if (!profile) return false;
  return profile.role === 'super_admin' || profile.role === 'host' || profile.is_admin;
}

// ── Precincts ──────────────────────────────────────────────────────────────────

export interface Precinct {
  id: string;
  precinct_code: string;
  name: string;
  state: string;
  county: string | null;
  address: string | null;
}

export async function fetchPrecincts(): Promise<Precinct[]> {
  const { data, error } = await supabase
    .from('precincts')
    .select('id, precinct_code, name, state, county, address')
    .order('precinct_code');
  if (error) throw error;
  return (data ?? []) as Precinct[];
}

// ── Ballot Measures ────────────────────────────────────────────────────────────

export interface BallotMeasure {
  id: string;
  election_id: string;
  title: string;
  description: string | null;
  measure_type: 'yes_no' | 'multi_choice' | 'approval';
  precinct_scope: string | null;
  display_order: number;
}

export interface MeasureOption {
  id: string;
  measure_id: string;
  label: string;
  display_order: number;
}

export async function fetchBallotMeasures(electionId: string): Promise<BallotMeasure[]> {
  const { data, error } = await supabase
    .from('ballot_measures')
    .select('id, election_id, title, description, measure_type, precinct_scope, display_order')
    .eq('election_id', electionId)
    .order('display_order');
  if (error) throw error;
  return (data ?? []) as BallotMeasure[];
}

export async function fetchMeasureOptions(measureId: string): Promise<MeasureOption[]> {
  const { data, error } = await supabase
    .from('measure_options')
    .select('id, measure_id, label, display_order')
    .eq('measure_id', measureId)
    .order('display_order');
  if (error) throw error;
  return (data ?? []) as MeasureOption[];
}

// ── Vote Verification (public) ─────────────────────────────────────────────────

export interface VoteVerification {
  id: string;
  receipt_hash: string;
  verified: boolean;
  verified_at: string;
}

export async function verifyVoteByReceipt(receiptHash: string): Promise<VoteVerification | null> {
  const { data, error } = await supabase
    .from('vote_verifications')
    .select('id, receipt_hash, verified, verified_at')
    .eq('receipt_hash', receiptHash)
    .maybeSingle();
  if (error) return null;
  return data as VoteVerification | null;
}

// ── Voter Eligibility ──────────────────────────────────────────────────────────

export interface VoterEligibility {
  id: string;
  election_id: string;
  status: 'eligible' | 'voted' | 'ineligible';
  registered_at: string;
  voted_at: string | null;
}

export async function fetchMyEligibility(electionId: string): Promise<VoterEligibility | null> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return null;
  const { data, error } = await supabase
    .from('voter_eligibility')
    .select('id, election_id, status, registered_at, voted_at')
    .eq('user_id', authData.user.id)
    .eq('election_id', electionId)
    .maybeSingle();
  if (error) return null;
  return data as VoterEligibility | null;
}

// ── Chat Conversations ─────────────────────────────────────────────────────────

export interface ChatConversation {
  id: string;
  participant_a: string;
  participant_b: string;
  last_message_at: string;
  created_at: string;
}

export async function fetchMyConversations(): Promise<ChatConversation[]> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return [];
  const { data, error } = await supabase
    .from('chat_conversations')
    .select('id, participant_a, participant_b, last_message_at, created_at')
    .or(`participant_a.eq.${authData.user.id},participant_b.eq.${authData.user.id}`)
    .order('last_message_at', { ascending: false });
  if (error) return [];
  return (data ?? []) as ChatConversation[];
}
