import { ShieldAlert, AlertOctagon, RotateCcw, Lock, Fingerprint, Mic, Camera, Wifi, Radio, Video, Eye } from 'lucide-react';
import { FlagPhotoBackdrop, TricolorStripe, EagleSeal } from '@/components/Patriotic';

interface Props {
  failedScan: string;
  reason: string;
  onAbort: () => void;
}

const FAILURE_REASONS: Record<string, string> = {
  gps: 'Polling station GPS location could not be verified. You may have moved outside the authorized precinct boundary.',
  recording: 'The AI guard detected a phone, camera, or other recording device in your voting environment.',
  device: 'A suspicious nearby device was detected. Electronic interference may compromise ballot integrity.',
  camera: 'An external camera was detected in your vicinity. Visual surveillance of the ballot is prohibited.',
  audio: 'Speech or significant sound was detected during voting. You must vote alone in silence.',
  identity: 'Ballot security check failed. The submission could not be verified as authentic and was rejected.',
  network: 'Encrypted session was compromised. Network security could not be guaranteed.',
  proximity: 'An electronic device was detected within 5 meters. Remove all phones, tablets, and devices from the area.',
  gaze: 'You looked away from the screen too many times. Keep your eyes on the ballot while voting.',
};

const FAILURE_LABELS: Record<string, string> = {
  gps: 'GPS Location',
  recording: 'AI Device Guard',
  device: 'Nearby Device',
  camera: 'Body Scan',
  audio: 'Audio',
  identity: 'Ballot Security',
  network: 'Network',
  proximity: 'Nearby Device',
  gaze: 'Gaze Watch',
};

const FAILURE_ICONS: Record<string, typeof ShieldAlert> = {
  identity: Fingerprint,
  audio: Mic,
  camera: Camera,
  network: Wifi,
  proximity: Radio,
  recording: Video,
  gaze: Eye,
};

export default function SecurityFailure({ failedScan, reason, onAbort }: Props) {
  const displayReason = reason || FAILURE_REASONS[failedScan] || 'A security check failed during the voting process.';
  const Icon = FAILURE_ICONS[failedScan] ?? ShieldAlert;

  return (
    <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 9999 }}>
      <FlagPhotoBackdrop stars={40} />

      {/* Red warning overlay */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: 'radial-gradient(ellipse at 50% 45%, rgba(179,25,66,0.18) 0%, rgba(3,7,18,0.92) 70%)',
        }}
      />

      {/* Scan-line effect for a "security terminal" feel */}
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.03]"
        style={{
          backgroundImage: 'repeating-linear-gradient(0deg, transparent 0px, transparent 2px, #cc3300 2px, #cc3300 3px)',
        }}
      />

      <div
        className="relative w-full max-w-md mx-3 sm:mx-4 rounded-lg overflow-hidden"
        style={{
          animation: 'fade-in-up 0.4s cubic-bezier(0.175,0.885,0.32,1.275) both',
          background: 'linear-gradient(175deg, #0a0a0e 0%, #060608 40%, #030305 100%)',
          border: '1px solid rgba(224,85,85,0.5)',
          borderTop: '3px solid rgba(224,85,85,0.7)',
          borderRadius: '8px',
          boxShadow: '0 0 0 1px rgba(224,85,85,0.15), 0 32px 80px rgba(0,0,0,0.8), 0 0 60px rgba(224,85,85,0.15)',
        }}
      >
        <TricolorStripe />

        <div className="p-6 sm:p-10 text-center">
          {/* Warning icon */}
          <div className="flex justify-center mb-5">
            <div
              className="w-20 h-20 rounded-full flex items-center justify-center"
              style={{
                background: 'radial-gradient(circle at 35% 35%, rgba(224,85,85,0.25), rgba(90,20,30,0.6))',
                border: '2px solid rgba(224,85,85,0.5)',
                boxShadow: '0 0 40px rgba(224,85,85,0.3)',
                animation: 'glow-pulse 2s ease-in-out infinite',
              }}
            >
              <Icon size={40} style={{ color: '#cc3300' }} />
            </div>
          </div>

          {/* Eagle seal — dimmed */}
          <div className="flex justify-center mb-4" style={{ opacity: 0.25 }}>
            <EagleSeal size={40} />
          </div>

          <p
            className="font-cinzel text-[10px] tracking-[0.3em] mb-2"
            style={{ color: 'rgba(224,85,85,0.85)' }}
          >
            SECURITY BREACH DETECTED
          </p>
          <h1
            className="font-playfair font-bold mb-3"
            style={{ fontSize: '1.7rem', color: '#102a43' }}
          >
            Voting Halted
          </h1>

          {/* Failed scan badge */}
          <div
            className="inline-flex items-center gap-2 px-4 py-2 rounded mb-5"
            style={{
              background: 'rgba(224,85,85,0.1)',
              border: '1px solid rgba(224,85,85,0.3)',
            }}
          >
            <AlertOctagon size={13} style={{ color: '#cc3300' }} />
            <span
              className="font-cinzel text-[10px] tracking-widest font-semibold"
              style={{ color: '#cc3300' }}
            >
              {FAILURE_LABELS[failedScan] ?? failedScan.toUpperCase()} CHECK FAILED
            </span>
          </div>

          {/* Reason */}
          <p className="text-sm mb-6 leading-relaxed" style={{ color: '#627d98' }}>
            {displayReason}
          </p>

          {/* Lock notice */}
          <div
            className="flex items-center justify-center gap-2 py-3 px-4 rounded mb-6"
            style={{
              background: 'rgba(0,0,0,0.25)',
              border: '1px solid rgba(15,23,42,0.06)',
            }}
          >
            <Lock size={12} style={{ color: 'rgba(224,85,85,0.7)' }} />
            <p
              className="font-cinzel text-[9px] tracking-[0.2em]"
              style={{ color: 'rgba(255,255,255,0.45)' }}
            >
              BALLOT LOCKED — VOTE CANNOT PROCEED
            </p>
          </div>

          {/* Warning text */}
          <p className="text-xs mb-7" style={{ color: 'rgba(255,255,255,0.4)' }}>
            For the security of your vote and the integrity of this election, the voting
            process has been terminated. You may restart the security verification from the beginning.
          </p>

          {/* Restart button — prominent, high-contrast, clearly clickable */}
          <button
            onClick={onAbort}
            className="w-full py-4 rounded-lg font-cinzel tracking-[0.2em] text-sm font-bold flex items-center justify-center gap-3 transition-all"
            style={{
              background: 'linear-gradient(135deg, #8a1233 0%, #b31942 50%, #8a1233 100%)',
              border: '2px solid rgba(255,255,255,0.15)',
              color: '#102a43',
              boxShadow: '0 8px 32px rgba(179,25,66,0.4), inset 0 1px 0 rgba(255,255,255,0.15)',
              cursor: 'pointer',
              position: 'relative',
              zIndex: 10000,
            }}
            onMouseEnter={e => {
              e.currentTarget.style.filter = 'brightness(1.2)';
              e.currentTarget.style.transform = 'translateY(-2px)';
              e.currentTarget.style.boxShadow = '0 12px 40px rgba(179,25,66,0.5), inset 0 1px 0 rgba(255,255,255,0.2)';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.filter = 'none';
              e.currentTarget.style.transform = 'translateY(0)';
              e.currentTarget.style.boxShadow = '0 8px 32px rgba(179,25,66,0.4), inset 0 1px 0 rgba(255,255,255,0.15)';
            }}
          >
            <RotateCcw size={16} />
            RESTART VERIFICATION
          </button>

          {/* Subtle hint text under button */}
          <p className="text-[10px] mt-4" style={{ color: 'rgba(255,255,255,0.3)' }}>
            Click to begin a new security scan
          </p>
        </div>
      </div>
    </div>
  );
}
