import { defineConfig } from 'vite';
import { offlinePlugin } from './scripts/offline-plugin.mjs';
export default defineConfig({ plugins: [offlinePlugin()], server: { proxy: { '/api': 'http://127.0.0.1:8787' } } });
