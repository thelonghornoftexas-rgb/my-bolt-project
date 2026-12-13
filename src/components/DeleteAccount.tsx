import { useState } from 'react';
import { Trash2, AlertTriangle, Loader2, CheckCircle2, ArrowLeft } from 'lucide-react';
import { deleteMyAccount } from '@/lib/supabase';

interface Props {
  onBack: () => void;
  onDeleted: () => void;
}

export default function DeleteAccount({ onBack, onDeleted }: Props) {
  const [confirmText, setConfirmText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function handleDelete() {
    setError('');
    setLoading(true);
    const { error: err } = await deleteMyAccount();
    setLoading(false);
    if (err) { setError(err); return; }
    setDone(true);
    setTimeout(onDeleted, 1800);
  }

  const canDelete = confirmText.trim().toUpperCase() === 'DELETE';

  return (
    <div className="fixed inset-0 overflow-y-auto bg-slate-50 cd-scroll">
      <header className="sticky top-0 z-30 flex items-center gap-3 px-4 sm:px-5 py-3 bg-white/90 backdrop-blur border-b border-slate-200">
        <button
          onClick={onBack}
          className="flex items-center gap-2 rounded-full px-3 py-1.5 text-slate-600 hover:bg-slate-100 transition-colors text-xs font-semibold"
        >
          <ArrowLeft size={14} /> Back
        </button>
        <span className="text-[10px] font-bold uppercase tracking-[0.28em] text-error-600">Delete Account</span>
      </header>

      <div className="max-w-md mx-auto px-4 py-10 pb-24">
        {done ? (
          <div className="text-center py-10" style={{ animation: 'fade-in-up 0.3s ease' }}>
            <CheckCircle2 size={48} className="mx-auto mb-4 text-success-500" />
            <p className="text-base font-bold text-primary-900">Account deleted</p>
            <p className="text-sm mt-2 text-slate-500">Your profile, messages, and connections have been removed.</p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-7" style={{ animation: 'fade-in-up 0.3s ease both' }}>
            <div className="w-14 h-14 rounded-2xl bg-error-50 border border-error-200 flex items-center justify-center mb-4">
              <Trash2 size={24} className="text-error-600" />
            </div>
            <h1 className="text-xl font-bold text-primary-900 mb-2">Delete your account?</h1>
            <p className="text-sm text-slate-500 leading-relaxed mb-4">
              This permanently removes your profile, nickname, chat messages, and connections.
              <strong className="text-slate-700"> It cannot be undone.</strong>
            </p>

            <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 border border-slate-200 p-3.5 mb-5">
              <AlertTriangle size={15} className="text-amber-500 flex-shrink-0 mt-0.5" />
              <p className="text-[12px] text-slate-600 leading-relaxed">
                Ballots you already cast are anonymous and stay counted — but they remain
                permanently disconnected from your identity, exactly as when voted.
              </p>
            </div>

            <label htmlFor="da-confirm" className="text-xs font-semibold text-slate-600 block mb-1.5">
              Type <span className="font-mono font-bold text-error-600">DELETE</span> to confirm
            </label>
            <input
              id="da-confirm"
              type="text"
              autoComplete="off"
              value={confirmText}
              onChange={e => setConfirmText(e.target.value)}
              placeholder="DELETE"
              className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 outline-none transition-all focus:border-error-400 focus:bg-white mb-4"
            />

            {error && <p className="text-xs text-error-600 mb-4">{error}</p>}

            <button
              onClick={handleDelete}
              disabled={!canDelete || loading}
              className="w-full py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              style={{ background: '#b91c1c', color: '#ffffff' }}
            >
              {loading ? <><Loader2 size={15} className="animate-spin" /> Deleting…</> : <><Trash2 size={15} /> Permanently Delete My Account</>}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
