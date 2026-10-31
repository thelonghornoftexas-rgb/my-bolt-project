import { registerPlugin } from '@capacitor/core';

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

const ScreenshotBlocker = registerPlugin<ScreenshotBlockerPlugin>('ScreenshotBlocker');
const GuidedAccessEnforcer = registerPlugin<GuidedAccessPlugin>('GuidedAccessEnforcer');

export { ScreenshotBlocker, GuidedAccessEnforcer };
