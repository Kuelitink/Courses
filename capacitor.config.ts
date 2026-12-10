import type { CapacitorConfig } from '@capacitor/cli';

// Appli Android (APK) : construite par `npm run build:android` puis empaquetée par Capacitor.
const config: CapacitorConfig = {
  appId: 'io.github.kuelitink.courses',
  appName: 'Courses',
  webDir: 'dist',
  android: {
    backgroundColor: '#fef7d6',
  },
  plugins: {
    // Requêtes HTTP natives : lecture du Google Sheets sans blocage CORS.
    CapacitorHttp: { enabled: true },
    SystemBars: { style: 'LIGHT' },
  },
};

export default config;
