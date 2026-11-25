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
    // Only in-app navigations are permitted — external links open in the
    // system browser, the WebView cannot be redirected to arbitrary domains.
    limitsNavigationsToAppBoundDomains: true,
  },
  server: {
    // Strict: the webview only serves the bundled app over TLS
    androidScheme: 'https',
  },
};

export default config;
