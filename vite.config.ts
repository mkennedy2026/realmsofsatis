import { defineConfig } from 'vite';

export default defineConfig({
  // Relative URLs, so the build can be served from any folder.
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
    assetsInlineLimit: 0,
  },
});
