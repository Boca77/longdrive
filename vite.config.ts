import path from 'node:path';
import { ServerHandler } from '@netlify/server-dev';
import type { Server } from 'node:http';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { PATH } from './src/net/protocol.ts';

/** Runs `netlify/server` beside the dev and preview servers, so that driving together works there too. */
function together(): Plugin {
  const attach = (http: { on: Server['on'] } | null): void => {
    const projectRoot = path.resolve(import.meta.dirname);
    const logger = { log: console.warn, warn: console.warn, error: console.error };
    const server = new ServerHandler({ projectRoot, logger });
    http?.on('upgrade', (request, socket, head) => {
      if (request.url !== PATH) return;
      void server.handleUpgrade(request, socket, head).then((taken) => taken || socket.destroy());
    });
    http?.on('close', () => void server.stop());
  };
  return {
    name: 'together',
    apply: 'serve',
    configureServer: ({ httpServer }) => attach(httpServer as Server | null),
    configurePreviewServer: ({ httpServer }) => attach(httpServer as Server),
  };
}

export default defineConfig({
  plugins: [together()],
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
