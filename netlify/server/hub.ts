/**
 * The drives that are going on, and who is in them. It passes on what each player says to the others
 * and keeps nothing: a drive is gone once the last one leaves. Knows nothing of sockets, for the tests.
 */
import {
  BYE,
  CODE_LENGTH,
  LETTERS,
  type Look,
  MOST,
  readCode,
  readName,
  readReport,
  type Sky,
  type ToPlayer,
  VERSION,
} from '../../src/net/protocol.ts';

/** The way back to one player. */
export interface Wire {
  send(text: string): void;
  close(code: number, reason: string): void;
  /** Bytes that have yet to go out. */
  readonly backlog: number;
}

export interface Guest {
  readonly wire: Wire;
  id: number;
  look: Look;
  room: Room | null;
  /** When it came or last drove, and how many more messages it may send for now. */
  active: number;
  heard: number;
  credit: number;
}

interface Room {
  code: string;
  sky: Sky;
  guests: Map<number, Guest>;
  next: number;
}

const MOST_ROOMS = 150;
/** Messages a second, and in one go. A game sends about 15. */
const RATE = 40;
const BURST = 80;
const LONGEST = 1000;
/** Whoever reads this slowly misses some positions, which are soon out of date anyway. */
const CLOGGED = 32_000;
const SHY = 10_000;
/** After this long without driving somebody has gone for good. */
const IDLE = 15 * 60_000;
const PARKED = 8 | 16;

const word = (raw: unknown): string => (typeof raw === 'string' && /^[a-z]{1,12}$/.test(raw) ? raw : '');

const readLook = (raw: unknown): Look => {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return { name: readName(r['name']) || 'Driver', car: word(r['car']), paint: word(r['paint']) };
};

const readSky = (raw: unknown): Sky => {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return { time: word(r['time']), weather: word(r['weather']) };
};

export class Hub {
  private readonly rooms = new Map<string, Room>();
  private readonly guests = new Set<Guest>();

  private readonly random: () => number;

  // Spelled out, as Node only strips types and knows no shorthand for this.
  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  /** Whether anybody is there. */
  get busy(): boolean {
    return this.guests.size > 0;
  }

  enter(wire: Wire, now: number): Guest {
    const look = { name: '', car: '', paint: '' };
    const guest: Guest = { wire, id: 0, look, room: null, active: now, heard: now, credit: BURST };
    this.guests.add(guest);
    return guest;
  }

  hear(guest: Guest, text: unknown, now: number): void {
    if (!this.guests.has(guest)) return;
    guest.credit = Math.min(BURST, guest.credit + ((now - guest.heard) / 1000) * RATE) - 1;
    guest.heard = now;
    if (guest.credit < 0 || typeof text !== 'string' || text.length > LONGEST) {
      this.dismiss(guest, BYE.noise, 'Too much');
      return;
    }
    let said: Record<string, unknown>;
    try {
      said = JSON.parse(text) as Record<string, unknown>;
    } catch {
      said = {};
    }
    const { room } = guest;
    if (said?.['kind'] === 'hello' && !room) this.welcome(guest, said, now);
    else if (said?.['kind'] === 'at' && room) {
      const at = readReport(said['at']);
      if (!at) return;
      if (!(at.at(-1)! & PARKED)) guest.active = now;
      this.tell(room, guest, { kind: 'at', id: guest.id, at });
    } else if (said?.['kind'] === 'look' && room) {
      guest.look = readLook(said['look']);
      this.tell(room, guest, { kind: 'player', player: { id: guest.id, look: guest.look } });
    } else if (said?.['kind'] === 'sky' && room) {
      room.sky = readSky(said['sky']);
      this.tell(room, guest, { kind: 'sky', sky: room.sky });
    } else this.dismiss(guest, BYE.noise, 'Not understood');
  }

  private welcome(guest: Guest, said: Record<string, unknown>, now: number): void {
    if (said['version'] !== VERSION) {
      this.dismiss(guest, BYE.version, 'Another version');
      return;
    }
    const wanted = typeof said['code'] === 'string' ? readCode(said['code']) : null;
    let room = wanted ? this.rooms.get(wanted) : undefined;
    if (!room) {
      if (said['make'] !== true) {
        this.dismiss(guest, BYE.unknown, 'No such drive');
        return;
      }
      if (this.rooms.size >= MOST_ROOMS) {
        this.dismiss(guest, BYE.busy, 'Too many drives');
        return;
      }
      room = { code: wanted ?? this.freshCode(), sky: readSky(said['sky']), guests: new Map(), next: 1 };
      this.rooms.set(room.code, room);
    }
    if (room.guests.size >= MOST) {
      this.dismiss(guest, BYE.full, 'Full');
      return;
    }
    guest.id = room.next++;
    guest.look = readLook(said['look']);
    guest.room = room;
    guest.active = now;
    const players = [...room.guests.values()].map(({ id, look }) => ({ id, look }));
    room.guests.set(guest.id, guest);
    this.send(guest, { kind: 'welcome', code: room.code, you: guest.id, players, sky: room.sky });
    this.tell(room, guest, { kind: 'player', player: { id: guest.id, look: guest.look } });
  }

  private freshCode(): string {
    for (;;) {
      const letter = (): string => LETTERS[Math.floor(this.random() * LETTERS.length)]!;
      const code = Array.from({ length: CODE_LENGTH }, letter).join('');
      if (!this.rooms.has(code)) return code;
    }
  }

  leave(guest: Guest): void {
    this.guests.delete(guest);
    const { room } = guest;
    if (!room) return;
    guest.room = null;
    room.guests.delete(guest.id);
    if (room.guests.size) this.tell(room, guest, { kind: 'left', id: guest.id });
    else this.rooms.delete(room.code);
  }

  /** Sees off whoever has forgotten to leave. Call it every few seconds. */
  sweep(now: number): void {
    for (const g of [...this.guests]) {
      if (now - g.active > (g.room ? IDLE : SHY)) this.dismiss(g, BYE.idle, 'Away');
    }
  }

  private dismiss(guest: Guest, code: number, reason: string): void {
    this.leave(guest);
    guest.wire.close(code, reason);
  }

  private send(guest: Guest, what: ToPlayer): void {
    guest.wire.send(JSON.stringify(what));
  }

  private tell(room: Room, from: Guest, what: ToPlayer): void {
    const text = JSON.stringify(what);
    for (const g of room.guests.values()) {
      if (g === from || (what.kind === 'at' && g.wire.backlog > CLOGGED)) continue;
      g.wire.send(text);
    }
  }
}
