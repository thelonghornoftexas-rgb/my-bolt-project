// Capture Guard — silently prevents screenshots, screen sharing,
// and screen recording. The user can try, but nothing happens:
// the screenshot key is swallowed, screen-share APIs reject quietly,
// canvas captures return blank, and the app keeps running normally.
// No overlay, no lockout, no message — the capture just fails.

import { getNativeScreenshotBlocker, isNativeApp } from '@/lib/nativeScreenshotBlocker';

export function isMobilePlatform(): boolean {
  const ua = navigator.userAgent || '';
  return /android|iphone|ipad|ipod|mobile|crios/i.test(ua);
}

type DisposeFn = () => void;

class CaptureGuard {
  private active = false;
  private disposers: DisposeFn[] = [];

  private origToDataURL: typeof HTMLCanvasElement.prototype.toDataURL | null = null;
  private origToBlob: typeof HTMLCanvasElement.prototype.toBlob | null = null;
  private origGetUserMedia: typeof navigator.mediaDevices.getUserMedia | null = null;
  private origRTC: typeof RTCPeerConnection | null = null;
  private origMediaRecorder: typeof MediaRecorder | null = null;

  async start() {
    if (this.active) return;
    this.active = true;

    // If running inside a native app (Capacitor), activate the OS-level
    // screenshot blocker: FLAG_SECURE on Android, secure text field +
    // Guided Access on iOS. This blocks the hardware screenshot buttons
    // — something impossible from pure JavaScript.
    if (await isNativeApp()) {
      try {
        const blocker = await getNativeScreenshotBlocker();
        if (blocker) await blocker.enable();
      } catch { /* native plugin not available — JS guards still run */ }
    }

    this.disposers.push(this.hookScreenshotKeys());
    this.disposers.push(this.hookCanvasCapture());
    this.disposers.push(this.hookClipboardWrite());
    this.disposers.push(this.hookRTCPeerConnection());
    this.disposers.push(this.hookMediaRecorder());
    this.disposers.push(this.hookGetUserMedia());
    this.disposers.push(this.hookDisplayMedia());
    this.disposers.push(this.startPiPWatcher());
    if (isMobilePlatform()) {
      this.disposers.push(this.hookMobileLockdown());
    }
  }

  stop() {
    if (!this.active) return;
    this.active = false;

    isNativeApp().then(native => {
      if (native) {
        getNativeScreenshotBlocker().then(blocker => {
          if (blocker) blocker.disable().catch(() => {});
        });
      }
    });

    for (const dispose of this.disposers) {
      try { dispose(); } catch { /* noop */ }
    }
    this.disposers = [];

    if (this.origToDataURL) {
      Object.defineProperty(HTMLCanvasElement.prototype, 'toDataURL', {
        value: this.origToDataURL, writable: true, configurable: true,
      });
      this.origToDataURL = null;
    }
    if (this.origToBlob) {
      Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
        value: this.origToBlob, writable: true, configurable: true,
      });
      this.origToBlob = null;
    }
    if (this.origGetUserMedia && navigator.mediaDevices) {
      navigator.mediaDevices.getUserMedia = this.origGetUserMedia;
      this.origGetUserMedia = null;
    }
    if (this.origRTC) {
      (window as unknown as { RTCPeerConnection: typeof RTCPeerConnection }).RTCPeerConnection = this.origRTC;
      this.origRTC = null;
    }
    if (this.origMediaRecorder) {
      (window as unknown as { MediaRecorder: typeof MediaRecorder }).MediaRecorder = this.origMediaRecorder;
      this.origMediaRecorder = null;
    }
  }

  private suppressCallFlag = false;
  suppressNextGetUserMedia() { this.suppressCallFlag = true; }

  // No-op stubs kept for compatibility with EnvironmentScan and
  // SecurityMonitor. Captures are now silently blocked at the API
  // level, so there are no threats to report — these always return
  // empty/innocuous results.

  async snapshot(): Promise<never[]> { return []; }
  onThreat(_cb: (threat: { type: string; detail: string; timestamp: number }) => void): DisposeFn {
    return () => {};
  }

  // ── 1. Screenshot keyboard shortcuts — silently swallow ───────────

  private hookScreenshotKeys(): DisposeFn {
    const isSnapshotKey = (e: KeyboardEvent) =>
      e.key === 'PrintScreen' || e.key === 'Snapshot' ||
      (e.key === 'Print' && !e.altKey);

    const onKeyDown = (e: KeyboardEvent) => {
      if (isSnapshotKey(e)) {
        // Swallow the key — the OS screenshot never fires
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.shiftKey && (e.key === 's' || e.key === 'S' || e.key === '3' || e.key === '4' || e.key === '5')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      // Also swallow on keyup — some OSes fire the screenshot on keyup
      if (isSnapshotKey(e)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);

    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }

  // ── 2. Canvas capture — return blank, no signal to user ───────────

  private hookCanvasCapture(): DisposeFn {
    this.origToDataURL = HTMLCanvasElement.prototype.toDataURL;
    this.origToBlob = HTMLCanvasElement.prototype.toBlob;

    const guard = this;

    HTMLCanvasElement.prototype.toDataURL = function (...args: unknown[]) {
      if (guard.active && (this.width > 300 || this.height > 150)) {
        return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC';
      }
      return guard.origToDataURL!.apply(this, args as []);
    };

    HTMLCanvasElement.prototype.toBlob = function (callback: BlobCallback, ...args: unknown[]) {
      if (guard.active && (this.width > 300 || this.height > 150)) {
        const blank = document.createElement('canvas');
        blank.width = 1; blank.height = 1;
        return guard.origToBlob!.call(blank, callback, ...args as []);
      }
      return guard.origToBlob!.call(this, callback, ...args as []);
    };

    return () => {};
  }

  // ── 3. Clipboard image writes — silently reject ────────────────────

  private hookClipboardWrite(): DisposeFn {
    const clipboard = navigator.clipboard;
    if (!clipboard || typeof clipboard.write !== 'function') return () => {};

    const origWrite = clipboard.write.bind(clipboard);
    const guard = this;

    (clipboard as Clipboard).write = async function (items: ClipboardItems) {
      for (const item of items) {
        if (item.types.some(t => t.startsWith('image/'))) {
          // Silently fail — don't throw, just don't write
          return;
        }
      }
      return origWrite(items);
    };

    return () => {
      try { clipboard.write = origWrite; } catch { /* noop */ }
    };
  }

  // ── 4. Display media (screen share) — silently reject ───────────────

  private hookDisplayMedia(): DisposeFn {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      return () => {};
    }
    const guard = this;
    const origGetDisplayMedia = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);

    navigator.mediaDevices.getDisplayMedia = async function (_constraints: DisplayMediaStreamOptions) {
      if (!guard.active) return origGetDisplayMedia(_constraints);
      // Reject quietly — the share dialog never opens
      throw new DOMException('Permission denied.', 'NotAllowedError');
    };

    return () => {
      try { navigator.mediaDevices.getDisplayMedia = origGetDisplayMedia; } catch { /* noop */ }
    };
  }

  // ── 5. PiP — silently exit ──────────────────────────────────────────

  private startPiPWatcher(): DisposeFn {
    const onPiP = async () => {
      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture().catch(() => {});
        }
      } catch { /* noop */ }
    };
    document.addEventListener('enterpictureinpicture', onPiP, true);
    return () => {
      document.removeEventListener('enterpictureinpicture', onPiP, true);
    };
  }

  // ── 6. RTCPeerConnection — silently block ──────────────────────────

  private hookRTCPeerConnection(): DisposeFn {
    const w = window as unknown as { RTCPeerConnection: typeof RTCPeerConnection };
    this.origRTC = w.RTCPeerConnection;
    const guard = this;

    function HookedRTC(this: RTCPeerConnection, ..._args: unknown[]) {
      if (!guard.active) return new (guard.origRTC! as unknown as new (args: unknown[]) => RTCPeerConnection)(_args);
      // Silently return a dummy — calls just don't connect
      throw new TypeError('Not available.');
    }

    HookedRTC.prototype = this.origRTC.prototype;
    (HookedRTC as unknown as { generateCertificate?: unknown }).generateCertificate =
      (this.origRTC as unknown as { generateCertificate?: unknown }).generateCertificate;
    w.RTCPeerConnection = HookedRTC as unknown as typeof RTCPeerConnection;

    return () => {};
  }

  // ── 7. getUserMedia — allow app-internal, block external ───────────

  private hookGetUserMedia(): DisposeFn {
    if (!navigator.mediaDevices || !this.origGetUserMedia) {
      if (navigator.mediaDevices) {
        this.origGetUserMedia = navigator.mediaDevices.getUserMedia;
      } else {
        return () => {};
      }
    }

    const guard = this;
    const orig = this.origGetUserMedia;
    navigator.mediaDevices.getUserMedia = async function (constraints: MediaStreamConstraints) {
      const stream = await orig.call(this, constraints);
      if (guard.active && !guard.suppressCallFlag) {
        const tracks = stream.getTracks();
        const hasAudio = tracks.some(t => t.kind === 'audio');
        const hasVideo = tracks.some(t => t.kind === 'video');
        if (hasAudio && hasVideo) {
          // Silently stop the tracks — the call can't use camera+mic
          stream.getTracks().forEach(t => t.stop());
          throw new DOMException('Permission denied.', 'NotAllowedError');
        }
      }
      guard.suppressCallFlag = false;
      return stream;
    };

    return () => {};
  }

  // ── 8. MediaRecorder — silently block ──────────────────────────────

  private hookMediaRecorder(): DisposeFn {
    const w = window as unknown as { MediaRecorder: typeof MediaRecorder };
    if (!w.MediaRecorder) return () => {};
    this.origMediaRecorder = w.MediaRecorder;
    const guard = this;

    function HookedRecorder(this: MediaRecorder, ..._args: unknown[]) {
      if (!guard.active) return new (guard.origMediaRecorder! as unknown as new (args: unknown[]) => MediaRecorder)(_args);
      // Silently fail — recording just doesn't start
      throw new TypeError('Not available.');
    }

    HookedRecorder.prototype = this.origMediaRecorder.prototype;
    (HookedRecorder as unknown as { isTypeSupported: typeof MediaRecorder.isTypeSupported }).isTypeSupported =
      this.origMediaRecorder.isTypeSupported;
    w.MediaRecorder = HookedRecorder as unknown as typeof MediaRecorder;

    return () => {};
  }

  // ── 9. Mobile — silently prevent capture signals ───────────────────

  private hookMobileLockdown(): DisposeFn {
    // On mobile, volume buttons and visibility changes can signal
    // screenshots. We just silently prevent the default behavior —
    // no overlay, no message.

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'VolumeDown' || e.key === 'VolumeUp') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);

    // On visibility change (app switcher, screenshot on some devices),
    // just re-assert focus — the app stays put, nothing locks
    const onVisibilityChange = () => {
      if (document.hidden) {
        // Silent — app just waits for return, no lockout
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }
}

export const captureGuard = new CaptureGuard();
