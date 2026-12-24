import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Users, Vote, TrendingUp, ShieldCheck, ArrowLeft, Activity, Scroll,
  CheckCircle2, AlertTriangle, Lock, Unlock, Clock, Gavel, Search,
  Plus, UserPlus, Trash2, Crown, ChevronDown, X, Loader2, KeyRound,
} from 'lucide-react';
import {
  fetchLiveTally, fetchVoterTurnout, fetchAuditLog, fetchCandidates,
  fetchDecryptedTally, triggerTallyDecryption, fetchActivePollId,
  fetchElectionSettings, fetchRankedBallots, fetchRankedTurnout, fetchRosterStats,
  fetchMyElectionAccess, createElection, fetchElectionAdmins, addElectionAdmin, removeElectionAdmin,
  getCurrentProfile, fetchChainAudit,
  fetchShareStatus, runKeyCeremony, submitTrusteeShare, certifyElection, issuePasswordResetCode,
  type TallyRow, type CandidateRow, type ElectionAccessRow, type ElectionAdminRow, type Profile, type ShareStatus,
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
  // Election management state
  const [myElections, setMyElections] = useState<ElectionAccessRow[]>([]);
  const [selectedElectionId, setSelectedElectionId] = useState<string>('student-council-2026');
  const [selectedAccessRole, setSelectedAccessRole] = useState<string>('host');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newElectionId, setNewElectionId] = useState('');
  const [newElectionTitle, setNewElectionTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Collaborator management state
  const [admins, setAdmins] = useState<ElectionAdminRow[]>([]);
  const [showAddAdmin, setShowAddAdmin] = useState(false);
  const [adminUsername, setAdminUsername] = useState('');
  const [addingAdmin, setAddingAdmin] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  // Dashboard data state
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
  const [tab, setTab] = useState<'results' | 'audit' | 'team'>('results');
  const [currentProfile, setCurrentProfile] = useState<Profile | null>(null);
  const [shareStatus, setShareStatus] = useState<ShareStatus | null>(null);
  const [ceremonyError, setCeremonyError] = useState<string | null>(null);
  const [certified, setCertified] = useState(false);
  const [ballotChain, setBallotChain] = useState<{ ok: boolean; message: string; ballotsChecked: number } | null>(null);

  // Password reset code issuing (admins)
  const [showResetIssuer, setShowResetIssuer] = useState(false);
  const [resetUsername, setResetUsername] = useState('');
  const [issuingCode, setIssuingCode] = useState(false);
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [issueError, setIssueError] = useState<string | null>(null);

  const candidatesRef = useRef<CandidateRow[]>([]);

  const electionId = selectedElectionId;
  const isSuperAdmin = selectedAccessRole === 'super_admin';
  const isHost = selectedAccessRole === 'host' || isSuperAdmin;

  // Load elections the user can manage
  const loadElections = useCallback(async () => {
    const [access, prof] = await Promise.all([
      fetchMyElectionAccess().catch(() => [] as ElectionAccessRow[]),
      getCurrentProfile().catch(() => null),
    ]);
    setMyElections(access);
    setCurrentProfile(prof);
    if (access.length > 0 && !access.find(e => e.election_id === selectedElectionId)) {
      setSelectedElectionId(access[0].election_id);
      setSelectedAccessRole(access[0].access_role);
    }
  }, [selectedElectionId]);

  useEffect(() => { loadElections(); }, [loadElections]);

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [t, to, auditData, settings, rankedCount, rosterStats, elgamalChain] = await Promise.all([
        fetchLiveTally().catch(() => [] as TallyRow[]),
        fetchVoterTurnout().catch(() => ({ totalRegistered: 0, totalVoted: 0, turnoutPercent: 0 })),
        fetchAuditLog(50).catch(() => [] as unknown[]),
        fetchElectionSettings(electionId).catch(() => null),
        fetchRankedTurnout(electionId).catch(() => 0),
        fetchRosterStats(electionId).catch(() => ({ eligible: 0, cast: 0 })),
        fetchChainAudit(electionId).catch(() => null),
      ]);
      setBallotChain(elgamalChain);
      setTally(t);
      setTurnout(to);
      setAuditEntries(auditData as unknown as AuditEntry[]);
      setRcvMode(settings?.voting_mode === 'ranked_choice');
      if (settings?.voting_mode === 'ranked_choice') {
        const ranked = await fetchRankedBallots(electionId).catch(() => [] as { rankings: string[] }[]);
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
  }, [electionId]);

  // Load collaborators when election changes
  const loadAdmins = useCallback(async () => {
    const list = await fetchElectionAdmins(electionId).catch(() => [] as ElectionAdminRow[]);
    setAdmins(list);
  }, [electionId]);

  useEffect(() => {
    fetchCandidates().then(rows => { candidatesRef.current = rows; }).catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    loadAdmins();
    fetchShareStatus(electionId).then(s => setShareStatus(s)).catch(() => {});
    fetchDecryptedTally(electionId).then(results => {
      if (results.length > 0) { setDecryptedResults(results); setDecrypted(true); }
    }).catch(() => {});
    const interval = setInterval(() => refresh(true), 15000);
    return () => clearInterval(interval);
  }, [refresh, loadAdmins, electionId]);

  async function handleCreateElection() {
    if (!newElectionId.trim() || !newElectionTitle.trim()) return;
    setCreating(true);
    setCreateError(null);
    const id = newElectionId.trim().toLowerCase().replace(/\s+/g, '-');
    const { error: err } = await createElection({ electionId: id, title: newElectionTitle.trim() });
    setCreating(false);
    if (err) { setCreateError(err); return; }
    setShowCreateForm(false);
    setNewElectionId('');
    setNewElectionTitle('');
    await loadElections();
    setSelectedElectionId(id);
    setSelectedAccessRole('host');
  }

  async function handleAddAdmin() {
    if (!adminUsername.trim()) return;
    setAddingAdmin(true);
    setAdminError(null);
    const { error: err } = await addElectionAdmin(electionId, adminUsername.trim());
    setAddingAdmin(false);
    if (err) { setAdminError(err); return; }
    setShowAddAdmin(false);
    setAdminUsername('');
    await loadAdmins();
  }

  async function handleRemoveAdmin(adminId: string) {
    const { error: err } = await removeElectionAdmin(adminId);
    if (err) return;
    await loadAdmins();
  }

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
      await triggerTallyDecryption(electionId, pollId, candidateNames);
      const results = await fetchDecryptedTally(electionId);
      setDecryptedResults(results);
      setDecrypted(true);
    } catch (err) {
      setDecryptError(err instanceof Error ? err.message : 'Tally decryption failed');
      // Refresh share status — a quorum error tells trustees what's missing
      fetchShareStatus(electionId).then(s => setShareStatus(s)).catch(() => {});
    } finally {
      setDecrypting(false);
    }
  }

  async function handleRunCeremony() {
    setCeremonyError(null);
    try {
      const trusteeUsernames = admins
        .map(a => a.username)
        .filter((username): username is string => Boolean(username))
        .slice(0, 5);
      if (trusteeUsernames.length < 5) {
        setCeremonyError('Five trustees are required — add more collaborators in Team & Access first.');
        return;
      }
      await runKeyCeremony(electionId, trusteeUsernames);
      const s = await fetchShareStatus(electionId);
      setShareStatus(s);
    } catch (err) {
      setCeremonyError(err instanceof Error ? err.message : 'Key ceremony failed');
    }
  }

  async function handleSubmitShare(shareIndex: number) {
    setCeremonyError(null);
    try {
      await submitTrusteeShare(electionId, shareIndex);
      const s = await fetchShareStatus(electionId);
      setShareStatus(s);
    } catch (err) {
      setCeremonyError(err instanceof Error ? err.message : 'Share submission failed');
    }
  }

  async function handleCertify() {
    setCeremonyError(null);
    try {
      await certifyElection(electionId);
      setCertified(true);
    } catch (err) {
      setCeremonyError(err instanceof Error ? err.message : 'Certification failed');
    }
  }

  // Generates a one-time reset code, hashes it, stores the hash via the
  // admin-only RPC, and shows the plaintext code exactly once.
  async function handleIssueResetCode() {
    if (!resetUsername.trim()) return;
    setIssuingCode(true);
    setIssueError(null);
    setIssuedCode(null);
    try {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const bytes = new Uint8Array(8);
      crypto.getRandomValues(bytes);
      let code = '';
      for (let i = 0; i < 8; i++) code += chars[bytes[i] % chars.length];
      const formatted = `${code.slice(0, 4)}-${code.slice(4)}`;

      const codeHash = Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(formatted))),
      ).map(b => b.toString(16).padStart(2, '0')).join('');

      const { error: err } = await issuePasswordResetCode(resetUsername.trim(), codeHash);
      if (err) { setIssueError(err); return; }
      setIssuedCode(formatted);
      setResetUsername('');
    } finally {
      setIssuingCode(false);
    }
  }

  const totalVotes = tally.reduce((sum, t) => sum + t.vote_count, 0);
  const maxVotes = Math.max(...tally.map(t => t.vote_count), 1);

  const filteredAudit = auditEntries.filter(e => {
    if (!auditSearch.trim()) return true;
    const q = auditSearch.toLowerCase();
    return e.detail?.toLowerCase().includes(q) || e.action?.toLowerCase().includes(q) || e.actor?.toLowerCase().includes(q);
  });

  const quorumTarget = Math.ceil(turnout.totalRegistered * 0.5);
  const quorumMet = turnout.totalVoted >= quorumTarget && quorumTarget > 0;
  const quorumPct = quorumTarget > 0 ? Math.min(100, (turnout.totalVoted / quorumTarget) * 100) : 0;

  const selectedElection = myElections.find(e => e.election_id === selectedElectionId);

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
        {/* Election selector + create */}
        <div className="rounded-2xl bg-white border border-slate-200 p-4 mb-4 shadow-sm">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <Crown size={16} className={isSuperAdmin ? 'text-primary-600' : 'text-accent-500'} />
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Managing Election</p>
                {myElections.length === 0 ? (
                  <p className="text-sm font-bold text-slate-700">No elections yet — create one below</p>
                ) : (
                  <div className="relative">
                    <select
                      value={selectedElectionId}
                      onChange={e => {
                        setSelectedElectionId(e.target.value);
                        const found = myElections.find(x => x.election_id === e.target.value);
                        setSelectedAccessRole(found?.access_role ?? 'host');
                      }}
                      className="appearance-none pr-8 pl-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-sm font-bold text-primary-900 outline-none focus:border-accent-400 cursor-pointer"
                    >
                      {myElections.map(e => (
                        <option key={e.election_id} value={e.election_id}>
                          {e.title} {e.access_role === 'super_admin' ? '(all access)' : e.access_role === 'host' ? '(host)' : '(collaborator)'}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  </div>
                )}
              </div>
            </div>
            <button
              onClick={() => setShowCreateForm(s => !s)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-primary-50 text-primary-700 hover:bg-primary-100 transition-colors"
            >
              <Plus size={14} /> New Election
            </button>
          </div>

          {showCreateForm && (
            <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3" style={{ animation: 'fade-in-up 0.2s ease' }}>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-500 mb-1 block">Election ID (unique slug)</label>
                  <input
                    value={newElectionId}
                    onChange={e => setNewElectionId(e.target.value)}
                    placeholder="e.g. class-president-2027"
                    className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm font-mono text-slate-700 outline-none focus:border-accent-400"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-500 mb-1 block">Election Title</label>
                  <input
                    value={newElectionTitle}
                    onChange={e => setNewElectionTitle(e.target.value)}
                    placeholder="e.g. Class President 2027"
                    className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-700 outline-none focus:border-accent-400"
                  />
                </div>
              </div>
              {createError && <p className="text-xs text-error-600">{createError}</p>}
              <div className="flex gap-2">
                <button
                  onClick={handleCreateElection}
                  disabled={creating || !newElectionId.trim() || !newElectionTitle.trim()}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-primary-900 text-white hover:bg-primary-800 transition-colors disabled:opacity-50"
                >
                  {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                  Create Election
                </button>
                <button
                  onClick={() => { setShowCreateForm(false); setCreateError(null); }}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-700"
                >
                  Cancel
                </button>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                You become the host of any election you create. You can then add collaborators by username to help run it.
              </p>
            </div>
          )}
        </div>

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
            <ElectionSetupPanel electionId={electionId} rosterCount={rosterCount} onRefresh={() => refresh(true)} />

            <BallotSetupPanel electionId={electionId} onRefresh={() => refresh(true)} />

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

            {/* Tabs: Results / Audit / Team */}
            <div className="flex gap-2 mb-4">
              {(['results', 'audit', 'team'] as const).map(t => (
                <button key={t} onClick={() => setTab(t)}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                    tab === t ? 'bg-primary-900 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300'
                  }`}>
                  {t === 'results' ? 'Results' : t === 'audit' ? 'Public Audit Ledger' : 'Team & Access'}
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
                  {/* Threshold key status — shown when the key ceremony has run */}
                  {shareStatus?.keySplit && (
                    <div className="px-5 py-4 bg-slate-50 border-b border-slate-100">
                      <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                        <p className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                          <KeyRound size={13} className="text-primary-600" />
                          Trustee key shares — {shareStatus.trustees.filter(t => t.submitted).length}/{shareStatus.quorumRequired} quorum
                        </p>
                        <span className="text-[11px] text-slate-400">3-of-5 threshold decryption</span>
                      </div>
                      <div className="space-y-1.5">
                        {shareStatus.trustees.map(t => (
                          <div key={t.shareIndex} className="flex items-center justify-between gap-2">
                            <span className="text-xs text-slate-600 truncate">
                              {t.submitted ? <CheckCircle2 size={12} className="inline text-success-500 mr-1 -mt-0.5" /> : <Clock size={12} className="inline text-slate-300 mr-1 -mt-0.5" />}
                              Share {t.shareIndex} · @{t.trustee ?? 'unassigned'}
                            </span>
                            {!t.submitted && (isHost || isSuperAdmin) && (
                              <button
                                onClick={() => handleSubmitShare(t.shareIndex)}
                                className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-primary-50 text-primary-700 hover:bg-primary-100 transition-colors flex-shrink-0"
                              >
                                Submit
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {!shareStatus?.keySplit && (isHost || isSuperAdmin) && (
                    <div className="px-5 py-4 bg-warning-50 border-b border-slate-100">
                      <p className="text-xs text-warning-700 leading-relaxed mb-2">
                        The decryption key is currently held in one piece. Run the key ceremony
                        to split it 3-of-5 across trustees — then no single person can decrypt alone.
                      </p>
                      <button
                        onClick={handleRunCeremony}
                        className="text-xs font-semibold px-3 py-2 rounded-lg bg-primary-900 text-white hover:bg-primary-800 transition-colors flex items-center gap-1.5"
                      >
                        <KeyRound size={13} /> Run 3-of-5 Key Ceremony
                      </button>
                    </div>
                  )}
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
                      {shareStatus?.keySplit && ' Requires 3 of 5 trustee key shares to unseal.'}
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

                        {/* Certify + purge */}
                        {(isHost || isSuperAdmin) && !certified && (
                          <div className="mt-4 pt-4 border-t border-slate-100">
                            <p className="text-xs text-slate-500 leading-relaxed mb-2">
                              Certifying results permanently purges the voter list and all
                              reminder data — retaining only anonymized cryptographic proofs.
                              This cannot be undone.
                            </p>
                            <button
                              onClick={handleCertify}
                              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold bg-error-500 text-white hover:bg-error-600 transition-colors"
                            >
                              <ShieldCheck size={15} /> Certify Results &amp; Purge Voter Data
                            </button>
                          </div>
                        )}
                        {certified && (
                          <div className="mt-4 pt-4 border-t border-slate-100 flex items-center gap-2 text-success-600">
                            <CheckCircle2 size={15} />
                            <p className="text-sm font-semibold">Results certified — voter data purged.</p>
                          </div>
                        )}
                      </div>
                    ) : (
                      <button onClick={handleDecryptTally} disabled={decrypting || turnout.totalVoted === 0}
                        className="cp-btn-primary w-full flex items-center justify-center gap-2">
                        {decrypting ? <><Activity size={16} className="animate-spin" /> Decrypting aggregate…</> : <><Unlock size={16} /> Decrypt Final Tally</>}
                      </button>
                    )}
                    {ceremonyError && (
                      <div className="mt-3 rounded-xl bg-error-50 border border-error-200 p-3">
                        <p className="text-xs text-error-600">{ceremonyError}</p>
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : tab === 'audit' ? (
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
                {ballotChain && (
                  <div className={`px-5 py-3 border-b border-slate-100 flex items-start gap-3 ${ballotChain.ok ? 'bg-success-50/60' : 'bg-error-50'}`}>
                    {ballotChain.ok
                      ? <ShieldCheck size={16} className="text-success-600 flex-shrink-0 mt-0.5" />
                      : <AlertTriangle size={16} className="text-error-500 flex-shrink-0 mt-0.5" />}
                    <div className="text-xs leading-relaxed min-w-0">
                      {ballotChain.ok ? (
                        <p className="text-success-700 font-medium">
                          Encrypted ballot chain intact — all {ballotChain.ballotsChecked} sealed ballot{ballotChain.ballotsChecked === 1 ? '' : 's'} verified against the tamper-evident hash chain.
                        </p>
                      ) : (
                        <p className="text-error-600 font-medium">{ballotChain.message}</p>
                      )}
                    </div>
                  </div>
                )}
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
            ) : (
              /* ── Team & Access tab ── */
              <div className="space-y-4">
                {/* Access info */}
                <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm">
                  <p className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
                    <Crown size={16} className="text-primary-600" /> Your Access Level
                  </p>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-bold uppercase px-3 py-1 rounded-full ${
                      isSuperAdmin ? 'bg-primary-50 text-primary-700' : isHost ? 'bg-accent-50 text-accent-600' : 'bg-slate-100 text-slate-600'
                    }`}>
                      {isSuperAdmin ? 'Super Admin' : isHost ? 'Host' : 'Collaborator'}
                    </span>
                    <span className="text-xs text-slate-500">
                      {isSuperAdmin
                        ? 'You can see and edit all elections.'
                        : isHost
                        ? 'You own this election and can add or remove collaborators.'
                        : 'You can manage candidates and settings for this election.'}
                    </span>
                  </div>
                </div>

                {/* Collaborator management (host + super_admin only) */}
                {(isHost || isSuperAdmin) && (
                  <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm">
                    <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100">
                      <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                        <Users size={16} className="text-accent-500" /> Election Collaborators
                      </p>
                      <button
                        onClick={() => setShowAddAdmin(s => !s)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary-50 text-primary-700 hover:bg-primary-100 transition-colors"
                      >
                        <UserPlus size={14} /> Add
                      </button>
                    </div>

                    {showAddAdmin && (
                      <div className="px-5 py-4 border-b border-slate-100 bg-slate-50" style={{ animation: 'fade-in-up 0.2s ease' }}>
                        <div className="flex gap-2">
                          <input
                            value={adminUsername}
                            onChange={e => setAdminUsername(e.target.value)}
                            placeholder="Enter username…"
                            className="flex-1 px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-700 outline-none focus:border-accent-400"
                            onKeyDown={e => { if (e.key === 'Enter') handleAddAdmin(); }}
                          />
                          <button
                            onClick={handleAddAdmin}
                            disabled={addingAdmin || !adminUsername.trim()}
                            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-primary-900 text-white hover:bg-primary-800 transition-colors disabled:opacity-50"
                          >
                            {addingAdmin ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                            Add
                          </button>
                        </div>
                        {adminError && <p className="text-xs text-error-600 mt-2">{adminError}</p>}
                        <p className="text-xs text-slate-400 mt-2">
                          The user must already have an account. They'll be able to add/edit candidates and change election settings.
                        </p>
                      </div>
                    )}

                    <div className="divide-y divide-slate-50">
                      {admins.length === 0 ? (
                        <p className="text-sm text-center py-8 text-slate-400">
                          No collaborators yet. Add someone by their username to let them help run this election.
                        </p>
                      ) : (
                        admins.map(a => (
                          <div key={a.id} className="px-5 py-3 flex items-center gap-3 hover:bg-slate-50/60 transition-colors">
                            <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0">
                              <span className="text-xs font-bold text-primary-700">{(a.nickname || a.username || '?').slice(0, 2).toUpperCase()}</span>
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-slate-800 truncate">{a.nickname || a.username}</p>
                              <p className="text-xs text-slate-400 truncate">@{a.username}</p>
                            </div>
                            <span className="text-xs font-semibold text-slate-400 uppercase">{a.role}</span>
                            <button
                              onClick={() => handleRemoveAdmin(a.id)}
                              className="p-1.5 rounded-lg text-slate-300 hover:text-error-500 hover:bg-error-50 transition-colors"
                              title="Remove collaborator"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* Profile info for context */}
                {currentProfile && (
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4">
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Signed in as <span className="font-semibold text-slate-600">@{currentProfile.username}</span> ({currentProfile.role}).
                      {isSuperAdmin && ' As super admin, you can also promote other users to host or admin via the database function promote_user_role().'}
                    </p>
                  </div>
                )}

                {/* Password reset code issuer (all admins) */}
                <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm">
                  <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100">
                    <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                      <KeyRound size={16} className="text-primary-600" /> Password Reset Codes
                    </p>
                    <button
                      onClick={() => { setShowResetIssuer(s => !s); setIssuedCode(null); setIssueError(null); }}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary-50 text-primary-700 hover:bg-primary-100 transition-colors"
                    >
                      {showResetIssuer ? <X size={14} /> : <Plus size={14} />}
                      {showResetIssuer ? 'Close' : 'Issue Code'}
                    </button>
                  </div>
                  <div className="px-5 py-4 border-b border-slate-100">
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Accounts don't use real email, so password resets work with one-time codes
                      instead of email links. Give a code to a voter who is locked out — they enter
                      it on the sign-in screen together with a new password. Codes expire after
                      30 minutes and work only once.
                    </p>
                  </div>
                  {showResetIssuer && (
                    <div className="px-5 py-4 bg-slate-50" style={{ animation: 'fade-in-up 0.2s ease' }}>
                      <div className="flex gap-2">
                        <input
                          value={resetUsername}
                          onChange={e => setResetUsername(e.target.value)}
                          placeholder="Voter's username…"
                          className="flex-1 px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-700 outline-none focus:border-accent-400"
                          onKeyDown={e => { if (e.key === 'Enter') handleIssueResetCode(); }}
                        />
                        <button
                          onClick={handleIssueResetCode}
                          disabled={issuingCode || !resetUsername.trim()}
                          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-primary-900 text-white hover:bg-primary-800 transition-colors disabled:opacity-50"
                        >
                          {issuingCode ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
                          Generate
                        </button>
                      </div>
                      {issueError && <p className="text-xs text-error-600 mt-2">{issueError}</p>}
                      {issuedCode && (
                        <div className="mt-3 rounded-xl bg-success-50 border border-success-200 p-4" style={{ animation: 'fade-in-up 0.25s ease' }}>
                          <p className="text-xs font-semibold text-success-700 mb-1.5">One-time code for @{resetUsername || 'this voter'} — show it to them now, it won't be shown again:</p>
                          <p className="font-mono text-2xl font-bold tracking-[0.2em] text-success-800 select-all">{issuedCode}</p>
                          <p className="text-[11px] text-success-600 mt-2">Valid for 30 minutes, single use.</p>
                        </div>
                      )}
                    </div>
                  )}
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
