import { defineConfig } from 'vite';
/** the management page: its own small site beside the app, never part of the app's files */
export default defineConfig({ root: import.meta.dirname, base: './', define: { 'import.meta.env.VITE_DATA_URL': '"../data/"' }, build: { outDir: '../dist/admin', emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 2000 }, worker: { format: 'es' } });
