// This file is only loaded on native platforms via dynamic import.
// The registerPlugin import is also dynamic so Vite never tries to
// statically analyze or pre-bundle @capacitor/core for the web build.

export interface ScreenshotBlockerOptions {
  enabled: boolean;
}

export interface ScreenshotBlockerPlugin {
  enable(options?: ScreenshotBlockerOptions): Promise<void>;
  disable(): Promise<void>;
  isBlocked(): Promise<{ blocked: boolean }>;
}

export interface GuidedAccessPlugin {
  isActive(): Promise<{ active: boolean }>;
  request(): Promise<{ enabled: boolean }>;
}

const CAPACITOR_MODULE = '@capacitor/core';

let ScreenshotBlockerInstance: ScreenshotBlockerPlugin | null = null;
let GuidedAccessEnforcerInstance: GuidedAccessPlugin | null = null;
let initialized = false;

async function init(): Promise<void> {
  if (initialized) return;
  initialized = true;
  try {
    const cap = await import(/* @vite-ignore */ CAPACITOR_MODULE);
    const registerPlugin = cap.registerPlugin;
    ScreenshotBlockerInstance = registerPlugin('ScreenshotBlocker');
    GuidedAccessEnforcerInstance = registerPlugin('GuidedAccessEnforcer');
  } catch {
    /* not on native platform */
  }
}

export const ScreenshotBlocker: ScreenshotBlockerPlugin = {
  async enable() { await init(); await ScreenshotBlockerInstance?.enable(); },
  async disable() { await init(); await ScreenshotBlockerInstance?.disable(); },
  async isBlocked() { await init(); return ScreenshotBlockerInstance ? ScreenshotBlockerInstance.isBlocked() : { blocked: false }; },
};

export const GuidedAccessEnforcer: GuidedAccessPlugin = {
  async isActive() { await init(); return GuidedAccessEnforcerInstance ? GuidedAccessEnforcerInstance.isActive() : { active: false }; },
  async request() { await init(); return GuidedAccessEnforcerInstance ? GuidedAccessEnforcerInstance.request() : { enabled: false }; },
};
