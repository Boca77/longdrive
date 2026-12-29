import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { picker } from './tools/picker/serve.ts';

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

/**
 * Has the browser fetch the game itself along with the page, as `main.ts` only asks for it later.
 * What only one of the maps needs is left for when it is wanted.
 */
const early: Plugin = {
  name: 'early-start',
  transformIndexHtml: {
    order: 'post',
    handler: (_, { bundle }) =>
      Object.values(bundle ?? {})
        .filter(
          (file) =>
            file.type === 'chunk' && file.isDynamicEntry && !file.facadeModuleId?.includes('/skopje/'),
        )
        .map((file) => ({
          tag: 'link',
          attrs: { rel: 'modulepreload', crossorigin: true, href: `./${file.fileName}` },
          injectTo: 'head' as const,
        })),
  },
};

export default defineConfig({
  // Relative URLs let the build run from any folder or static host.
  base: './',
  plugins: [site, early, picker],
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    // three.js is most of the bundle and is needed at once, so splitting would only add requests.
    chunkSizeWarningLimit: 1600,
    assetsInlineLimit: 0,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 60_000,
  },
});
