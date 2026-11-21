import { useEffect, useState, useRef, useCallback } from 'react';
import { Camera, Mic, Wifi, ShieldCheck, ShieldAlert, Radio, Video, Eye, MonitorOff } from 'lucide-react';
import { detectPeople } from '@/lib/poseDetection';
import { detectFaces } from '@/lib/faceDetection';
import { AudioAnalyzer } from '@/lib/audioAnalysis';
import { loadDeviceModel, detectDevicesInVideo } from '@/lib/deviceModel';
import { estimateGaze, GazeAccumulator } from '@/lib/gazeTracking';
import { captureGuard } from '@/lib/captureGuard';

type ScanStatus = 'scanning' | 'pass' | 'fail';

interface ScanState {
  key: string;
  icon: typeof Camera;
  label: string;
  status: ScanStatus;
  detail: string;
}

interface Props {
  active: boolean;
  onFailure?: (failedScanKey: string) => void;
  onGazeWarning?: (direction: string) => void;
}

const FACE_CHECK_INTERVAL_MS_DESKTOP = 400;
const FACE_CHECK_INTERVAL_MS_MOBILE = 600;
const SILENCE_THRESHOLD = 4;
const FACE_DETECTION_GRACE = 2;
const PROXIMITY_GRACE = 2;
const FACE_ABSENT_MS = 4000; // time without a visible face before voting is blocked
const AUDIO_GRACE = 20;
const GAZE_SUSTAIN_THRESHOLD = 5; // frames of sustained looking away before it counts as 1 strike
const GAZE_MAX_STRIKES = 2; // 2 strikes = blocked

export default function SecurityMonitor({ active, onFailure, onGazeWarning }: Props) {
  const [scans, setScans] = useState<ScanState[]>([
    { key: 'camera', icon: Camera, label: 'Body Scan', status: 'scanning', detail: 'Starting...' },
    { key: 'audio', icon: Mic, label: 'Audio', status: 'scanning', detail: 'Starting...' },
    { key: 'network', icon: Wifi, label: 'Network', status: 'scanning', detail: 'Starting...' },
    { key: 'proximity', icon: Radio, label: 'Nearby Device', status: 'scanning', detail: 'Starting...' },
    { key: 'recording', icon: Video, label: 'AI Guard', status: 'scanning', detail: 'Starting...' },
    { key: 'capture', icon: MonitorOff, label: 'Capture Guard', status: 'scanning', detail: 'Starting...' },
    { key: 'gaze', icon: Eye, label: 'Gaze Watch', status: 'pass', detail: 'Disabled' }
  ]);
  const [faceCount, setFaceCount] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [securityBlocked, setSecurityBlocked] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioAnalyzerRef = useRef<AudioAnalyzer | null>(null);
  const faceIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const networkIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const proximityIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingBusyRef = useRef(false);
  const captureGuardDisposeRef = useRef<(() => void) | null>(null);
  const faceAbsentRef = useRef(0);
  const onFailureRef = useRef(onFailure);
  onFailureRef.current = onFailure;
  const faceGraceRef = useRef(0);
  const audioGraceRef = useRef(0);
  const gazeAccumulatorRef = useRef(new GazeAccumulator(GAZE_SUSTAIN_THRESHOLD));
  const gazeStrikesRef = useRef(0);
  const gazeWarningFiredRef = useRef(false);
  const onGazeWarningRef = useRef(onGazeWarning);
  onGazeWarningRef.current = onGazeWarning;
  const blockedRef = useRef(false);

  // Update a scan's status + detail
  const updateScan = useCallback((key: string, status: ScanStatus, detail: string) => {
    setScans(prev => prev.map(s => (s.key === key ? { ...s, status, detail } : s)));
  }, []);

  // Trigger a security breach
  const triggerBlock = useCallback((reason: string, scanKey: string) => {
    if (blockedRef.current) return;
    blockedRef.current = true;
    setSecurityBlocked(true);
    updateScan(scanKey, 'fail', reason);
    setTimeout(() => onFailureRef.current?.(scanKey), 1500);
  }, [updateScan]);

  // Start capture guard — detects screenshots, screen sharing, and active calls/meetings
  const startCaptureGuard = useCallback(() => {
    updateScan('capture', 'pass', 'No capture detected');
    captureGuard.start();
    captureGuardDisposeRef.current = captureGuard.onThreat((threat: { type: string; detail: string; timestamp: number }) => {
      if (blockedRef.current) return;
      const labelMap: Record<string, string> = {
        screenshot: 'Screenshot detected',
        screen_share: 'Screen share detected',
        active_call: 'Active call detected',
        screen_recording: 'Screen recording detected',
      };
      const label = labelMap[threat.type] ?? threat.type;
      updateScan('capture', 'fail', `${label} — ${threat.detail}`);
      const reason = threat.type === 'active_call'
        ? 'Active call or meeting detected — end the call before voting.'
        : threat.type === 'screenshot'
          ? 'Screenshot attempt detected — screen capture is not allowed during voting.'
          : threat.type === 'screen_recording'
            ? 'Screen recording detected — stop recording before voting.'
            : 'Screen sharing detected — stop screen share before voting.';
      triggerBlock(reason, 'capture');
    });
  }, [updateScan, triggerBlock]);
  const startCamera = useCallback(async () => {
    const mobile = /Android|iPhone|iPad|iPod|Mobile|CriOS/i.test(navigator.userAgent || '');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: mobile ? 480 : 640 }, height: { ideal: mobile ? 360 : 480 }, facingMode: 'user' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraReady(true);
      updateScan('camera', 'pass', '1 voter');

      // Continuous face detection + gaze tracking loop
      faceIntervalRef.current = setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        try {
          const result = await detectFaces(videoRef.current);
          setFaceCount(result.faceCount);

          if (result.faceCount === 1) {
            faceGraceRef.current = 0;
            faceAbsentRef.current = 0;
            if (!blockedRef.current) {
              updateScan('camera', 'pass', '1 voter');
            }

            // ── Gaze tracking — disabled (code retained for future use) ──
          } else if (result.faceCount === 0) {
            faceGraceRef.current = 0;
            faceAbsentRef.current += 1;
            const absentMs = faceAbsentRef.current * (mobile ? FACE_CHECK_INTERVAL_MS_MOBILE : FACE_CHECK_INTERVAL_MS_DESKTOP);
            if (absentMs >= FACE_ABSENT_MS) {
              triggerBlock('Voter left the camera — voting blocked. Keep your face in view until your vote is sent.', 'camera');
            } else if (!blockedRef.current) {
              updateScan('camera', 'scanning', 'No face — look at camera');
            }
          } else {
            // 2+ people — start grace countdown
            faceAbsentRef.current = 0;
            faceGraceRef.current += 1;
            updateScan('camera', 'fail', `${result.faceCount} people detected!`);
            if (faceGraceRef.current >= FACE_DETECTION_GRACE) {
              triggerBlock(`${result.faceCount} people detected in camera — voting blocked. Only one voter allowed.`, 'camera');
            }
          }
        } catch {
          // Model not ready, keep going
        }
      }, mobile ? FACE_CHECK_INTERVAL_MS_MOBILE : FACE_CHECK_INTERVAL_MS_DESKTOP);
    } catch {
      updateScan('camera', 'fail', 'Camera denied');
    }
  }, [updateScan, triggerBlock]);

  // Start audio monitoring during voting. Unlike the environment scan which
  // requires sustained silence, the continuous monitor only blocks on actual
  // speech or a truly loud noise — ambient room hum (fans, AC, computer) is
  // normal and should not block voting.
  const startAudio = useCallback(async () => {
    const analyzer = new AudioAnalyzer();
    audioAnalyzerRef.current = analyzer;
    const ok = await analyzer.start((result) => {
      setAudioLevel(result.level);
      if (blockedRef.current) return;

      // Speech, virtual devices, disconnects, and sudden noises are threats.
      // Sustained loud room noise also counts; ordinary background hum does not.
      const realThreats = result.threats.filter(
        t => t === 'speech-detected' || t === 'virtual-device' || t === 'device-disconnect'
          || t === 'sudden-noise' || (t === 'too-loud' && result.level > 40)
      );

      if (realThreats.length === 0) {
        audioGraceRef.current = 0;
        if (result.level > 25) {
          updateScan('audio', 'scanning', `Ambient noise (${Math.round(result.level)}%)`);
        } else {
          updateScan('audio', 'pass', 'Quiet');
        }
      } else {
        audioGraceRef.current += 1;
        updateScan('audio', 'fail', realThreats.join(', '));
        if (audioGraceRef.current >= AUDIO_GRACE) {
          const reason = realThreats.includes('speech-detected')
            ? 'Speech detected — voting blocked. You must vote alone in silence.'
            : realThreats.includes('virtual-device')
              ? 'Virtual audio device detected — voting blocked. Use a real microphone.'
              : 'Microphone disconnected — voting blocked. Check your audio device.';
          triggerBlock(reason, 'audio');
        }
      }
    });
    if (!ok) {
      updateScan('audio', 'fail', 'Mic denied');
    }
  }, [updateScan, triggerBlock]);

  // Start network monitoring
  const startNetwork = useCallback(() => {
    const check = () => {
      const conn = (navigator as Navigator & { connection?: { effectiveType?: string; downlink?: number } }).connection;
      if (conn?.effectiveType) {
        updateScan('network', 'pass', `${conn.effectiveType} · ${conn.downlink ?? '?'}Mbps`);
      } else if (navigator.onLine) {
        updateScan('network', 'pass', 'Online');
      } else {
        updateScan('network', 'fail', 'Offline');
      }
    };
    check();
    networkIntervalRef.current = setInterval(check, 5000);
  }, [updateScan]);

  // Start nearby device scan using Web Bluetooth + Navigator APIs
  const startProximity = useCallback(async () => {
    const nav = navigator as Navigator & {
      bluetooth?: {
        getAvailability?: () => Promise<boolean>;
        requestLEScan?: (options: { acceptAllAdvertisements: boolean }) => Promise<{ stop: () => void; addEventListener: (type: string, cb: (e: { device?: { name?: string; id?: string }; rssi?: number }) => void) => void }>
        getDevices?: () => Promise<Array<{ name?: string; id?: string }>>
      };
    };

    // Accumulator: count of consecutive scan windows with a nearby device.
    // We require PROXIMITY_GRACE consecutive hits before blocking to avoid
    // a single transient false-positive.  But even one strong signal (very
    // close device) triggers immediately.
    let proximityGrace = 0;
    let totalNearbyCount = 0;
    let lastRssi: number | null = null;

    const reportBreaches = (count: number, rssi: number | null) => {
      if (blockedRef.current) return;
      if (count > 0) {
        proximityGrace += 1;
        totalNearbyCount = Math.max(totalNearbyCount, count);
        const detail = `${count} device${count > 1 ? 's' : ''} within 5m${rssi !== null ? ` (${rssi}dBm)` : ''}`;
        updateScan('proximity', 'fail', detail);
        // Very close device (RSSI > -60 ≈ within ~2 m) → block immediately
        // Otherwise require PROXIMITY_GRACE consecutive windows.
        if (rssi !== null && rssi > -60) {
          triggerBlock(`${count} electronic device${count > 1 ? 's' : ''} detected within 2m (signal: ${rssi}dBm) — voting blocked. Remove ALL devices from the area.`, 'proximity');
        } else if (proximityGrace >= PROXIMITY_GRACE) {
          triggerBlock(`${totalNearbyCount} electronic device${totalNearbyCount > 1 ? 's' : ''} detected within 5m — voting blocked. Remove ALL phones, tablets, and electronic devices from the area.`, 'proximity');
        }
      } else {
        proximityGrace = 0;
        totalNearbyCount = 0;
        updateScan('proximity', 'pass', 'No devices nearby (5m)');
      }
    };

    let bluetoothSupported = false;
    try {
      if (nav.bluetooth?.getAvailability) {
        bluetoothSupported = await nav.bluetooth.getAvailability();
      }
    } catch {
      bluetoothSupported = false;
    }

    if (!bluetoothSupported) {
      // No active Bluetooth scanning available. The fallback heuristics
      // (paired devices, battery, network RTT) are not reliable proximity
      // signals — they produce false positives on most devices. The AI
      // camera guard is the primary device detection method when Bluetooth
      // scanning is unavailable.
      updateScan('proximity', 'pass', 'Passive (no BLE)');
      return;
    }

    // Bluetooth available — request an active scan with a tighter threshold.
    try {
      const scan = await nav.bluetooth!.requestLEScan!({ acceptAllAdvertisements: true });
      let windowDeviceIds = new Map<string, number>(); // id → best RSSI

      scan.addEventListener('advertisementreceived', (e: { device?: { name?: string; id?: string }; rssi?: number }) => {
        const rssi = e.rssi ?? -100;
        // Catches devices up to ~4 m.
        if (rssi > -75) {
          const id = e.device?.id ?? e.device?.name ?? `dev-${rssi}`;
          const prev = windowDeviceIds.get(id);
          if (prev === undefined || rssi > prev) {
            windowDeviceIds.set(id, rssi);
          }
          if (lastRssi === null || rssi > lastRssi) lastRssi = rssi;
        }
      });

      // Check every 2 seconds (faster) for nearby devices.
      proximityIntervalRef.current = setInterval(() => {
        const count = windowDeviceIds.size;
        const bestRssi = count > 0 ? Math.max(...windowDeviceIds.values()) : null;
        reportBreaches(count, bestRssi ?? lastRssi);
        windowDeviceIds = new Map<string, number>();
      }, 2000);
    } catch {
      // User denied or scan failed — no reliable proximity signal.
      // The AI camera guard handles device detection.
      updateScan('proximity', 'pass', 'Passive (no BLE)');
    }
  }, [updateScan, triggerBlock]);

  // Keep the AI guard active for the entire voting session.
  const startRecordingDetection = useCallback(async () => {
    updateScan('recording', 'scanning', 'Loading AI device guard...');
    try {
      await loadDeviceModel();
    } catch {
      triggerBlock('AI device guard could not start. Voting is blocked until the security check is available.', 'recording');
      return;
    }

    const waitForCamera = () => new Promise<void>(resolve => {
      let attempts = 0;
      const check = () => {
        if (videoRef.current && videoRef.current.readyState >= 2 && streamRef.current) resolve();
        else if (attempts++ < 30) setTimeout(check, 200);
        else resolve();
      };
      check();
    });
    await waitForCamera();
    updateScan('recording', 'pass', 'AI guard active');

    let recordingGrace = 0;
    const RECORDING_BLOCK_THRESHOLD = 1;
    const mobile = /Android|iPhone|iPad|iPod|Mobile|CriOS/i.test(navigator.userAgent || '');
    recordingIntervalRef.current = setInterval(async () => {
      if (recordingBusyRef.current || blockedRef.current || !videoRef.current || videoRef.current.readyState < 2) return;
      recordingBusyRef.current = true;
      try {
        const result = await detectDevicesInVideo(videoRef.current);
        if (result.detected) {
          recordingGrace++;
          if (recordingGrace >= RECORDING_BLOCK_THRESHOLD) {
            updateScan('recording', 'fail', `${result.devices.join(', ')} detected (${result.confidence}%)`);
            triggerBlock(`${result.devices.join(', ')} detected by the AI guard. Remove all devices from the camera frame.`, 'recording');
          } else {
            updateScan('recording', 'scanning', `Possible device — verifying (${recordingGrace}/${RECORDING_BLOCK_THRESHOLD})...`);
          }
        } else {
          recordingGrace = 0;
          updateScan('recording', 'pass', 'AI guard active — no devices detected');
        }
      } catch {
        updateScan('recording', 'scanning', 'AI guard checking camera feed...');
      } finally {
        recordingBusyRef.current = false;
      }
    }, mobile ? 1000 : 800);
  }, [updateScan, triggerBlock]);

  // Start everything when active
  useEffect(() => {
      if (!active) {
      // Cleanup when deactivated
      if (faceIntervalRef.current) clearInterval(faceIntervalRef.current);
      if (networkIntervalRef.current) clearInterval(networkIntervalRef.current);
      if (proximityIntervalRef.current) clearInterval(proximityIntervalRef.current);
      if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
      captureGuardDisposeRef.current?.();
      captureGuardDisposeRef.current = null;
      captureGuard.stop();
      streamRef.current?.getTracks().forEach(t => t.stop());
      streamRef.current = null;
      audioAnalyzerRef.current?.stop();
      audioAnalyzerRef.current = null;
      setCameraReady(false);
      return;
    }

    blockedRef.current = false;
    setSecurityBlocked(false);

    startCamera();
    startAudio();
    startNetwork();
    startProximity();
    startRecordingDetection();
    startCaptureGuard();

    return () => {
      if (faceIntervalRef.current) clearInterval(faceIntervalRef.current);
      if (networkIntervalRef.current) clearInterval(networkIntervalRef.current);
      if (proximityIntervalRef.current) clearInterval(proximityIntervalRef.current);
      if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
      captureGuardDisposeRef.current?.();
      captureGuardDisposeRef.current = null;
      captureGuard.stop();
      streamRef.current?.getTracks().forEach(t => t.stop());
      streamRef.current = null;
      audioAnalyzerRef.current?.stop();
      audioAnalyzerRef.current = null;
    };
  }, [active, startCamera, startAudio, startNetwork, startProximity, startRecordingDetection, startCaptureGuard]);

  const hasFailure = scans.some(s => s.status === 'fail');

  if (!active) return null;

  const headerColor = securityBlocked ? '#cc3300' : hasFailure ? '#cc3300' : '#0066ff';
  const statusText = securityBlocked ? 'BREACH' : hasFailure ? 'WARNING' : 'ACTIVE';
  const statusBg = securityBlocked ? '#cc3300' : hasFailure ? '#cc3300' : '#00aa7a';

  return (
    <>
      {/* Breach overlay — full screen red tint when blocked */}
      {securityBlocked && (
        <div
          className="fixed bottom-0 left-0 right-0 z-[61] pointer-events-none"
          style={{ animation: 'fade-in-up 0.3s ease' }}
        >
          <div
            className="mx-auto max-w-2xl m-3 p-3 rounded-lg pointer-events-auto"
            style={{
              background: 'rgba(179,25,66,0.92)',
              backdropFilter: 'blur(12px)',
              border: '1px solid rgba(224,85,85,0.5)',
            }}
          >
            <div className="flex items-start gap-3">
              <ShieldAlert size={20} color="#fff" className="flex-shrink-0 mt-0.5" />
              {(() => {
                const failed = scans.find(s => s.status === 'fail');
                if (!failed) return (
                  <span className="font-cinzel text-[10px] leading-relaxed tracking-wider text-primary-900">
                    Security breach detected — voting halted.
                  </span>
                );
                const Icon = failed.icon;
                return (
                  <span className="font-cinzel text-[10px] leading-relaxed tracking-wider text-primary-900 flex items-center gap-1.5">
                    <Icon size={11} color="#fff" className="flex-shrink-0" />
                    {failed.label.toUpperCase()} — {failed.detail}
                  </span>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Slim bottom status bar */}
      <div
        className="fixed bottom-0 left-0 right-0 z-[60] pointer-events-none"
        style={{ animation: 'fade-in-up 0.4s ease' }}
      >
        <div
          ref={panelRef}
          className="pointer-events-auto"
          style={{
            background: 'rgba(3,7,18,0.92)',
            backdropFilter: 'blur(12px)',
            borderTop: securityBlocked
              ? '2px solid rgba(224,85,85,0.7)'
              : hasFailure
                ? '1px solid rgba(224,85,85,0.4)'
                : '1px solid rgba(0,102,255,0.25)',
            boxShadow: securityBlocked
              ? '0 -4px 30px rgba(224,85,85,0.25)'
              : '0 -2px 16px rgba(0,0,0,0.4)',
          }}
        >
          <div className="mx-auto max-w-5xl px-2 sm:px-4 py-1.5 flex items-center gap-2 sm:gap-3">
            {/* Camera thumbnail */}
            <div className="relative rounded overflow-hidden flex-shrink-0" style={{ width: 48, height: 36, background: '#000' }}>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
                style={{ transform: 'scaleX(-1)', opacity: cameraReady ? 1 : 0.3 }}
              />
              <div className="absolute bottom-0 left-0 right-0 h-0.5" style={{ background: 'rgba(0,0,0,0.6)' }}>
                <div className="h-full" style={{
                  width: `${Math.min(audioLevel * 10, 100)}%`,
                  background: audioLevel < SILENCE_THRESHOLD ? '#00aa7a' : '#cc3300',
                  transition: 'width 0.1s',
                }} />
              </div>
            </div>

            {/* Status indicator */}
            <div className="flex items-center gap-1.5 flex-shrink-0">
              {securityBlocked ? (
                <ShieldAlert size={14} style={{ color: headerColor }} />
              ) : (
                <ShieldCheck size={14} style={{ color: headerColor }} />
              )}
              <span className="font-cinzel text-[8px] sm:text-[9px] tracking-[0.15em] font-semibold hidden sm:inline" style={{ color: headerColor }}>
                {securityBlocked ? 'BLOCKED' : 'SECURE'}
              </span>
              <span
                className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                style={{ background: statusBg, animation: 'pulse-ring 1.5s ease infinite' }}
              />
            </div>

            {/* Scan pills — horizontal */}
            <div className="flex-1 flex items-center gap-1 sm:gap-1.5 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
              {scans.map(scan => {
                const Icon = scan.icon;
                const isScanning = scan.status === 'scanning';
                const isFail = scan.status === 'fail';
                const color = isFail ? '#cc3300' : isScanning ? '#0066ff' : '#00aa7a';

                return (
                  <div
                    key={scan.key}
                    className="flex items-center gap-1.5 px-2 py-1 rounded flex-shrink-0 transition-all"
                    style={{
                      background: isFail ? 'rgba(224,85,85,0.12)' : isScanning ? 'rgba(0,102,255,0.06)' : 'rgba(46,204,113,0.05)',
                    }}
                    title={scan.detail}
                  >
                    <Icon size={11} style={{ color, animation: isScanning ? 'pulse-ring 1s ease infinite' : 'none' }} />
                    <span className="font-cinzel text-[7px] sm:text-[8px] tracking-wider whitespace-nowrap" style={{ color }}>
                      {scan.label}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Face count badge */}
            <div className="flex-shrink-0 px-1.5 py-0.5 rounded font-mono text-[8px] font-bold"
              style={{
                background: 'rgba(0,0,0,0.5)',
                color: faceCount === 1 ? '#00aa7a' : faceCount > 1 ? '#cc3300' : '#0066ff',
              }}>
              {faceCount === 0 ? '—' : faceCount === 1 ? '1' : `${faceCount}P`}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
