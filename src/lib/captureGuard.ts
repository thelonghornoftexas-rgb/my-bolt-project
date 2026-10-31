// Capture Guard — active prevention of screenshots, screen sharing,
// and screen recording. Unlike a "detect and warn" model, this guard
// makes captures useless: the instant any capture pathway is opened,
// all app content is blacked out so the captured frame contains nothing.
//
// Active prevention:
//   1. Keyboard screenshot shortcuts — preventDefault on keydown
//   2. getDisplayMedia (screen share) — reject the promise entirely
//   3. MediaRecorder (screen/audio recording) — throw on construction
//   4. Canvas toDataURL/toBlob (programmatic capture) — return blank
//   5. Clipboard image writes — reject
//   6. RTCPeerConnection — block to prevent browser-based calls
//   7. Mobile: blur/visibilitychange → instant blackout
//   8. Any capture signal fires the blackout overlay immediately

export function isMobilePlatform(): boolean {
  const ua = navigator.userAgent || '';
  return /android|iphone|ipad|ipod|mobile|crios/i.test(ua);
}

type DisposeFn = () => void;

// Callback fired the instant ANY capture is attempted — the UI
// immediately drops a black overlay over everything.
export type BlackoutCallback = () => void;

class CaptureGuard {
  private active = false;
  private blackoutCb: BlackoutCallback | null = null;
  private disposers: DisposeFn[] = [];

  private origToDataURL: typeof HTMLCanvasElement.prototype.toDataURL | null = null;
  private origToBlob: typeof HTMLCanvasElement.prototype.toBlob | null = null;
  private origGetUserMedia: typeof navigator.mediaDevices.getUserMedia | null = null;
  private origRTC: typeof RTCPeerConnection | null = null;
  private origMediaRecorder: typeof MediaRecorder | null = null;

  start() {
    if (this.active) return;
    this.active = true;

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
    this.removeBlackout();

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

  onBlackout(cb: BlackoutCallback): DisposeFn {
    this.blackoutCb = cb;
    return () => { if (this.blackoutCb === cb) this.blackoutCb = null; };
  }

  private suppressCallFlag = false;
  suppressNextGetUserMedia() { this.suppressCallFlag = true; }

  private blackoutEl: HTMLDivElement | null = null;

  private triggerBlackout() {
    if (!this.active) return;

    // Inject the black overlay directly into the DOM synchronously —
    // this runs in the same JS frame as the capture event, so the
    // browser paints black before it can grab the frame.
    if (!this.blackoutEl) {
      const el = document.createElement('div');
      el.id = '__capture_blackout';
      el.style.cssText = [
        'position:fixed',
        'inset:0',
        'width:100vw',
        'height:100vh',
        'background:#000',
        'z-index:2147483647',
        'pointer-events:none',
      ].join(';');
      document.documentElement.appendChild(el);
      this.blackoutEl = el;

      // Also kill all CSS animations/transitions that might delay paint
      const style = document.createElement('style');
      style.id = '__capture_blackout_style';
      style.textContent = '* { animation: none !important; transition: none !important; }';
      document.head.appendChild(style);
    }

    // Force a synchronous layout + paint
    void this.blackoutEl.offsetHeight;

    // Notify React too (for state cleanup), but the DOM is already black
    this.blackoutCb?.();
  }

  private removeBlackout() {
    if (this.blackoutEl) {
      this.blackoutEl.remove();
      this.blackoutEl = null;
    }
    const style = document.getElementById('__capture_blackout_style');
    if (style) style.remove();
  }

  // ── 1. Screenshot keyboard shortcuts — prevent entirely ──────────

  private hookScreenshotKeys(): DisposeFn {
    const isSnapshotKey = (e: KeyboardEvent) =>
      e.key === 'PrintScreen' || e.key === 'Snapshot' ||
      (e.key === 'Print' && !e.altKey);

    const onKeyDown = (e: KeyboardEvent) => {
      if (isSnapshotKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        this.triggerBlackout();
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.shiftKey && (e.key === 's' || e.key === 'S' || e.key === '3' || e.key === '4' || e.key === '5')) {
        e.preventDefault();
        e.stopPropagation();
        this.triggerBlackout();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (isSnapshotKey(e)) {
        this.triggerBlackout();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);

    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }

  // ── 2. Canvas capture — return blank instead of real pixels ───────

  private hookCanvasCapture(): DisposeFn {
    this.origToDataURL = HTMLCanvasElement.prototype.toDataURL;
    this.origToBlob = HTMLCanvasElement.prototype.toBlob;

    const guard = this;

    HTMLCanvasElement.prototype.toDataURL = function (...args: unknown[]) {
      if (guard.active && (this.width > 300 || this.height > 150)) {
        guard.triggerBlackout();
        // Return a 1x1 transparent pixel instead of the real canvas
        return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC';
      }
      return guard.origToDataURL!.apply(this, args as []);
    };

    HTMLCanvasElement.prototype.toBlob = function (callback: BlobCallback, ...args: unknown[]) {
      if (guard.active && (this.width > 300 || this.height > 150)) {
        guard.triggerBlackout();
        // Create a 1x1 transparent blank blob
        const blank = document.createElement('canvas');
        blank.width = 1; blank.height = 1;
        return guard.origToBlob!.call(blank, callback, ...args as []);
      }
      return guard.origToBlob!.call(this, callback, ...args as []);
    };

    return () => {};
  }

  // ── 3. Clipboard image writes — reject ────────────────────────────

  private hookClipboardWrite(): DisposeFn {
    const clipboard = navigator.clipboard;
    if (!clipboard || typeof clipboard.write !== 'function') return () => {};

    const origWrite = clipboard.write.bind(clipboard);
    const guard = this;

    (clipboard as Clipboard).write = async function (items: ClipboardItems) {
      for (const item of items) {
        if (item.types.some(t => t.startsWith('image/'))) {
          guard.triggerBlackout();
          throw new DOMException('Clipboard image writes are blocked.', 'NotAllowedError');
        }
      }
      return origWrite(items);
    };

    return () => {
      try { clipboard.write = origWrite; } catch { /* noop */ }
    };
  }

  // ── 4. Display media (screen share) — reject entirely ──────────────

  private hookDisplayMedia(): DisposeFn {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      return () => {};
    }
    const guard = this;
    const origGetDisplayMedia = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);

    navigator.mediaDevices.getDisplayMedia = async function (_constraints: DisplayMediaStreamOptions) {
      guard.triggerBlackout();
      throw new DOMException('Screen sharing is blocked.', 'NotAllowedError');
    };

    return () => {
      try { navigator.mediaDevices.getDisplayMedia = origGetDisplayMedia; } catch { /* noop */ }
    };
  }

  // ── 5. PiP watcher ─────────────────────────────────────────────────

  private startPiPWatcher(): DisposeFn {
    const check = () => {
      try {
        if (document.pictureInPictureElement) {
          this.triggerBlackout();
        }
      } catch { /* noop */ }
    };
    document.addEventListener('enterpictureinpicture', check, true);
    const interval = setInterval(check, 2000);
    return () => {
      document.removeEventListener('enterpictureinpicture', check, true);
      clearInterval(interval);
    };
  }

  // ── 6. RTCPeerConnection — block to prevent browser calls ──────────

  private hookRTCPeerConnection(): DisposeFn {
    const w = window as unknown as { RTCPeerConnection: typeof RTCPeerConnection };
    this.origRTC = w.RTCPeerConnection;
    const guard = this;

    function HookedRTC(this: RTCPeerConnection, ..._args: unknown[]) {
      guard.triggerBlackout();
      throw new TypeError('RTCPeerConnection is blocked during voting.');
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
          guard.triggerBlackout();
        }
      }
      guard.suppressCallFlag = false;
      return stream;
    };

    return () => {};
  }

  // ── 8. MediaRecorder — throw to block recording ────────────────────

  private hookMediaRecorder(): DisposeFn {
    const w = window as unknown as { MediaRecorder: typeof MediaRecorder };
    if (!w.MediaRecorder) return () => {};
    this.origMediaRecorder = w.MediaRecorder;
    const guard = this;

    function HookedRecorder(this: MediaRecorder, ..._args: unknown[]) {
      guard.triggerBlackout();
      throw new TypeError('MediaRecorder is blocked during voting.');
    }

    HookedRecorder.prototype = this.origMediaRecorder.prototype;
    (HookedRecorder as unknown as { isTypeSupported: typeof MediaRecorder.isTypeSupported }).isTypeSupported =
      this.origMediaRecorder.isTypeSupported;
    w.MediaRecorder = HookedRecorder as unknown as typeof MediaRecorder;

    return () => {};
  }

  // ── 9. Mobile lockdown — instant blackout on any capture signal ────

  private hookMobileLockdown(): DisposeFn {
    const onVisibilityChange = () => {
      if (document.hidden) {
        this.triggerBlackout();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    let blurTimer: ReturnType<typeof setTimeout> | null = null;
    const onBlur = () => {
      if (!this.active) return;
      if (blurTimer) clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        if (!this.active) return;
        this.triggerBlackout();
      }, 100);
    };
    window.addEventListener('blur', onBlur);

    const onFocus = () => {
      if (blurTimer) { clearTimeout(blurTimer); blurTimer = null; }
    };
    window.addEventListener('focus', onFocus);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'VolumeDown' || e.key === 'VolumeUp') {
        e.preventDefault();
        this.triggerBlackout();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('keydown', onKeyDown, true);
      if (blurTimer) clearTimeout(blurTimer);
    };
  }
}

export const captureGuard = new CaptureGuard();
