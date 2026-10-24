import { useState, useRef, useEffect } from 'react';
import { RotateCw, ArrowLeft } from 'lucide-react';
import { FlagPhotoBackdrop, TricolorStripe } from '@/components/Patriotic';

interface Props {
  voterName: string;
  voterId: string;
  onNext: (code: string) => void;
  onBack: () => void;
}

export default function OtpVerification({ voterName, voterId, onNext, onBack }: Props) {
  const [digits, setDigits] = useState<string[]>(Array(6).fill(''));
  const [error, setError] = useState('');
  const [seconds, setSeconds] = useState(45);
  const [attempted, setAttempted] = useState(false);
  const inputsRef = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    inputsRef.current[0]?.focus();
  }, []);

  useEffect(() => {
    if (seconds <= 0) return;
    const t = setTimeout(() => setSeconds(s => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);

  function handleChange(idx: number, val: string) {
    const clean = val.replace(/\D/g, '').slice(-1);
    const next = [...digits];
    next[idx] = clean;
    setDigits(next);
    if (clean && idx < 5) inputsRef.current[idx + 1]?.focus();
  }

  function handleKeyDown(idx: number, e: React.KeyboardEvent) {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      inputsRef.current[idx - 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    e.preventDefault();
    const text = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (text.length === 6) {
      setDigits(text.split(''));
      inputsRef.current[5]?.focus();
    }
  }

  function handleVerify() {
    const code = digits.join('');
    if (code.length !== 6) {
      setError('Enter all 6 digits to continue.');
      return;
    }
    setError('');
    setAttempted(true);
    setTimeout(() => onNext(code), 400);
  }

  function handleResend() {
    setDigits(Array(6).fill(''));
    setSeconds(45);
    setError('');
    inputsRef.current[0]?.focus();
  }

  const codeFilled = digits.every(d => d !== '');

  return (
    <div className="fixed inset-0 flex items-center justify-center pb-14">
      <FlagPhotoBackdrop stars={45} />

      <div className="relative z-10 w-full max-w-sm mx-3 sm:mx-4 rounded-sm overflow-hidden us-panel">
        <TricolorStripe />

        <div className="p-5 sm:p-8">
          {/* Step indicator */}
          <div className="flex items-center gap-1.5 mb-6">
            {[1, 2, 3].map(s => (
              <div key={s} className="flex-1 h-1 rounded-full"
                style={{
                  background: s === 2 ? '#c9a84c' : s === 1 ? 'rgba(201,168,76,0.4)' : 'rgba(255,255,255,0.1)',
                }} />
            ))}
          </div>

          <p className="font-cinzel text-[10px] tracking-[0.35em] text-center mb-1"
            style={{ color: 'rgba(201,168,76,0.85)' }}>
            STEP 2 OF 3
          </p>
          <h1 className="font-playfair font-bold text-center mb-1"
            style={{ fontSize: '1.9rem', color: 'white', letterSpacing: '0.01em' }}>
            Verify Your Identity
          </h1>
          <p className="text-center text-sm mb-1" style={{ color: 'rgba(255,255,255,0.6)' }}>
            Welcome, <span style={{ color: '#e8c97a' }}>{voterName.split(' ')[0]}</span>
          </p>
          <p className="text-center text-xs mb-6" style={{ color: 'rgba(255,255,255,0.4)' }}>
            A 6-digit access code was dispatched to your registered device.
          </p>

          {/* Phone icon */}
          <div className="flex justify-center mb-6">
            <div
              className="w-14 h-14 rounded-full flex items-center justify-center"
              style={{
                background: 'radial-gradient(circle at 35% 35%, rgba(60,120,200,0.3), rgba(10,40,90,0.6))',
                border: '1.5px solid rgba(201,168,76,0.4)',
                boxShadow: '0 0 20px rgba(60,120,200,0.2)',
                animation: 'glow-pulse 3s ease-in-out infinite',
              }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <rect x="7" y="2.5" width="10" height="19" rx="2" stroke="#c9a84c" strokeWidth="1.5" />
                <line x1="10.5" y1="18.5" x2="13.5" y2="18.5" stroke="#c9a84c" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="12" cy="5.5" r="0.6" fill="#c9a84c" />
              </svg>
            </div>
          </div>

          {/* Security notice */}
          <div
            className="rounded-sm px-3 py-2 mb-5 text-center"
            style={{
              background: 'rgba(46,204,113,0.06)',
              border: '1px solid rgba(46,204,113,0.25)',
            }}
          >
            <p className="font-cinzel text-[9px] tracking-[0.18em]" style={{ color: 'rgba(46,204,113,0.9)' }}>
              ENCRYPTED · VERIFIED BY FEDERAL AUTHORITY
            </p>
          </div>

          {/* OTP digits */}
          <div className="flex gap-1.5 sm:gap-2 justify-between mb-5" onPaste={handlePaste}>
            {digits.map((d, i) => (
              <input
                key={i}
                ref={el => { inputsRef.current[i] = el; }}
                type="text"
                inputMode="numeric"
                maxLength={1}
                value={d}
                onChange={e => handleChange(i, e.target.value)}
                onKeyDown={e => handleKeyDown(i, e)}
                onFocus={e => e.target.select()}
                className="otp-digit"
                style={d ? { borderColor: 'rgba(201,168,76,0.6)', background: 'rgba(201,168,76,0.12)' } : {}}
              />
            ))}
          </div>

          {error && <p className="text-xs mb-3 text-center" style={{ color: '#e05555' }}>{error}</p>}

          {/* Timer / resend */}
          <div className="flex items-center justify-between text-xs mb-6">
            {seconds > 0 ? (
              <span style={{ color: 'rgba(255,255,255,0.4)' }}>
                Code expires in <span style={{ color: '#c9a84c' }}>00:{String(seconds).padStart(2, '0')}</span>
              </span>
            ) : (
              <span style={{ color: '#e05555' }}>Code expired</span>
            )}
            <button onClick={handleResend}
              className="flex items-center gap-1 font-cinzel text-[10px] tracking-widest transition-colors"
              style={{ color: seconds > 0 ? 'rgba(255,255,255,0.35)' : '#c9a84c', cursor: 'pointer', background: 'none', border: 'none' }}
              disabled={seconds > 0}>
              <RotateCw size={11} />
              RESEND
            </button>
          </div>

          {/* Continue button */}
          <button onClick={handleVerify}
            className="w-full py-4 rounded-sm font-cinzel tracking-[0.2em] text-xs font-semibold flex items-center justify-center gap-2"
            style={{
              background: 'linear-gradient(135deg, #8a1233 0%, #b31942 100%)',
              border: 'none',
              color: 'white',
              boxShadow: '0 6px 24px rgba(179,25,66,0.3)',
              cursor: 'pointer',
              opacity: attempted ? 0.6 : 1,
              transition: 'all 0.2s',
            }}
            onMouseEnter={e => !attempted && ((e.currentTarget as HTMLElement).style.filter = 'brightness(1.15)')}
            onMouseLeave={e => ((e.currentTarget as HTMLElement).style.filter = 'none')}>
            {attempted ? 'VERIFYING...' : 'CONTINUE'}
          </button>

          {/* Back */}
          <button
            onClick={onBack}
            className="w-full mt-3 py-2.5 rounded-sm font-cinzel tracking-[0.15em] text-[10px] flex items-center justify-center gap-2"
            style={{
              background: 'transparent',
              border: '1px solid rgba(255,255,255,0.12)',
              color: 'rgba(255,255,255,0.4)',
              cursor: 'pointer',
              transition: 'all 0.2s',
            }}
            onMouseEnter={e => {
              (e.currentTarget as HTMLElement).style.borderColor = 'rgba(201,168,76,0.4)';
              (e.currentTarget as HTMLElement).style.color = '#c9a84c';
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLElement).style.borderColor = 'rgba(255,255,255,0.12)';
              (e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,0.4)';
            }}
          >
            <ArrowLeft size={11} />
            BACK
          </button>
        </div>
      </div>
    </div>
  );
}
