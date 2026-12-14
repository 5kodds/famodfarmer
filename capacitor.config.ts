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
      // Plain warm-cream screen while the app loads; the brand intro (src/components/Splash.tsx) then plays on the same cream.
      launchShowDuration: 600,
      launchAutoHide: true,
      backgroundColor: '#f6efe0',
      showSpinner: false,
      androidScaleType: 'CENTER_INSIDE'
    }
  }
};

export default config;
