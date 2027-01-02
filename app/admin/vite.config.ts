import { defineConfig } from 'vite';
/** the management page: its own small site beside the app, never part of the app's files */
const id = process.env.DARBAK_T ?? new Date().toISOString();
export default defineConfig({ root: import.meta.dirname, base: './', define: { 'import.meta.env.VITE_DATA_URL': '"../data/"', __ID__: JSON.stringify(id) }, plugins: [{ name: 'version', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id }) }); } }], build: { outDir: '../dist/admin', emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 2000 }, worker: { format: 'es' } });
