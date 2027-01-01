import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.coimbatorechesscentre.academy',
  appName: 'CCC Academy',
  webDir: 'dist',
  backgroundColor: '#0f172a',
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
    // Bundled `dist/` is safer for offline reliability, Play Store review, and fast startup.
    // To point temporarily at your live Vercel preview URL for instant UI updates without
    // rebuilding the APK, uncomment the line below (not recommended for Play Store release):
    // url: 'https://YOUR-MOBILE-APP-PREVIEW.vercel.app',
  },
  ios: {
    contentInset: 'automatic',
  },
  android: {
    backgroundColor: '#0f172a',
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#0f172a',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0f172a',
      overlaysWebView: false,
    },
  },
};

export default config;
