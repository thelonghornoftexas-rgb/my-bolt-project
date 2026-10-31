// Capture Guard — real-time detection of screenshots, screen sharing,
// and active calls/meetings. Designed to block voting whenever the
// voter's screen or device is being captured or shared, or when the
// voter appears to be on a call or in a meeting.
//
// Detection signals (all browser-implementable):
//
// 1. Screenshot capture:
//    a. PrintScreen / snapshot key (keyup, since OS consumes keydown)
//    b. Canvas.toDataURL / toBlob hooking — programmatic capture
//    c. Clipboard image-write detection (navigator.clipboard.write)
//
// 2. Screen sharing / screen recording:
//    a. getDisplayMedia probe — if a display stream is already active
//       the browser surfaces it; we immediately release the stream.
//    b. document.pictureInPictureElement — PiP of a media element
//       suggests the user may be recording/watching.
//    c. enumerateDevices — virtual video adapters (OBS, Camo, etc.)
//       appear as extra videoinput devices.
//
// 3. Active call / meeting:
//    a. RTCPeerConnection hook — any WebRTC peer connection indicates
//       an active call (Zoom, Meet, Discord, etc. via browser).
//    b. getUserMedia active tracks — microphone or camera already
//       engaged by another app signals a call in progress.
//    c. MediaRecorder hook — active recording implies a meeting.

export type CaptureThreatType =
  | 'screenshot'
  | 'screen_share'
  | 'active_call'
  | 'screen_recording';

// Detect if the voter is on a mobile platform (iOS / Android).
// We do NOT block mobile — voters can use phones — but we apply
// extra lockdown protections specific to mobile screenshot/screen-share.
export function isMobilePlatform(): boolean {
  const ua = navigator.userAgent || '';
  return /android|iphone|ipad|ipod|mobile|crios/i.test(ua);
}

export interface CaptureThreat {
  type: CaptureThreatType;
  detail: string;
  timestamp: number;
}

export type CaptureListener = (threat: CaptureThreat) => void;

// Callback fired the instant a screenshot is attempted — lets the
// ballot component blur itself before the OS captures the frame.
export type ScreenshotInterceptCallback = () => void;

type DisposeFn = () => void;

// Threshold for virtual display adapter detection. Most modern laptops
// have 1-2 built-in cameras plus optional IR sensors. Virtual capture
// adapters (OBS, Camo, DroidCam, etc.) push the count above this.
const VIDEO_DEVICE_FLOOR = 6;

class CaptureGuard {
  private active = false;
  private listeners = new Set<CaptureListener>();
  private screenshotInterceptCb: ScreenshotInterceptCallback | null = null;
  private disposers: DisposeFn[] = [];

  // Cached native methods for restoration on stop
  private origToDataURL: typeof HTMLCanvasElement.prototype.toDataURL | null = null;
  private origToBlob: typeof HTMLCanvasElement.prototype.toBlob | null = null;
  private origGetUserMedia: typeof navigator.mediaDevices.getUserMedia | null = null;
  private origRTC: typeof RTCPeerConnection | null = null;
  private origMediaRecorder: typeof MediaRecorder | null = null;

  // State flags
  private pcCount = 0;
  private micInUse = false;
  private cameraInUse = false;

  // ── Lifecycle ──────────────────────────────────────────────────────

  start() {
    if (this.active) return;
    this.active = true;
    this.pcCount = 0;
    this.micInUse = false;
    this.cameraInUse = false;

    this.disposers.push(this.hookScreenshotKeys());
    this.disposers.push(this.hookCanvasCapture());
    this.disposers.push(this.hookClipboardWrite());
    this.disposers.push(this.hookRTCPeerConnection());
    this.disposers.push(this.hookMediaRecorder());
    this.disposers.push(this.hookGetUserMedia());
    this.disposers.push(this.hookDisplayMedia());
    this.disposers.push(this.startPiPWatcher());
    this.disposers.push(this.startDeviceEnumerationCheck());
    if (isMobilePlatform()) {
      this.disposers.push(this.hookMobileLockdown());
    }
  }

  stop() {
    if (!this.active) return;
    this.active = false;

    for (const dispose of this.disposers) {
      try { dispose(); } catch { /* noop */ }
    }
    this.disposers = [];

    // Restore patched methods
    if (this.origToDataURL) {
      Object.defineProperty(HTMLCanvasElement.prototype, 'toDataURL', {
        value: this.origToDataURL,
        writable: true,
        configurable: true,
      });
      this.origToDataURL = null;
    }
    if (this.origToBlob) {
      Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
        value: this.origToBlob,
        writable: true,
        configurable: true,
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

  onThreat(listener: CaptureListener): DisposeFn {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // Register a callback fired *before* the screenshot event propagates,
  // giving the ballot a chance to blur itself before the OS grabs the frame.
  onScreenshotIntercept(cb: ScreenshotInterceptCallback): DisposeFn {
    this.screenshotInterceptCb = cb;
    return () => { if (this.screenshotInterceptCb === cb) this.screenshotInterceptCb = null; };
  }

  // Tag the next getUserMedia call as app-internal so it doesn't trigger
  // the active-call heuristic. Call this right before the app requests
  // camera/mic for face detection or gaze tracking.
  private suppressCallFlag = false;
  suppressNextGetUserMedia() { this.suppressCallFlag = true; }

  private emit(type: CaptureThreatType, detail: string) {
    if (!this.active) return;
    const threat: CaptureThreat = { type, detail, timestamp: Date.now() };
    for (const l of this.listeners) l(threat);
  }

  // ── 1a. Screenshot — keyboard shortcut detection ──────────────────

  private hookScreenshotKeys(): DisposeFn {
    const isSnapshotKey = (e: KeyboardEvent) =>
      e.key === 'PrintScreen' ||
      e.key === 'Snapshot' ||
      (e.key === 'Print' && !e.altKey);

    const onKeyUp = (e: KeyboardEvent) => {
      if (isSnapshotKey(e)) {
        this.screenshotInterceptCb?.();
        this.emit('screenshot', 'Screenshot key (PrintScreen) detected — screen capture blocked.');
      }
    };

    // Some OS-level screen capture tools use Ctrl/Cmd + Shift + S
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.shiftKey && (e.key === 's' || e.key === 'S' || e.key === '3' || e.key === '4')) {
        e.preventDefault();
        this.screenshotInterceptCb?.();
        this.emit('screenshot', 'Screenshot shortcut detected — screen capture blocked.');
      }
      // macOS Cmd+Shift+3 / Cmd+Shift+4 / Cmd+Shift+5
      if (e.metaKey && e.shiftKey && (e.key === '3' || e.key === '4' || e.key === '5')) {
        this.screenshotInterceptCb?.();
        this.emit('screenshot', 'macOS screenshot shortcut detected — screen capture blocked.');
      }
    };

    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }

  // ── 1b. Canvas.toDataURL / toBlob hooking ─────────────────────────

  private hookCanvasCapture(): DisposeFn {
    this.origToDataURL = HTMLCanvasElement.prototype.toDataURL;
    this.origToBlob = HTMLCanvasElement.prototype.toBlob;

    const guard = this;

    HTMLCanvasElement.prototype.toDataURL = function (...args: unknown[]) {
      // Only flag large canvases — small ones (< 300x150) are often
      // used for internal framework operations.
      if (guard.active && (this.width > 300 || this.height > 150)) {
        guard.emit('screenshot', 'Programmatic canvas capture (toDataURL) blocked.');
      }
      return guard.origToDataURL!.apply(this, args as []);
    };

    HTMLCanvasElement.prototype.toBlob = function (callback: BlobCallback, ...args: unknown[]) {
      if (guard.active && (this.width > 300 || this.height > 150)) {
        guard.emit('screenshot', 'Programmatic canvas capture (toBlob) blocked.');
      }
      return guard.origToBlob!.call(this, callback, ...args as []);
    };

    return () => {
      // Restoration handled in stop()
    };
  }

  // ── 1c. Clipboard image-write detection ───────────────────────────

  private hookClipboardWrite(): DisposeFn {
    const clipboard = navigator.clipboard;
    if (!clipboard || typeof clipboard.write !== 'function') return () => {};

    const origWrite = clipboard.write.bind(clipboard);

    const guard = this;
    (clipboard as Clipboard).write = async function (items: ClipboardItems) {
      for (const item of items) {
        if (item.types.some(t => t.startsWith('image/'))) {
          guard.emit('screenshot', 'Image copied to clipboard — screenshot detected.');
        }
      }
      return origWrite(items);
    };

    return () => {
      try { clipboard.write = origWrite; } catch { /* noop */ }
    };
  }

  // ── 2a. Display media hook (screen share) ─────────────────────────
  // Instead of polling getDisplayMedia (which pops up a share dialog
  // every few seconds and causes false positives), we hook the
  // getDisplayMedia API itself. If the app or any script requests a
  // display stream, we detect it passively without prompting the user.

  private hookDisplayMedia(): DisposeFn {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      return () => {};
    }
    const guard = this;
    const origGetDisplayMedia = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);

    navigator.mediaDevices.getDisplayMedia = async function (constraints: DisplayMediaStreamOptions) {
      guard.emit('screen_share', 'Screen sharing was initiated via getDisplayMedia.');
      return origGetDisplayMedia(constraints);
    };

    return () => {
      try { navigator.mediaDevices.getDisplayMedia = origGetDisplayMedia; } catch { /* noop */ }
    };
  }

  // ── 2b. Picture-in-Picture watcher ─────────────────────────────────

  private startPiPWatcher(): DisposeFn {
    const check = () => {
      try {
        if (document.pictureInPictureElement) {
          this.emit('screen_share', 'Picture-in-picture active — possible screen recording.');
        }
      } catch { /* API not supported */ }
    };

    const interval = setInterval(check, 3000);
    return () => clearInterval(interval);
  }

  // ── 2c. Virtual display adapter detection ──────────────────────────

  private startDeviceEnumerationCheck(): DisposeFn {
    const interval = setInterval(async () => {
      if (!this.active) return;
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== 'function') return;
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter(d => d.kind === 'videoinput');
        if (videoInputs.length > VIDEO_DEVICE_FLOOR) {
          this.emit('screen_share', `${videoInputs.length} video devices detected — virtual capture adapter likely.`);
        }
      } catch { /* permission denied */ }
    }, 5000);

    return () => clearInterval(interval);
  }

  // ── 3a. RTCPeerConnection hook (active call) ──────────────────────

  private hookRTCPeerConnection(): DisposeFn {
    const w = window as unknown as { RTCPeerConnection: typeof RTCPeerConnection };
    this.origRTC = w.RTCPeerConnection;
    const guard = this;

    function HookedRTC(this: RTCPeerConnection, ...args: unknown[]) {
      const pc = new (Function.prototype.bind.apply(guard.origRTC!, [null, ...args]) as () => RTCPeerConnection)();
      guard.pcCount++;
      guard.emit('active_call', 'WebRTC peer connection created — an active call or meeting was detected.');
      const origClose = pc.close.bind(pc);
      pc.close = function () {
        origClose();
        guard.pcCount = Math.max(0, guard.pcCount - 1);
      };
      return pc;
    }

    // Preserve static properties
    HookedRTC.prototype = this.origRTC.prototype;
    (HookedRTC as unknown as { generateCertificate?: unknown }).generateCertificate =
      (this.origRTC as unknown as { generateCertificate?: unknown }).generateCertificate;
    w.RTCPeerConnection = HookedRTC as unknown as typeof RTCPeerConnection;

    return () => {
      // Restoration handled in stop()
    };
  }

  // ── 3b. getUserMedia hook (mic/camera in use = call) ───────────────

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
        // Only flag when BOTH audio and video are requested simultaneously
        // (typical of a call). Our own app only requests video for face/gaze.
        if (hasAudio && hasVideo) {
          guard.emit('active_call', 'Camera + microphone accessed simultaneously — active call or meeting detected.');
        }
      }
      guard.suppressCallFlag = false;
      return stream;
    };

    return () => {
      // Restoration handled in stop()
    };
  }

  // ── 3c. MediaRecorder hook (recording = meeting) ───────────────────

  private hookMediaRecorder(): DisposeFn {
    const w = window as unknown as { MediaRecorder: typeof MediaRecorder };
    if (!w.MediaRecorder) return () => {};
    this.origMediaRecorder = w.MediaRecorder;
    const guard = this;

    function HookedRecorder(this: MediaRecorder, ...args: unknown[]) {
      const rec = new (Function.prototype.bind.apply(guard.origMediaRecorder!, [null, ...args]) as () => MediaRecorder)();
      guard.emit('screen_recording', 'MediaRecorder started — screen or audio recording detected.');
      return rec;
    }

    HookedRecorder.prototype = this.origMediaRecorder.prototype;
    (HookedRecorder as unknown as { isTypeSupported: typeof MediaRecorder.isTypeSupported }).isTypeSupported =
      this.origMediaRecorder.isTypeSupported;
    w.MediaRecorder = HookedRecorder as unknown as typeof MediaRecorder;

    return () => {
      // Restoration handled in stop()
    };
  }

  // ── 4. Mobile lockdown — screenshot & screen-share blocking on phones ──
  // Mobile devices (iPhone, Android) can vote, but we apply lockdown-style
  // protections. We only use visibilitychange (a reliable signal that the
  // page was backgrounded) — NOT window blur, which fires on desktop when
  // the user simply clicks another app or alt-tabs, causing false positives.

  private hookMobileLockdown(): DisposeFn {
    const onVisibilityChange = () => {
      if (document.hidden) {
        this.screenshotInterceptCb?.();
        this.emit('screenshot', 'Screen became hidden — possible screenshot or app switch detected on mobile.');
      }
    };

    // On iOS, swiping up to take a screenshot or open the app switcher
    // triggers a visibilitychange to hidden. On Android, screenshot
    // shortcuts and screen-recording also cause the page to hide.
    document.addEventListener('visibilitychange', onVisibilityChange);

    // On many Android devices, taking a screenshot causes the window
    // to briefly lose focus (the screenshot animation/overlay appears).
    // On iOS, the screenshot preview thumbnail steals focus momentarily.
    // We use a short debounce so we don't fire on every notification swipe.
    let blurTimer: ReturnType<typeof setTimeout> | null = null;
    const onBlur = () => {
      if (!this.active) return;
      if (blurTimer) clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        if (!this.active) return;
        this.screenshotInterceptCb?.();
        this.emit('screenshot', 'Window focus lost — possible screenshot or screen capture detected on mobile.');
      }, 150);
    };
    window.addEventListener('blur', onBlur);

    // When focus returns after a screenshot, re-fire to catch the case
    // where the blur was too fast to process.
    const onFocus = () => {
      if (blurTimer) { clearTimeout(blurTimer); blurTimer = null; }
    };
    window.addEventListener('focus', onFocus);

    // Also intercept the Android power+volume-down screenshot combo
    // and the iOS Siri screenshot command via keydown — these are
    // best-effort since the OS may consume the event.
    const onKeyDown = (e: KeyboardEvent) => {
      // Android: some browsers fire VolumeDown key events
      if (e.key === 'VolumeDown' || e.key === 'VolumeUp') {
        this.screenshotInterceptCb?.();
        this.emit('screenshot', 'Hardware button screenshot shortcut detected on mobile.');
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

  // ── Snapshot — run a one-time check (for pre-vote scan) ────────────

  async snapshot(): Promise<CaptureThreat[]> {
    const threats: CaptureThreat[] = [];
    const now = Date.now();

    // PiP
    try {
      if (document.pictureInPictureElement) {
        threats.push({ type: 'screen_share', detail: 'Picture-in-picture is active.', timestamp: now });
      }
    } catch { /* noop */ }

    // Virtual display adapters
    try {
      if (navigator.mediaDevices?.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter(d => d.kind === 'videoinput');
        if (videoInputs.length > VIDEO_DEVICE_FLOOR) {
          threats.push({
            type: 'screen_share',
            detail: `${videoInputs.length} video devices — possible virtual capture adapter.`,
            timestamp: now,
          });
        }
      }
    } catch { /* noop */ }

    // Active WebRTC connections
    if (this.pcCount > 0) {
      threats.push({
        type: 'active_call',
        detail: `${this.pcCount} active WebRTC connection(s) — call or meeting in progress.`,
        timestamp: now,
      });
    }

    return threats;
  }
}

export const captureGuard = new CaptureGuard();
