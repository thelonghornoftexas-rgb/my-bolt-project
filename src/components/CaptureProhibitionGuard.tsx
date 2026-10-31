import { useEffect } from 'react';
import { captureGuard } from '@/lib/captureGuard';

interface Props {
  active: boolean;
}

/**
 * Silently prevents all screenshots, screen sharing, and screen
 * recording. Renders nothing — the capture APIs are just intercepted
 * and fail quietly. The app keeps running normally.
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
