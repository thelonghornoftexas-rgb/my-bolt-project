import { useEffect } from 'react';
import { captureGuard } from '@/lib/captureGuard';

interface Props {
  active: boolean;
}

/**
 * Lockdown overlay — the capture guard injects a black div directly
 * into the DOM synchronously when any screenshot/screen-share/recording
 * is attempted, faster than React can re-render. This component just
 * starts/stops the guard. The captured frame is pure black.
 */
export default function CaptureProhibitionGuard({ active }: Props) {
  useEffect(() => {
    if (!active) return;
    captureGuard.start();
    return () => {
      captureGuard.stop();
    };
  }, [active]);

  return null;
}
