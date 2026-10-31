import { useState, useEffect, useRef } from 'react';
import { captureGuard } from '@/lib/captureGuard';

interface Props {
  active: boolean;
  onExit?: () => void;
  onRestart?: () => void;
}

/**
 * Lockdown overlay — automatically blacks out the entire screen the
 * instant any screenshot, screen share, or screen recording is
 * attempted. No buttons, no warnings — the captured frame is just
 * solid black with nothing to steal.
 *
 * The overlay stays until the page is reloaded, making it behave
 * like a lockdown browser: once you try to capture, you're locked
 * out and must start a fresh session.
 */
export default function CaptureProhibitionGuard({ active, onExit: _onExit, onRestart: _onRestart }: Props) {
  const [blackedOut, setBlackedOut] = useState(false);
  const disposedRef = useRef(false);

  useEffect(() => {
    if (!active) return;

    captureGuard.start();

    const disposeBlackout = captureGuard.onBlackout(() => {
      if (disposedRef.current) return;
      setBlackedOut(true);
      // Force a full blackout on the DOM immediately — before the
      // browser has a chance to paint the captured frame.
      document.body.style.background = '#000';
      document.body.style.filter = 'brightness(0)';
      document.body.style.overflow = 'hidden';
    });

    disposedRef.current = false;

    return () => {
      disposedRef.current = true;
      disposeBlackout();
    };
  }, [active]);

  useEffect(() => {
    if (!active) {
      setBlackedOut(false);
      document.body.style.filter = '';
      document.body.style.background = '';
      document.body.style.overflow = '';
    }
  }, [active]);

  if (!active || !blackedOut) return null;

  // Pure black screen — the screenshot/screen share captures nothing.
  return (
    <div
      className="fixed inset-0 z-[9999]"
      style={{
        background: '#000',
        animation: 'fade-in 0.05s ease',
      }}
    >
      <div
        className="flex items-center justify-center"
        style={{ minHeight: '100vh', padding: '2rem' }}
      >
        <div className="text-center">
          <p
            className="font-cinzel text-xs sm:text-sm tracking-[0.3em]"
            style={{ color: 'rgba(201,168,76,0.6)' }}
          >
            SESSION LOCKED
          </p>
          <p
            className="font-cinzel text-[10px] tracking-[0.2em] mt-2"
            style={{ color: 'rgba(255,255,255,0.2)' }}
          >
            Reload the page to start a new session
          </p>
        </div>
      </div>
    </div>
  );
}
