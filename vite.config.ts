import { defineConfig } from 'vite';
import { stampAssets } from './tools/stamp';

export default defineConfig({
  // Relative URLs, so the build can be served from any folder.
  base: './',
  plugins: [stampAssets()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
    assetsInlineLimit: 0,
  },
});
