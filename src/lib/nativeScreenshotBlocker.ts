// Native screenshot blocker — bridges the web app to the Capacitor
// native plugins (FLAG_SECURE on Android, secure text field + Guided
// Access on iOS). When running in a browser, falls back to the
// JavaScript-only captureGuard.
//
// We use a variable indirection for the dynamic import so Vite's
// static analysis never tries to resolve or pre-bundle @capacitor/core
// — the browser never loads Capacitor at all.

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

// Variable indirection — Vite cannot statically resolve this import,
// so it's left as a runtime dynamic import that only fires on a device.
const CAPACITOR_MODULE = '@capacitor/core';
const PLUGIN_MODULE = '@/plugins/screenshot-blocker';

async function checkNative(): Promise<boolean> {
  if (nativeChecked) return isNative;
  nativeChecked = true;
  try {
    const cap = await import(/* @vite-ignore */ CAPACITOR_MODULE);
    isNative = cap.Capacitor.isNativePlatform();
  } catch {
    isNative = false;
  }
  return isNative;
}

async function loadPlugins(): Promise<void> {
  if (!(await checkNative())) return;

  try {
    const mod = await import(/* @vite-ignore */ PLUGIN_MODULE);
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
