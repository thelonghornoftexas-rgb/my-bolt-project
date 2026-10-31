// Native screenshot blocker — bridges the web app to the Capacitor
// native plugins (FLAG_SECURE on Android, secure text field + Guided
// Access on iOS). When running in a browser, falls back to the
// JavaScript-only captureGuard.
//
// All @capacitor/core imports are dynamic so the browser never loads
// Capacitor at all — it only loads on a native device.

export interface ScreenshotBlockerPlugin {
  enable(): Promise<void>;
  disable(): Promise<void>;
  isBlocked(): Promise<{ blocked: boolean }>;
}

export interface GuidedAccessPlugin {
  isActive(): Promise<{ active: boolean }>;
  request(): Promise<{ enabled: boolean }>;
}

let screenshotBlocker: ScreenshotBlockerPlugin | null = null;
let guidedAccess: GuidedAccessPlugin | null = null;
let nativeChecked = false;
let isNative = false;

async function checkNative(): Promise<boolean> {
  if (nativeChecked) return isNative;
  nativeChecked = true;
  try {
    const cap = await import('@capacitor/core');
    isNative = cap.Capacitor.isNativePlatform();
  } catch {
    isNative = false;
  }
  return isNative;
}

async function loadPlugins(): Promise<void> {
  if (!(await checkNative())) return;

  try {
    const mod = await import('@/plugins/screenshot-blocker');
    screenshotBlocker = mod.ScreenshotBlocker;
    guidedAccess = mod.GuidedAccessEnforcer;
  } catch {
    /* Native plugin not available — fall back to JS-only captureGuard */
  }
}

let pluginsLoaded = false;

export async function getNativeScreenshotBlocker(): Promise<ScreenshotBlockerPlugin | null> {
  if (!pluginsLoaded) {
    pluginsLoaded = true;
    await loadPlugins();
  }
  return screenshotBlocker;
}

export async function getGuidedAccessEnforcer(): Promise<GuidedAccessPlugin | null> {
  if (!pluginsLoaded) {
    pluginsLoaded = true;
    await loadPlugins();
  }
  return guidedAccess;
}

export async function isNativeApp(): Promise<boolean> {
  return checkNative();
}
