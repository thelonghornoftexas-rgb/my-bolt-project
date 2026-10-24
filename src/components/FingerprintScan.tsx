import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle, AlertCircle } from 'lucide-react';
import { FlagPhotoBackdrop, TricolorStripe } from '@/components/Patriotic';

interface Props {
  voterName: string;
  onComplete: () => void;
  onBack: () => void;
}

type Phase = 'idle' | 'scanning' | 'released' | 'analyzing' | 'matched';

export default function FingerprintScan({ voterName, onComplete, onBack }: Props) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const holdingRef = useRef(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const progressRef = useRef(0);

  const stopScanning = useCallback(() => {
    holdingRef.current = false;
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = null;
    setPhase(p => {
      if (p === 'scanning') return 'released';
      return p;
    });
  }, []);

  const startScanning = useCallback(() => {
    if (holdingRef.current) return;
    if (phase === 'analyzing' || phase === 'matched') return;
    holdingRef.current = true;
    setPhase('scanning');

    intervalRef.current = setInterval(() => {
      progressRef.current += 3.5;
      if (progressRef.current >= 100) {
        progressRef.current = 100;
        setProgress(100);
        if (intervalRef.current) clearInterval(intervalRef.current);
        holdingRef.current = false;
        setPhase('analyzing');
        setTimeout(() => {
          setPhase('matched');
          setTimeout(() => onComplete(), 800);
        }, 500);
        return;
      }
      setProgress(progressRef.current);
    }, 25);
  }, [phase, onComplete]);

  useEffect(() => {
    if (phase === 'released') {
      const t = setTimeout(() => {
        progressRef.current = 0;
        setProgress(0);
        setPhase('idle');
      }, 600);
      return () => clearTimeout(t);
    }
  }, [phase]);

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  const isActive = phase === 'scanning';
  const isDone = phase === 'matched';
  const isAnalyzing = phase === 'analyzing';
  const wasReleased = phase === 'released';

  const ringColor = isDone
    ? 'rgba(46,204,113,0.6)'
    : isActive
    ? 'rgba(201,168,76,0.7)'
    : 'rgba(255,255,255,0.18)';

  return (
    <div
      className="fixed inset-0 flex items-center justify-center pb-14"
    >
      <FlagPhotoBackdrop stars={50} />

      <div
        className="relative z-10 w-full max-w-sm mx-3 sm:mx-4 rounded-sm overflow-hidden us-panel"
      >
        <TricolorStripe />

        <div className="p-4 sm:p-6">
          {/* Step label */}
          <p
            className="font-cinzel text-[10px] tracking-[0.35em] text-center mb-1"
            style={{ color: 'rgba(201,168,76,0.85)' }}
          >
            STEP 3 OF 3
          </p>
          <h1
            className="font-playfair font-bold text-center mb-1"
            style={{ fontSize: '1.5rem', color: 'white', letterSpacing: '0.01em' }}
          >
            Fingerprint Scan
          </h1>
          <p className="text-center text-sm mb-6" style={{ color: 'rgba(255,255,255,0.6)' }}>
            {isDone || isAnalyzing
              ? `Identity confirmed: ${voterName.split(' ')[0]}`
              : 'Press and hold your finger on the sensor.'}
          </p>

          {/* Sensor area */}
          <div className="flex justify-center mb-6 select-none">
            <div className="relative w-36 h-36 flex items-center justify-center">
              {/* Concentric background rings */}
              {[68, 55, 42].map((r, i) => (
                <div
                  key={i}
                  className="absolute rounded-full"
                  style={{
                    width: r * 2,
                    height: r * 2,
                    border: `1px solid ${isActive
                      ? `rgba(201,168,76,${0.12 + i * 0.06})`
                      : isDone
                      ? `rgba(46,204,113,${0.15 + i * 0.08})`
                      : `rgba(255,255,255,${0.05 + i * 0.04})`}`,
                    transition: 'border-color 0.4s',
                    animation: isActive ? `pulse-ring ${2 + i * 0.4}s ease ${i * 0.3}s infinite` : 'none',
                  }}
                />
              ))}

              {/* Outer scan ring - SVG arc progress */}
              <svg className="absolute inset-0" width="144" height="144" viewBox="0 0 144 144">
                <circle
                  cx="72" cy="72" r="66"
                  fill="none"
                  stroke="rgba(255,255,255,0.07)"
                  strokeWidth="2.5"
                />
                <circle
                  cx="72" cy="72" r="66"
                  fill="none"
                  stroke={isDone ? '#2ecc71' : '#c9a84c'}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeDasharray={`${2 * Math.PI * 66}`}
                  strokeDashoffset={`${2 * Math.PI * 66 * (1 - progress / 100)}`}
                  transform="rotate(-90 72 72)"
                  style={{ transition: 'stroke-dashoffset 0.05s linear, stroke 0.4s' }}
                />
              </svg>

              {/* Center sensor button */}
              <div
                className="relative w-20 h-20 rounded-full flex items-center justify-center cursor-pointer"
                style={{
                  background: isDone
                    ? 'radial-gradient(circle at 35% 35%, rgba(46,204,113,0.3), rgba(10,40,90,0.8))'
                    : isActive
                    ? 'radial-gradient(circle at 35% 35%, rgba(201,168,76,0.25), rgba(10,40,90,0.8))'
                    : 'radial-gradient(circle at 35% 35%, rgba(60,100,180,0.4), rgba(8,26,74,0.9))',
                  border: `2px solid ${ringColor}`,
                  boxShadow: isActive
                    ? '0 0 30px rgba(201,168,76,0.4), inset 0 0 20px rgba(201,168,76,0.1)'
                    : isDone
                    ? '0 0 30px rgba(46,204,113,0.5)'
                    : '0 0 10px rgba(0,0,0,0.5)',
                  transition: 'all 0.3s',
                  userSelect: 'none',
                  touchAction: 'none',
                }}
                onPointerDown={e => { e.preventDefault(); startScanning(); }}
                onPointerUp={stopScanning}
                onPointerLeave={stopScanning}
                onPointerCancel={stopScanning}
              >
                {/* Scan line sweep */}
                {isActive && (
                  <div
                    className="absolute inset-0 rounded-full overflow-hidden"
                    style={{ pointerEvents: 'none' }}
                  >
                    <div
                      className="absolute left-0 right-0 h-0.5"
                      style={{
                        background: 'linear-gradient(90deg, transparent, rgba(201,168,76,0.9), transparent)',
                        boxShadow: '0 0 8px rgba(201,168,76,0.8)',
                        animation: 'scan-line 1.4s linear infinite',
                      }}
                    />
                  </div>
                )}

                {/* Fingerprint icon */}
                {isDone ? (
                  <CheckCircle size={34} color="#2ecc71" />
                ) : (
                  <FingerprintSVG
                    active={isActive}
                    color={isActive ? '#c9a84c' : 'rgba(255,255,255,0.55)'}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Status message */}
          <div className="text-center mb-5 min-h-[40px] flex items-center justify-center">
            {phase === 'idle' && (
              <p className="font-cinzel text-xs tracking-[0.25em]" style={{ color: 'rgba(255,255,255,0.45)' }}>
                TAP AND HOLD THE SENSOR
              </p>
            )}
            {isActive && (
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: '#c9a84c' }} />
                <p className="font-cinzel text-xs tracking-widest" style={{ color: '#c9a84c' }}>
                  SCANNING... KEEP HOLDING
                </p>
              </div>
            )}
            {wasReleased && (
              <div className="flex items-center gap-2">
                <AlertCircle size={14} color="#e05555" />
                <p className="font-cinzel text-xs tracking-widest" style={{ color: '#e05555' }}>
                  RELEASED TOO EARLY — RESETTING
                </p>
              </div>
            )}
            {isAnalyzing && (
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: '#e8c97a' }} />
                <p className="font-cinzel text-xs tracking-widest" style={{ color: '#e8c97a' }}>
                  ANALYZING MINUTIAE...
                </p>
              </div>
            )}
            {isDone && (
              <div className="flex items-center gap-2">
                <CheckCircle size={14} color="#2ecc71" />
                <p className="font-cinzel text-xs tracking-widest" style={{ color: '#2ecc71' }}>
                  BIOMETRIC MATCH CONFIRMED
                </p>
              </div>
            )}
          </div>

          {/* Progress bar */}
          <div className="mb-5">
            <div className="flex justify-between font-cinzel text-[9px] tracking-widest mb-1.5">
              <span style={{ color: isDone ? '#2ecc71' : isActive ? '#c9a84c' : 'rgba(255,255,255,0.3)' }}>
                {isDone ? 'VERIFIED' : isActive ? 'SCANNING' : 'AWAITING CONTACT'}
              </span>
              <span style={{ color: 'rgba(255,255,255,0.4)' }}>{Math.round(progress)}%</span>
            </div>
            <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.1)' }}>
              <div
                className="h-full rounded-full"
                style={{
                  width: `${progress}%`,
                  background: isDone
                    ? 'linear-gradient(90deg, #2ecc71, #27ae60)'
                    : 'linear-gradient(90deg, #c9a84c, #e8c97a)',
                  transition: 'width 0.05s linear, background 0.4s',
                }}
              />
            </div>
          </div>

          {/* Warning */}
          <div
            className="text-center py-2 px-3 rounded mb-4"
            style={{ background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.08)' }}
          >
            <p className="font-cinzel text-[9px] tracking-[0.2em]" style={{ color: 'rgba(255,255,255,0.4)' }}>
              BIOMETRIC VERIFICATION REQUIRED — CANNOT BE SKIPPED
            </p>
          </div>

          <button onClick={onBack} className="btn-secondary w-full">
            CANCEL
          </button>
        </div>
      </div>
    </div>
  );
}

function FingerprintSVG({ active, color }: { active: boolean; color: string }) {
  return (
    <svg width="34" height="34" viewBox="0 0 44 44" fill="none" style={{ transition: 'all 0.3s' }}>
      <path d="M22 4C12.06 4 4 12.06 4 22" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M22 4C31.94 4 40 12.06 40 22" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M10 22C10 28.63 15.37 34 22 34" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M34 22C34 28.63 28.63 34 22 34" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M14 22C14 25.31 16.69 28 20 28" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M30 22C30 25.31 27.31 28 25 28" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M14 18C15.34 14.42 18.93 12 22 12" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M30 18C28.66 14.42 25.07 12 22 12" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="22" cy="22" r="2.5" fill={active ? color : 'rgba(255,255,255,0.4)'} />
    </svg>
  );
}
