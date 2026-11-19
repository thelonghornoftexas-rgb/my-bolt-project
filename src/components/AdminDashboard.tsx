import { useState, useEffect, useCallback, useRef } from 'react';
import { Users, Vote, TrendingUp, ShieldCheck, ArrowLeft, Activity, Scroll, CheckCircle2, AlertTriangle, Lock, Unlock } from 'lucide-react';
import {
  fetchLiveTally, fetchVoterTurnout, fetchAuditLog, fetchCandidates,
  fetchDecryptedTally, triggerTallyDecryption, fetchActivePollId,
  fetchElectionSettings, fetchRankedBallots, fetchRankedTurnout,
  type TallyRow, type CandidateRow,
} from '@/lib/supabase';
import { tabulateIRV } from '@/lib/rcv';
import ElectionSetupPanel from '@/components/ElectionSetupPanel';
import { verifyAuditChain, getAuditEntries, type AuditEntry } from '@/lib/auditLog';

interface Props {
  onBack: () => void;
}

export default function AdminDashboard({ onBack }: Props) {
  const [tally, setTally] = useState<TallyRow[]>([]);
  const [turnout, setTurnout] = useState({ totalRegistered: 0, totalVoted: 0, turnoutPercent: 0 });
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [chainValid, setChainValid] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [decryptedResults, setDecryptedResults] = useState<{ candidate_name: string; party: string | null; vote_count: number; total_ballots: number }[]>([]);
  const [decrypting, setDecrypting] = useState(false);
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [decrypted, setDecrypted] = useState(false);
  const [rosterCount, setRosterCount] = useState(0);
  const [rcvMode, setRcvMode] = useState(false);
  const [rcv, setRcv] = useState<{ rounds: { round: number; counts: Record<string, number>; eliminated: string | null }[]; winner: string | null; totalBallots: number } | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [t, to, auditData, settings, rankedCount] = await Promise.all([
        fetchLiveTally().catch(() => [] as TallyRow[]),
        fetchVoterTurnout().catch(() => ({ totalRegistered: 0, totalVoted: 0, turnoutPercent: 0 })),
        fetchAuditLog(50).catch(() => [] as unknown[]),
        fetchElectionSettings('student-council-2026').catch(() => null),
        fetchRankedTurnout('student-council-2026').catch(() => 0),
      ]);
      setTally(t);
      setTurnout(to);
      setAuditEntries(auditData as unknown as AuditEntry[]);
      setRcvMode(settings?.voting_mode === 'ranked_choice');
      if (settings?.voting_mode === 'ranked_choice') {
        // RCV: tabulate IRV over the public anonymous ledger for the live view
        const ranked = await fetchRankedBallots('student-council-2026').catch(() => [] as { rankings: string[] }[]);
        const candidateIds = candidatesRef.current.map(c => c.candidate_id);
        const result = tabulateIRV(ranked.map((b: { rankings: string[] }) => b.rankings), candidateIds);
        setRcv({ rounds: result.rounds, winner: result.winner, totalBallots: result.totalBallots });
      } else {
        setRcv(null);
      }
      setRosterCount(rankedCount > 0 ? rankedCount : to.totalVoted);

      // Verify audit chain integrity
      try {
        const verification = await verifyAuditChain();
        setChainValid(verification.valid);
      } catch {
        setChainValid(null);
      }
    } catch {
      setError('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  }, []);

  const candidatesRef = useRef<CandidateRow[]>([]);

  useEffect(() => {
    fetchCandidates().then(rows => {
      candidatesRef.current = rows;
    }).catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    fetchDecryptedTally('student-council-2026').then(results => {
      if (results.length > 0) {
        setDecryptedResults(results);
        setDecrypted(true);
      }
    }).catch(() => {});
    const interval = setInterval(refresh, 5000);
    return () => clearInterval(interval);
  }, [refresh]);

  async function handleDecryptTally() {
    setDecrypting(true);
    setDecryptError(null);
    try {
      const candidates = await fetchCandidates();
      const pollId = await fetchActivePollId();
      const candidateNames = candidates.map(c => ({
        candidate_id: c.candidate_id,
        candidate_name: c.candidate_name,
        party: c.party,
      }));
      await triggerTallyDecryption('student-council-2026', pollId, candidateNames);
      const results = await fetchDecryptedTally('student-council-2026');
      setDecryptedResults(results);
      setDecrypted(true);
    } catch (err) {
      setDecryptError(err instanceof Error ? err.message : 'Tally decryption failed');
    } finally {
      setDecrypting(false);
    }
  }

  const totalVotes = tally.reduce((sum, t) => sum + t.vote_count, 0);
  const maxVotes = Math.max(...tally.map(t => t.vote_count), 1);

  return (
    <div className="fixed inset-0 overflow-y-auto" style={{ background: '#030712' }}>
      <div className="max-w-5xl mx-auto px-4 py-6 sm:py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-6 sm:mb-8">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button onClick={onBack} className="p-2 rounded transition-colors flex-shrink-0" style={{ color: 'rgba(255,255,255,0.6)' }}>
              <ArrowLeft size={20} />
            </button>
            <div className="min-w-0">
              <h1 className="font-cinzel font-bold text-sm sm:text-lg tracking-wider truncate" style={{ color: '#c9a84c' }}>
                ELECTION ADMIN DASHBOARD
              </h1>
              <p className="text-[10px] sm:text-xs truncate" style={{ color: 'rgba(255,255,255,0.4)' }}>
                Real-time turnout, tally, and audit chain monitoring
              </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <div className="w-2 h-2 rounded-full animate-pulse" style={{ background: '#2ecc71' }} />
            <span className="font-cinzel text-[10px] tracking-widest" style={{ color: '#2ecc71' }}>LIVE</span>
          </div>
        </div>
        </div>

        {loading && auditEntries.length === 0 ? (
          <div className="flex items-center justify-center py-20">
            <Activity size={24} className="animate-spin" style={{ color: '#c9a84c' }} />
          </div>
        ) : error ? (
          <div className="rounded-lg p-6 text-center" style={{ background: 'rgba(224,85,85,0.08)', border: '1px solid rgba(224,85,85,0.3)' }}>
            <p style={{ color: '#e05555' }}>{error}</p>
          </div>
        ) : (
          <>
            <ElectionSetupPanel rosterCount={rosterCount} onRefresh={refresh} />

            {/* Stats grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-3 mb-4 sm:mb-6">
              <StatCard
                icon={<Users size={18} />}
                label="REGISTERED VOTERS"
                value={turnout.totalRegistered.toLocaleString()}
                color="#c9a84c"
              />
              <StatCard
                icon={<Vote size={18} />}
                label="BALLOTS CAST"
                value={turnout.totalVoted.toLocaleString()}
                color="#2ecc71"
              />
              <StatCard
                icon={<TrendingUp size={18} />}
                label="TURNOUT"
                value={`${turnout.turnoutPercent.toFixed(1)}%`}
                color="#4a90d9"
              />
              <StatCard
                icon={<ShieldCheck size={18} />}
                label="AUDIT CHAIN"
                value={chainValid === null ? 'N/A' : chainValid ? 'INTACT' : 'BROKEN'}
                color={chainValid === true ? '#2ecc71' : chainValid === false ? '#e05555' : '#c9a84c'}
              />
            </div>

            {/* Turnout progress bar */}
            <div className="rounded-lg p-3 sm:p-5 mb-4 sm:mb-6" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(201,168,76,0.15)' }}>
              <p className="font-cinzel text-[9px] sm:text-[10px] tracking-widest mb-2 sm:mb-3" style={{ color: 'rgba(201,168,76,0.7)' }}>
                VOTER TURNOUT
              </p>
              <div className="w-full h-3 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${Math.min(turnout.turnoutPercent, 100)}%`,
                    background: 'linear-gradient(90deg, #2ecc71, #c9a84c)',
                  }}
                />
              </div>
              <p className="text-xs mt-2" style={{ color: 'rgba(255,255,255,0.5)' }}>
                {turnout.totalVoted.toLocaleString()} of {turnout.totalRegistered.toLocaleString()} registered voters
              </p>
            </div>

            {/* Live tally / RCV rounds */}
            {rcvMode && rcv ? (
              <div className="rounded-lg overflow-hidden mb-4 sm:mb-6" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(201,168,76,0.15)' }}>
                <div className="px-3 sm:px-5 py-3 flex items-center justify-between" style={{ borderBottom: '1px solid rgba(201,168,76,0.12)' }}>
                  <p className="font-cinzel text-[10px] sm:text-xs tracking-widest" style={{ color: 'rgba(201,168,76,0.85)' }}>
                    RANKED-CHOICE TABULATION (IRV)
                  </p>
                  <p className="text-[10px] sm:text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>
                    {rcv.totalBallots.toLocaleString()} ranked ballots
                  </p>
                </div>
                <div className="p-3 sm:p-4 space-y-4">
                  {rcv.totalBallots === 0 ? (
                    <p className="text-sm text-center py-4" style={{ color: 'rgba(255,255,255,0.3)' }}>
                      No ranked ballots yet
                    </p>
                  ) : (
                    <>
                      {rcv.winner && (
                        <p className="text-xs font-cinzel tracking-wider" style={{ color: '#2ecc71' }}>
                          MAJORITY WINNER: ROUND {rcv.rounds[rcv.rounds.length - 1]?.round}
                        </p>
                      )}
                      {rcv.rounds.map(round => (
                        <div key={round.round}>
                          <p className="text-[10px] font-mono uppercase tracking-widest mb-1.5" style={{ color: 'rgba(201,168,76,0.7)' }}>
                            Round {round.round}{round.eliminated ? ' — eliminated lowest, votes transfer' : ''}
                          </p>
                          <div className="space-y-1.5">
                            {Object.entries(round.counts).sort((a, b) => b[1] - a[1]).map(([cid, count]) => {
                              const name = candidatesRef.current.find(c => c.candidate_id === cid)?.candidate_name ?? cid.slice(0, 8);
                              const pct = rcv.totalBallots > 0 ? (count / rcv.totalBallots) * 100 : 0;
                              return (
                                <div key={cid} className="flex items-center gap-2">
                                  <span className="text-[11px] flex-1 truncate" style={{ color: cid === round.eliminated ? '#e05555' : 'rgba(255,255,255,0.7)' }}>
                                    {name}{cid === round.eliminated ? ' (eliminated)' : ''}
                                  </span>
                                  <span className="font-mono text-[11px]" style={{ color: 'rgba(255,255,255,0.6)' }}>{count}</span>
                                  <span className="text-[10px] w-10 text-right" style={{ color: 'rgba(255,255,255,0.35)' }}>{pct.toFixed(0)}%</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
            <div className="rounded-lg overflow-hidden mb-4 sm:mb-6" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(201,168,76,0.15)' }}>
              <div className="px-3 sm:px-5 py-3 flex items-center justify-between" style={{ borderBottom: '1px solid rgba(201,168,76,0.12)' }}>
                <p className="font-cinzel text-[10px] sm:text-xs tracking-widest" style={{ color: 'rgba(201,168,76,0.85)' }}>
                  LIVE TALLY
                </p>
                <p className="text-[10px] sm:text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>
                  {totalVotes.toLocaleString()} total votes
                </p>
              </div>
              <div className="p-3 sm:p-4 space-y-3">
                {tally.length === 0 ? (
                  <p className="text-sm text-center py-4" style={{ color: 'rgba(255,255,255,0.3)' }}>
                    No votes tallied yet
                  </p>
                ) : (
                  tally.map((row, i) => {
                    const percent = totalVotes > 0 ? (row.vote_count / totalVotes) * 100 : 0;
                    const barWidth = (row.vote_count / maxVotes) * 100;
                    const colors: Record<string, string> = {
                      Democratic: '#0a3161',
                      Republican: '#b31942',
                      Libertarian: '#c9a84c',
                      Green: '#2e7a4a',
                      Independent: '#6a4e18',
                    };
                    const color = colors[row.party] ?? '#6a4e18';
                    return (
                      <div key={i}>
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: color }} />
                            <span className="text-xs sm:text-sm font-medium truncate" style={{ color: 'rgba(255,255,255,0.8)' }}>
                              {row.candidate_name}
                            </span>
                            <span className="text-[10px] sm:text-xs hidden sm:inline flex-shrink-0" style={{ color: 'rgba(255,255,255,0.35)' }}>
                              {row.party}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
                            <span className="font-mono text-xs sm:text-sm" style={{ color: 'rgba(255,255,255,0.7)' }}>
                              {row.vote_count.toLocaleString()}
                            </span>
                            <span className="text-[10px] sm:text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>
                              {percent.toFixed(1)}%
                            </span>
                          </div>
                        </div>
                        <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.05)' }}>
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${barWidth}%`, background: color }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
            )}

            {/* Homomorphic Tally Decryption (Admin Only) */}
            <div className="rounded-lg overflow-hidden mb-4 sm:mb-6" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(201,168,76,0.15)' }}>
              <div className="px-3 sm:px-5 py-3 flex items-center justify-between" style={{ borderBottom: '1px solid rgba(201,168,76,0.12)' }}>
                <div className="flex items-center gap-2">
                  <Lock size={14} style={{ color: 'rgba(201,168,76,0.85)' }} />
                  <p className="font-cinzel text-[10px] sm:text-xs tracking-widest" style={{ color: 'rgba(201,168,76,0.85)' }}>
                    HOMOMORPHIC TALLY DECRYPTION
                  </p>
                </div>
                {decrypted && (
                  <div className="flex items-center gap-1.5">
                    <Unlock size={12} style={{ color: '#2ecc71' }} />
                    <span className="text-[10px]" style={{ color: '#2ecc71' }}>DECRYPTED</span>
                  </div>
                )}
              </div>
              <div className="p-3 sm:p-4">
                <p className="text-[11px] sm:text-xs mb-3 leading-relaxed" style={{ color: 'rgba(255,255,255,0.5)' }}>
                  Decrypts ONLY the homomorphic aggregate of all encrypted ballots. Individual votes are never decrypted — only the final combined tally.
                </p>

                {decryptError && (
                  <div className="rounded p-2.5 mb-3" style={{ background: 'rgba(224,85,85,0.08)', border: '1px solid rgba(224,85,85,0.3)' }}>
                    <p className="text-[11px]" style={{ color: '#e05555' }}>{decryptError}</p>
                  </div>
                )}

                {decrypted && decryptedResults.length > 0 ? (
                  <div className="space-y-2.5">
                    {decryptedResults.map((r, i) => {
                      const total = decryptedResults[0]?.total_ballots || 1;
                      const pct = total > 0 ? (r.vote_count / total) * 100 : 0;
                      return (
                        <div key={i}>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs sm:text-sm font-medium" style={{ color: 'rgba(255,255,255,0.8)' }}>
                              {r.candidate_name}
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs sm:text-sm" style={{ color: '#2ecc71' }}>
                                {r.vote_count.toLocaleString()}
                              </span>
                              <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.4)' }}>
                                {pct.toFixed(1)}%
                              </span>
                            </div>
                          </div>
                          <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.05)' }}>
                            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: 'linear-gradient(90deg, #2ecc71, #27ae60)' }} />
                          </div>
                        </div>
                      );
                    })}
                    <p className="text-[10px] mt-3" style={{ color: 'rgba(255,255,255,0.35)' }}>
                      Total ballots: {decryptedResults[0]?.total_ballots ?? 0}
                    </p>
                  </div>
                ) : (
                  <button
                    onClick={handleDecryptTally}
                    disabled={decrypting || turnout.totalVoted === 0}
                    className="btn-primary flex items-center justify-center gap-2 text-xs sm:text-sm w-full"
                    style={{ opacity: !decrypting && turnout.totalVoted > 0 ? 1 : 0.4 }}>
                    {decrypting ? <><Activity size={14} className="animate-spin" /> DECRYPTING AGGREGATE...</> : <><Unlock size={14} /> DECRYPT FINAL TALLY</>}
                  </button>
                )}
              </div>
            </div>

            {/* Audit chain log */}
            <div className="rounded-lg overflow-hidden" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(201,168,76,0.15)' }}>
              <div className="px-3 sm:px-5 py-3 flex items-center justify-between" style={{ borderBottom: '1px solid rgba(201,168,76,0.12)' }}>
                <div className="flex items-center gap-2">
                  <Scroll size={14} style={{ color: 'rgba(201,168,76,0.85)' }} />
                  <p className="font-cinzel text-[10px] sm:text-xs tracking-widest" style={{ color: 'rgba(201,168,76,0.85)' }}>
                    AUDIT CHAIN LOG
                  </p>
                </div>
                {chainValid !== null && (
                  <div className="flex items-center gap-1.5">
                    {chainValid ? (
                      <CheckCircle2 size={12} style={{ color: '#2ecc71' }} />
                    ) : (
                      <AlertTriangle size={12} style={{ color: '#e05555' }} />
                    )}
                    <span className="text-[10px]" style={{ color: chainValid ? '#2ecc71' : '#e05555' }}>
                      {chainValid ? 'CHAIN VERIFIED' : 'CHAIN BROKEN'}
                    </span>
                  </div>
                )}
              </div>
              <div className="max-h-48 sm:max-h-64 overflow-y-auto">
                {auditEntries.length === 0 ? (
                  <p className="text-sm text-center py-6" style={{ color: 'rgba(255,255,255,0.3)' }}>
                    No audit entries recorded yet
                  </p>
                ) : (
                  auditEntries.map((entry, i) => (
                    <div
                      key={i}
                      className="px-3 sm:px-5 py-2.5 flex items-center gap-3"
                      style={{ borderBottom: i < auditEntries.length - 1 ? '1px solid rgba(255,255,255,0.04)' : 'none' }}
                    >
                      <div className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: getActionColor(entry.action) }} />
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] sm:text-xs font-medium truncate" style={{ color: 'rgba(255,255,255,0.7)' }}>
                          {entry.detail}
                        </p>
                        <p className="text-[9px] sm:text-[10px]" style={{ color: 'rgba(255,255,255,0.3)' }}>
                          {entry.action.replace(/_/g, ' ').toUpperCase()} · {entry.actor} · {new Date(entry.timestamp).toLocaleTimeString()}
                        </p>
                      </div>
                      <span className="font-mono text-[8px] sm:text-[9px] flex-shrink-0" style={{ color: 'rgba(255,255,255,0.2)' }}>
                        #{entry.sequenceNumber}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function getActionColor(action: string): string {
  if (action.includes('cast') || action.includes('verified')) return '#2ecc71';
  if (action.includes('alert') || action.includes('rasp') || action.includes('banned')) return '#e05555';
  if (action.includes('admin') || action.includes('config')) return '#c9a84c';
  return '#4a90d9';
}

function StatCard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string; color: string }) {
  return (
    <div className="rounded-lg p-3 sm:p-4" style={{ background: 'rgba(255,255,255,0.03)', border: `1px solid ${color}33` }}>
      <div className="flex items-center gap-2 mb-2" style={{ color }}>
        {icon}
      </div>
      <p className="font-cinzel text-[7px] sm:text-[8px] tracking-widest mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>
        {label}
      </p>
      <p className="font-bold text-base sm:text-lg" style={{ color }}>
        {value}
      </p>
    </div>
  );
}
