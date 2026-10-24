import { useState, useEffect, useRef, useCallback, forwardRef, useImperativeHandle } from 'react';
import {
  TPVMShield,
  RollingShutterShield,
  FoveatedRenderShield,
  GazeTracker,
  type GazePoint,
} from '@/lib/antiCapture';

interface WatermarkUserInfo {
  username: string;
  userId: string;
  ipAddress: string;
  fullName: string;
  country: string;
  voterNumber: string;
}

interface SecureViewProps {
  content: string;
  userInfo: WatermarkUserInfo;
  children?: React.ReactNode;
}

export interface SecureViewportHandle {
  blurNow: () => void;
}

const MAX_EXPOSURE_MS = 3500;

export const SecureVotingViewport = forwardRef<SecureViewportHandle, SecureViewProps>(
  ({ content, userInfo, children }, ref) => {
    const [isRevealed, setIsRevealed] = useState(false);
    const [timeLeft, setTimeLeft] = useState(MAX_EXPOSURE_MS);
    const [protectionActive, setProtectionActive] = useState(true);
    const [gazeReady, setGazeReady] = useState(false);

    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const tpvmCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const shutterCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const foveatedCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const hiddenVideoRef = useRef<HTMLVideoElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);

    const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const tpvmRef = useRef<TPVMShield | null>(null);
    const shutterRef = useRef<RollingShutterShield | null>(null);
    const foveatedRef = useRef<FoveatedRenderShield | null>(null);
    const gazeRef = useRef<GazeTracker | null>(null);

    const clearTimers = useCallback(() => {
      if (timeoutRef.current) { clearTimeout(timeoutRef.current); timeoutRef.current = null; }
      if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
    }, []);

    const endReveal = useCallback(() => {
      setIsRevealed(false);
      clearTimers();
      setTimeLeft(MAX_EXPOSURE_MS);
    }, [clearTimers]);

    useImperativeHandle(ref, () => ({
      blurNow: endReveal,
    }), [endReveal]);

    const startReveal = useCallback(() => {
      setIsRevealed(true);
      setTimeLeft(MAX_EXPOSURE_MS);
      clearTimers();

      intervalRef.current = setInterval(() => {
        setTimeLeft(prev => {
          const next = prev - 100;
          if (next <= 0) {
            clearTimers();
            setIsRevealed(false);
            return 0;
          }
          return next;
        });
      }, 100);

      timeoutRef.current = setTimeout(() => {
        setIsRevealed(false);
        clearTimers();
      }, MAX_EXPOSURE_MS);
    }, [clearTimers]);

    const handleToggle = useCallback(() => {
      if (isRevealed) {
        endReveal();
      } else {
        startReveal();
      }
    }, [isRevealed, startReveal, endReveal]);

    useEffect(() => () => {
      clearTimers();
      tpvmRef.current?.stop();
      shutterRef.current?.stop();
      foveatedRef.current?.stop();
      gazeRef.current?.stop();
    }, [clearTimers]);

    // ── Forensic watermark (static, multi-line) ──
    // Only renders when the ballot is revealed — when blurred, there's
    // nothing to watermark and the canvas loop wastes mobile CPU.
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas || !protectionActive || !isRevealed) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let animationFrameId: number;
      let lastWmRender = 0;

      const renderWatermark = (ts: number = 0) => {
        if (ts - lastWmRender < 100) {
          animationFrameId = requestAnimationFrame(renderWatermark);
          return;
        }
        lastWmRender = ts;
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);

        const now = new Date();
        const ms = now.getUTCMilliseconds().toString().padStart(3, '0');
        const timestamp = `${now.toISOString().slice(0, 19)}.${ms}Z`;

        const lines = [
          userInfo.fullName || userInfo.username,
          `@${userInfo.username}`,
          `COUNTRY: ${userInfo.country}`,
          `USER ID: ${userInfo.userId}`,
          `IP: ${userInfo.ipAddress}`,
          `VOTER #: ${userInfo.voterNumber}`,
          `UTC: ${timestamp}`,
        ];

        const fontSize = 16;
        const rotation = -18;
        const lineHeight = 120;
        const colWidth = 420;

        ctx.font = `bold ${fontSize}px monospace`;
        ctx.rotate((rotation * Math.PI) / 180);

        for (let y = -300; y < h + 500; y += lineHeight) {
          for (let x = -300; x < w + 500; x += colWidth) {
            for (let i = 0; i < lines.length; i++) {
              ctx.fillStyle = `rgba(201, 168, 76, 0.38)`;
              ctx.fillText(lines[i], x, y + i * (fontSize + 4));
            }
          }
        }

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        animationFrameId = requestAnimationFrame(renderWatermark);
      };

      const resizeCanvas = () => {
        if (!canvas || !canvas.parentElement) return;
        canvas.width = canvas.parentElement.offsetWidth;
        canvas.height = canvas.parentElement.offsetHeight;
      };
      resizeCanvas();
      window.addEventListener('resize', resizeCanvas);

      renderWatermark();

      return () => {
        cancelAnimationFrame(animationFrameId);
        window.removeEventListener('resize', resizeCanvas);
      };
    }, [userInfo, protectionActive, isRevealed]);

    // ── Anti-capture layer 1: TPVM temporal inversion ──
    // Only active while the ballot is revealed (when blurred, there's
    // nothing to protect and the overlays would just obscure the UI).
    useEffect(() => {
      const canvas = tpvmCanvasRef.current;
      if (!canvas || !protectionActive || !isRevealed) return;

      const resize = () => {
        if (!canvas.parentElement) return;
        canvas.width = canvas.parentElement.offsetWidth;
        canvas.height = canvas.parentElement.offsetHeight;
      };
      resize();

      const tpvm = new TPVMShield(canvas);
      tpvmRef.current = tpvm;
      tpvm.start();

      const onResize = () => resize();
      window.addEventListener('resize', onResize);

      return () => {
        tpvm.stop();
        window.removeEventListener('resize', onResize);
        tpvmRef.current = null;
      };
    }, [protectionActive, isRevealed]);

    // ── Anti-capture layer 2: Rolling shutter tearing ──
    useEffect(() => {
      const canvas = shutterCanvasRef.current;
      if (!canvas || !protectionActive || !isRevealed) return;

      const resize = () => {
        if (!canvas.parentElement) return;
        canvas.width = canvas.parentElement.offsetWidth;
        canvas.height = canvas.parentElement.offsetHeight;
      };
      resize();

      const shield = new RollingShutterShield(canvas);
      shutterRef.current = shield;
      shield.start();

      const onResize = () => resize();
      window.addEventListener('resize', onResize);

      return () => {
        shield.stop();
        window.removeEventListener('resize', onResize);
        shutterRef.current = null;
      };
    }, [protectionActive, isRevealed]);

    // ── Anti-capture layer 3: Foveated gaze-contingent rendering ──
    useEffect(() => {
      const canvas = foveatedCanvasRef.current;
      if (!canvas || !protectionActive || !isRevealed) return;

      const resize = () => {
        if (!canvas.parentElement) return;
        canvas.width = canvas.parentElement.offsetWidth;
        canvas.height = canvas.parentElement.offsetHeight;
      };
      resize();

      const foveated = new FoveatedRenderShield(canvas);
      foveatedRef.current = foveated;
      foveated.start();

      // Start gaze tracking via front camera
      const video = hiddenVideoRef.current;
      if (video) {
        const tracker = new GazeTracker(video);
        gazeRef.current = tracker;
        tracker.onGaze((point: GazePoint) => {
          const rect = canvas.getBoundingClientRect();
          foveated.setGaze({
            x: point.x - rect.left,
            y: point.y - rect.top,
          });
          foveated.setGazeActive(true);
          setGazeReady(true);
        });
        tracker.start();
      }

      const onResize = () => resize();
      window.addEventListener('resize', onResize);

      return () => {
        foveated.stop();
        gazeRef.current?.stop();
        window.removeEventListener('resize', onResize);
        foveatedRef.current = null;
        gazeRef.current = null;
        setGazeReady(false);
      };
    }, [protectionActive, isRevealed]);

    const secondsLeft = Math.ceil(timeLeft / 1000);

    return (
      <div ref={containerRef} style={{ position: 'relative', overflow: 'hidden', userSelect: 'none', WebkitUserSelect: 'none' }}>
        {/* Hidden video element for gaze tracking (front camera) */}
        <video
          ref={hiddenVideoRef}
          style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
          muted
          playsInline
        />

        {/* Ballot content layer */}
        <div
          style={{
            filter: isRevealed ? 'none' : 'blur(14px)',
            opacity: isRevealed ? 1 : 0.3,
            transition: 'filter 0.15s ease, opacity 0.15s ease',
          }}
        >
          {children ?? <p>{content}</p>}
        </div>

        {/* Layer 3: Foveated gaze-contingent blur (z-38, below watermark) */}
        <canvas
          ref={foveatedCanvasRef}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            pointerEvents: 'none',
            width: '100%',
            height: '100%',
            zIndex: 38,
          }}
        />

        {/* Layer 2: Rolling shutter tearing bands (z-39) */}
        <canvas
          ref={shutterCanvasRef}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            pointerEvents: 'none',
            width: '100%',
            height: '100%',
            zIndex: 39,
          }}
        />

        {/* Forensic watermark canvas (z-40) */}
        <canvas
          ref={canvasRef}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            pointerEvents: 'none',
            width: '100%',
            height: '100%',
            zIndex: 40,
          }}
        />

        {/* Layer 1: TPVM temporal inversion overlay (z-42, on top of everything) */}
        <canvas
          ref={tpvmCanvasRef}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            pointerEvents: 'none',
            width: '100%',
            height: '100%',
            zIndex: 42,
          }}
        />

        {/* Overlay when blurred */}
        {!isRevealed && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
              zIndex: 41,
            }}
          >
            <p
              className="font-cinzel text-[10px] sm:text-xs tracking-[0.25em]"
              style={{ color: 'rgba(201, 168, 76, 0.75)' }}
            >
              TAP REVEAL TO VIEW BALLOT
            </p>
          </div>
        )}

        {/* Anti-capture status indicator */}
        {protectionActive && (
          <div
            style={{
              position: 'absolute',
              top: 8,
              left: 12,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              zIndex: 41,
              pointerEvents: 'none',
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full animate-pulse"
              style={{ background: gazeReady ? '#2ecc71' : '#c9a84c' }}
            />
            <span
              className="font-cinzel text-[8px] tracking-[0.2em]"
              style={{ color: 'rgba(255,255,255,0.4)' }}
            >
              {gazeReady ? 'GAZE LOCKED' : 'ANTI-CAPTURE ACTIVE'}
            </span>
          </div>
        )}

        {/* Timer indicator while revealed */}
        {isRevealed && (
          <div
            style={{
              position: 'absolute',
              top: 8,
              right: 12,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              zIndex: 43,
              pointerEvents: 'none',
            }}
          >
            <div
              className="font-mono text-[10px] font-bold"
              style={{ color: secondsLeft <= 1 ? '#ff4444' : 'rgba(201,168,76,0.9)' }}
            >
              {secondsLeft}s
            </div>
            <div
              style={{
                width: 40,
                height: 4,
                borderRadius: 2,
                background: 'rgba(255,255,255,0.12)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${(timeLeft / MAX_EXPOSURE_MS) * 100}%`,
                  height: '100%',
                  background: secondsLeft <= 1 ? '#ff4444' : '#c9a84c',
                  transition: 'width 0.1s linear, background 0.3s ease',
                }}
              />
            </div>
          </div>
        )}

        {/* Reveal/blur toggle + protection toggle */}
        <div
          style={{
            padding: '12px 16px 16px',
            borderTop: '1px solid rgba(201,168,76,0.15)',
            background: 'rgba(0,0,0,0.5)',
          }}
        >
          <div className="flex items-center gap-2 mb-2">
            <button
              onClick={() => setProtectionActive(p => !p)}
              className="flex items-center gap-1.5 select-none"
              style={{
                padding: '6px 10px',
                borderRadius: 6,
                background: protectionActive
                  ? 'rgba(46,204,113,0.12)'
                  : 'rgba(255,255,255,0.05)',
                border: `1px solid ${protectionActive ? 'rgba(46,204,113,0.4)' : 'rgba(255,255,255,0.12)'}`,
                color: protectionActive ? '#2ecc71' : 'rgba(255,255,255,0.4)',
                fontFamily: 'Cinzel, serif',
                fontSize: 9,
                letterSpacing: '0.15em',
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                WebkitUserSelect: 'none',
                userSelect: 'none',
              }}
            >
              {protectionActive ? 'ANTI-CAPTURE ON' : 'ANTI-CAPTURE OFF'}
            </button>
            <span
              className="font-cinzel text-[8px] tracking-[0.15em]"
              style={{ color: 'rgba(255,255,255,0.3)' }}
            >
              TPVM · SHUTTER · FOVEATED
            </span>
          </div>

          <button
            onClick={handleToggle}
            className="w-full flex items-center justify-center gap-2 select-none"
            style={{
              padding: '14px 24px',
              borderRadius: 12,
              background: isRevealed
                ? 'linear-gradient(135deg, rgba(201,168,76,0.25), rgba(201,168,76,0.15))'
                : 'linear-gradient(135deg, rgba(201,168,76,0.15), rgba(201,168,76,0.08))',
              border: `1.5px solid ${isRevealed ? 'rgba(201,168,76,0.5)' : 'rgba(201,168,76,0.25)'}`,
              color: isRevealed ? '#c9a84c' : 'rgba(255,255,255,0.6)',
              fontFamily: 'Cinzel, serif',
              fontSize: 11,
              letterSpacing: '0.2em',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              WebkitUserSelect: 'none',
              userSelect: 'none',
            }}
          >
            {isRevealed
              ? `VIEWING · ${secondsLeft}s LEFT · TAP TO BLUR`
              : 'TAP TO REVEAL BALLOT'}
          </button>
        </div>
      </div>
    );
  }
);

SecureVotingViewport.displayName = 'SecureVotingViewport';
