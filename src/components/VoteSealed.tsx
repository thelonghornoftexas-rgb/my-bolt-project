import { useEffect, useState } from 'react';
import { PatrioticBackdrop } from '@/components/Patriotic';

interface Props {
  candidateName: string;
  receiptCode?: string;
  onProceed: () => void;
}

const BADGES = [
  'ZERO-KNOWLEDGE PROOF',
  'BIOMETRICS VERIFIED',
  'OTP VERIFIED',
  'FRAUD MONITORED',
  'ONE VOTE PER VOTER',
];

const CONFIRM_PHRASE = 'I CONFIRM';

export default function VoteSealed({ candidateName, receiptCode, onProceed }: Props) {
  const [phase, setPhase] = useState<'sealing' | 'sealed'>('sealing');
  const [showBadges, setShowBadges] = useState(false);
  const [showBottom, setShowBottom] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  useEffect(() => {
    const t1 = setTimeout(() => setPhase('sealed'), 900);
    const t2 = setTimeout(() => setShowBadges(true), 1400);
    const t3 = setTimeout(() => setShowBottom(true), 1900);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, []);

  const isConfirmed = confirmText.trim().toUpperCase() === CONFIRM_PHRASE;

  return (
    <div
      className="fixed inset-0 flex flex-col items-center justify-center overflow-hidden"
    >
      <PatrioticBackdrop stars={70} />
      <div className="absolute inset-0 grid-bg opacity-20" />

      {/* Red-white-blue top + bottom stripes */}
      <div className="pointer-events-none absolute top-0 inset-x-0 z-20 flex h-1.5">
        <div className="flex-1" style={{ background: '#b31942' }} />
        <div className="flex-1" style={{ background: '#ffffff' }} />
        <div className="flex-1" style={{ background: '#1a1a22' }} />
      </div>
      <div className="pointer-events-none absolute bottom-0 inset-x-0 z-20 flex h-1.5">
        <div className="flex-1" style={{ background: '#b31942' }} />
        <div className="flex-1" style={{ background: '#ffffff' }} />
        <div className="flex-1" style={{ background: '#1a1a22' }} />
      </div>

      <div className="relative z-10 flex flex-col items-center px-4 sm:px-6 text-center max-w-2xl w-full">
        {/* Medallion */}
        <div
          className="mb-6 sm:mb-8 relative"
          style={{ animation: phase === 'sealed' ? 'stamp-in 0.6s cubic-bezier(0.22,1,0.36,1) forwards' : 'none', opacity: phase === 'sealing' ? 0 : 1 }}
        >
          <Medallion sealed={phase === 'sealed'} />
        </div>

        {/* Authority label */}
        <p
          className="font-cinzel text-[10px] tracking-[0.3em] mb-4"
          style={{ color: 'rgba(201,168,76,0.85)' }}
        >
          UNITED STATES FEDERAL VOTING AUTHORITY · SECURE BALLOT
        </p>

        {/* Main heading */}
        <h1
          className="font-playfair font-black leading-none mb-6"
          style={{
fontSize: 'clamp(2.5rem, 10vw, 6rem)',
            color: 'white',
            letterSpacing: '-0.01em',
            textShadow: '0 4px 40px rgba(0,0,0,0.5)',
            animation: phase === 'sealed' ? 'fade-in-up 0.7s 0.2s ease both' : 'none',
            opacity: phase === 'sealing' ? 0 : 1,
          }}
        >
          Your Vote<br />Is Sealed.
        </h1>

        {/* Subtitle */}
        <p
          className="text-base mb-8"
          style={{
            color: 'rgba(255,255,255,0.65)',
            animation: phase === 'sealed' ? 'fade-in-up 0.7s 0.4s ease both' : 'none',
            opacity: phase === 'sealing' ? 0 : 1,
          }}
        >
          Cryptographically sealed. Anonymous. Irreversible. <span style={{ color: '#b31942' }}>God Bless America.</span>
        </p>

        {/* Badge pills */}
        {showBadges && (
          <div
            className="flex flex-wrap gap-1.5 sm:gap-2 justify-center mb-8 sm:mb-10 px-2"
            style={{ animation: 'fade-in-up 0.5s ease forwards' }}
          >
            {BADGES.map(b => (
              <span
                key={b}
                className="font-cinzel text-[8px] sm:text-[9px] tracking-[0.15em] sm:tracking-[0.18em] px-2 sm:px-3 py-1.5 rounded-sm"
                style={{
                  border: '1px solid rgba(201,168,76,0.4)',
                  color: 'rgba(201,168,76,0.85)',
                  background: 'rgba(201,168,76,0.06)',
                }}
              >
                {b}
              </span>
            ))}
          </div>
        )}

        {/* Receipt code */}
        {showBottom && receiptCode && (
          <div
            className="mb-6 w-full max-w-md"
            style={{ animation: 'fade-in-up 0.5s ease forwards' }}
          >
            <div
              className="rounded-sm px-4 py-3 text-center"
              style={{
                background: 'rgba(201,168,76,0.08)',
                border: '1px solid rgba(201,168,76,0.3)',
              }}
            >
              <p className="font-cinzel text-[9px] tracking-[0.25em] mb-1" style={{ color: 'rgba(201,168,76,0.7)' }}>
                BALLOT TRACKER CODE
              </p>
              <p className="font-mono text-lg sm:text-xl font-bold tracking-[0.15em] sm:tracking-[0.2em]" style={{ color: '#c9a84c' }}>
                {receiptCode}
              </p>
              <p className="text-[10px] mt-1.5" style={{ color: 'rgba(255,255,255,0.4)' }}>
                Save this code to verify your ballot was counted.
              </p>
            </div>
          </div>
        )}

        {/* Confirmation input */}
        {showBottom && (
          <div
            className="flex flex-col items-center gap-4 w-full max-w-md"
            style={{ animation: 'fade-in-up 0.5s ease forwards' }}
          >
            <p
              className="font-cinzel text-[11px] tracking-[0.2em] mb-1"
              style={{ color: 'rgba(255,255,255,0.75)' }}
            >
              TYPE <span style={{ color: '#c9a84c' }}>&quot;I CONFIRM&quot;</span> TO CAST YOUR VOTE
            </p>
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="I CONFIRM"
              className="w-full text-center font-cinzel text-base tracking-[0.3em] px-4 py-3 rounded-sm outline-none transition-all"
              style={{
                background: 'rgba(255,255,255,0.06)',
                border: isConfirmed
                  ? '1.5px solid #2ecc71'
                  : '1.5px solid rgba(201,168,76,0.4)',
                color: isConfirmed ? '#2ecc71' : 'white',
                caretColor: '#c9a84c',
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && isConfirmed) onProceed();
              }}
            />
            <button
              onClick={onProceed}
              disabled={!isConfirmed}
              className="font-cinzel text-[11px] tracking-[0.3em] px-8 py-3 rounded-sm transition-all"
              style={{
                color: isConfirmed ? '#1a1a22' : 'rgba(255,255,255,0.4)',
                background: isConfirmed ? '#c9a84c' : 'rgba(255,255,255,0.05)',
                border: '1px solid',
                borderColor: isConfirmed ? '#c9a84c' : 'rgba(255,255,255,0.15)',
                cursor: isConfirmed ? 'pointer' : 'not-allowed',
                boxShadow: isConfirmed ? '0 0 20px rgba(201,168,76,0.4)' : 'none',
              }}
            >
              CAST VOTE
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Medallion({ sealed }: { sealed: boolean }) {
  return (
    <div className="relative w-24 h-24 flex items-center justify-center">
      {/* Outer gold ring */}
      <div
        className="absolute inset-0 rounded-full"
        style={{
          border: '3px solid',
          borderColor: sealed ? '#c9a84c' : 'rgba(201,168,76,0.3)',
          boxShadow: sealed ? '0 0 30px rgba(201,168,76,0.5), inset 0 0 20px rgba(201,168,76,0.1)' : 'none',
          transition: 'all 0.8s',
          animation: sealed ? 'spin-slow 12s linear infinite' : 'none',
        }}
      />
      {/* Inner circle */}
      <div
        className="absolute rounded-full"
        style={{
          inset: '8px',
          background: 'radial-gradient(circle at 35% 35%, #2a2a35, #0a0a0e)',
          border: '1.5px solid rgba(255,255,255,0.15)',
        }}
      />
      {/* Diamond shape */}
      <div
        style={{
          position: 'relative',
          width: 36,
          height: 36,
          background: 'radial-gradient(circle at 35% 35%, #3a3a48, #1a1a22)',
          border: '1.5px solid rgba(255,255,255,0.3)',
          transform: 'rotate(45deg)',
          boxShadow: '0 0 15px rgba(60,60,80,0.5)',
        }}
      />
    </div>
  );
}
