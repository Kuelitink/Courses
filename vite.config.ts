import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `base: './'` : chemins relatifs, les fichiers sont servis depuis l'APK (Capacitor).
export default defineConfig({
  base: './',
  plugins: [react()],
});
