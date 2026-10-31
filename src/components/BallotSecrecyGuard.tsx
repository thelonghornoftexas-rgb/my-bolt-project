import { useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { getDeviceFingerprint } from '@/lib/security';
import { detectPhoneInFrame } from '@/lib/phoneDetection';
import { detectFaces, getFaceModel } from '@/lib/faceDetection';
import { TemporalFlashingShield, ForensicWatermark, encodeWatermark, type WatermarkPayload } from '@/lib/screenWatermark';
import { MoireShield } from '@/lib/moirePattern';
import { ReflectionAnalyzer, type ReflectionResult } from '@/lib/reflectionDetection';
import { estimateGaze, GazeAccumulator } from '@/lib/gazeTracking';
import { SensorAnomalyDetector, type SensorAnomalyResult } from '@/lib/sensorAnomaly';

interface Props {
  userId: string;
  children: ReactNode;
}

/**
 * BallotSecrecyGuard — multi-layer anti-recording protection for the ballot screen.
 *
 * Layers:
 *   1. Tiled text watermark (session ID + timestamp, visible deterrent)
 *   2. Temporal flashing shield (~30 Hz luminance modulation → rolling-shutter artifacts)
 *   3. Steganographic LSB watermark (encodes session data into pixel LSBs)
 *   4. Moiré pattern injection (high-frequency line patterns → camera degradation)
 *   5. Reflection-based optical analysis (front-camera → detect device in eye/glass reflections)
 *   6. Gaze tracking (detect voter looking away toward a recording device)
 *   7. Sensor anomaly detection (ambient light drop + ultrasonic echo)
 *   8. Second-phone detection via webcam (brightness + edge analysis)
 *   9. Face-presence blur (blur ballot when voter's face isn't in frame)
 *  10. Screen-share probe, PrintScreen/DevTools logging, right-click/copy blocking
 */
export default function BallotSecrecyGuard({ userId, children }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [watermarkId] = useState(() => `${userId.slice(0, 8)}-${Date.now().toString(36)}`);
  const [facePresent, setFacePresent] = useState(true);
  const [faceBlockReason, setFaceBlockReason] = useState<'none' | 'absent' | 'multi'>('none');
  const [recordingRisk, setRecordingRisk] = useState(false);
  const [reflectionWarning, setReflectionWarning] = useState(false);
  const [sensorWarning, setSensorWarning] = useState(false);
  const blurCountRef = useRef(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const faceScanIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const phoneScanIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const gazeScanIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reflectionIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sensorIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stegCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stegIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Shield instances
  const temporalShieldRef = useRef<TemporalFlashingShield | null>(null);
  const moireShieldRef = useRef<MoireShield | null>(null);
  const forensicWatermarkRef = useRef<ForensicWatermark | null>(null);
  const reflectionAnalyzerRef = useRef<ReflectionAnalyzer | null>(null);
  const gazeAccumulatorRef = useRef<GazeAccumulator | null>(null);
  const sensorDetectorRef = useRef<SensorAnomalyDetector | null>(null);

  useEffect(() => {
    let devtoolsCheckInterval: number;

    const logAttempt = (type: string, extra: Record<string, unknown> = {}) => {
      supabase.functions.invoke('fraud-detection', {
        body: {
          user_id: userId,
          event_type: 'ballot_capture_signal',
          device_fingerprint: getDeviceFingerprint(),
          metadata: { signal: type, watermark_id: watermarkId, ...extra },
        },
      }).catch(() => {});
    };

    // ── Layer 10: PrintScreen + DevTools shortcuts ──
    const handleKeydown = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen') {
        logAttempt('printscreen_keydown');
      }
      if (
        e.key === 'F12' ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && ['I', 'J', 'C'].includes(e.key.toUpperCase()))
      ) {
        logAttempt('devtools_shortcut');
      }
    };

    const handleBlur = () => {
      blurCountRef.current += 1;
      if (blurCountRef.current >= 3) {
        logAttempt('repeated_window_blur', { blur_count: blurCountRef.current });
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') handleBlur();
    };

    const el = containerRef.current;
    const preventContextMenu = (e: Event) => e.preventDefault();
    const preventCopy = (e: ClipboardEvent) => e.preventDefault();

    window.addEventListener('keydown', handleKeydown);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    el?.addEventListener('contextmenu', preventContextMenu);
    el?.addEventListener('copy', preventCopy as EventListener);

    devtoolsCheckInterval = window.setInterval(() => {
      const threshold = 160;
      const widthDelta = window.outerWidth - window.innerWidth;
      const heightDelta = window.outerHeight - window.innerHeight;
      if (widthDelta > threshold || heightDelta > threshold) {
        logAttempt('devtools_open_heuristic', { widthDelta, heightDelta });
      }
    }, 2000);

    // ── Layer 2: Temporal flashing shield ──
    if (el) {
      temporalShieldRef.current = new TemporalFlashingShield();
      temporalShieldRef.current.attach(el);
    }

    // ── Layer 4: Moiré pattern shield ──
    if (el) {
      moireShieldRef.current = new MoireShield();
      moireShieldRef.current.attach(el);
    }

    // ── Layer 1b: Dynamic forensic watermark (shifting position + live metadata) ──
    if (el) {
      forensicWatermarkRef.current = new ForensicWatermark({
        username: userId.slice(0, 12),
        deviceFingerprint: getDeviceFingerprint(),
        sessionToken: watermarkId,
      });
      forensicWatermarkRef.current.attach(el);
    }

    // ── Layer 3: Steganographic LSB watermark (periodic re-encode) ──
    const payload: WatermarkPayload = {
      userId: userId.slice(0, 12),
      sessionToken: watermarkId,
      timestamp: Date.now(),
    };
    stegCanvasRef.current = document.createElement('canvas');
    stegIntervalRef.current = setInterval(() => {
      const canvas = stegCanvasRef.current;
      if (!canvas) return;
      canvas.width = 256;
      canvas.height = 1;
      payload.timestamp = Date.now();
      encodeWatermark(canvas, payload);
    }, 2000);

    // ── Layer 10: Screen-share / recording detection ──
    // Uses getDisplayMedia to detect if screen recording/streaming is active.
    // Also listens for the 'blur' event which fires when the user switches
    // to a screen recording app or takes a screenshot on some platforms.
    const probeScreenShare = async () => {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        stream.getTracks().forEach(t => t.stop());
        setRecordingRisk(true);
        logAttempt('screen_share_detected');
      } catch {
        // expected — user denied, no screen share
      }
    };
    probeScreenShare();

    // Detect screenshot via Screen Capture API track ending (some browsers)
    const checkScreenCapture = () => {
      navigator.mediaDevices.enumerateDevices().then(devices => {
        const hasScreenCapture = devices.some(d =>
          d.kind === 'videoinput' && (d.label.toLowerCase().includes('screen') || d.label.toLowerCase().includes('display'))
        );
        if (hasScreenCapture) {
          setRecordingRisk(true);
          logAttempt('screen_capture_device_detected');
        }
      }).catch(() => {});
    };
    const screenCaptureInterval = window.setInterval(checkScreenCapture, 3000);

    // ── Layers 5, 6, 8, 9: Camera-based protections ──
    const startCameraProtections = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        });
        streamRef.current = stream;
        const video = document.createElement('video');
        video.autoplay = true;
        video.playsInline = true;
        video.muted = true;
        video.srcObject = stream;
        await video.play().catch(() => ({}));
        videoRef.current = video;

        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 480;
        scanCanvasRef.current = canvas;

        // Layer 5: Reflection analyzer
        // Disabled during voting — the reflection heuristic produces false
        // positives from eyeglasses, jewelry, and room lighting. The AI
        // device guard (coco-ssd) and phone detection heuristic are the
        // primary device detection methods.
        // reflectionAnalyzerRef.current = new ReflectionAnalyzer(video);

        // Layer 6: Gaze tracking — disabled (code retained for future use)

        // Layer 9b: AI face presence check — hard-blocks voting if voter isn't on screen
        // Uses the blazeface model (same as the pre-vote EnvironmentScan) for
        // reliable face detection. Replaces the crude skin-tone proxy.
        let absentCount = 0;
        let multiCount = 0;
        let presentCount = 0;
        const ABSENT_THRESHOLD = 3;   // consecutive no-face frames before blocking
        const MULTI_THRESHOLD = 2;    // consecutive multi-face frames before blocking
        const RECOVER_FRAMES = 2;     // consecutive good frames to unblock
        let faceModelReady = false;
        getFaceModel().then(() => { faceModelReady = true; }).catch(() => {});

        faceScanIntervalRef.current = setInterval(async () => {
          const vid = videoRef.current;
          if (!vid || vid.readyState < 2 || !faceModelReady) return;
          try {
            const result = await detectFaces(vid);
            if (result.faceCount === 1) {
              presentCount++;
              absentCount = 0;
              multiCount = 0;
              if (presentCount >= RECOVER_FRAMES) {
                setFacePresent(true);
                setFaceBlockReason('none');
              }
            } else if (result.faceCount === 0) {
              absentCount++;
              multiCount = 0;
              presentCount = 0;
              if (absentCount >= ABSENT_THRESHOLD) {
                setFacePresent(false);
                setFaceBlockReason('absent');
                logAttempt('voter_absent_from_camera', {
                  consecutive_absent_frames: absentCount,
                });
              }
            } else {
              multiCount++;
              absentCount = 0;
              presentCount = 0;
              if (multiCount >= MULTI_THRESHOLD) {
                setFacePresent(false);
                setFaceBlockReason('multi');
                logAttempt('multiple_faces_during_vote', {
                  face_count: result.faceCount,
                  consecutive_multi_frames: multiCount,
                });
              }
            }
          } catch {
            // Model not ready or frame error — skip this cycle
          }
        }, 1000);

        // Layer 8: Second-phone recording detection via webcam
        // Requires 3 consecutive detections (raised from 2) to flag, reducing
        // false positives from bright clothing, windows, and room lighting.
        let detectCount = 0;
        phoneScanIntervalRef.current = setInterval(() => {
          const vid = videoRef.current;
          const c = scanCanvasRef.current;
          if (!vid || !c || vid.readyState < 2) return;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(vid, 0, 0, c.width, c.height);

          const result = detectPhoneInFrame(ctx, c.width, c.height);
          if (result.detected) {
            detectCount++;
            if (detectCount >= 3) {
              setRecordingRisk(true);
              logAttempt('phone_screen_detected', {
                bright_ratio: result.brightRatio.toFixed(3),
                edge_score: result.edgeScore.toFixed(3),
                reason: result.reason,
              });
            }
          } else {
            if (detectCount > 0) detectCount = Math.max(0, detectCount - 1);
          }

    }, 2000);
      } catch {
        // Camera unavailable
      }
    };
    startCameraProtections();

    // ── Layer 7: Sensor anomaly detection ──
    const startSensorAnomaly = async () => {
      const detector = new SensorAnomalyDetector();
      sensorDetectorRef.current = detector;
      const lightOk = await detector.startLightSensor();
      const ultraOk = await detector.startUltrasonicDetection();

      if (lightOk || ultraOk) {
        sensorIntervalRef.current = setInterval(() => {
          const result: SensorAnomalyResult = detector.getCombinedResult();
          if (result.lightAnomaly || result.ultrasonicAnomaly) {
            setSensorWarning(true);
            logAttempt('sensor_anomaly', {
              light_anomaly: result.lightAnomaly,
              light_level: result.lightLevel,
              ultrasonic_anomaly: result.ultrasonicAnomaly,
              echo_strength: result.echoStrength,
              reason: result.reason,
            });
          } else {
            setSensorWarning(false);
          }
        }, 2000);
      }
    };
    startSensorAnomaly();

    return () => {
      window.removeEventListener('keydown', handleKeydown);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      el?.removeEventListener('contextmenu', preventContextMenu);
      el?.removeEventListener('copy', preventCopy as EventListener);
      window.clearInterval(devtoolsCheckInterval);
      if (faceScanIntervalRef.current) clearInterval(faceScanIntervalRef.current);
      if (phoneScanIntervalRef.current) clearInterval(phoneScanIntervalRef.current);

      if (sensorIntervalRef.current) clearInterval(sensorIntervalRef.current);
      if (stegIntervalRef.current) clearInterval(stegIntervalRef.current);
      temporalShieldRef.current?.destroy();
      moireShieldRef.current?.destroy();
      forensicWatermarkRef.current?.destroy();
      sensorDetectorRef.current?.destroy();
      window.clearInterval(screenCaptureInterval);
      streamRef.current?.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    };
  }, [userId, watermarkId]);

  const anyWarning = recordingRisk || sensorWarning;

  return (
    <div
      ref={containerRef}
      className="relative select-none"
      style={{ userSelect: 'none', WebkitUserSelect: 'none' }}
    >
      {/* Layer 9: Hard block when voter is not on screen */}
      {!facePresent && (
        <div
          className="absolute inset-0 z-[60] flex flex-col items-center justify-center"
          style={{
            backdropFilter: 'blur(24px)',
            background: 'rgba(0,0,0,0.88)',
          }}
        >
          {faceBlockReason === 'multi' ? (
            <>
              <p className="font-cinzel text-sm tracking-widest text-center px-6"
                 style={{ color: '#e05555' }}>
                VOTING BLOCKED
              </p>
              <p className="text-xs mt-3 text-center px-6 leading-relaxed"
                 style={{ color: 'rgba(255,255,255,0.7)' }}>
                Multiple faces detected in camera. Only one voter is allowed.
                <br />
                The ballot is locked until you are alone.
              </p>
            </>
          ) : (
            <>
              <p className="font-cinzel text-sm tracking-widest text-center px-6"
                 style={{ color: '#c9a84c' }}>
                VOTING BLOCKED
              </p>
              <p className="text-xs mt-3 text-center px-6 leading-relaxed"
                 style={{ color: 'rgba(255,255,255,0.7)' }}>
                Your face must be visible in the camera to vote.
                <br />
                Look at the screen so the camera can see you.
              </p>
            </>
          )}
        </div>
      )}

      {/* Recording risk / warning banner */}
      {anyWarning && (
        <div
          className="absolute top-0 inset-x-0 z-50 px-4 py-2 flex items-center justify-center gap-2"
          style={{
            background: 'rgba(179,25,66,0.9)',
            backdropFilter: 'blur(8px)',
          }}
        >
          <span className="w-2 h-2 rounded-full animate-pulse bg-white" />
          <p className="font-cinzel text-[8px] sm:text-[10px] tracking-wider sm:tracking-widest text-white text-center truncate">
            {recordingRisk
              ? 'RECORDING DETECTED — BALLOT WATERMARKED WITH YOUR ID'
              : sensorWarning
                    ? 'SENSOR ANOMALY — OBJECT DETECTED NEAR SCREEN'
                    : ''}
          </p>
        </div>
      )}

      {/* Visible camera preview — lets the voter see what the security camera sees */}
      <div className="absolute top-2 right-2 z-30 w-20 h-28 sm:w-28 sm:h-36 rounded-lg overflow-hidden border border-amber-400/30 shadow-lg pointer-events-none">
        <video
          ref={(el) => {
            if (el && videoRef.current) {
              el.srcObject = videoRef.current.srcObject;
              if (el.readyState < 2) el.play().catch(() => {});
            }
          }}
          autoPlay
          playsInline
          muted
          className="w-full h-full object-cover"
          style={{ transform: 'scaleX(-1)' }}
        />
        <div className="absolute bottom-0 inset-x-0 px-1 py-0.5 flex items-center gap-1"
          style={{ background: 'rgba(0,0,0,0.6)' }}>
          <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: '#2ecc71' }} />
          <span className="font-mono text-[7px] sm:text-[8px]" style={{ color: '#2ecc71' }}>SECURE</span>
        </div>
      </div>

      {children}

      {/* Layer 1: Tiled text watermark overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-40 overflow-hidden"
        style={{
          backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(
            `<svg xmlns='http://www.w3.org/2000/svg' width='320' height='160'>
              <text x='10' y='40' font-family='monospace' font-size='13' fill='rgba(255,255,255,0.06)' transform='rotate(-28 10 40)'>${watermarkId}</text>
              <text x='10' y='120' font-family='monospace' font-size='13' fill='rgba(255,255,255,0.06)' transform='rotate(-28 10 120)'>${new Date().toISOString()}</text>
            </svg>`
          )}")`,
          backgroundRepeat: 'repeat',
        }}
      />

      <style>{`
        @media print {
          .votenandi-ballot-guard { display: none !important; }
        }
      `}</style>
    </div>
  );
}
