import { defineConfig } from 'vite';
import { version } from './package.json';
import { stampAssets } from './tools/stamp';

export default defineConfig({
  // Relative URLs, so the build can be served from any folder.
  base: './',
  // The number the menus show is the one in package.json, so it cannot fall behind.
  define: { __VERSION__: JSON.stringify(version) },
  plugins: [stampAssets()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
    assetsInlineLimit: 0,
  },
});
