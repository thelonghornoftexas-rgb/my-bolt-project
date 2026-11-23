import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Users, Vote, TrendingUp, ShieldCheck, ArrowLeft, Activity, Scroll,
  CheckCircle2, AlertTriangle, Lock, Unlock, Clock, Gavel, Search,
} from 'lucide-react';
import {
  fetchLiveTally, fetchVoterTurnout, fetchAuditLog, fetchCandidates,
  fetchDecryptedTally, triggerTallyDecryption, fetchActivePollId,
  fetchElectionSettings, fetchRankedBallots, fetchRankedTurnout, fetchRosterStats,
  type TallyRow, type CandidateRow,
} from '@/lib/supabase';
import { tabulateIRV } from '@/lib/rcv';
import ElectionSetupPanel from '@/components/ElectionSetupPanel';
import BallotSetupPanel from '@/components/BallotSetupPanel';
import { verifyAuditChain, getAuditEntries, type AuditEntry } from '@/lib/auditLog';

interface Props {
  onBack: () => void;
}

const PARTY_COLORS: Record<string, string> = {
  Democratic: '#0a3161', Republican: '#b31942', Libertarian: '#0066ff',
  Green: '#2e7a4a', Independent: '#6a4e18',
  Progressivists: '#1f6f8b', Inclusivists: '#9a6b1f', Pragmatists: '#4a5568', Innovators: '#b4551f',
};

const CHART_COLORS = ['#0066ff', '#00aa7a', '#ffbf00', '#ff4000', '#627d98', '#829ab1'];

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
  const [auditSearch, setAuditSearch] = useState('');
  const [tab, setTab] = useState<'results' | 'audit'>('results');

  const candidatesRef = useRef<CandidateRow[]>([]);

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [t, to, auditData, settings, rankedCount, rosterStats] = await Promise.all([
        fetchLiveTally().catch(() => [] as TallyRow[]),
        fetchVoterTurnout().catch(() => ({ totalRegistered: 0, totalVoted: 0, turnoutPercent: 0 })),
        fetchAuditLog(50).catch(() => [] as unknown[]),
        fetchElectionSettings('student-council-2026').catch(() => null),
        fetchRankedTurnout('student-council-2026').catch(() => 0),
        fetchRosterStats('student-council-2026').catch(() => ({ eligible: 0, cast: 0 })),
      ]);
      setTally(t);
      setTurnout(to);
      setAuditEntries(auditData as unknown as AuditEntry[]);
      setRcvMode(settings?.voting_mode === 'ranked_choice');
      if (settings?.voting_mode === 'ranked_choice') {
        const ranked = await fetchRankedBallots('student-council-2026').catch(() => [] as { rankings: string[] }[]);
        const candidateIds = candidatesRef.current.map(c => c.candidate_id);
        const result = tabulateIRV(ranked.map((b: { rankings: string[] }) => b.rankings), candidateIds);
        setRcv({ rounds: result.rounds, winner: result.winner, totalBallots: result.totalBallots });
      } else {
        setRcv(null);
      }
      setRosterCount(rosterStats.eligible > 0 ? rosterStats.eligible : Math.max(rankedCount, to.totalVoted));
      try {
        const verification = await verifyAuditChain();
        setChainValid(verification.valid);
      } catch { setChainValid(null); }
    } catch {
      setError('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCandidates().then(rows => { candidatesRef.current = rows; }).catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    fetchDecryptedTally('student-council-2026').then(results => {
      if (results.length > 0) { setDecryptedResults(results); setDecrypted(true); }
    }).catch(() => {});
    const interval = setInterval(() => refresh(true), 15000);
    return () => clearInterval(interval);
  }, [refresh]);

  async function handleDecryptTally() {
    setDecrypting(true); setDecryptError(null);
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

  const filteredAudit = auditEntries.filter(e => {
    if (!auditSearch.trim()) return true;
    const q = auditSearch.toLowerCase();
    return e.detail?.toLowerCase().includes(q) || e.action?.toLowerCase().includes(q) || e.actor?.toLowerCase().includes(q);
  });

  // Quorum assumption: 50% of registered voters
  const quorumTarget = Math.ceil(turnout.totalRegistered * 0.5);
  const quorumMet = turnout.totalVoted >= quorumTarget && quorumTarget > 0;
  const quorumPct = quorumTarget > 0 ? Math.min(100, (turnout.totalVoted / quorumTarget) * 100) : 0;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-30 cp-glass border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-5 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={onBack} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors flex-shrink-0">
              <ArrowLeft size={20} />
            </button>
            <div className="min-w-0">
              <h1 className="font-bold text-base text-primary-900 leading-none">Election Admin</h1>
              <p className="text-xs text-slate-500 mt-0.5 truncate">Live turnout, tally, and audit monitoring</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <div className="w-2 h-2 rounded-full bg-success-500 animate-pulse" />
            <span className="text-xs font-semibold text-success-600">LIVE</span>
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-5 py-6">
        {loading && auditEntries.length === 0 ? (
          <div className="flex items-center justify-center py-20">
            <Activity size={24} className="animate-spin text-accent-500" />
          </div>
        ) : error ? (
          <div className="rounded-2xl p-6 text-center bg-error-50 border border-error-200">
            <p className="text-sm text-error-600">{error}</p>
          </div>
        ) : (
          <>
            <ElectionSetupPanel rosterCount={rosterCount} onRefresh={() => refresh(true)} />

            <BallotSetupPanel onRefresh={() => refresh(true)} />

            {/* KPI cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
              <KpiCard icon={<Users size={18} />} label="Registered Voters" value={turnout.totalRegistered.toLocaleString()} tone="primary" />
              <KpiCard icon={<Vote size={18} />} label="Ballots Cast" value={turnout.totalVoted.toLocaleString()} tone="success" />
              <KpiCard icon={<TrendingUp size={18} />} label="Turnout" value={`${turnout.turnoutPercent.toFixed(1)}%`} tone="accent" />
              <KpiCard
                icon={<ShieldCheck size={18} />}
                label="Audit Chain"
                value={chainValid === null ? 'N/A' : chainValid ? 'Intact' : 'Broken'}
                tone={chainValid === true ? 'success' : chainValid === false ? 'error' : 'warning'}
              />
            </div>

            {/* Turnout + quorum */}
            <div className="rounded-2xl bg-white border border-slate-200 p-5 mb-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                  <Users size={16} className="text-accent-500" /> Voter Turnout &amp; Quorum
                </p>
                <span className={`text-xs font-semibold px-2 py-1 rounded-full ${quorumMet ? 'bg-success-50 text-success-600' : 'bg-warning-50 text-warning-700'}`}>
                  {quorumMet ? 'Quorum met' : `Quorum: ${quorumTarget.toLocaleString()} votes`}
                </span>
              </div>
              <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden mb-2">
                <div className="h-full rounded-full transition-all duration-700"
                  style={{ width: `${Math.min(turnout.turnoutPercent, 100)}%`, background: 'linear-gradient(90deg, #00aa7a, #0066ff)' }} />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{turnout.totalVoted.toLocaleString()} of {turnout.totalRegistered.toLocaleString()} registered voters</span>
                <span className="font-medium">{quorumPct.toFixed(0)}% of quorum</span>
              </div>
            </div>

            {/* Tabs: Results / Audit */}
            <div className="flex gap-2 mb-4">
              {(['results', 'audit'] as const).map(t => (
                <button key={t} onClick={() => setTab(t)}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                    tab === t ? 'bg-primary-900 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300'
                  }`}>
                  {t === 'results' ? 'Results' : 'Public Audit Ledger'}
                </button>
              ))}
            </div>

            {tab === 'results' ? (
              <>
                {/* RCV rounds or standard tally */}
                {rcvMode && rcv ? (
                  <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm mb-4">
                    <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100">
                      <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                        <Gavel size={16} className="text-accent-500" /> Ranked-Choice Tabulation (IRV)
                      </p>
                      <p className="text-xs text-slate-500">{rcv.totalBallots.toLocaleString()} ranked ballots</p>
                    </div>
                    <div className="p-5 space-y-5">
                      {rcv.totalBallots === 0 ? (
                        <p className="text-sm text-center py-4 text-slate-400">No ranked ballots yet</p>
                      ) : (
                        <>
                          {rcv.winner && (
                            <div className="rounded-xl bg-success-50 border border-success-200 px-4 py-3 flex items-center gap-2">
                              <CheckCircle2 size={16} className="text-success-600" />
                              <p className="text-sm font-semibold text-success-700">
                                Majority winner in round {rcv.rounds[rcv.rounds.length - 1]?.round}
                              </p>
                            </div>
                          )}
                          {rcv.rounds.map(round => (
                            <div key={round.round}>
                              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                                Round {round.round}{round.eliminated ? ' — lowest eliminated, votes transfer' : ''}
                              </p>
                              <div className="space-y-2">
                                {Object.entries(round.counts).sort((a, b) => b[1] - a[1]).map(([cid, count], ci) => {
                                  const name = candidatesRef.current.find(c => c.candidate_id === cid)?.candidate_name ?? cid.slice(0, 8);
                                  const pct = rcv.totalBallots > 0 ? (count / rcv.totalBallots) * 100 : 0;
                                  const isElim = cid === round.eliminated;
                                  return (
                                    <div key={cid} className="flex items-center gap-3">
                                      <span className={`text-sm flex-1 truncate ${isElim ? 'text-error-500 line-through' : 'text-slate-700'}`}>{name}</span>
                                      <div className="w-32 sm:w-48 h-2 rounded-full bg-slate-100 overflow-hidden flex-shrink-0">
                                        <div className="h-full rounded-full transition-all duration-500"
                                          style={{ width: `${Math.max(pct, 2)}%`, background: isElim ? '#ff4000' : CHART_COLORS[ci % CHART_COLORS.length] }} />
                                      </div>
                                      <span className="text-sm font-mono text-slate-600 w-12 text-right tabular-nums">{count}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm mb-4">
                    <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100">
                      <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                        <TrendingUp size={16} className="text-accent-500" /> Live Tally
                      </p>
                      <p className="text-xs text-slate-500">{totalVotes.toLocaleString()} total votes</p>
                    </div>
                    <div className="p-5 space-y-4">
                      {tally.length === 0 ? (
                        <p className="text-sm text-center py-4 text-slate-400">No votes tallied yet</p>
                      ) : (
                        tally.map((row, i) => {
                          const percent = totalVotes > 0 ? (row.vote_count / totalVotes) * 100 : 0;
                          const barWidth = (row.vote_count / maxVotes) * 100;
                          const color = PARTY_COLORS[row.party] ?? CHART_COLORS[i % CHART_COLORS.length];
                          return (
                            <div key={i}>
                              <div className="flex items-center justify-between mb-1.5">
                                <div className="flex items-center gap-2 min-w-0">
                                  <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: color }} />
                                  <span className="text-sm font-medium text-slate-800 truncate">{row.candidate_name}</span>
                                  <span className="text-xs text-slate-400 hidden sm:inline">{row.party}</span>
                                </div>
                                <span className="text-sm font-mono text-slate-600 flex-shrink-0 tabular-nums">
                                  {row.vote_count.toLocaleString()} · {percent.toFixed(1)}%
                                </span>
                              </div>
                              <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                                <div className="h-full rounded-full transition-all duration-500" style={{ width: `${barWidth}%`, background: color }} />
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {/* Decrypt card */}
                <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm mb-4">
                  <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100">
                    <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                      <Lock size={16} className="text-primary-600" /> Homomorphic Tally Decryption
                    </p>
                    {decrypted && (
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-success-600">
                        <Unlock size={12} /> Decrypted
                      </span>
                    )}
                  </div>
                  <div className="p-5">
                    <p className="text-sm text-slate-500 mb-4 leading-relaxed">
                      Decrypts only the homomorphic aggregate of all encrypted ballots. Individual votes are never decrypted — only the final combined tally.
                    </p>
                    {decryptError && (
                      <div className="rounded-xl bg-error-50 border border-error-200 p-3 mb-3">
                        <p className="text-sm text-error-600">{decryptError}</p>
                      </div>
                    )}
                    {decrypted && decryptedResults.length > 0 ? (
                      <div className="space-y-3">
                        {decryptedResults.map((r, i) => {
                          const total = decryptedResults[0]?.total_ballots || 1;
                          const pct = total > 0 ? (r.vote_count / total) * 100 : 0;
                          return (
                            <div key={i}>
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-sm font-medium text-slate-800">{r.candidate_name}</span>
                                <span className="text-sm font-mono text-success-600 tabular-nums">{r.vote_count.toLocaleString()} · {pct.toFixed(1)}%</span>
                              </div>
                              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                                <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: 'linear-gradient(90deg, #00aa7a, #00cc88)' }} />
                              </div>
                            </div>
                          );
                        })}
                        <p className="text-xs text-slate-400 pt-1">Total ballots: {decryptedResults[0]?.total_ballots ?? 0}</p>
                      </div>
                    ) : (
                      <button onClick={handleDecryptTally} disabled={decrypting || turnout.totalVoted === 0}
                        className="cp-btn-primary w-full flex items-center justify-center gap-2">
                        {decrypting ? <><Activity size={16} className="animate-spin" /> Decrypting aggregate…</> : <><Unlock size={16} /> Decrypt Final Tally</>}
                      </button>
                    )}
                  </div>
                </div>
              </>
            ) : (
              /* ── Public Audit Ledger tab ── */
              <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm">
                <div className="px-5 py-4 flex items-center justify-between gap-3 border-b border-slate-100 flex-wrap">
                  <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                    <Scroll size={16} className="text-accent-500" /> Public Audit Ledger
                  </p>
                  {chainValid !== null && (
                    <span className={`flex items-center gap-1.5 text-xs font-semibold px-2 py-1 rounded-full ${chainValid ? 'bg-success-50 text-success-600' : 'bg-error-50 text-error-600'}`}>
                      {chainValid ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                      {chainValid ? 'Chain verified' : 'Chain broken'}
                    </span>
                  )}
                </div>
                <div className="px-5 py-3 border-b border-slate-100">
                  <div className="relative">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      value={auditSearch}
                      onChange={e => setAuditSearch(e.target.value)}
                      placeholder="Search ballot hashes, actions, or actors…"
                      className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 outline-none focus:border-accent-400 transition-colors"
                    />
                  </div>
                </div>
                <div className="max-h-96 overflow-y-auto cp-scroll">
                  {filteredAudit.length === 0 ? (
                    <p className="text-sm text-center py-8 text-slate-400">
                      {auditEntries.length === 0 ? 'No audit entries recorded yet' : 'No entries match your search'}
                    </p>
                  ) : (
                    filteredAudit.map((entry, i) => (
                      <div key={i} className="px-5 py-3 flex items-center gap-3 border-b border-slate-50 last:border-0 hover:bg-slate-50/60 transition-colors">
                        <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: getActionColor(entry.action) }} />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-slate-700 truncate">{entry.detail}</p>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {entry.action.replace(/_/g, ' ')} · {entry.actor} · {new Date(entry.timestamp).toLocaleString()}
                          </p>
                        </div>
                        <span className="font-mono text-xs text-slate-300 flex-shrink-0">#{entry.sequenceNumber}</span>
                      </div>
                    ))
                  )}
                </div>
                <div className="px-5 py-3 bg-slate-50 border-t border-slate-100">
                  <p className="text-xs text-slate-400 flex items-center gap-1.5">
                    <ShieldCheck size={12} className="text-success-500" />
                    Anyone can verify ballot hashes here. Voter identities are never shown.
                  </p>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function getActionColor(action: string): string {
  if (action.includes('cast') || action.includes('verified')) return '#00aa7a';
  if (action.includes('alert') || action.includes('rasp') || action.includes('banned')) return '#ff4000';
  if (action.includes('admin') || action.includes('config')) return '#ffbf00';
  return '#0066ff';
}

function KpiCard({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: string; tone: 'primary' | 'accent' | 'success' | 'error' | 'warning' }) {
  const tones = {
    primary: { bg: 'bg-primary-50', text: 'text-primary-700' },
    accent: { bg: 'bg-accent-50', text: 'text-accent-600' },
    success: { bg: 'bg-success-50', text: 'text-success-600' },
    error: { bg: 'bg-error-50', text: 'text-error-600' },
    warning: { bg: 'bg-warning-50', text: 'text-warning-700' },
  } as const;
  const t = tones[tone];
  return (
    <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm cp-card-lift">
      <div className={`w-9 h-9 rounded-xl ${t.bg} flex items-center justify-center ${t.text} mb-3`}>
        {icon}
      </div>
      <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">{label}</p>
      <p className={`font-bold text-xl ${t.text}`}>{value}</p>
    </div>
  );
}
