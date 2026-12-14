import type { CapacitorConfig } from '@capacitor/cli';

// The Android and iOS apps wrap the same web app (built into dist/ with CAPACITOR=1).
// appId is permanent once the app is in a store: don't change it.
const config: CapacitorConfig = {
  appId: 'com.goldenlereve.famodfarmer',
  appName: 'FamodFarmer',
  webDir: 'dist',
  android: {
    // Farm phones are often older Android: keep the WebView's own back-button and keyboard behaviour.
    allowMixedContent: false
  },
  plugins: {
    SplashScreen: {
      // Static native splash (leaf green + logo) while the app loads. The animated intro, once approved, plays in the web app after this.
      launchShowDuration: 600,
      launchAutoHide: true,
      backgroundColor: '#1f6b3a',
      showSpinner: false,
      androidScaleType: 'CENTER_INSIDE'
    }
  }
};

export default config;
