import { useState, useEffect, useRef } from 'react';
import { ShieldAlert, MonitorOff, PhoneCall, X, RotateCcw } from 'lucide-react';
import { captureGuard, type CaptureThreat } from '@/lib/captureGuard';

interface Props {
  active: boolean;
  onExit: () => void;
  onRestart: () => void;
}

// Global capture-prohibition guard that runs on every screen in the app.
// Shows a full-screen overlay when a screenshot, screen share, or phone call
// is detected — no matter where the user is in the app.
export default function CaptureProhibitionGuard({ active, onExit, onRestart }: Props) {
  const [screenshotDetected, setScreenshotDetected] = useState(false);
  const [screenShareBlocked, setScreenShareBlocked] = useState(false);
  const [callBlocked, setCallBlocked] = useState(false);
  const disposedRef = useRef(false);

  useEffect(() => {
    if (!active) return;

    captureGuard.start();

    // Check for active screen sharing or calls on entry — block if detected
    captureGuard.snapshot().then((threats: CaptureThreat[]) => {
      if (disposedRef.current) return;
      if (threats.some(t => t.type === 'screen_share')) {
        setScreenShareBlocked(true);
      }
      if (threats.some(t => t.type === 'active_call')) {
        setCallBlocked(true);
      }
    });

    const disposeIntercept = captureGuard.onScreenshotIntercept(() => {
      setScreenshotDetected(true);
    });

    const disposeThreat = captureGuard.onThreat((threat: CaptureThreat) => {
      if (threat.type === 'screenshot') {
        setScreenshotDetected(true);
      } else if (threat.type === 'screen_share' || threat.type === 'screen_recording') {
        setScreenShareBlocked(true);
      } else if (threat.type === 'active_call') {
        setCallBlocked(true);
      }
    });

    disposedRef.current = false;

    return () => {
      disposedRef.current = true;
      disposeIntercept();
      disposeThreat();
    };
  }, [active]);

  // Reset state when deactivated
  useEffect(() => {
    if (!active) {
      setScreenshotDetected(false);
      setScreenShareBlocked(false);
      setCallBlocked(false);
    }
  }, [active]);

  if (!active) return null;

  // ── Phone call prohibited overlay ──
  if (callBlocked) {
    return (
      <div className="fixed inset-0 z-[200] flex items-center justify-center overflow-hidden"
        style={{ background: 'rgba(3,7,18,0.97)' }}>
        <div
          className="relative z-10 max-w-md mx-4 rounded-2xl p-8 text-center"
          style={{
            background: 'rgba(179,25,66,0.15)',
            border: '2px solid rgba(224,85,85,0.5)',
            backdropFilter: 'blur(16px)',
          }}
        >
          <div
            className="mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-5"
            style={{ background: 'rgba(224,85,85,0.18)', border: '2px solid rgba(224,85,85,0.4)' }}
          >
            <PhoneCall size={32} color="#e05555" />
          </div>
          <h1 className="font-cinzel font-bold text-base sm:text-xl tracking-[0.15em] mb-3" style={{ color: '#e05555' }}>
            PHONE CALLS ARE PROHIBITED
          </h1>
          <p className="text-xs sm:text-sm leading-relaxed mb-6" style={{ color: 'rgba(255,255,255,0.6)' }}>
            An active phone call or video meeting was detected on your device. Voting is not allowed while you are on a call.
            <br /><br />
            Please end all calls and meetings, then return to vote.
          </p>
          <button
            onClick={onExit}
            className="btn-secondary w-full flex items-center justify-center gap-2 mb-3"
          >
            <X size={15} />
            EXIT VOTING
          </button>
          <button
            onClick={onRestart}
            className="w-full flex items-center justify-center gap-2 font-cinzel text-xs tracking-widest py-3 rounded-sm transition-all"
            style={{
              color: '#c9a84c',
              border: '1px solid rgba(201,168,76,0.4)',
              background: 'rgba(201,168,76,0.06)',
            }}
          >
            <RotateCcw size={15} />
            RESTART VOTING
          </button>
        </div>
      </div>
    );
  }

  // ── Screen-sharing prohibited overlay ──
  if (screenShareBlocked) {
    return (
      <div className="fixed inset-0 z-[200] flex items-center justify-center overflow-hidden"
        style={{ background: 'rgba(3,7,18,0.97)' }}>
        <div
          className="relative z-10 max-w-md mx-4 rounded-2xl p-8 text-center"
          style={{
            background: 'rgba(179,25,66,0.15)',
            border: '2px solid rgba(224,85,85,0.5)',
            backdropFilter: 'blur(16px)',
          }}
        >
          <div
            className="mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-5"
            style={{ background: 'rgba(224,85,85,0.18)', border: '2px solid rgba(224,85,85,0.4)' }}
          >
            <MonitorOff size={32} color="#e05555" />
          </div>
          <h1 className="font-cinzel font-bold text-base sm:text-xl tracking-[0.15em] mb-3" style={{ color: '#e05555' }}>
            SCREEN SHARING IS PROHIBITED
          </h1>
          <p className="text-xs sm:text-sm leading-relaxed mb-6" style={{ color: 'rgba(255,255,255,0.6)' }}>
            Screen sharing or screen recording was detected on your device. Voting is not allowed while your screen is being shared.
            <br /><br />
            Please stop all screen sharing and screen recording, then return to vote.
          </p>
          <button
            onClick={onExit}
            className="btn-secondary w-full flex items-center justify-center gap-2 mb-3"
          >
            <X size={15} />
            EXIT VOTING
          </button>
          <button
            onClick={onRestart}
            className="w-full flex items-center justify-center gap-2 font-cinzel text-xs tracking-widest py-3 rounded-sm transition-all"
            style={{
              color: '#c9a84c',
              border: '1px solid rgba(201,168,76,0.4)',
              background: 'rgba(201,168,76,0.06)',
            }}
          >
            <RotateCcw size={15} />
            RESTART VOTING
          </button>
        </div>
      </div>
    );
  }

  // ── Screenshot prohibited overlay ──
  if (screenshotDetected) {
    return (
      <div
        className="fixed inset-0 z-[200] flex items-center justify-center"
        style={{ background: 'rgba(3,7,18,0.98)', animation: 'fade-in 0.1s ease' }}
      >
        <div className="text-center px-6">
          <div
            className="mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-5"
            style={{ background: 'rgba(224,85,85,0.18)', border: '2px solid rgba(224,85,85,0.4)' }}
          >
            <ShieldAlert size={32} color="#e05555" />
          </div>
          <h1 className="font-cinzel font-bold text-xl sm:text-2xl md:text-3xl tracking-[0.15em] sm:tracking-[0.2em] mb-4" style={{ color: '#e05555' }}>
            SCREENSHOT IS PROHIBITED
          </h1>
          <p className="text-xs sm:text-sm max-w-xs sm:max-w-sm mx-auto leading-relaxed" style={{ color: 'rgba(255,255,255,0.5)' }}>
            Screen capture is not allowed during voting. This incident has been logged and reported.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center mt-6">
            <button
              onClick={onExit}
              className="btn-secondary flex items-center justify-center gap-2"
            >
              <X size={15} />
              EXIT VOTING
            </button>
            <button
              onClick={onRestart}
              className="flex items-center justify-center gap-2 font-cinzel text-xs tracking-widest px-6 py-3 rounded-sm transition-all"
              style={{
                color: '#c9a84c',
                border: '1px solid rgba(201,168,76,0.4)',
                background: 'rgba(201,168,76,0.06)',
              }}
            >
              <RotateCcw size={15} />
              RESTART VOTING
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
