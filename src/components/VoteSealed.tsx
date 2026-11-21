import { useEffect, useState } from 'react';
import { CheckCircle2, ShieldCheck, Lock, Fingerprint, KeyRound, Vote, Copy, ArrowRight, ArrowLeft } from 'lucide-react';

interface Props {
  candidateName: string;
  receiptCode?: string;
  onProceed: () => void;
  onBack: () => void;
}

const BADGES = [
  { icon: <KeyRound size={14} />, label: 'Zero-Knowledge Proof' },
  { icon: <Fingerprint size={14} />, label: 'Biometrics Verified' },
  { icon: <ShieldCheck size={14} />, label: 'Fraud Monitored' },
  { icon: <Lock size={14} />, label: 'One Vote Per Voter' },
];

export default function VoteSealed({ candidateName, receiptCode, onProceed, onBack }: Props) {
  const [phase, setPhase] = useState<'sealing' | 'sealed'>('sealing');
  const [showBadges, setShowBadges] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const t1 = setTimeout(() => setPhase('sealed'), 900);
    const t2 = setTimeout(() => setShowBadges(true), 1400);
    const t3 = setTimeout(() => setShowReceipt(true), 1900);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, []);

  function handleCopyCode() {
    if (!receiptCode) return;
    navigator.clipboard?.writeText(receiptCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        {/* Seal animation */}
        <div className="flex flex-col items-center text-center mb-6">
          <div
            className="w-20 h-20 rounded-3xl flex items-center justify-center mb-5 transition-all duration-500"
            style={{
              background: phase === 'sealed' ? 'linear-gradient(135deg, #0066ff, #0052cc)' : '#e2e8f0',
              boxShadow: phase === 'sealed' ? '0 12px 40px rgba(0,102,255,0.3)' : 'none',
              transform: phase === 'sealed' ? 'scale(1)' : 'scale(0.8)',
              opacity: phase === 'sealing' ? 0.5 : 1,
            }}
          >
            <CheckCircle2 size={40} className={phase === 'sealed' ? 'text-primary-900' : 'text-slate-300'} />
          </div>

          <p className="text-xs font-semibold text-accent-600 uppercase tracking-wider mb-2"
            style={{ opacity: phase === 'sealed' ? 1 : 0, transition: 'opacity 0.3s' }}>
            Ballot Sealed Successfully
          </p>

          <h1 className="text-3xl font-extrabold text-primary-900 mb-3"
            style={{ opacity: phase === 'sealed' ? 1 : 0, transition: 'opacity 0.4s 0.1s' }}>
            Your Vote Is Sealed
          </h1>

          <p className="text-sm text-slate-500 mb-6"
            style={{ opacity: phase === 'sealed' ? 1 : 0, transition: 'opacity 0.4s 0.2s' }}>
            Cryptographically sealed. Anonymous. Irreversible.
          </p>
        </div>

        {/* Badges */}
        {showBadges && (
          <div className="flex flex-wrap gap-2 justify-center mb-6" style={{ animation: 'fade-in-up 0.4s ease' }}>
            {BADGES.map(b => (
              <span key={b.label}
                className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full bg-white border border-slate-200 text-slate-600">
                <span className="text-accent-500">{b.icon}</span> {b.label}
              </span>
            ))}
          </div>
        )}

        {/* Receipt card */}
        {showReceipt && receiptCode && (
          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 mb-4" style={{ animation: 'fade-in-up 0.4s ease' }}>
            <div className="flex items-center gap-2 mb-3">
              <Vote size={16} className="text-accent-500" />
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Ballot Tracker Code</p>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
              <p className="font-mono text-lg font-bold tracking-wider text-primary-900">{receiptCode}</p>
              <button onClick={handleCopyCode}
                className="flex items-center gap-1.5 text-xs font-medium text-accent-600 hover:text-accent-700 transition-colors flex-shrink-0">
                {copied ? <><CheckCircle2 size={14} /> Copied</> : <><Copy size={14} /> Copy</>}
              </button>
            </div>
            <p className="text-xs text-slate-400 mt-3 leading-relaxed">
              Save this code to verify your ballot was counted on the public ledger — without revealing your choice.
            </p>
          </div>
        )}

        {/* Proceed button */}
        {showReceipt && (
          <div className="flex items-center gap-3" style={{ animation: 'fade-in-up 0.4s ease' }}>
            <button onClick={onBack}
              className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold text-slate-500 bg-white border border-slate-200 hover:border-slate-300 transition-colors flex-shrink-0"
              aria-label="Go back">
              <ArrowLeft size={16} />
            </button>
            <button onClick={onProceed}
              className="cp-btn-primary w-full flex items-center justify-center gap-2">
              Done <ArrowRight size={16} />
            </button>
          </div>
        )}

        {/* Info note */}
        {showReceipt && (
          <p className="text-center text-xs text-slate-400 mt-4 max-w-sm mx-auto">
            No one — not even system administrators — can link your identity to your vote. Your receipt code proves your ballot exists.
          </p>
        )}
      </div>
    </div>
  );
}
