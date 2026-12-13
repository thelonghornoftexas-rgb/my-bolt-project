import { useState } from 'react';
import { Search, CheckCircle2, XCircle, Loader2, ShieldCheck, ArrowLeft, Copy, Vote, FileCheck2, ExternalLink } from 'lucide-react';
import { fetchBallotByReceiptCode, fetchBallotByReceipt } from '@/lib/supabase';
import { verifyReceipt } from '@/lib/ballotReceipt';
import { loadSavedReceipts, clearSavedReceipts, type SavedReceipt } from '@/lib/receiptHistory';

interface Props {
  onBack: () => void;
}

type VerifyState = 'idle' | 'checking' | 'verified' | 'not_found';

export default function VoteReceipt({ onBack }: Props) {
  const [code, setCode] = useState('');
  const [state, setState] = useState<VerifyState>('idle');
  const [detail, setDetail] = useState('');
  const [savedReceipts, setSavedReceipts] = useState<SavedReceipt[]>(() => loadSavedReceipts());
  const [copied, setCopied] = useState(false);

  function handleForget() { clearSavedReceipts(); setSavedReceipts([]); }

  async function verifyCode(value: string) {
    if (!value.trim()) return;
    setState('checking'); setDetail('');
    try {
      const trimmed = value.trim().toUpperCase();
      let entry = await fetchBallotByReceiptCode(trimmed);
      if (!entry) entry = await fetchBallotByReceipt(trimmed);
      if (!entry) {
        setState('not_found');
        setDetail('No ballot found with this tracker code. Check the code and try again.');
        return;
      }
      const result = await verifyReceipt(entry.receipt_hash, {
        receipt_hash: entry.receipt_hash,
        encrypted_vote_payload: entry.encrypted_vote_payload,
        cast_at: entry.cast_at,
      });
      if (result.verified) {
        setState('verified');
        const castDate = new Date(entry.cast_at).toLocaleString();
        const dbVerified = entry.verified === true;
        setDetail(`Ballot verified in the public ledger${dbVerified ? ' and marked as counted' : ''}. Cast at ${castDate}. Your vote was recorded.`);
      } else {
        setState('not_found');
        setDetail(result.reason);
      }
    } catch {
      setState('not_found');
      setDetail('Verification failed — could not reach the ballot ledger.');
    }
  }

  function handleCopyCode() {
    if (!code.trim()) return;
    navigator.clipboard?.writeText(code.trim().toUpperCase());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-30 cp-glass border-b border-slate-200">
        <div className="max-w-2xl mx-auto px-5 py-3 flex items-center gap-3">
          <button onClick={onBack} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors">
            <ArrowLeft size={20} />
          </button>
          <div>
            <p className="font-bold text-base text-primary-900 leading-none">Ballot Verification</p>
            <p className="text-xs text-slate-500 mt-0.5">Verify your vote was counted — without revealing your choice</p>
          </div>
        </div>
      </header>

      <div className="max-w-lg mx-auto px-5 py-6 sm:py-10">
        {/* Info card */}
        <div className="rounded-2xl bg-accent-50 border border-accent-100 p-5 mb-6">
          <div className="flex items-start gap-3">
            <ShieldCheck size={22} className="text-accent-600 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-slate-700 leading-relaxed">
              Enter the tracker code you received after casting your ballot. The system will search the public ballot ledger and confirm your vote was recorded — without revealing which candidate you selected.
            </p>
          </div>
        </div>

        {/* Saved receipts */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Receipts on this device</p>
            {savedReceipts.length > 0 && (
              <button onClick={handleForget} className="text-xs font-medium text-slate-400 hover:text-error-600 transition-colors">
                Forget all
              </button>
            )}
          </div>
          {savedReceipts.length === 0 ? (
            <p className="text-sm text-slate-400 leading-relaxed">
              Receipts from ballots cast on this device appear here. They are stored only on this device and are not linked to your account.
            </p>
          ) : (
            <ul className="space-y-2">
              {savedReceipts.map(r => (
                <li key={r.code}>
                  <button
                    onClick={() => { setCode(r.code); verifyCode(r.code); }}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white border border-slate-200 hover:border-slate-300 transition-colors"
                  >
                    <span className="font-mono tracking-wider text-sm text-primary-900">{r.code}</span>
                    <span className="text-xs text-slate-500">{new Date(r.savedAt).toLocaleDateString()} · Verify</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Search */}
        <div className="flex gap-2 mb-6">
          <label htmlFor="vr-code" className="sr-only">Tracker code</label>
          <input
            id="vr-code"
            type="text"
            autoComplete="off"
            value={code}
            onChange={e => setCode(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && state !== 'checking') verifyCode(code); }}
            placeholder="XXXX-XXXX"
            className="flex-1 font-mono text-base sm:text-lg tracking-wider text-center px-4 py-3 rounded-xl bg-white border-2 border-slate-200 text-primary-900 outline-none transition-all focus:border-accent-400 min-w-0"
          />
          <button
            onClick={() => verifyCode(code)}
            disabled={!code.trim() || state === 'checking'}
            className="px-5 rounded-xl flex items-center justify-center transition-all bg-accent-500 text-white hover:bg-accent-600 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {state === 'checking' ? <Loader2 size={20} className="animate-spin" /> : <Search size={20} />}
          </button>
        </div>

        {/* Results — Verified */}
        {state === 'verified' && (
          <div className="rounded-2xl bg-success-50 border border-success-200 p-5 mb-4" style={{ animation: 'fade-in-up 0.3s ease' }}>
            <div className="flex items-start gap-3 mb-4">
              <CheckCircle2 size={28} className="text-success-600 flex-shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-bold text-sm text-success-700 mb-1">Ballot Verified</p>
                <p className="text-sm text-slate-700 leading-relaxed">{detail}</p>
              </div>
            </div>
            {/* Receipt card */}
            <div className="rounded-xl bg-white border border-success-200 p-4">
              <div className="flex items-center gap-2 mb-2">
                <FileCheck2 size={16} className="text-success-600" />
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Public Ledger Entry</p>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-base font-bold text-primary-900 tracking-wider">{code.trim().toUpperCase()}</p>
                <button onClick={handleCopyCode}
                  className="flex items-center gap-1.5 text-xs font-medium text-accent-600 hover:text-accent-700 flex-shrink-0">
                  {copied ? <><CheckCircle2 size={14} /> Copied</> : <><Copy size={14} /> Copy</>}
                </button>
              </div>
              <button className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-success-500 text-white text-sm font-semibold hover:bg-success-600 transition-all">
                <ExternalLink size={14} /> Verify on Public Ledger
              </button>
            </div>
          </div>
        )}

        {/* Results — Not Found */}
        {state === 'not_found' && (
          <div className="rounded-2xl bg-error-50 border border-error-200 p-5" style={{ animation: 'fade-in-up 0.3s ease' }}>
            <div className="flex items-start gap-3">
              <XCircle size={28} className="text-error-500 flex-shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-bold text-sm text-error-700 mb-1">Not Found</p>
                <p className="text-sm text-slate-700 leading-relaxed">{detail}</p>
              </div>
            </div>
          </div>
        )}

        {/* Audit note */}
        <p className="text-center text-xs text-slate-400 mt-8 px-4 max-w-sm mx-auto">
          Every ballot is cryptographically sealed and recorded in the tamper-evident audit chain. Your tracker code proves the ballot exists without exposing your vote.
        </p>
      </div>
    </div>
  );
}
