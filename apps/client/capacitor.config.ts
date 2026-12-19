// Capacitor: the store apps for Android and iOS wrap the web build (dist) in a native WebView.
// `npm run cap:sync` builds the client and copies it into android/ and ios/; see README → Mobile apps.
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // The store id: permanent once the app is published in Google Play / the App Store.
  appId: 'com.manducat.game',
  appName: 'Manducat',
  webDir: 'dist',
  backgroundColor: '#090a14',
  android: { backgroundColor: '#090a14' },
  ios: { backgroundColor: '#090a14', contentInset: 'never' },
  plugins: {
    // Edge to edge: the page draws under the system bars and pads itself with env(safe-area-inset-*).
    SystemBars: { insetsHandling: 'native', initialViewportFitValueHint: 'cover', style: 'DARK' },
    // Hidden by the app (meta/native.ts) once the menu is drawn; 3 s at most if the page fails to start.
    SplashScreen: { launchAutoHide: true, launchShowDuration: 3000, backgroundColor: '#090a14', showSpinner: false },
  },
};

export default config;
