import { useState } from 'react';
import { Search, CheckCircle2, XCircle, Loader2, ShieldCheck, ArrowLeft } from 'lucide-react';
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

  function handleForget() {
    clearSavedReceipts();
    setSavedReceipts([]);
  }

  function handleVerify() {
    verifyCode(code);
  }

  async function verifyCode(value: string) {
    if (!value.trim()) return;
    setState('checking');
    setDetail('');

    try {
      const trimmed = value.trim().toUpperCase();
      let entry = await fetchBallotByReceiptCode(trimmed);
      if (!entry) {
        entry = await fetchBallotByReceipt(trimmed);
      }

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
        const verifiedLabel = dbVerified ? ' and marked as counted' : '';
        setDetail(`Ballot verified in the public ledger${verifiedLabel}. Cast at ${castDate}. Your vote was recorded.`);
      } else {
        setState('not_found');
        setDetail(result.reason);
      }
    } catch {
      setState('not_found');
      setDetail('Verification failed — could not reach the ballot ledger.');
    }
  }

  return (
    <div className="fixed inset-0 overflow-y-auto" style={{ background: '#030712' }}>
      <div className="max-w-lg mx-auto px-4 py-6 sm:py-8">
        {/* Header */}
        <div className="flex items-center gap-2 sm:gap-3 mb-6 sm:mb-8">
          <button onClick={onBack} className="p-2 rounded transition-colors flex-shrink-0" style={{ color: 'rgba(255,255,255,0.6)' }}>
            <ArrowLeft size={20} />
          </button>
          <div className="min-w-0">
            <h1 className="font-cinzel font-bold text-sm sm:text-lg tracking-wider truncate" style={{ color: '#c9a84c' }}>
              BALLOT VERIFICATION
            </h1>
            <p className="text-[10px] sm:text-xs truncate" style={{ color: 'rgba(255,255,255,0.4)' }}>
              Verify your vote was counted — without revealing your choice
            </p>
          </div>
        </div>

        {/* Info card */}
        <div className="rounded-lg p-4 sm:p-5 mb-5 sm:mb-6" style={{ background: 'rgba(201,168,76,0.06)', border: '1px solid rgba(201,168,76,0.2)' }}>
          <div className="flex items-start gap-3">
            <ShieldCheck size={22} className="flex-shrink-0 mt-0.5" style={{ color: '#c9a84c' }} />
            <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'rgba(255,255,255,0.7)' }}>
              Enter the tracker code you received after casting your ballot. The system
              will search the public ballot ledger and confirm your vote was recorded —
              without revealing which candidate you selected.
            </p>
          </div>
        </div>

        {/* Saved receipts */}
        <div className="mb-5 sm:mb-6">
          <div className="flex items-center justify-between mb-2">
            <p className="font-cinzel text-[10px] sm:text-[11px] tracking-widest" style={{ color: 'rgba(201,168,76,0.8)' }}>
              MY RECEIPTS ON THIS DEVICE
            </p>
            {savedReceipts.length > 0 && (
              <button onClick={handleForget} className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'rgba(255,255,255,0.4)' }}>
                Forget all
              </button>
            )}
          </div>
          {savedReceipts.length === 0 ? (
            <p className="text-xs leading-relaxed" style={{ color: 'rgba(255,255,255,0.4)' }}>
              Receipts from ballots cast on this device appear here. They are stored only on this device and are not linked to your account.
            </p>
          ) : (
            <ul className="space-y-2">
              {savedReceipts.map(r => (
                <li key={r.code}>
                  <button
                    onClick={() => { setCode(r.code); verifyCode(r.code); }}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded transition-colors"
                    style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(201,168,76,0.2)' }}
                  >
                    <span className="font-mono tracking-[0.15em] text-sm" style={{ color: '#c9a84c' }}>{r.code}</span>
                    <span className="text-[11px] text-right" style={{ color: 'rgba(255,255,255,0.5)' }}>
                      {new Date(r.savedAt).toLocaleString()} · Check
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Search */}
        <div className="flex gap-2 mb-5 sm:mb-6">
          <input
            type="text"
            value={code}
            onChange={e => setCode(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && state !== 'checking') handleVerify(); }}
            placeholder="XXXX-XXXX"
            className="flex-1 font-mono text-base sm:text-lg tracking-[0.15em] sm:tracking-[0.2em] text-center px-3 sm:px-4 py-3 rounded outline-none transition-all min-w-0"
            style={{
              background: 'rgba(255,255,255,0.05)',
              border: '1.5px solid rgba(201,168,76,0.3)',
              color: '#c9a84c',
              caretColor: '#c9a84c',
            }}
          />
          <button
            onClick={handleVerify}
            disabled={!code.trim() || state === 'checking'}
            className="px-5 rounded flex items-center justify-center transition-all"
            style={{
              background: code.trim() ? '#c9a84c' : 'rgba(201,168,76,0.15)',
              color: code.trim() ? '#1a1a22' : 'rgba(255,255,255,0.3)',
              cursor: code.trim() && state !== 'checking' ? 'pointer' : 'not-allowed',
            }}
          >
            {state === 'checking' ? <Loader2 size={20} className="animate-spin" /> : <Search size={20} />}
          </button>
        </div>

        {/* Results */}
        {state === 'verified' && (
          <div className="rounded-lg p-4 sm:p-5" style={{ animation: 'fade-in-up 0.4s ease', background: 'rgba(46,204,113,0.08)', border: '1px solid rgba(46,204,113,0.3)' }}>
            <div className="flex items-start gap-3">
              <CheckCircle2 size={26} className="flex-shrink-0" style={{ color: '#2ecc71' }} />
              <div className="min-w-0">
                <p className="font-cinzel text-xs sm:text-sm font-bold tracking-wider mb-1" style={{ color: '#2ecc71' }}>
                  BALLOT VERIFIED
                </p>
                <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'rgba(255,255,255,0.75)' }}>
                  {detail}
                </p>
              </div>
            </div>
          </div>
        )}

        {state === 'not_found' && (
          <div className="rounded-lg p-4 sm:p-5" style={{ animation: 'fade-in-up 0.4s ease', background: 'rgba(224,85,85,0.08)', border: '1px solid rgba(224,85,85,0.3)' }}>
            <div className="flex items-start gap-3">
              <XCircle size={26} className="flex-shrink-0" style={{ color: '#e05555' }} />
              <div className="min-w-0">
                <p className="font-cinzel text-xs sm:text-sm font-bold tracking-wider mb-1" style={{ color: '#e05555' }}>
                  NOT FOUND
                </p>
                <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'rgba(255,255,255,0.75)' }}>
                  {detail}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Audit note */}
        <p className="text-center text-[10px] sm:text-[11px] mt-6 sm:mt-8 px-4" style={{ color: 'rgba(255,255,255,0.3)' }}>
          Every ballot is cryptographically sealed and recorded in the tamper-evident audit chain.
          Your tracker code proves the ballot exists without exposing your vote.
        </p>
      </div>
    </div>
  );
}
