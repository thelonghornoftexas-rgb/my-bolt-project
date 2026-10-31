// Native screenshot blocker — bridges the web app to the Capacitor
// native plugins (FLAG_SECURE on Android, secure text field + Guided
// Access on iOS). When running in a browser, falls back to the
// JavaScript-only captureGuard.

import { Capacitor } from '@capacitor/core';

export interface ScreenshotBlockerPlugin {
  enable(): Promise<void>;
  disable(): Promise<void>;
  isBlocked(): Promise<{ blocked: boolean }>;
}

export interface GuidedAccessPlugin {
  isActive(): Promise<{ active: boolean }>;
  request(): Promise<{ enabled: boolean }>;
}

// ── Plugin registration (Capacitor auto-registers on native) ───────

let screenshotBlocker: ScreenshotBlockerPlugin | null = null;
let guidedAccess: GuidedAccessPlugin | null = null;

async function loadPlugins(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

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

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}
