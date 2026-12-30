// Optional Capacitor configuration for packaging this PWA build (`dist/`)
// into native Android (APK/AAB) and iOS (IPA) apps.
// To activate native builds later:
//   npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
//   npx cap add android
//   npx cap add ios
//   npm run build && npx cap sync
const config = {
  appId: 'com.coimbatorechesscentre.academy',
  appName: 'CCC Academy',
  webDir: 'dist',
  bundledWebRuntime: false,
  backgroundColor: '#000000',
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
  ios: {
    contentInset: 'automatic',
  },
  android: {
    backgroundColor: '#000000',
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#000000',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#000000',
    },
  },
};

export default config;
