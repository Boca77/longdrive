/** Starts the relay. `PORT` is where it listens, `ORIGINS` the pages that may connect, with commas between. */
import { startRelay } from './relay';

const { PORT = '8787', ORIGINS = '' } = process.env;
const relay = await startRelay({ port: Number(PORT), origins: ORIGINS.split(',').filter(Boolean) });
process.stdout.write(`Listening on ${relay.port}\n`);
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => void relay.close().then(() => process.exit(0)));
