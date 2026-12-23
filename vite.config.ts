import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative URLs let the build run from any folder or static host.
  base: './',
  build: {
    target: 'es2022',
    // three.js is most of the bundle and is needed at once, so splitting would only add requests.
    chunkSizeWarningLimit: 1400,
    assetsInlineLimit: 0,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 60_000,
  },
});
