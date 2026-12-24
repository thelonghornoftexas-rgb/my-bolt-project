import { useState, useEffect, useCallback } from 'react';
import {
  Users, Plus, Trash2, Pencil, Check, X, Loader2, AlertCircle, GripVertical,
  Save, ShieldAlert,
} from 'lucide-react';
import { fetchCandidates, supabase, type CandidateRow } from '@/lib/supabase';

interface Props {
  electionId: string;
  onRefresh: () => void;
}

type EditState = { mode: 'add' | 'edit'; id: string | null } | null;

const CANDIDATE_ADMIN_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/candidate-admin`;

async function adminFetch(path: string, body?: unknown): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('You must be signed in as an administrator.');
  return fetch(`${CANDIDATE_ADMIN_URL}/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

export default function BallotSetupPanel({ electionId, onRefresh }: Props) {
  const [candidates, setCandidates] = useState<CandidateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [edit, setEdit] = useState<EditState>(null);

  // form fields
  const [name, setName] = useState('');
  const [party, setParty] = useState('');
  const [contest, setContest] = useState('Presidential Election');
  const [scope, setScope] = useState('all');
  const [description, setDescription] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await fetchCandidates();
      setCandidates(rows);
    } catch {
      setError('Could not load candidates.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  function resetForm() {
    setName('');
    setParty('');
    setContest('Presidential Election');
    setScope('all');
    setDescription('');
  }

  function startEdit(c: CandidateRow) {
    setEdit({ mode: 'edit', id: c.candidate_id });
    setName(c.candidate_name);
    setParty(c.party);
    setContest(c.contest_name);
    setScope(c.precinct_scope || 'all');
    setDescription(c.description ?? '');
  }

  function startAdd() {
    setEdit({ mode: 'add', id: null });
    resetForm();
  }

  function cancelEdit() {
    setEdit(null);
    resetForm();
  }

  async function handleSave() {
    if (!name.trim() || !party.trim() || !contest.trim()) {
      setError('Name, party, and contest are required.');
      return;
    }
    setSaving(true);
    setError(null);

    try {
      const isEdit = edit?.mode === 'edit' && edit.id;
      const url = isEdit ? `${CANDIDATE_ADMIN_URL}/update` : `${CANDIDATE_ADMIN_URL}/create`;
      const body = isEdit
        ? { id: edit.id, candidate_name: name, party, contest_name: contest, precinct_scope: scope, description: description || null, election_id: electionId }
        : { candidate_name: name, party, contest_name: contest, precinct_scope: scope, description: description || null, election_id: electionId };

      const res = await adminFetch(isEdit ? 'update' : 'create', body);

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Save failed' }));
        setError(err.error ?? `Save failed (${res.status})`);
        setSaving(false);
        return;
      }

      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1500);
      setEdit(null);
      resetForm();
      await load();
      onRefresh();
    } catch {
      setError('Network error — could not reach the server.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setSaving(true);
    setError(null);
    try {
      const res = await adminFetch('delete', { id, election_id: electionId });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Delete failed' }));
        setError(err.error ?? `Delete failed (${res.status})`);
        setSaving(false);
        return;
      }
      setConfirmDelete(null);
      await load();
      onRefresh();
    } catch {
      setError('Network error — could not delete candidate.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden mb-4 shadow-sm">
      {/* Header */}
      <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100">
        <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
          <Users size={16} className="text-primary-600" /> Ballot Setup
        </p>
        <div className="flex items-center gap-2">
          {saving && <Loader2 size={14} className="animate-spin text-primary-500" />}
          {savedFlash && <span className="flex items-center gap-1 text-xs font-semibold text-success-600"><Check size={12} /> Saved</span>}
          {!edit && !loading && (
            <button onClick={startAdd}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary-50 text-primary-700 hover:bg-primary-100 transition-colors">
              <Plus size={14} /> Add Candidate
            </button>
          )}
        </div>
      </div>

      <div className="p-5 space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-error-50 border border-error-200 text-error-600 text-xs">
            <AlertCircle size={14} className="flex-shrink-0" />
            <span className="flex-1">{error}</span>
            <button onClick={() => setError(null)} className="flex-shrink-0"><X size={14} /></button>
          </div>
        )}

        {/* Add / Edit form */}
        {edit && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3" style={{ animation: 'cc-fade-in 0.2s ease both' }}>
            <p className="text-xs font-bold uppercase tracking-wider text-primary-600">
              {edit.mode === 'add' ? 'New Candidate' : 'Edit Candidate'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1 block">Name</label>
                <input value={name} onChange={e => setName(e.target.value)} placeholder="Jane Doe"
                  className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-700 outline-none focus:border-primary-400 transition-colors" />
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1 block">Party / Group</label>
                <input value={party} onChange={e => setParty(e.target.value)} placeholder="Innovators"
                  className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-700 outline-none focus:border-primary-400 transition-colors" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1 block">Contest / Race</label>
                <input value={contest} onChange={e => setContest(e.target.value)} placeholder="Presidential Election"
                  className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-700 outline-none focus:border-primary-400 transition-colors" />
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1 block">Precinct Scope</label>
                <input value={scope} onChange={e => setScope(e.target.value)} placeholder="all"
                  className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-700 outline-none focus:border-primary-400 transition-colors" />
              </div>
            </div>
            <div>
              <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1 block">Description (optional)</label>
              <textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Brief bio or platform summary…" rows={2}
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-700 outline-none focus:border-primary-400 transition-colors resize-none" />
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button onClick={handleSave} disabled={saving || !name.trim() || !party.trim()}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-primary-600 text-white hover:bg-primary-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                {edit.mode === 'add' ? 'Add to Ballot' : 'Save Changes'}
              </button>
              <button onClick={cancelEdit}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-700 transition-colors">
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Candidate list */}
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 size={20} className="animate-spin text-primary-500" />
          </div>
        ) : candidates.length === 0 && !edit ? (
          <div className="flex flex-col items-center justify-center py-10">
            <div className="w-12 h-12 rounded-full flex items-center justify-center mb-3 bg-slate-100">
              <Users size={22} className="text-slate-400" />
            </div>
            <p className="text-sm text-slate-400">No candidates on the ballot yet.</p>
            <p className="text-xs text-slate-400 mt-1">Click "Add Candidate" to build your ballot.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {candidates.map((c, i) => {
              const isDeleting = confirmDelete === c.candidate_id;
              const isEditing = edit?.mode === 'edit' && edit.id === c.candidate_id;
              if (isEditing) return null;
              return (
                <div key={c.candidate_id}
                  className="flex items-center gap-3 p-3 rounded-xl bg-white border border-slate-200 hover:border-slate-300 transition-all group"
                  style={{ animation: `cc-fade-in 0.2s ease ${Math.min(i * 0.03, 0.2)}s both` }}>
                  <GripVertical size={14} className="text-slate-300 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{c.candidate_name}</p>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-primary-50 text-primary-600">{c.party}</span>
                      <span className="text-[10px] text-slate-400">{c.contest_name}</span>
                      {c.precinct_scope && c.precinct_scope !== 'all' && (
                        <span className="text-[10px] text-slate-400">· {c.precinct_scope}</span>
                      )}
                    </div>
                    {c.description && (
                      <p className="text-xs text-slate-400 mt-1 line-clamp-2">{c.description}</p>
                    )}
                  </div>
                  {/* Actions */}
                  <div className="flex items-center gap-1 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                    {isDeleting ? (
                      <>
                        <button onClick={() => handleDelete(c.candidate_id)} disabled={saving}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-error-50 text-error-600 hover:bg-error-100 transition-colors disabled:opacity-50">
                          {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Confirm
                        </button>
                        <button onClick={() => setConfirmDelete(null)}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-500 hover:text-slate-700">
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => startEdit(c)}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-primary-600 transition-colors">
                          <Pencil size={14} />
                        </button>
                        <button onClick={() => setConfirmDelete(c.candidate_id)}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-error-50 hover:text-error-600 transition-colors">
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Summary footer */}
        {candidates.length > 0 && (
          <p className="text-xs text-slate-400 pt-1 border-t border-slate-100 mt-2">
            {candidates.length} candidate{candidates.length === 1 ? '' : 's'} on the ballot · Contest: <span className="font-medium text-slate-500">{candidates[0]?.contest_name ?? 'Presidential Election'}</span>
          </p>
        )}
      </div>
    </div>
  );
}
