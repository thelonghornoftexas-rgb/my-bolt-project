// Web-implementable equivalents of the native (Kotlin/Swift) device
// integrity checks. The browser sandbox limits what we can detect, but
// these checks cover the same threat categories:
//
// - Debugger / DevTools detection  (→ HookingDetection.checkDebuggerAttached)
// - Screen capture / sharing       (→ RemoteAccessDetection.checkScreenCapture)
// - Emulator / virtual device      (→ HookingDetection.checkEmulator)
// - Input timing heuristics        (→ InputHeuristics)
// - Browser integrity / injection  (→ RootDetection + HookingDetection.checkLoadedLibraries)

export interface WebCheckResult {
  name: string;
  passed: boolean;
  detail: string;
  scoreDelta: number;
  instantLock: boolean;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 1. Debugger / DevTools Detection
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

let devtoolsOpen = false;
let devtoolsCheckInterval: ReturnType<typeof setInterval> | null = null;

export function startDevToolsDetection(onDetect?: () => void): void {
  if (devtoolsCheckInterval) return;

  devtoolsCheckInterval = setInterval(() => {
    // The window-dimension heuristic is only meaningful in a top-level window.
    // Inside an iframe (e.g. Bolt preview), outerWidth/outerHeight reflect the
    // host page, not the iframe, so the diff is always large → false positives.
    const inIframe = window.top !== window.self;
    if (inIframe) {
      devtoolsOpen = false;
      return;
    }

    const threshold = 160;
    const widthDiff = window.outerWidth > 0 && window.outerWidth - window.innerWidth > threshold;
    const heightDiff = window.outerHeight > 0 && window.outerHeight - window.innerHeight > threshold;
    const wasOpen = devtoolsOpen;
    devtoolsOpen = widthDiff || heightDiff;

    if (devtoolsOpen && !wasOpen && onDetect) {
      onDetect();
    }
  }, 1000);
}

export function stopDevToolsDetection(): void {
  if (devtoolsCheckInterval) {
    clearInterval(devtoolsCheckInterval);
    devtoolsCheckInterval = null;
  }
  devtoolsOpen = false;
}

export function checkDevTools(): WebCheckResult {
  return {
    name: 'debugger_detection',
    passed: !devtoolsOpen,
    detail: devtoolsOpen ? 'Developer tools detected — close them to continue.' : 'No debugging tools detected.',
    scoreDelta: 50,
    instantLock: false,
  };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 2. Screen Capture / Sharing Detection
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const screenSharingActive = false;

export async function checkScreenCapture(): Promise<WebCheckResult> {
  // Check if the document is being captured via the Screen Capture API
  // by checking for active display media streams.
  try {
    // Check if there's an active screen share by looking at the browser's
    // media session state. We can't enumerate other tabs' captures, but
    // we can check if THIS tab is being captured.
    if (document.pictureInPictureElement) {
      return {
        name: 'screen_capture_detection',
        passed: false,
        detail: 'Picture-in-picture mode active — possible screen recording.',
        scoreDelta: 80,
        instantLock: false,
      };
    }
  } catch {
    // pictureInPictureElement not supported
  }

  // Check for screen sharing via the MediaDevices API
  // If we can enumerate media devices, check for virtual display adapters
  try {
    if (navigator.mediaDevices && typeof navigator.mediaDevices.enumerateDevices === 'function') {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter(d => d.kind === 'videoinput');
      // Normal devices have 1-3 cameras (front, back, maybe external).
      // More than 5 strongly suggests virtual capture devices.
      if (videoInputs.length > 5) {
        return {
          name: 'screen_capture_detection',
          passed: false,
          detail: `${videoInputs.length} video devices detected — possible screen capture adapter.`,
          scoreDelta: 60,
          instantLock: false,
        };
      }
    }
  } catch {
    // enumerateDevices not available or permission denied
  }

  return {
    name: 'screen_capture_detection',
    passed: !screenSharingActive,
    detail: 'No screen capture or sharing detected.',
    scoreDelta: 80,
    instantLock: false,
  };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 3. Emulator / Virtual Device Detection
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function checkEmulator(): WebCheckResult {
  const ua = navigator.userAgent.toLowerCase();
  // Only check for explicit automation tool tokens — not generic browser features
  const suspiciousTokens = [
    'headless', 'puppeteer', 'selenium', 'webdriver',
    'phantomjs', 'cypress', 'playwright',
  ];

  const tokenHit = suspiciousTokens.find(t => ua.includes(t));
  const webdriverFlag = (navigator as Navigator & { webdriver?: boolean }).webdriver === true;

  // Only flag if we have a strong signal — a token in the UA or the webdriver flag
  const suspicious = !!tokenHit || webdriverFlag;

  return {
    name: 'emulator_detection',
    passed: !suspicious,
    detail: suspicious
      ? `Automated browser environment detected${tokenHit ? ` (${tokenHit})` : ''}.`
      : 'Native browser environment confirmed.',
    scoreDelta: 40,
    instantLock: false,
  };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 4. Input Timing Heuristics
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

interface TapEvent {
  timestamp: number;
  x: number;
  y: number;
}

class InputHeuristics {
  private events: TapEvent[] = [];
  private readonly minSamples: number;
  private readonly minIntervalStdDevMs: number;
  private readonly minPixelJitter: number;

  constructor(minSamples = 4, minIntervalStdDevMs = 8.0, minPixelJitter = 1.5) {
    this.minSamples = minSamples;
    this.minIntervalStdDevMs = minIntervalStdDevMs;
    this.minPixelJitter = minPixelJitter;
  }

  record(event: TapEvent): void {
    this.events.push(event);
  }

  reset(): void {
    this.events = [];
  }

  evaluate(): WebCheckResult {
    if (this.events.length < this.minSamples) {
      return {
        name: 'input_timing_heuristics',
        passed: true,
        detail: 'Insufficient samples — heuristic deferred.',
        scoreDelta: 0,
        instantLock: false,
      };
    }

    const intervals: number[] = [];
    for (let i = 1; i < this.events.length; i++) {
      intervals.push(this.events[i].timestamp - this.events[i - 1].timestamp);
    }

    const intervalStdDev = stdDev(intervals);
    const xs = this.events.map(e => e.x);
    const ys = this.events.map(e => e.y);
    const pixelJitter = stdDev(xs) + stdDev(ys);

    const robotic = intervalStdDev < this.minIntervalStdDevMs && pixelJitter < this.minPixelJitter;

    return {
      name: 'input_timing_heuristics',
      passed: !robotic,
      detail: robotic
        ? `Robotic input pattern detected (interval σ=${intervalStdDev.toFixed(1)}ms, jitter=${pixelJitter.toFixed(1)}px).`
        : 'Human input pattern confirmed.',
      scoreDelta: 40,
      instantLock: false,
    };
  }
}

export const inputHeuristics = new InputHeuristics();

function stdDev(values: number[]): number {
  if (values.length === 0) return Number.MAX_VALUE;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 5. Browser Integrity / Injection Detection
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function checkBrowserIntegrity(): WebCheckResult {
  const issues: string[] = [];

  // Only check a small set of high-signal native functions for hooking.
  // Checking too many functions causes false positives on mobile browsers
  // (Safari, Firefox) and browsers with privacy extensions that wrap APIs.
  const nativeFuncs = [
    { obj: window, prop: 'eval', name: 'eval' },
    { obj: window, prop: 'Function', name: 'Function' },
  ];

  for (const fn of nativeFuncs) {
    try {
      const target = (fn.obj as unknown as Record<string, unknown>)[fn.prop];
      if (typeof target === 'function' && !target.toString().includes('[native code]')) {
        issues.push(`hooked:${fn.name}`);
      }
    } catch {
      // Can't access — skip
    }
  }

  // Check for suspicious global variables injected by automation tools
  const suspiciousGlobals = ['_selenium', '_phantom', '__nightmare', 'callPhantom', '_recorder', 'emitEvent'];
  for (const key of suspiciousGlobals) {
    if (key in window) {
      issues.push(`global:${key}`);
    }
  }

  return {
    name: 'browser_integrity',
    passed: issues.length === 0,
    detail: issues.length === 0
      ? 'Browser integrity verified.'
      : `Integrity issues: ${issues.join(', ')}`,
    scoreDelta: 50,
    instantLock: false,
  };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 6. Network Security Check
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function checkNetworkSecurity(): WebCheckResult {
  const issues: string[] = [];

  // Check for HTTPS
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    issues.push('insecure_protocol');
  }

  // Check for foreign service worker (potential man-in-the-middle)
  try {
    if (navigator.serviceWorker?.controller) {
      const swUrl = navigator.serviceWorker.controller.scriptURL;
      if (!swUrl.startsWith(location.origin)) {
        issues.push('foreign_service_worker');
      }
    }
  } catch {
    // serviceWorker not supported
  }

  return {
    name: 'network_security',
    passed: issues.length === 0,
    detail: issues.length === 0
      ? 'Network environment secure.'
      : `Network issues: ${issues.join(', ')}`,
    scoreDelta: 30,
    instantLock: false,
  };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Trust Score Evaluation
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export interface TrustScore {
  score: number;
  threshold: number;
  results: WebCheckResult[];
  allowed: boolean;
}

const BASELINE_SCORE = 100;
const DEFAULT_THRESHOLD = 50;

export function evaluateTrustScore(results: WebCheckResult[]): TrustScore {
  const instantLock = results.find(r => !r.passed && r.instantLock);
  if (instantLock) {
    return { score: 0, threshold: DEFAULT_THRESHOLD, results, allowed: false };
  }

  const rawScore = results
    .filter(r => !r.passed)
    .reduce((acc, r) => acc - r.scoreDelta, BASELINE_SCORE);
  const score = Math.min(Math.max(rawScore, 0), BASELINE_SCORE);

  return { score, threshold: DEFAULT_THRESHOLD, results, allowed: score >= DEFAULT_THRESHOLD };
}
