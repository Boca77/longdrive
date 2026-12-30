/**
 * Passes on where everybody is. It knows nothing of roads or cars, keeps nothing on disk, and is meant for a very
 * small machine: each game works out its own driving, and this only hands the notes round.
 */
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type RawData, WebSocket, WebSocketServer } from 'ws';
import {
  AWAY,
  cleanLook,
  FULL,
  type Heard,
  IDLE,
  type Look,
  NOTE,
  OUTDATED,
  RATE,
  REFUSED,
  understand,
  VERSION,
} from '../src/net/protocol';
import type { MapId } from '../src/world/which';
import { Meets, type RaceTalk } from './meets';

export interface RelayOptions {
  port: number;
  host?: string;
  /** Pages that may connect. Any may if there are none. */
  origins?: readonly string[];
  /** The most drivers on one map, and the most connections altogether and from one address. */
  room?: number;
  most?: number;
  perAddress?: number;
  /** How long somebody may sit in a menu, in milliseconds. */
  idle?: number;
  /** How long a race waits for those who are not at the line yet, in milliseconds. */
  patience?: number;
}

/** Metres within which others are told of every move. The rest are only dots on the map. */
const NEAR = 1200;
/** Rounds between two notes about those farther off. */
const SELDOM = RATE;
/** Bytes waiting to be sent, above which somebody's line is too slow for more. */
const CLOGGED = 32_768;
/** Messages a second that no honest game comes near. */
const FLOOD = 60;
/** Of those that everybody is told about, how many a second, and how many at once. */
const TALK = 2;
const BURST = 8;

interface Driver {
  id: number;
  map: MapId;
  look: Look;
  socket: WebSocket;
  note: Buffer;
  x: number;
  z: number;
  /** Whether there is a note at all, and whether it is news. */
  placed: boolean;
  fresh: boolean;
  /** When it was last doing something. */
  active: number;
}

export interface Relay {
  port: number;
  drivers(): number;
  close(): Promise<void>;
}

export async function startRelay(options: RelayOptions): Promise<Relay> {
  const { origins = [], room = 24, most = 60, perAddress = 8, idle = 20 * 60_000 } = options;
  const drivers = new Map<number, Driver>();
  const addresses = new Map<string, number>();
  let nextId = 1;
  let round = 0;

  const http = createServer((_, answer) => {
    answer.writeHead(200, { 'content-type': 'text/plain' });
    answer.end(`${drivers.size} driving\n`);
  });
  const sockets = new WebSocketServer({
    server: http,
    maxPayload: 512,
    // Notes hardly get any smaller, and it would take a good deal of memory for each driver.
    perMessageDeflate: false,
    verifyClient: ({ origin }: { origin: string }) => !origins.length || origins.includes(origin),
  });

  const tell = (d: Driver, what: Heard): void => {
    if (d.socket.readyState === WebSocket.OPEN) d.socket.send(JSON.stringify(what));
  };
  const others = (d: Driver): Driver[] => [...drivers.values()].filter((o) => o !== d && o.map === d.map);
  const meets = new Meets(
    (id, what) => {
      const d = drivers.get(id);
      if (d) tell(d, what);
    },
    (map, what) => {
      for (const d of drivers.values()) if (d.map === map) tell(d, what);
    },
    options.patience,
  );
  const introduce = (d: Driver): Heard => ({ t: 'driver', id: d.id, ...d.look });

  const freeId = (): number => {
    while (drivers.has(nextId)) nextId = (nextId % 65_535) + 1;
    const id = nextId;
    nextId = (nextId % 65_535) + 1;
    return id;
  };

  const take = (d: Driver, data: Buffer): void => {
    if (data.length !== NOTE) return;
    const x = data.readInt32LE(4) / 100;
    const z = data.readInt32LE(12) / 100;
    const away = (data.readUInt8(2) & AWAY) !== 0;
    if (!away) d.active = Date.now();
    data.copy(d.note);
    // Nobody speaks for anybody else.
    d.note.writeUInt16LE(d.id, 0);
    Object.assign(d, { x, z, placed: true, fresh: true });
  };

  const welcome = (socket: WebSocket, request: IncomingMessage): void => {
    const address = String(request.headers['x-real-ip'] ?? request.socket.remoteAddress);
    const here = (addresses.get(address) ?? 0) + 1;
    addresses.set(address, here);
    let driver: Driver | null = null;
    let heard = 0;
    let since = Date.now();
    let words = BURST;
    let said = since;
    let alive = true;
    socket.on('error', () => socket.terminate());
    socket.on('pong', () => (alive = true));
    const late = setTimeout(() => driver ?? socket.close(REFUSED), 8000);
    const pulse = setInterval(() => {
      if (!alive) return socket.terminate();
      alive = false;
      socket.ping();
      if (driver && Date.now() - driver.active > idle) socket.close(IDLE);
    }, 30_000);
    socket.on('close', () => {
      clearTimeout(late);
      clearInterval(pulse);
      const left = addresses.get(address)! - 1;
      if (left) addresses.set(address, left);
      else addresses.delete(address);
      if (!driver) return;
      drivers.delete(driver.id);
      meets.leave(driver);
      for (const o of others(driver)) tell(o, { t: 'gone', id: driver.id });
    });
    if (here > perAddress || sockets.clients.size > most) return socket.close(FULL);

    socket.on('message', (data: RawData, binary: boolean) => {
      const now = Date.now();
      if (now - since > 1000) [since, heard] = [now, 0];
      if (++heard > FLOOD) return socket.terminate();
      if (binary) {
        if (driver) take(driver, data as Buffer);
        return;
      }
      const what = understand(String(data));
      if (!what) return;
      // Only heard by those in the same race, who have to be sure of it.
      if (['start', 'ready', 'gate', 'done'].includes(what.t)) {
        if (driver) meets.hear(driver, what as RaceTalk);
        return;
      }
      words = Math.min(BURST, words + ((now - said) / 1000) * TALK);
      said = now;
      // Whoever leaves a race has to be let go.
      if (words < 1 && what.t !== 'quit') return;
      words = Math.max(0, words - 1);
      if (what.t === 'hello') {
        if (driver) return;
        if (what.v !== VERSION) return socket.close(OUTDATED);
        const look = cleanLook({ ...what });
        driver = {
          id: freeId(),
          map: what.map,
          look,
          socket,
          note: Buffer.alloc(NOTE),
          x: 0,
          z: 0,
          placed: false,
          fresh: false,
          active: now,
        };
        const company = others(driver);
        if (company.length >= room) {
          driver = null;
          return socket.close(FULL);
        }
        drivers.set(driver.id, driver);
        tell(driver, { t: 'welcome', id: driver.id });
        for (const o of company) {
          tell(driver, introduce(o));
          tell(o, introduce(driver));
        }
        const open = meets.open(driver.map);
        if (open.t === 'meets' && open.meets.length) tell(driver, open);
      } else if (!driver) return;
      else if (what.t === 'meet' || what.t === 'quit') meets.hear(driver, what);
      else if (what.t === 'look') {
        driver.look = cleanLook({ ...what });
        for (const o of others(driver)) tell(o, introduce(driver));
      } else if (what.t === 'horn') {
        for (const o of others(driver))
          if (Math.hypot(o.x - driver.x, o.z - driver.z) < NEAR) tell(o, { t: 'horn', id: driver.id });
      }
    });
  };
  sockets.on('connection', welcome);

  /** Everybody gets one message a round with all there is to know, however many others there are. */
  const pass = setInterval(() => {
    if (drivers.size < 2) return;
    const all = ++round % SELDOM === 0;
    for (const d of drivers.values()) {
      if (d.socket.readyState !== WebSocket.OPEN || d.socket.bufferedAmount > CLOGGED) continue;
      const notes: Buffer[] = [];
      for (const o of drivers.values()) {
        if (o === d || o.map !== d.map || !o.placed) continue;
        if (all || (o.fresh && Math.hypot(o.x - d.x, o.z - d.z) < NEAR)) notes.push(o.note);
      }
      if (notes.length) d.socket.send(Buffer.concat(notes));
    }
    for (const d of drivers.values()) d.fresh = false;
  }, 1000 / RATE);

  await new Promise<void>((ready, failed) => {
    http.once('error', failed);
    http.listen(options.port, options.host ?? '127.0.0.1', ready);
  });
  return {
    port: (http.address() as AddressInfo).port,
    drivers: () => drivers.size,
    close: () =>
      new Promise((done) => {
        clearInterval(pass);
        meets.close();
        for (const s of sockets.clients) s.terminate();
        sockets.close();
        http.close(() => done());
      }),
  };
}
