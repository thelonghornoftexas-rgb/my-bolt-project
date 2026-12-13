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

      <div className="relative z-10 w-full max-w-sm mx-3 sm:mx-4 rounded-2xl overflow-hidden us-panel">
        <TricolorStripe />

        <div className="p-5 sm:p-8">
          {/* Step indicator */}
          <div className="flex items-center gap-1.5 mb-6">
            {[1, 2, 3].map(s => (
              <div key={s} className="flex-1 h-1 rounded-full"
                style={{
                  background: s === 2 ? '#0066ff' : s === 1 ? 'rgba(0,102,255,0.35)' : '#e2e8f0',
                }} />
            ))}
          </div>

          <p className="font-cinzel text-[10px] tracking-[0.35em] text-center mb-1"
            style={{ color: '#0052cc' }}>
            STEP 2 OF 3
          </p>
          <h1 className="font-playfair font-bold text-center mb-1"
            style={{ fontSize: '1.9rem', color: '#102a43', letterSpacing: '0.01em' }}>
            Verify Your Identity
          </h1>
          <p className="text-center text-sm mb-1" style={{ color: '#64748b' }}>
            Welcome, <span style={{ color: '#0052cc' }}>{voterName.split(' ')[0]}</span>
          </p>
          <p className="text-center text-xs mb-6" style={{ color: '#94a3b8' }}>
            A 6-digit access code was dispatched to your registered device.
          </p>

          {/* Phone icon */}
          <div className="flex justify-center mb-6">
            <div
              className="w-14 h-14 rounded-full flex items-center justify-center"
              style={{
                background: 'radial-gradient(circle at 35% 35%, rgba(0,102,255,0.06), rgba(0,102,255,0.14))',
                border: '1.5px solid rgba(0,102,255,0.4)',
                boxShadow: '0 0 20px rgba(0,102,255,0.15)',
                animation: 'glow-pulse 3s ease-in-out infinite',
              }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <rect x="7" y="2.5" width="10" height="19" rx="2" stroke="#0066ff" strokeWidth="1.5" />
                <line x1="10.5" y1="18.5" x2="13.5" y2="18.5" stroke="#0066ff" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="12" cy="5.5" r="0.6" fill="#0066ff" />
              </svg>
            </div>
          </div>

          {/* Security notice */}
          <div
            className="rounded-sm px-3 py-2 mb-5 text-center"
            style={{
              background: 'rgba(0,170,122,0.07)',
              border: '1px solid rgba(0,170,122,0.3)',
            }}
          >
            <p className="font-cinzel text-[9px] tracking-[0.18em]" style={{ color: '#008864' }}>
              ENCRYPTED · VERIFIED BY SCHOOL AUTHORITY
            </p>
          </div>

          {/* OTP digits */}
          <div className="flex gap-1.5 sm:gap-2 justify-between mb-5" onPaste={handlePaste} role="group" aria-label="6-digit access code">
            {digits.map((d, i) => (
              <input
                key={i}
                ref={el => { inputsRef.current[i] = el; }}
                type="text"
                inputMode="numeric"
                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                aria-label={`Digit ${i + 1} of 6`}
                maxLength={1}
                value={d}
                onChange={e => handleChange(i, e.target.value)}
                onKeyDown={e => handleKeyDown(i, e)}
                onFocus={e => e.target.select()}
                className="otp-digit"
                style={d ? { borderColor: 'rgba(0,102,255,0.6)', background: 'rgba(0,102,255,0.08)' } : {}}
              />
            ))}
          </div>

          {error && <p className="text-xs mb-3 text-center" style={{ color: '#cc3300' }}>{error}</p>}

          {/* Timer / resend */}
          <div className="flex items-center justify-between text-xs mb-6">
            {seconds > 0 ? (
              <span style={{ color: '#94a3b8' }}>
                Code expires in <span style={{ color: '#0066ff' }}>00:{String(seconds).padStart(2, '0')}</span>
              </span>
            ) : (
              <span style={{ color: '#cc3300' }}>Code expired</span>
            )}
            <button onClick={handleResend}
              className="flex items-center gap-1 font-cinzel text-[10px] tracking-widest transition-colors"
              style={{ color: seconds > 0 ? '#94a3b8' : '#0052cc', cursor: 'pointer', background: 'none', border: 'none' }}
              disabled={seconds > 0}>
              <RotateCw size={11} />
              RESEND
            </button>
          </div>

          {/* Continue button */}
          <button onClick={handleVerify}
            className="cp-btn-primary w-full tracking-[0.2em] text-xs font-semibold flex items-center justify-center gap-2"
            style={{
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
            className="cp-btn-secondary w-full mt-3 tracking-[0.15em] text-[10px] flex items-center justify-center gap-2"
            style={{
              cursor: 'pointer',
              transition: 'all 0.2s',
            }}
            onMouseEnter={e => {
              (e.currentTarget as HTMLElement).style.borderColor = 'rgba(0,102,255,0.4)';
              (e.currentTarget as HTMLElement).style.color = '#0052cc';
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLElement).style.borderColor = '#e2e8f0';
              (e.currentTarget as HTMLElement).style.color = '#334155';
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
