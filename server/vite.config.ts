import { defineConfig } from 'vite';

/** Packs the relay into one file, so that the machine it runs on needs Node and nothing else. */
export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: 'server/main.ts',
    outDir: 'dist-relay',
    target: 'node22',
    rollupOptions: { output: { entryFileNames: 'relay.mjs' } },
  },
});
