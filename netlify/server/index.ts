/** Netlify Server: the meeting place for people who drive together. The game itself is static files. */
import { type Config, getWebSockets, onShutdown, upgradeWebSocket } from '@netlify/server';
import { Hub } from './hub.ts';

const SWEEP = 5000;

const hub = new Hub();
let sweeping: NodeJS.Timeout | undefined;

export default (request: Request): Response => {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
    return new Response('This is where Longdrive players meet. Open the game to join them.', { status: 426 });
  }
  const { socket, response } = upgradeWebSocket(request, { idleTimeout: 30 });
  const guest = hub.enter(
    {
      send: (text) => {
        if (socket.readyState === socket.OPEN) socket.send(text);
      },
      close: (code, reason) => socket.close(code, reason),
      get backlog() {
        return socket.bufferedAmount;
      },
    },
    Date.now(),
  );
  socket.onmessage = (e) => hub.hear(guest, e.data, Date.now());
  socket.onclose = () => hub.leave(guest);
  // A close always follows; without a listener the error would be thrown.
  socket.onerror = () => undefined;
  sweeping ??= setInterval(() => {
    hub.sweep(Date.now());
    if (hub.busy) return;
    clearInterval(sweeping);
    sweeping = undefined;
  }, SWEEP);
  return response;
};

// The games come back by themselves and meet again on the next instance.
onShutdown(() => {
  for (const socket of getWebSockets()) socket.close(1012, 'Restarting');
});

export const config: Config = {
  // The same as PATH in src/net/protocol.ts. Netlify reads this without running it.
  path: '/together',
  region: 'fra',
  size: 'small',
  // Drives live in memory, so everybody has to end up in the same place.
  scale: { max: 1 },
};
