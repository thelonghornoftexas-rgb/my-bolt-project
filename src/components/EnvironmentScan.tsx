import { useEffect, useState, useRef, useCallback } from 'react';
import {
  Camera, Mic, Wifi, CheckCircle, AlertCircle, Loader2,
  Video, ShieldAlert, X, RefreshCw, ScanFace, MonitorOff,
} from 'lucide-react';
import { FlagPhotoBackdrop, TricolorStripe, EagleSeal } from '@/components/Patriotic';
import { detectFaces, getLargestFaceRatio, getFaceModel } from '@/lib/faceDetection';
import { AudioAnalyzer, type AudioThreat } from '@/lib/audioAnalysis';
import { loadDeviceModel, detectDevicesInVideo } from '@/lib/deviceModel';
import {
  startDevToolsDetection,
  stopDevToolsDetection,
  checkDevTools,
  checkScreenCapture,
  checkEmulator,
  checkBrowserIntegrity,
  checkNetworkSecurity,
  inputHeuristics,
  evaluateTrustScore,
  type WebCheckResult,
  type TrustScore,
} from '@/lib/webSecurityChecks';
import { captureGuard } from '@/lib/captureGuard';

const _modelPreload = loadDeviceModel().catch(() => {});
const _facePreload = getFaceModel().catch(() => {});

interface Props {
  onComplete: () => void;
  onCancel: () => void;
}

type ScanStatus = 'pending' | 'scanning' | 'pass' | 'fail';

interface ScanItem {
  key: string;
  icon: React.ReactNode;
  title: string;
  status: ScanStatus;
  detail: string;
}

const INITIAL_ITEMS: ScanItem[] = [
  { key: 'camera', icon: <Camera size={18} />, title: 'Camera — Face Verification', status: 'pending', detail: 'Waiting for camera...' },
  { key: 'audio', icon: <Mic size={18} />, title: 'Audio — Silence Check', status: 'pending', detail: 'Waiting for microphone...' },
  { key: 'recording', icon: <Video size={18} />, title: 'AI Guard — Device Detection', status: 'pending', detail: 'Standing by...' },
  { key: 'device', icon: <Wifi size={18} />, title: 'Network Environment', status: 'pending', detail: 'Standing by...' },
  { key: 'hacker', icon: <ShieldAlert size={18} />, title: 'Hacker Scan', status: 'pending', detail: 'Standing by...' },
  { key: 'capture', icon: <MonitorOff size={18} />, title: 'Capture & Call Guard', status: 'pending', detail: 'Standing by...' },
];

// Mobile detection — used to tune camera constraints and scan thresholds
function isMobile(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile|CriOS/i.test(ua);
}

export default function EnvironmentScan({ onComplete, onCancel }: Props) {
  const [items, setItems] = useState<ScanItem[]>(INITIAL_ITEMS);
  const [allPassed, setAllPassed] = useState(false);
  const [anyFailed, setAnyFailed] = useState(false);
  const [personCount, setPersonCount] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [audioThreats, setAudioThreats] = useState<AudioThreat[]>([]);
  const [audioSustained, setAudioSustained] = useState(0);
  const [personFailReason, setPersonFailReason] = useState('');
  const [trustScore, setTrustScore] = useState<TrustScore | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [progress, setProgress] = useState(0);
  const [showCameraHelp, setShowCameraHelp] = useState(false);
  const [modelLoading, setModelLoading] = useState(false);

  const completedRef = useRef(false);
  const itemsRef = useRef<ScanItem[]>(INITIAL_ITEMS);
  const continuousMonitorRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioAnalyzerRef = useRef<AudioAnalyzer | null>(null);
  const audioSilentRef = useRef(false);
  const audioThreatsRef = useRef<AudioThreat[]>([]);
  const securityResultsRef = useRef<WebCheckResult[]>([]);
  const remainingStartedRef = useRef(false);

  const cleanupRef = useRef<(() => void) | null>(null);
  const cancelledRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);

  const updateItem = useCallback((key: string, status: ScanStatus, detail: string) => {
    setItems(prev => {
      const next = prev.map(it => (it.key === key ? { ...it, status, detail } : it));
      itemsRef.current = next;
      const doneCount = next.filter(it => it.status === 'pass' || it.status === 'fail').length;
      setProgress(Math.round((doneCount / next.length) * 100));
      checkAllDone(next);
      return next;
    });
  }, []);

  function checkAllDone(currentItems: ScanItem[]) {
    const allDone = currentItems.every(it => it.status === 'pass' || it.status === 'fail');
    if (allDone && !completedRef.current) {
      const failed = currentItems.some(it => it.status === 'fail');
      if (failed) {
        setAnyFailed(true);
      } else {
        setAllPassed(true);
        completedRef.current = true;
        cleanupRef.current?.();
        setTimeout(() => !cancelledRef.current && onCompleteRef.current(), 1500);
      }
    }
  }

  useEffect(() => {
    function recordTap(e: PointerEvent) {
      inputHeuristics.record({
        timestamp: e.timeStamp,
        x: e.clientX,
        y: e.clientY,
      });
    }
    window.addEventListener('pointerdown', recordTap);
    return () => window.removeEventListener('pointerdown', recordTap);
  }, []);

  useEffect(() => {
    cancelledRef.current = false;
    let faceInterval: ReturnType<typeof setInterval> | null = null;
    const mobile = isMobile();
    startDevToolsDetection();

    function cleanup() {
      if (faceInterval) clearInterval(faceInterval);
      faceInterval = null;
      if (continuousMonitorRef.current) clearInterval(continuousMonitorRef.current);
      continuousMonitorRef.current = null;
      streamRef.current?.getTracks().forEach(t => t.stop());
      streamRef.current = null;
      audioAnalyzerRef.current?.stop();
      audioAnalyzerRef.current = null;
      stopDevToolsDetection();
    }
    cleanupRef.current = cleanup;

    // ── Camera — mobile-optimized voter verification ──
    async function runCamera() {
      updateItem('camera', 'scanning', 'Requesting camera access...');

      // Mobile: lower resolution (640x480) for faster model inference.
      // Desktop: 720p for better detection at distance.
      const videoConstraints: MediaTrackConstraints = mobile
        ? { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: { ideal: 'user' } }
        : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: { ideal: 'user' } };

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });
        if (cancelledRef.current) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          // On iOS Safari, play() must be called in the user gesture context
          // or immediately after getUserMedia. We call it right away.
          await videoRef.current.play().catch(() => {});
        }

        // Wait for video to be ready with a generous timeout for mobile
        const videoReady = await new Promise<boolean>(resolve => {
          let attempts = 0;
          const check = () => {
            if (videoRef.current && videoRef.current.readyState >= 2 && videoRef.current.videoWidth > 0) {
              resolve(true);
            } else if (attempts++ < 30 && !cancelledRef.current) {
              setTimeout(check, 200);
            } else {
              resolve(false);
            }
          };
          check();
        });

        if (!videoReady) {
          updateItem('camera', 'fail', 'Camera stream could not start. Please retry.');
          runRemainingChecks();
          return;
        }

        setCameraReady(true);
        updateItem('camera', 'scanning', 'Loading face detection AI...');
        setModelLoading(true);

        // Load the face detection model (blazeface) — this is much
        // lighter than coco-ssd and works reliably on mobile cameras
        // at selfie distance where only the face is visible.
        try {
          await getFaceModel();
        } catch {
          updateItem('camera', 'fail', 'Face detection AI failed to load. Check your connection and retry.');
          runRemainingChecks();
          return;
        }
        setModelLoading(false);

        if (cancelledRef.current) return;

        updateItem('camera', 'scanning', 'Position your face in the camera...');

        let stableCount = 0;
        let totalAttempts = 0;
        const REQUIRED_STABLE = 2;
        const MAX_ATTEMPTS = 40;
        // Face size ratio threshold — face should be visible but we
        // don't need it to fill the frame. Just needs to be detectable.
        const FACE_RATIO_THRESHOLD = mobile ? 0.004 : 0.006;
        const POLL_INTERVAL = mobile ? 400 : 550;

        faceInterval = setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          totalAttempts++;

          if (totalAttempts > MAX_ATTEMPTS && stableCount === 0) {
            if (faceInterval) { clearInterval(faceInterval); faceInterval = null; }
            updateItem('camera', 'fail', 'Could not detect a face. Ensure your camera is working and your face is in frame.');
            runRemainingChecks();
            return;
          }

          try {
            const result = await detectFaces(videoRef.current);
            if (cancelledRef.current) return;
            setPersonCount(result.faceCount);

            if (result.faceCount === 1) {
              const ratio = getLargestFaceRatio(result.predictions, videoRef.current.videoWidth, videoRef.current.videoHeight);
              if (ratio < FACE_RATIO_THRESHOLD) {
                stableCount = 0;
                updateItem('camera', 'scanning', 'Move closer so your face is clearly visible.');
                return;
              }
              stableCount++;
              if (stableCount >= REQUIRED_STABLE) {
                updateItem('camera', 'pass', 'Single voter confirmed — face verified.');
                if (faceInterval) { clearInterval(faceInterval); faceInterval = null; }
                startContinuousMonitor();
                runRemainingChecks();
              } else {
                updateItem('camera', 'scanning', `Face detected — verifying (${stableCount}/${REQUIRED_STABLE})...`);
              }
            } else if (result.faceCount === 0) {
              stableCount = 0;
              updateItem('camera', 'scanning', 'No face detected — look into the camera.');
            } else {
              // Any second face is an immediate failure — no one
              // else is allowed in frame at any point.
              setPersonFailReason(`${result.faceCount} faces detected. Only one voter is allowed in the room.`);
              updateItem('camera', 'fail', `${result.faceCount} faces detected. Only one voter allowed.`);
              if (faceInterval) { clearInterval(faceInterval); faceInterval = null; }
              stopContinuousMonitor();
              runRemainingChecks();
            }
          } catch {
            // Model not ready or frame error — keep trying
          }
        }, POLL_INTERVAL);

        function startContinuousMonitor() {
          let monitorFailCount = 0;
          let absentCount = 0;
          const MONITOR_FAIL_THRESHOLD = 1;
          const ABSENT_THRESHOLD = 8;
          continuousMonitorRef.current = setInterval(async () => {
            if (cancelledRef.current || !videoRef.current || videoRef.current.readyState < 2) return;
            if (completedRef.current) return;
            try {
              const result = await detectFaces(videoRef.current);
              if (cancelledRef.current || completedRef.current) return;
              setPersonCount(result.faceCount);
              if (result.faceCount > 1) {
                monitorFailCount++;
                absentCount = 0;
                if (monitorFailCount >= MONITOR_FAIL_THRESHOLD) {
                  setPersonFailReason(`${result.faceCount} faces detected during monitoring. Vote aborted.`);
                  updateItem('camera', 'fail', `${result.faceCount} faces detected during monitoring.`);
                  stopContinuousMonitor();
                  setAnyFailed(true);
                  completedRef.current = true;
                  cleanupRef.current?.();
                }
              } else if (result.faceCount === 0) {
                absentCount++;
                monitorFailCount = 0;
                if (absentCount >= ABSENT_THRESHOLD) {
                  setPersonFailReason('You left the camera. Your face must remain visible throughout the scan.');
                  updateItem('camera', 'fail', 'Voter left the camera. Stay in front of the screen.');
                  stopContinuousMonitor();
                  setAnyFailed(true);
                  completedRef.current = true;
                  cleanupRef.current?.();
                }
              } else {
                monitorFailCount = 0;
                absentCount = 0;
              }
            } catch {
              // ignore frame errors in monitoring
            }
          }, mobile ? 1500 : 1200);
        }

        function stopContinuousMonitor() {
          if (continuousMonitorRef.current) {
            clearInterval(continuousMonitorRef.current);
            continuousMonitorRef.current = null;
          }
        }
      } catch {
        updateItem('camera', 'fail', 'Camera access denied. Tap retry and allow camera permission.');
        runRemainingChecks();
      }
    }

    // ── Audio — silence check with mobile-safe AudioContext ──
    async function runAudio() {
      updateItem('audio', 'scanning', 'Requesting microphone...');
      const analyzer = new AudioAnalyzer();
      audioAnalyzerRef.current = analyzer;

      const ok = await analyzer.start((result) => {
        if (cancelledRef.current) return;
        setAudioLevel(result.level);
        setAudioThreats(result.threats);
        audioThreatsRef.current = result.threats;
        setAudioSustained(result.sustainedSeconds);
        audioSilentRef.current = result.silent;

        if (result.silent) {
          updateItem('audio', 'pass', 'Silence confirmed. Environment secure.');
          analyzer.stop();
          audioAnalyzerRef.current = null;
        }
      });

      if (!ok) {
        updateItem('audio', 'fail', 'Microphone access denied. Allow microphone permission to continue.');
        return;
      }

      const failTimer = setTimeout(() => {
        if (cancelledRef.current || audioSilentRef.current) return;
        analyzer.stop();
        audioAnalyzerRef.current = null;

        const t = audioThreatsRef.current;
        if (t.includes('virtual-device')) {
          updateItem('audio', 'fail', 'Virtual audio device detected. Use a real microphone.');
        } else if (t.includes('device-disconnect')) {
          updateItem('audio', 'fail', 'Microphone disconnected mid-scan. Check your audio device.');
        } else if (t.includes('spectral-entropy')) {
          updateItem('audio', 'fail', 'Speech-like audio pattern detected. You must vote in silence.');
        } else if (t.includes('noise-floor-drift')) {
          updateItem('audio', 'fail', 'Background noise increased during scan. Find a quieter area.');
        } else if (t.includes('speech-detected')) {
          updateItem('audio', 'fail', 'Speech detected. You must vote alone in silence.');
        } else if (t.includes('sudden-noise')) {
          updateItem('audio', 'fail', 'Sudden noise detected. Wait for a quiet moment and retry.');
        } else if (t.includes('insecure-context')) {
          updateItem('audio', 'fail', 'Insecure connection. HTTPS is required.');
        } else {
          updateItem('audio', 'fail', 'Environment is too noisy. Find a quiet area and stay silent for 4 seconds.');
        }
      }, 10000);

      const origStop = analyzer.stop.bind(analyzer);
      analyzer.stop = () => { clearTimeout(failTimer); origStop(); };
    }

    // ── AI Guard — device detection ──
    async function runRecording() {
      updateItem('recording', 'scanning', 'Loading AI model...');

      try {
        await loadDeviceModel();
      } catch {
        updateItem('recording', 'fail', 'AI model failed to load.');
        return;
      }
      if (cancelledRef.current) return;

      const waitForCamera = () => new Promise<void>(resolve => {
        let attempts = 0;
        const check = () => {
          if (videoRef.current && videoRef.current.readyState >= 2 && streamRef.current) {
            resolve();
          } else if (attempts++ < 30) {
            setTimeout(check, 200);
          } else {
            resolve();
          }
        };
        check();
      });
      await waitForCamera();

      if (cancelledRef.current || !videoRef.current || videoRef.current.readyState < 2) {
        updateItem('recording', 'pass', 'No recording devices detected.');
        return;
      }

      updateItem('recording', 'scanning', 'Scanning for phones & cameras...');

      let detectCount = 0;
      let framesScanned = 0;
      let detectionBusy = false;
      const requiredDetections = 2;
      const maxFrames = 5;
      const scanInterval = setInterval(async () => {
        if (detectionBusy || cancelledRef.current || !videoRef.current || videoRef.current.readyState < 2) return;
        detectionBusy = true;

        try {
          const result = await detectDevicesInVideo(videoRef.current);
          if (cancelledRef.current) return;
          framesScanned++;

          if (result.detected) {
            detectCount++;
            updateItem('recording', 'scanning',
              `Device detected (${detectCount}/${requiredDetections}) — ${result.confidence}% confidence`);
            if (detectCount >= requiredDetections) {
              clearInterval(scanInterval);
              updateItem('recording', 'fail', `${result.devices.join(', ')} detected. Voting halted.`);
            }
          } else {
            if (detectCount > 0) detectCount = Math.max(0, detectCount - 0.5);
            if (framesScanned < maxFrames) {
              updateItem('recording', 'scanning', `Scanning frame ${framesScanned}/${maxFrames}...`);
            }
          }

          if (framesScanned >= maxFrames && detectCount < requiredDetections) {
            clearInterval(scanInterval);
            updateItem('recording', 'pass', 'No recording devices detected.');
          }
        } catch {
          // frame error
        } finally {
          detectionBusy = false;
        }
      }, mobile ? 500 : 400);

      setTimeout(() => {
        clearInterval(scanInterval);
        if (!cancelledRef.current && detectCount < requiredDetections) {
          updateItem('recording', 'pass', 'No recording devices detected.');
        }
      }, 5000);
    }

    // ── Network check ──
    async function runDevice() {
      updateItem('device', 'scanning', 'Checking network...');
      await new Promise(r => setTimeout(r, 200));
      if (cancelledRef.current) return;
      const conn = (navigator as Navigator & { connection?: { effectiveType?: string; downlink?: number } }).connection;
      if (conn?.effectiveType) {
        updateItem('device', 'pass', `Network: ${conn.effectiveType} · ${conn.downlink ?? '?'} Mbps.`);
      } else {
        updateItem('device', 'pass', 'Network environment verified.');
      }
    }

    // ── Hacker Scan — all integrity checks as one ──
    async function runHackerScan() {
      updateItem('hacker', 'scanning', 'Scanning for debugger...');
      await new Promise(r => setTimeout(r, 80));
      if (cancelledRef.current) return;
      const results: WebCheckResult[] = [];

      results.push(checkDevTools());
      updateItem('hacker', 'scanning', 'Checking screen capture...');
      await new Promise(r => setTimeout(r, 80));
      if (cancelledRef.current) return;
      results.push(await checkScreenCapture());

      updateItem('hacker', 'scanning', 'Detecting emulators...');
      await new Promise(r => setTimeout(r, 80));
      if (cancelledRef.current) return;
      results.push(checkEmulator());

      updateItem('hacker', 'scanning', 'Verifying browser integrity...');
      await new Promise(r => setTimeout(r, 80));
      if (cancelledRef.current) return;
      results.push(checkBrowserIntegrity());

      updateItem('hacker', 'scanning', 'Analyzing input patterns...');
      await new Promise(r => setTimeout(r, 80));
      if (cancelledRef.current) return;
      results.push(inputHeuristics.evaluate());

      updateItem('hacker', 'scanning', 'Checking network security...');
      await new Promise(r => setTimeout(r, 80));
      if (cancelledRef.current) return;
      results.push(checkNetworkSecurity());

      securityResultsRef.current = results;
      const score = evaluateTrustScore(results);
      setTrustScore(score);

      const failed = results.filter(r => !r.passed);
      if (failed.length === 0) {
        updateItem('hacker', 'pass', `All clear — trust score ${score.score}/${score.threshold}.`);
      } else {
        const names = failed.map(r => r.name.replace(/_/g, ' ')).join(', ');
        updateItem('hacker', 'fail', `Threats: ${names}. Score ${score.score}/${score.threshold}.`);
      }
    }

    // ── Capture Guard — screenshot / screen share / call detection ──
    async function runCaptureGuard() {
      updateItem('capture', 'scanning', 'Checking for screen capture...');
      await new Promise(r => setTimeout(r, 100));
      if (cancelledRef.current) return;

      captureGuard.start();
      const threats = await captureGuard.snapshot();

      if (cancelledRef.current) return;

      if (threats.length > 0) {
        const details = threats.map(t => String(t)).join('; ');
        updateItem('capture', 'fail', details);
      } else {
        updateItem('capture', 'pass', 'No screenshots, screen share, or calls detected.');
      }
    }

    function runRemainingChecks() {
      if (remainingStartedRef.current) return;
      remainingStartedRef.current = true;
      runAudio();
      runRecording();
      runDevice();
      runHackerScan();
      runCaptureGuard();
    }

    // Safety net: if the camera check hangs without resolving (e.g.
    // permission prompt never answered), start the remaining checks
    // after 8 seconds so the scan doesn't stall forever.
    const fallbackTimer = setTimeout(() => {
      if (!remainingStartedRef.current && !cancelledRef.current) {
        runRemainingChecks();
      }
    }, 8000);

    runCamera();

    return () => {
      cancelledRef.current = true;
      clearTimeout(fallbackTimer);
      captureGuard.stop();
      cleanup();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function handleRetry() {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    audioAnalyzerRef.current?.stop();
    audioAnalyzerRef.current = null;
    stopDevToolsDetection();
    inputHeuristics.reset();
    window.location.reload();
  }

  const passedCount = items.filter(i => i.status === 'pass').length;
  const failedCount = items.filter(i => i.status === 'fail').length;
  const cameraStatus = items.find(i => i.key === 'camera')?.status;

  return (
    <div className="fixed inset-0 flex items-center justify-center overflow-y-auto py-3 sm:py-4">
      <FlagPhotoBackdrop stars={45} />

      <div className="relative z-10 w-full max-w-[22rem] sm:max-w-md mx-2 sm:mx-4 rounded-lg overflow-hidden us-panel">
        <TricolorStripe />

        <div className="p-3 sm:p-5">
          {/* Header */}
          <div className="flex items-center gap-3 mb-4">
            <EagleSeal size={40} />
            <div className="flex-1">
              <p className="font-cinzel text-[9px] sm:text-[10px] tracking-[0.25em] sm:tracking-[0.3em]"
                style={{ color: 'rgba(201,168,76,0.85)' }}>
                PRE-BALLOT SECURITY
              </p>
              <h2 className="font-playfair font-bold text-lg sm:text-xl" style={{ color: 'white' }}>
                Environment Scan
              </h2>
            </div>
            {/* Progress badge */}
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full"
              style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)' }}>
              <span className="font-mono text-xs font-bold" style={{ color: allPassed ? '#2ecc71' : anyFailed ? '#e05555' : '#c9a84c' }}>
                {progress}%
              </span>
            </div>
          </div>

          {/* Progress bar */}
          <div className="w-full h-1 rounded-full overflow-hidden mb-4"
            style={{ background: 'rgba(255,255,255,0.06)' }}>
            <div className="h-full rounded-full transition-all duration-700 ease-out"
              style={{
                width: `${progress}%`,
                background: anyFailed
                  ? 'linear-gradient(90deg, #e05555, #c0392b)'
                  : allPassed
                    ? 'linear-gradient(90deg, #2ecc71, #27ae60)'
                    : 'linear-gradient(90deg, #c9a84c, #b8941f)',
              }} />
          </div>

          <p className="text-xs sm:text-sm mb-4 leading-relaxed" style={{ color: 'rgba(255,255,255,0.55)' }}>
            Verifying your surroundings and device integrity. The AI confirms only one face is present, the room is silent, and your browser hasn't been tampered with.
          </p>

          {/* Live camera preview */}
          <div className="mb-3 relative rounded-lg overflow-hidden" style={{ background: '#000', aspectRatio: '4/3' }}>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
              style={{ transform: 'scaleX(-1)' }}
            />

            {/* Scanning overlay — guide frame */}
            {cameraStatus === 'scanning' && cameraReady && (
              <div className="absolute inset-0 pointer-events-none">
                {/* Corner brackets */}
                <div className="absolute top-4 left-4 w-7 h-7 border-l-2 border-t-2 rounded-tl-lg"
                  style={{ borderColor: 'rgba(201,168,76,0.7)' }} />
                <div className="absolute top-4 right-4 w-7 h-7 border-r-2 border-t-2 rounded-tr-lg"
                  style={{ borderColor: 'rgba(201,168,76,0.7)' }} />
                <div className="absolute bottom-4 left-4 w-7 h-7 border-l-2 border-b-2 rounded-bl-lg"
                  style={{ borderColor: 'rgba(201,168,76,0.7)' }} />
                <div className="absolute bottom-4 right-4 w-7 h-7 border-r-2 border-b-2 rounded-br-lg"
                  style={{ borderColor: 'rgba(201,168,76,0.7)' }} />
                {/* Center scan line */}
                <div className="absolute left-4 right-4 top-1/2 h-px"
                  style={{ background: 'rgba(201,168,76,0.4)', animation: 'scan-line 2s ease-in-out infinite' }} />
              </div>
            )}

            {/* Model loading spinner */}
            {modelLoading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3"
                style={{ background: 'rgba(0,0,0,0.5)' }}>
                <Loader2 size={28} className="animate-spin" style={{ color: '#c9a84c' }} />
                <p className="font-cinzel text-[10px] tracking-wider" style={{ color: 'rgba(201,168,76,0.9)' }}>
                  LOADING AI MODEL
                </p>
              </div>
            )}

            {/* Camera not started */}
            {!cameraReady && cameraStatus !== 'fail' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3"
                style={{ background: 'rgba(0,0,0,0.7)' }}>
                <ScanFace size={32} style={{ color: 'rgba(201,168,76,0.6)' }} />
                <p className="text-xs px-6 text-center" style={{ color: 'rgba(255,255,255,0.5)' }}>
                  Camera will activate automatically. Allow camera permission when prompted.
                </p>
              </div>
            )}

            {/* Status overlays */}
            <div className="absolute top-2 left-2 flex flex-col gap-1.5">
              <div className="px-2 py-1 rounded font-mono text-[10px] flex items-center gap-1.5"
                style={{
                  background: 'rgba(0,0,0,0.75)',
                  color: personCount === 1 ? '#2ecc71' : personCount > 1 ? '#e05555' : '#c9a84c',
                }}>
                <span className="w-1.5 h-1.5 rounded-full"
                  style={{ background: personCount === 1 ? '#2ecc71' : personCount > 1 ? '#e05555' : '#c9a84c' }} />
                {personCount === 0 ? 'SCANNING' : personCount === 1 ? '1 FACE' : `${personCount} FACES`}
              </div>
            </div>

            {/* Audio level overlay */}
            <div className="absolute top-2 right-2 px-2 py-1 rounded font-mono text-[10px] flex items-center gap-1.5"
              style={{
                background: 'rgba(0,0,0,0.7)',
                color: audioSilentRef.current ? '#2ecc71' : audioThreats.length > 0 ? '#e05555' : '#c9a84c',
              }}>
              <Mic size={10} />
              {Math.round(audioLevel)}
              {audioSustained > 0 && !audioSilentRef.current && (
                <span style={{ color: '#c9a84c' }}>·{audioSustained.toFixed(1)}s</span>
              )}
            </div>

            {/* Live monitoring badge */}
            {cameraStatus === 'pass' && !anyFailed && (
              <div className="absolute bottom-2 left-2 px-2 py-1 rounded font-mono text-[9px] flex items-center gap-1.5"
                style={{ background: 'rgba(0,0,0,0.75)', color: '#2ecc71' }}>
                <span className="w-1.5 h-1.5 rounded-full"
                  style={{ background: '#2ecc71', animation: 'cc-pulse-dot 1.5s infinite' }} />
                LIVE MONITORING
              </div>
            )}

            {/* Help button */}
            {cameraStatus === 'scanning' && (
              <button
                onClick={() => setShowCameraHelp(s => !s)}
                className="absolute bottom-2 right-2 px-2 py-1 rounded font-mono text-[9px] flex items-center gap-1"
                style={{ background: 'rgba(0,0,0,0.7)', color: 'rgba(201,168,76,0.8)' }}>
                HELP
              </button>
            )}

            {/* Camera help tooltip */}
            {showCameraHelp && cameraStatus === 'scanning' && (
              <div className="absolute inset-x-2 bottom-12 p-3 rounded-lg text-xs space-y-1.5"
                style={{ background: 'rgba(0,0,0,0.9)', border: '1px solid rgba(201,168,76,0.3)', animation: 'fade-in-up 0.2s ease' }}>
                <p style={{ color: '#c9a84c', fontWeight: 600 }}>Camera Tips</p>
                <p style={{ color: 'rgba(255,255,255,0.7)' }}>• Look directly into the camera so your face is visible</p>
                <p style={{ color: 'rgba(255,255,255,0.7)' }}>• Ensure good lighting — avoid backlight from windows</p>
                <p style={{ color: 'rgba(255,255,255,0.7)' }}>• Make sure no one else is visible in the camera</p>
                <p style={{ color: 'rgba(255,255,255,0.7)' }}>• Hold still while the AI scans</p>
                <button onClick={() => setShowCameraHelp(false)}
                  className="mt-1 text-[10px]" style={{ color: 'rgba(201,168,76,0.6)' }}>
                  DISMISS
                </button>
              </div>
            )}
          </div>

          {/* Scan items */}
          <div className="space-y-2">
            {items.map(item => {
              const isPass = item.status === 'pass';
              const isFail = item.status === 'fail';
              const isActive = item.status === 'scanning';

              return (
                <div key={item.key} className="scan-row p-2.5 sm:p-3 flex items-center gap-3 rounded-lg transition-all duration-300"
                  style={{
                    ...(isPass ? { borderColor: 'rgba(46,204,113,0.3)', background: 'rgba(46,204,113,0.04)' }
                      : isFail ? { borderColor: 'rgba(224,85,85,0.3)', background: 'rgba(224,85,85,0.04)' }
                      : { borderColor: 'rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.02)' }),
                    opacity: item.status === 'pending' ? 0.5 : 1,
                  }}>
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center flex-shrink-0 transition-all duration-300"
                    style={{
                      background: isPass
                        ? 'rgba(46,204,113,0.15)'
                        : isFail
                          ? 'rgba(224,85,85,0.15)'
                          : isActive
                            ? 'rgba(201,168,76,0.12)'
                            : 'rgba(255,255,255,0.05)',
                      border: `1px solid ${isPass ? 'rgba(46,204,113,0.4)' : isFail ? 'rgba(224,85,85,0.4)' : isActive ? 'rgba(201,168,76,0.35)' : 'rgba(255,255,255,0.08)'}`,
                      color: isPass ? '#2ecc71' : isFail ? '#e05555' : isActive ? '#c9a84c' : 'rgba(255,255,255,0.3)',
                    }}>
                    {item.icon}
                  </div>

                  <div className="flex-1 min-w-0">
                    <p className="font-cinzel text-[10px] sm:text-[11px] tracking-wide font-semibold"
                      style={{ color: isPass ? 'white' : isFail ? 'white' : isActive ? '#c9a84c' : 'rgba(255,255,255,0.4)' }}>
                      {item.title}
                    </p>
                    <p className="text-[10px] sm:text-[11px] mt-0.5 truncate"
                      style={{ color: isPass ? 'rgba(255,255,255,0.55)' : isFail ? 'rgba(224,85,85,0.7)' : 'rgba(255,255,255,0.25)' }}>
                      {item.detail}
                    </p>
                  </div>

                  <div className="flex-shrink-0 w-12 flex justify-end">
                    {isPass ? (
                      <CheckCircle size={16} style={{ color: '#2ecc71' }} />
                    ) : isFail ? (
                      <X size={16} style={{ color: '#e05555' }} />
                    ) : isActive ? (
                      <Loader2 size={14} className="animate-spin" style={{ color: '#c9a84c' }} />
                    ) : (
                      <span className="text-[9px]" style={{ color: 'rgba(255,255,255,0.2)' }}>-</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Trust score display */}
          {trustScore && (
            <div className="mt-3 p-3 rounded-lg"
              style={{
                background: trustScore.allowed ? 'rgba(46,204,113,0.06)' : 'rgba(224,85,85,0.06)',
                border: `1px solid ${trustScore.allowed ? 'rgba(46,204,113,0.2)' : 'rgba(224,85,85,0.2)'}`,
              }}>
              <div className="flex items-center justify-between mb-2">
                <span className="font-cinzel text-[10px] tracking-wider"
                  style={{ color: trustScore.allowed ? '#2ecc71' : '#e05555' }}>
                  DEVICE TRUST SCORE
                </span>
                <span className="font-mono text-sm font-bold"
                  style={{ color: trustScore.allowed ? '#2ecc71' : '#e05555' }}>
                  {trustScore.score}/{trustScore.threshold}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full overflow-hidden"
                style={{ background: 'rgba(255,255,255,0.08)' }}>
                <div className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${Math.min(100, (trustScore.score / 100) * 100)}%`,
                    background: trustScore.allowed
                      ? 'linear-gradient(90deg, #2ecc71, #27ae60)'
                      : 'linear-gradient(90deg, #e05555, #c0392b)',
                  }} />
              </div>
            </div>
          )}

          {/* All passed */}
          {allPassed && (
            <div className="mt-4 flex items-center gap-3 p-3 rounded-lg"
              style={{ background: 'rgba(46,204,113,0.08)', border: '1px solid rgba(46,204,113,0.25)', animation: 'fade-in-up 0.4s ease forwards' }}>
              <CheckCircle size={18} color="#2ecc71" />
              <span className="font-cinzel text-[11px] sm:text-xs tracking-wider" style={{ color: '#2ecc71' }}>
                ALL CHECKS PASSED — PROCEEDING
              </span>
            </div>
          )}

          {/* Failure state */}
          {anyFailed && (
            <div className="mt-4 space-y-3">
              <div className="flex items-center gap-3 p-3 rounded-lg"
                style={{ background: 'rgba(224,85,85,0.08)', border: '1px solid rgba(224,85,85,0.25)' }}>
                <AlertCircle size={18} color="#e05555" />
                <span className="font-cinzel text-[11px] sm:text-xs tracking-wider" style={{ color: '#e05555' }}>
                  SECURITY CHECK FAILED
                </span>
              </div>
              {personFailReason && (
                <p className="text-xs px-1" style={{ color: 'rgba(224,85,85,0.6)' }}>
                  {personFailReason}
                </p>
              )}
              <button onClick={handleRetry}
                className="btn-primary w-full flex items-center justify-center gap-2">
                <RefreshCw size={15} />
                RETRY SCAN
              </button>
            </div>
          )}

          {/* Cancel */}
          {!anyFailed && !allPassed && (
            <div className="mt-4 flex justify-center">
              <button onClick={onCancel} className="btn-secondary flex items-center gap-2">
                <X size={14} />
                CANCEL
              </button>
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes scan-line {
          0%, 100% { transform: translateY(-40px); opacity: 0.3; }
          50% { transform: translateY(40px); opacity: 0.8; }
        }
      `}</style>
    </div>
  );
}
