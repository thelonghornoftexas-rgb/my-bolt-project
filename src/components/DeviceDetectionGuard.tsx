import { useEffect, useRef, useState, useCallback } from 'react';
import { ShieldAlert, Video, Loader2, X, ChevronDown, ChevronUp } from 'lucide-react';
import { loadDeviceModel, detectDevicesInVideo } from '@/lib/deviceModel';

interface Props {
  onDeviceDetected: (devices: string[]) => void;
  onClear: () => void;
  active: boolean;
}

export default function DeviceDetectionGuard({ onDeviceDetected, onClear, active }: Props) {
  const [modelLoaded, setModelLoaded] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [detectedDevices, setDetectedDevices] = useState<string[]>([]);
  const [scanning, setScanning] = useState(false);
  const [confidence, setConfidence] = useState(0);
  const [expanded, setExpanded] = useState(true);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const detectCountRef = useRef(0);
  const lastDevicesRef = useRef<string[]>([]);

  const onDetectedRef = useRef(onDeviceDetected);
  const onClearRef = useRef(onClear);
  useEffect(() => { onDetectedRef.current = onDeviceDetected; }, [onDeviceDetected]);
  useEffect(() => { onClearRef.current = onClear; }, [onClear]);

  const startCamera = useCallback(async () => {
    if (videoRef.current?.srcObject) return;
    const mobile = /Android|iPhone|iPad|iPod|Mobile|CriOS/i.test(navigator.userAgent || '');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: mobile ? 480 : 640, height: mobile ? 360 : 480, facingMode: 'user' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch {
      setModelError('Camera access denied');
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setScanning(false);
  }, []);

  const detectDevices = useCallback(async () => {
    if (!videoRef.current || videoRef.current.readyState < 2) return;

    try {
      const result = await detectDevicesInVideo(videoRef.current);

      if (result.detected) {
        detectCountRef.current += 1;
        lastDevicesRef.current = result.devices;
        setConfidence(result.confidence);

        if (detectCountRef.current >= 2) {
          setDetectedDevices(result.devices);
          setScanning(false);
          onDetectedRef.current(result.devices);
          if (intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
          }
        }
      } else {
        detectCountRef.current = Math.max(0, detectCountRef.current - 0.5);
        setConfidence(0);
        if (detectCountRef.current === 0) {
          setDetectedDevices([]);
          onClearRef.current();
        }
      }
    } catch {
      // Detection frame error — keep trying
    }
  }, []);

  useEffect(() => {
    if (!active) {
      stopCamera();
      setDetectedDevices([]);
      detectCountRef.current = 0;
      return;
    }

    let cancelled = false;
    const mobile = /Android|iPhone|iPad|iPod|Mobile|CriOS/i.test(navigator.userAgent || '');
    const scanInterval = mobile ? 1500 : 1000;
    loadDeviceModel()
      .then(() => { if (cancelled) return; setModelLoaded(true); })
      .catch(() => { if (!cancelled) setModelError('Failed to load detection model'); });

    startCamera().then(() => {
      if (cancelled) return;
      setScanning(true);
      intervalRef.current = setInterval(detectDevices, scanInterval);
    });

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDismiss = useCallback(() => {
    setDetectedDevices([]);
    detectCountRef.current = 0;
    onClearRef.current();
    if (videoRef.current?.srcObject) {
      setScanning(true);
      const mobile = /Android|iPhone|iPad|iPod|Mobile|CriOS/i.test(navigator.userAgent || '');
      intervalRef.current = setInterval(detectDevices, mobile ? 1500 : 1000);
    }
  }, [detectDevices]);

  if (!active) return null;

  const hasAlert = detectedDevices.length > 0;

  return (
    <div className="fixed bottom-3 left-3 z-[70] pointer-events-auto"
      style={{ animation: 'fade-in-up 0.4s ease' }}>
      <div className="rounded-md overflow-hidden"
        style={{
          width: expanded ? 240 : 180,
          background: 'rgba(3,7,18,0.95)',
          backdropFilter: 'blur(12px)',
          border: hasAlert
            ? '1px solid rgba(224,85,85,0.5)'
            : '1px solid rgba(201,168,76,0.25)',
          boxShadow: hasAlert
            ? '0 4px 30px rgba(224,85,85,0.3)'
            : '0 4px 24px rgba(0,0,0,0.5)',
          transition: 'width 0.3s ease',
        }}>
        {/* Header — click to collapse/expand */}
        <button
          onClick={() => setExpanded(e => !e)}
          className="w-full flex items-center justify-between px-2.5 py-1.5"
          style={{ borderBottom: expanded ? '1px solid rgba(201,168,76,0.12)' : 'none' }}
        >
          <div className="flex items-center gap-1.5">
            {hasAlert ? (
              <ShieldAlert size={11} color="#e05555" />
            ) : (
              <Video size={11} color="#c9a84c" />
            )}
            <span className="font-cinzel text-[8px] tracking-[0.15em] font-semibold"
              style={{ color: hasAlert ? '#e05555' : '#c9a84c' }}>
              {hasAlert ? 'AI ALERT' : 'AI GUARD'}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full"
              style={{
                background: hasAlert ? '#e05555' : modelLoaded ? '#2ecc71' : '#c9a84c',
                animation: 'pulse-ring 1.5s ease infinite',
              }} />
            {expanded ? <ChevronDown size={10} style={{ color: 'rgba(255,255,255,0.3)' }} /> : <ChevronUp size={10} style={{ color: 'rgba(255,255,255,0.3)' }} />}
          </div>
        </button>

        {/* Body — only when expanded */}
        {expanded && (
          <div className="p-2">
            {/* Camera preview */}
            <div className="relative rounded overflow-hidden mb-1.5"
              style={{ width: '100%', aspectRatio: '4/3', background: '#000' }}>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
                style={{ transform: 'scaleX(-1)', opacity: modelLoaded ? 1 : 0.3 }}
              />
              {/* Scanning overlay */}
              {scanning && modelLoaded && (
                <div className="absolute inset-0 pointer-events-none">
                  <div className="absolute inset-x-0 h-0.5"
                    style={{
                      background: 'rgba(201,168,76,0.6)',
                      boxShadow: '0 0 8px rgba(201,168,76,0.4)',
                      animation: 'scanline 2s ease-in-out infinite',
                    }} />
                </div>
              )}
              {/* Loading overlay */}
              {!modelLoaded && !modelError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5"
                  style={{ background: 'rgba(0,0,0,0.7)' }}>
                  <Loader2 size={16} className="animate-spin" color="#c9a84c" />
                  <span className="font-cinzel text-[7px] tracking-widest" style={{ color: '#c9a84c' }}>
                    LOADING AI...
                  </span>
                </div>
              )}
              {/* Error overlay */}
              {modelError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-2"
                  style={{ background: 'rgba(0,0,0,0.8)' }}>
                  <ShieldAlert size={14} color="#e05555" />
                  <span className="text-[8px] text-center" style={{ color: 'rgba(255,255,255,0.6)' }}>
                    {modelError}
                  </span>
                </div>
              )}
              {/* Confidence badge */}
              {scanning && confidence > 0 && (
                <div className="absolute top-1 right-1 px-1 py-0.5 rounded font-mono text-[7px] font-bold"
                  style={{ background: 'rgba(0,0,0,0.8)', color: '#e05555' }}>
                  {confidence}%
                </div>
              )}
            </div>

            {/* Status text */}
            {hasAlert ? (
              <div className="space-y-1.5">
                <div className="p-1.5 rounded"
                  style={{ background: 'rgba(224,85,85,0.1)', border: '1px solid rgba(224,85,85,0.3)' }}>
                  <p className="font-cinzel text-[8px] tracking-wider font-bold mb-0.5" style={{ color: '#e05555' }}>
                    DEVICE DETECTED
                  </p>
                  <p className="text-[9px]" style={{ color: 'rgba(255,255,255,0.7)' }}>
                    {detectedDevices.join(', ').toUpperCase()} detected in the camera view.
                  </p>
                  <p className="text-[8px] mt-0.5" style={{ color: 'rgba(224,85,85,0.6)' }}>
                    Voting paused — remove it to continue.
                  </p>
                </div>
                <button onClick={handleDismiss}
                  className="w-full flex items-center justify-center gap-1 py-1 rounded font-cinzel text-[8px] tracking-widest font-bold transition-colors"
                  style={{
                    background: 'rgba(201,168,76,0.12)',
                    border: '1px solid rgba(201,168,76,0.3)',
                    color: '#c9a84c',
                  }}>
                  <X size={10} />
                  ACKNOWLEDGE & RESCAN
                </button>
              </div>
            ) : (
              <p className="text-[8px] text-center" style={{ color: 'rgba(255,255,255,0.4)' }}>
                {scanning
                  ? 'AI scanning for phones & cameras...'
                  : modelError
                    ? 'Detection unavailable'
                    : 'Initializing AI model...'}
              </p>
            )}
          </div>
        )}

        <style>{`
          @keyframes scanline {
            0%, 100% { top: 10%; }
            50% { top: 90%; }
          }
        `}</style>
      </div>
    </div>
  );
}
