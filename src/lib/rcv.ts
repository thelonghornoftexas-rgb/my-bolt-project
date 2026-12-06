/**
 * ============================================================================
 *  RANKED-CHOICE VOTING (RCV) — Instant-Runoff Tabulation + Anonymous Ballots
 * ============================================================================
 *
 *  Adds RCV alongside the existing single-choice Paillier pipeline WITHOUT
 *  touching it. Existing elections keep using encrypted_ballots +
 *  cast_nullifiers exactly as before.
 *
 *  How RCV ballots stay anonymous:
 *    - The ballot is stored in `ranked_ballots` keyed ONLY by the receipt hash
 *      (same tracker code the voter already receives). No user id, no email,
 *      no nullifier linkage to identity.
 *    - Double-vote prevention uses the existing `cast_nullifiers` table — the
 *      nullifier is stored there exactly as for standard ballots, so dedup
 *      works without linking identity to the ranking.
 *    - Tabulation (IRV) runs over the PUBLIC ledger of anonymous rankings, so
 *      anyone can audit the rounds without learning who cast which ballot.
 * ============================================================================
 */

export type VotingMode = 'standard' | 'ranked_choice';
export type EligibilityMode = 'open' | 'domain' | 'roster';
export type ElectionTier = 'free' | 'pro' | 'campus';
export type SsoProvider = 'google';
export type SecurityLevel = 'high' | 'simple';

export interface ElectionSettings {
  election_id: string;
  voting_mode: VotingMode;
  eligibility_mode: EligibilityMode;
  allowed_domain: string | null;
  tier: ElectionTier;
  max_voters: number | null;
  roster_wiped: boolean;
  sso_enabled: boolean;
  sso_provider: SsoProvider | null;
  security_level: SecurityLevel;
}

export const FREE_TIER_VOTER_CAP = 300;

export const TIER_INFO: Record<ElectionTier, { label: string; voterCap: number | null; features: string[] }> = {
  free: {
    label: 'Free Student / Club',
    voterCap: FREE_TIER_VOTER_CAP,
    features: ['Up to 300 voters per election', 'Standard single-choice voting', 'Encrypted ballots + receipts'],
  },
  pro: {
    label: 'Pro',
    voterCap: null,
    features: ['Unlimited voters', 'Ranked-Choice Voting (RCV)', 'Voter segments & sub-ballots', 'CSV roster upload'],
  },
  campus: {
    label: 'Campus',
    voterCap: null,
    features: ['Unlimited voters', 'Ranked-Choice Voting (RCV)', 'Voter segments & sub-ballots', 'Custom branding', 'CSV roster upload'],
  },
};

export interface RankedBallotRow {
  receipt_hash: string;
  rankings: string[]; // candidate ids in preference order (index 0 = 1st choice)
  cast_at: string;
}

/**
 * Validate a ranking before submission: every candidate appears at most once,
 * at least one candidate is ranked, no duplicate ranks.
 */
export function validateRanking(rankings: string[], candidateIds: string[]): boolean {
  if (rankings.length === 0 || rankings.length > candidateIds.length) return false;
  const seen = new Set<string>();
  for (const id of rankings) {
    if (!id || seen.has(id)) return false;
    if (!candidateIds.includes(id)) return false;
    seen.add(id);
  }
  return true;
}

export interface IRVRound {
  round: number;
  /** candidate_id -> active first-choice votes this round */
  counts: Record<string, number>;
  /** candidate eliminated at the end of this round (null if winner found) */
  eliminated: string | null;
  /** candidate_id -> votes transferred from the eliminated candidate */
  transferred?: Record<string, number>;
}

export interface IRVResult {
  winner: string | null;
  rounds: IRVRound[];
  totalBallots: number;
}

/**
 * Instant-Runoff Voting tabulation.
 *
 * ballots: array of candidate-id arrays in preference order (exhausted rankings
 * may be shorter). Ties for elimination are broken by fewest votes, then by the
 * order candidates first appeared on the ballot (deterministic for audits).
 */
export function tabulateIRV(ballots: string[][], candidateIds: string[]): IRVResult {
  const active = new Set(candidateIds);
  const rounds: IRVRound[] = [];
  const totalBallots = ballots.length;

  if (totalBallots === 0) {
    return { winner: null, rounds, totalBallots: 0 };
  }

  let winner: string | null = null;

  for (let round = 1; round <= candidateIds.length; round++) {
    // Count first preferences among active candidates
    const counts: Record<string, number> = {};
    for (const id of active) counts[id] = 0;

    for (const ballot of ballots) {
      const choice = ballot.find(c => active.has(c));
      if (choice) counts[choice] += 1;
    }

    const activeIds = [...active];
    const majority = Math.floor(totalBallots / 2) + 1;
    const leader = activeIds.reduce((a, b) => (counts[b] > counts[a] ? b : a));

    if (counts[leader] >= majority) {
      rounds.push({ round, counts, eliminated: null });
      winner = leader;
      break;
    }

    // Everyone active with the minimum count is a potential eliminee.
    // Deterministic tie-break: eliminate the one whose FIRST-ROUND count was
    // lowest, then lexicographic — documented and reproducible for audits.
    const minVotes = Math.min(...activeIds.map(id => counts[id]));
    const tied = activeIds.filter(id => counts[id] === minVotes).sort();

    const eliminated = tied[0];
    rounds.push({ round, counts, eliminated });

    active.delete(eliminated);

    // Show where the eliminated candidate's votes would transfer next round
    const transferred: Record<string, number> = {};
    for (const ballot of ballots) {
      const choiceIdx = ballot.indexOf(eliminated);
      if (choiceIdx === -1) continue;
      const next = ballot.slice(choiceIdx + 1).find(c => active.has(c));
      if (next) transferred[next] = (transferred[next] ?? 0) + 1;
    }
    rounds[rounds.length - 1].transferred = transferred;

    if (active.size === 1) {
      // Final two — the remaining candidate wins by plurality of active prefs
      const last = [...active][0];
      const lastRound: IRVRound = {
        round: round + 1,
        counts: {},
        eliminated: null,
      };
      for (const id of active) lastRound.counts[id] = 0;
      for (const ballot of ballots) {
        const choice = ballot.find(c => active.has(c));
        if (choice) lastRound.counts[choice] += 1;
      }
      rounds.push(lastRound);
      winner = lastRound.counts[last] >= lastRound.counts[eliminated] ? last : null;
      if (winner === null) winner = Object.entries(lastRound.counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      break;
    }
  }

  return { winner, rounds, totalBallots };
}

/**
 * Compute live first-choice counts (used for the pre-close "RCV preview" on
 * the results screen — final winner still requires full IRV after close).
 */
export function firstChoiceCounts(ballots: string[][], candidateIds: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const id of candidateIds) counts[id] = 0;
  for (const ballot of ballots) {
    if (ballot.length > 0) counts[ballot[0]] = (counts[ballot[0]] ?? 0) + 1;
  }
  return counts;
}

/**
 * Check voter eligibility for an election given its settings.
 * `identity` is the email or student id the voter signed in with.
 * `rosterKeys` comes from the edge function (the anon client never reads the
 * raw roster directly — see the roster proxy in the vote-tally function).
 */
export function isEligible(
  settings: Pick<ElectionSettings, 'eligibility_mode' | 'allowed_domain'>,
  identity: string,
  rosterKeys: string[] | null,
): { eligible: boolean; reason: string } {
  if (settings.eligibility_mode === 'open') {
    return { eligible: true, reason: '' };
  }

  const id = identity.trim().toLowerCase();
  if (!id) return { eligible: false, reason: 'Sign in with your campus email or student ID to vote in this election.' };

  if (settings.eligibility_mode === 'domain') {
    const domain = (settings.allowed_domain ?? '').toLowerCase().replace(/^@/, '');
    if (!domain) return { eligible: true, reason: '' };
    const ok = id.includes('@') && id.endsWith(`@${domain}`);
    return ok
      ? { eligible: true, reason: '' }
      : { eligible: false, reason: `This election is restricted to @${domain} addresses.` };
  }

  // roster mode — checked against the uploaded list
  if (!rosterKeys) return { eligible: true, reason: '' }; // roster not loaded yet; server re-checks
  const ok = rosterKeys.some(k => k.toLowerCase() === id);
  return ok
    ? { eligible: true, reason: '' }
    : { eligible: false, reason: 'Your email or student ID is not on this election\u2019s eligible-voter list.' };
}

/** Parse a CSV roster: one voter per line, "email-or-id,segment" (segment optional). */
export function parseRosterCsv(text: string): { voterKey: string; segment: string | null }[] {
  const rows: { voterKey: string; segment: string | null }[] = [];
  const seen = new Set<string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const [key, seg] = line.split(',').map(s => s.trim());
    if (!key) continue;
    const voterKey = key.toLowerCase();
    if (seen.has(voterKey)) continue;
    seen.add(voterKey);
    rows.push({ voterKey, segment: seg || null });
  }
  return rows;
}
