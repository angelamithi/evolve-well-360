import { defineConfig } from 'vite';
// Two pages from one code base:
//   index.html      the members' phone app (also what Capacitor packages for the stores)
//   dashboard.html  the clinicians' web dashboard (served by the VPS)
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist', target: 'es2020', chunkSizeWarningLimit: 1000,
    rollupOptions: { input: { app: 'index.html', dashboard: 'dashboard.html' } }
  }
});
