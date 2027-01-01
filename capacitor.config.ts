import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.coimbatorechesscentre.academy',
  appName: 'CCC Academy',
  webDir: 'dist',
  backgroundColor: '#0f172a',
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
    allowNavigation: [
      'portal.coimbatorechesscentre.com',
      '*.coimbatorechesscentre.com',
      '*.supabase.co',
    ],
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
