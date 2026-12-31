import { defineConfig } from 'vitest/config';
import { version } from './package.json';
import { stampAssets } from './tools/stamp';

export default defineConfig({
  // Relative URLs, so the build can be served from any folder.
  base: './',
  // The number the menus show is the one in package.json, so it cannot fall behind.
  define: { __VERSION__: JSON.stringify(version) },
  plugins: [stampAssets()],
  // Whole dungeons are generated in the tests, and the build server is slower than a desk.
  test: { testTimeout: 30_000 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
    assetsInlineLimit: 0,
  },
});
