import { useState, useEffect, useCallback } from 'react';
import { Plus, Pencil, Trash2, Save, X, Database, RefreshCw, AlertCircle, CheckCircle2, User } from 'lucide-react';
import { supabase, type CandidateRow } from '@/lib/supabase';

const EDGE_FUNCTION_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/candidate-admin`;
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const PARTIES = [
  'Democratic', 'Republican', 'Libertarian', 'Green', 'Independent',
  'Progressivists', 'Inclusivists', 'Pragmatists', 'Innovators',
];

const PARTY_COLORS: Record<string, string> = {
  Democratic: '#0a3161',
  Republican: '#b31942',
  Libertarian: '#c9a84c',
  Green: '#2e7a4a',
  Independent: '#6a4e18',
  Progressivists: '#7b2d8b',
  Inclusivists: '#2d7b8b',
  Pragmatists: '#8b6a2d',
  Innovators: '#2d5a8b',
};

type Tab = 'manage' | 'sql';

interface EditState {
  candidate_id: string;
  candidate_name: string;
  party: string;
  contest_name: string;
  precinct_scope: string;
  description: string;
}

const EMPTY_NEW = {
  candidate_name: '',
  party: 'Democratic',
  contest_name: 'Presidential Election',
  precinct_scope: 'all',
  description: '',
};

export default function CandidateManager() {
  const [tab, setTab] = useState<Tab>('manage');
  const [candidates, setCandidates] = useState<CandidateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [editing, setEditing] = useState<EditState | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newCandidate, setNewCandidate] = useState(EMPTY_NEW);
  const [sqlText, setSqlText] = useState('');
  const [sqlResult, setSqlResult] = useState<string | null>(null);
  const [sqlError, setSqlError] = useState<string | null>(null);
  const [sqlRunning, setSqlRunning] = useState(false);

  const loadCandidates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from('ballot_candidates')
        .select('candidate_id, candidate_name, party, contest_name, precinct_scope, description')
        .order('candidate_name');

      if (err) throw err;
      setCandidates(data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load candidates');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCandidates();
  }, [loadCandidates]);

  function flashSuccess(msg: string) {
    setSuccess(msg);
    setTimeout(() => setSuccess(null), 3000);
  }

  async function callEdgeFunction(action: string, body: unknown) {
    const res = await fetch(`${EDGE_FUNCTION_URL}/${action}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ANON_KEY}`,
      },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Operation failed (${res.status})`);
    return data;
  }

  async function handleAdd() {
    if (!newCandidate.candidate_name.trim()) {
      setError('Candidate name is required');
      return;
    }
    setError(null);
    try {
      await callEdgeFunction('create', newCandidate);
      setShowAdd(false);
      setNewCandidate(EMPTY_NEW);
      flashSuccess('Candidate added');
      await loadCandidates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add candidate');
    }
  }

  async function handleSaveEdit() {
    if (!editing) return;
    setError(null);
    try {
      await callEdgeFunction('update', editing);
      setEditing(null);
      flashSuccess('Candidate updated');
      await loadCandidates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update candidate');
    }
  }

  async function handleDelete(id: string, name: string) {
    if (!confirm(`Delete "${name}"? This also removes any ballots cast for them.`)) return;
    setError(null);
    try {
      await callEdgeFunction('delete', { id });
      flashSuccess('Candidate deleted');
      await loadCandidates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete candidate');
    }
  }

  function startEditing(c: CandidateRow) {
    setEditing({
      candidate_id: c.candidate_id,
      candidate_name: c.candidate_name,
      party: c.party,
      contest_name: c.contest_name,
      precinct_scope: c.precinct_scope,
      description: c.description ?? '',
    });
  }

  async function runSql() {
    if (!sqlText.trim()) return;
    setSqlRunning(true);
    setSqlError(null);
    setSqlResult(null);
    try {
      const data = await callEdgeFunction('sql', { sql: sqlText });
      setSqlResult(JSON.stringify(data.result, null, 2) || 'Query executed successfully');
    } catch (err) {
      setSqlError(err instanceof Error ? err.message : 'SQL execution failed');
    } finally {
      setSqlRunning(false);
    }
  }

  return (
    <div className="rounded-lg overflow-hidden" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(201,168,76,0.15)' }}>
      {/* Header with tabs */}
      <div className="px-3 sm:px-5 py-3 flex items-center justify-between flex-wrap gap-2" style={{ borderBottom: '1px solid rgba(201,168,76,0.12)' }}>
        <div className="flex items-center gap-2">
          <User size={14} style={{ color: 'rgba(201,168,76,0.85)' }} />
          <p className="font-cinzel text-[10px] sm:text-xs tracking-widest" style={{ color: 'rgba(201,168,76,0.85)' }}>
            CANDIDATE MANAGEMENT
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setTab('manage')}
            className="px-3 py-1 rounded text-[10px] sm:text-xs font-medium transition-colors"
            style={{
              background: tab === 'manage' ? 'rgba(201,168,76,0.15)' : 'transparent',
              color: tab === 'manage' ? '#c9a84c' : 'rgba(255,255,255,0.4)',
            }}
          >
            MANAGE
          </button>
          <button
            onClick={() => setTab('sql')}
            className="px-3 py-1 rounded text-[10px] sm:text-xs font-medium transition-colors flex items-center gap-1"
            style={{
              background: tab === 'sql' ? 'rgba(201,168,76,0.15)' : 'transparent',
              color: tab === 'sql' ? '#c9a84c' : 'rgba(255,255,255,0.4)',
            }}
          >
            <Database size={11} /> SQL
          </button>
          <button
            onClick={loadCandidates}
            className="p-1.5 rounded transition-colors"
            style={{ color: 'rgba(255,255,255,0.4)' }}
            title="Refresh"
          >
            <RefreshCw size={12} />
          </button>
        </div>
      </div>

      <div className="p-3 sm:p-5">
        {/* Status messages */}
        {error && (
          <div className="rounded p-2.5 mb-3 flex items-center gap-2" style={{ background: 'rgba(224,85,85,0.08)', border: '1px solid rgba(224,85,85,0.3)' }}>
            <AlertCircle size={14} style={{ color: '#e05555', flexShrink: 0 }} />
            <p className="text-[11px]" style={{ color: '#e05555' }}>{error}</p>
          </div>
        )}
        {success && (
          <div className="rounded p-2.5 mb-3 flex items-center gap-2" style={{ background: 'rgba(46,204,113,0.08)', border: '1px solid rgba(46,204,113,0.3)' }}>
            <CheckCircle2 size={14} style={{ color: '#2ecc71', flexShrink: 0 }} />
            <p className="text-[11px]" style={{ color: '#2ecc71' }}>{success}</p>
          </div>
        )}

        {/* MANAGE TAB */}
        {tab === 'manage' && (
          <>
            {/* Add button */}
            {!showAdd && !editing && (
              <button
                onClick={() => setShowAdd(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded text-[11px] sm:text-xs font-medium mb-3 transition-all hover:opacity-80"
                style={{ background: 'rgba(201,168,76,0.15)', color: '#c9a84c', border: '1px solid rgba(201,168,76,0.3)' }}
              >
                <Plus size={14} /> ADD CANDIDATE
              </button>
            )}

            {/* Add form */}
            {showAdd && (
              <div className="rounded-lg p-3 sm:p-4 mb-4" style={{ background: 'rgba(201,168,76,0.05)', border: '1px solid rgba(201,168,76,0.2)' }}>
                <div className="flex items-center justify-between mb-3">
                  <p className="font-cinzel text-[10px] tracking-widest" style={{ color: '#c9a84c' }}>NEW CANDIDATE</p>
                  <button onClick={() => { setShowAdd(false); setNewCandidate(EMPTY_NEW); }} className="p-1 rounded" style={{ color: 'rgba(255,255,255,0.4)' }}>
                    <X size={14} />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <FormField label="Name">
                    <input
                      type="text"
                      value={newCandidate.candidate_name}
                      onChange={e => setNewCandidate({ ...newCandidate, candidate_name: e.target.value })}
                      placeholder="Full name"
                      className="form-input"
                    />
                  </FormField>
                  <FormField label="Party">
                    <select
                      value={newCandidate.party}
                      onChange={e => setNewCandidate({ ...newCandidate, party: e.target.value })}
                      className="form-input"
                    >
                      {PARTIES.map(p => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </FormField>
                  <FormField label="Contest">
                    <input
                      type="text"
                      value={newCandidate.contest_name}
                      onChange={e => setNewCandidate({ ...newCandidate, contest_name: e.target.value })}
                      className="form-input"
                    />
                  </FormField>
                  <FormField label="Precinct Scope">
                    <input
                      type="text"
                      value={newCandidate.precinct_scope}
                      onChange={e => setNewCandidate({ ...newCandidate, precinct_scope: e.target.value })}
                      className="form-input"
                    />
                  </FormField>
                  <div className="sm:col-span-2">
                    <FormField label="Description">
                      <textarea
                        value={newCandidate.description}
                        onChange={e => setNewCandidate({ ...newCandidate, description: e.target.value })}
                        placeholder="Candidate bio / platform summary"
                        rows={2}
                        className="form-input resize-none"
                      />
                    </FormField>
                  </div>
                </div>
                <button
                  onClick={handleAdd}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded text-[11px] sm:text-xs font-medium mt-3 transition-all hover:opacity-80"
                  style={{ background: 'rgba(46,204,113,0.15)', color: '#2ecc71', border: '1px solid rgba(46,204,113,0.3)' }}
                >
                  <Save size={14} /> SAVE CANDIDATE
                </button>
              </div>
            )}

            {/* Candidate list */}
            {loading ? (
              <div className="flex items-center justify-center py-8">
                <RefreshCw size={20} className="animate-spin" style={{ color: '#c9a84c' }} />
              </div>
            ) : candidates.length === 0 ? (
              <p className="text-sm text-center py-8" style={{ color: 'rgba(255,255,255,0.3)' }}>
                No candidates found
              </p>
            ) : (
              <div className="space-y-2">
                {candidates.map(c => {
                  const isEditing = editing?.candidate_id === c.candidate_id;
                  const color = PARTY_COLORS[c.party] ?? '#6a4e18';

                  if (isEditing) {
                    return (
                      <div key={c.candidate_id} className="rounded-lg p-3 sm:p-4" style={{ background: 'rgba(201,168,76,0.05)', border: '1px solid rgba(201,168,76,0.3)' }}>
                        <div className="flex items-center justify-between mb-3">
                          <p className="font-cinzel text-[10px] tracking-widest" style={{ color: '#c9a84c' }}>EDITING</p>
                          <button onClick={() => setEditing(null)} className="p-1 rounded" style={{ color: 'rgba(255,255,255,0.4)' }}>
                            <X size={14} />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <FormField label="Name">
                            <input
                              type="text"
                              value={editing.candidate_name}
                              onChange={e => setEditing({ ...editing, candidate_name: e.target.value })}
                              className="form-input"
                            />
                          </FormField>
                          <FormField label="Party">
                            <select
                              value={editing.party}
                              onChange={e => setEditing({ ...editing, party: e.target.value })}
                              className="form-input"
                            >
                              {PARTIES.map(p => <option key={p} value={p}>{p}</option>)}
                            </select>
                          </FormField>
                          <FormField label="Contest">
                            <input
                              type="text"
                              value={editing.contest_name}
                              onChange={e => setEditing({ ...editing, contest_name: e.target.value })}
                              className="form-input"
                            />
                          </FormField>
                          <FormField label="Precinct Scope">
                            <input
                              type="text"
                              value={editing.precinct_scope}
                              onChange={e => setEditing({ ...editing, precinct_scope: e.target.value })}
                              className="form-input"
                            />
                          </FormField>
                          <div className="sm:col-span-2">
                            <FormField label="Description">
                              <textarea
                                value={editing.description}
                                onChange={e => setEditing({ ...editing, description: e.target.value })}
                                rows={2}
                                className="form-input resize-none"
                              />
                            </FormField>
                          </div>
                        </div>
                        <button
                          onClick={handleSaveEdit}
                          className="flex items-center gap-1.5 px-4 py-1.5 rounded text-[11px] sm:text-xs font-medium mt-3 transition-all hover:opacity-80"
                          style={{ background: 'rgba(46,204,113,0.15)', color: '#2ecc71', border: '1px solid rgba(46,204,113,0.3)' }}
                        >
                          <Save size={14} /> SAVE CHANGES
                        </button>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={c.candidate_id}
                      className="rounded-lg p-3 flex items-start gap-3 transition-all"
                      style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}
                    >
                      <div className="w-1 h-12 rounded-full flex-shrink-0" style={{ background: color }} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs sm:text-sm font-medium" style={{ color: 'rgba(255,255,255,0.85)' }}>
                            {c.candidate_name}
                          </span>
                          <span
                            className="text-[9px] sm:text-[10px] px-1.5 py-0.5 rounded font-medium"
                            style={{ background: `${color}33`, color }}
                          >
                            {c.party}
                          </span>
                        </div>
                        <p className="text-[10px] mt-0.5" style={{ color: 'rgba(255,255,255,0.35)' }}>
                          {c.contest_name} · {c.precinct_scope}
                        </p>
                        {c.description && (
                          <p className="text-[10px] sm:text-[11px] mt-1 line-clamp-2" style={{ color: 'rgba(255,255,255,0.45)' }}>
                            {c.description}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button
                          onClick={() => startEditing(c)}
                          className="p-1.5 rounded transition-colors hover:bg-white/5"
                          style={{ color: 'rgba(255,255,255,0.4)' }}
                          title="Edit"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          onClick={() => handleDelete(c.candidate_id, c.candidate_name)}
                          className="p-1.5 rounded transition-colors hover:bg-red-500/10"
                          style={{ color: 'rgba(224,85,85,0.5)' }}
                          title="Delete"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* SQL TAB */}
        {tab === 'sql' && (
          <div>
            <p className="text-[11px] mb-3 leading-relaxed" style={{ color: 'rgba(255,255,255,0.5)' }}>
              Run SQL queries against the <code style={{ color: '#c9a84c' }}>ballot_candidates</code>, <code style={{ color: '#c9a84c' }}>anonymous_ballot_box</code>, and <code style={{ color: '#c9a84c' }}>polls</code> tables. Destructive operations (DROP, TRUNCATE, pg_*) are blocked.
            </p>
            <textarea
              value={sqlText}
              onChange={e => setSqlText(e.target.value)}
              placeholder="SELECT * FROM ballot_candidates ORDER BY candidate_name;"
              rows={6}
              className="w-full p-3 rounded-lg font-mono text-[11px] sm:text-xs resize-y"
              style={{
                background: 'rgba(0,0,0,0.3)',
                border: '1px solid rgba(201,168,76,0.2)',
                color: 'rgba(255,255,255,0.8)',
                outline: 'none',
              }}
              spellCheck={false}
            />
            <div className="flex items-center gap-2 mt-3">
              <button
                onClick={runSql}
                disabled={sqlRunning || !sqlText.trim()}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded text-[11px] sm:text-xs font-medium transition-all"
                style={{
                  background: sqlRunning || !sqlText.trim() ? 'rgba(201,168,76,0.1)' : 'rgba(201,168,76,0.15)',
                  color: '#c9a84c',
                  border: '1px solid rgba(201,168,76,0.3)',
                  opacity: sqlRunning || !sqlText.trim() ? 0.4 : 1,
                }}
              >
                {sqlRunning ? <RefreshCw size={14} className="animate-spin" /> : <Database size={14} />}
                {sqlRunning ? 'RUNNING...' : 'EXECUTE SQL'}
              </button>
              <button
                onClick={() => { setSqlText(''); setSqlResult(null); setSqlError(null); }}
                className="px-3 py-1.5 rounded text-[11px] sm:text-xs transition-colors"
                style={{ color: 'rgba(255,255,255,0.4)' }}
              >
                CLEAR
              </button>
            </div>
            {sqlError && (
              <div className="rounded p-2.5 mt-3" style={{ background: 'rgba(224,85,85,0.08)', border: '1px solid rgba(224,85,85,0.3)' }}>
                <pre className="text-[11px] font-mono whitespace-pre-wrap" style={{ color: '#e05555' }}>{sqlError}</pre>
              </div>
            )}
            {sqlResult && (
              <div className="rounded p-2.5 mt-3 max-h-64 overflow-y-auto" style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(46,204,113,0.2)' }}>
                <pre className="text-[11px] font-mono whitespace-pre-wrap" style={{ color: 'rgba(255,255,255,0.7)' }}>{sqlResult}</pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-[9px] sm:text-[10px] font-medium mb-1 tracking-wider" style={{ color: 'rgba(255,255,255,0.4)' }}>
        {label.toUpperCase()}
      </label>
      {children}
    </div>
  );
}
