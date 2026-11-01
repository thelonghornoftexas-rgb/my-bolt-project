import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.votenandi.app',
  appName: 'CivicPulse',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  captureInput: true,
  backgroundColor: '#ffffffff',
  webContentsDebuggingEnabled: false,
  initialZoom: 100,
    androidScheme: 'https',
  },
  ios: {
    contentInset: 'always',
    backgroundColor: '#ffffffff',
    limitsNavigationsToAppBoundDomains: false,
  },
};

export default config;
