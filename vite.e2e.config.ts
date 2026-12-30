import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Compile the harness separately. Sharing entry chunks with the SPA would
// mount two React roots when a route imports one of the same dialogs.
export default defineConfig({
  plugins: [react()],
  publicDir: false,
  build: {
    outDir: 'node_modules/.cache/propcontrol-e2e',
    emptyOutDir: false,
    assetsDir: 'fixture-assets',
    rollupOptions: { input: 'e2e/fixtures/modal-scroll.html' },
  },
});
