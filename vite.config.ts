import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Link previews need the picture's full address. Netlify says what the site's main one is while
 * building, so this follows a change of domain by itself.
 */
const site: Plugin = {
  name: 'site-address',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => {
      const { NETLIFY, URL: address } = process.env;
      return html.replaceAll('%SITE%', NETLIFY && address ? `${address.replace(/\/$/, '')}/` : './');
    },
  },
};

export default defineConfig({
  // Relative URLs let the build run from any folder or static host.
  base: './',
  plugins: [site],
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
