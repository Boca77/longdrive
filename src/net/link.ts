/** The line to the server while driving together. Finds its way back by itself when it is cut. */
import {
  BEAT,
  BYE,
  type Look,
  PATH,
  type Player,
  type Report,
  type Sky,
  type ToPlayer,
  type ToServer,
  VERSION,
} from './protocol';

export type LinkState = 'off' | 'joining' | 'on' | 'lost';

export interface LinkEvents {
  /** The state, the code or the list of players is different now. */
  changed(): void;
  arrived(player: Player): void;
  left(player: Player): void;
  report(id: number, at: Report): void;
  sky(sky: Sky): void;
  /** It is over, or never began, and why. */
  ended(why: string): void;
}

const REASONS: Record<number, string> = {
  [BYE.full]: 'That drive is full. Eight cars is the most.',
  [BYE.unknown]: 'Nobody is driving under that code. Check it, or start a drive of your own.',
  [BYE.idle]: 'You were parked for so long that you left the drive.',
  [BYE.version]: 'There is a newer version of the game. Reload the page to join.',
  [BYE.busy]: 'Too many people are driving just now. Try again in a while.',
};
const UNREACHABLE = 'The server can’t be reached. Check your connection and try again.';
const LOST = 'The connection to the others was lost.';

/** Starting the server from cold takes a few seconds. */
const PATIENCE = 20_000;
const TRIES = 8;
/** Between reports while nothing moves. */
const SLOW_BEAT = 1000;

const same = (a: object, b: object): boolean => JSON.stringify(a) === JSON.stringify(b);

export class Link {
  state: LinkState = 'off';
  code = '';
  readonly players = new Map<number, Player>();
  private socket: WebSocket | null = null;
  private look: Look = { name: '', car: '', paint: '' };
  private sky: Sky = { time: '', weather: '' };
  private tries = 0;
  private timer = 0;
  private sent = -Infinity;
  private resting = false;

  constructor(private readonly events: LinkEvents) {}

  /** Joins a drive, or starts one if there is no code. With `make` one is started under the code if need be. */
  join(code: string | null, make: boolean, look: Look, sky: Sky): void {
    this.leave();
    this.look = look;
    this.sky = sky;
    this.state = 'joining';
    this.open(code, make);
    this.events.changed();
  }

  private open(code: string | null, make: boolean): void {
    const { protocol, host } = window.location;
    let socket: WebSocket;
    try {
      socket = new WebSocket(`${protocol === 'https:' ? 'wss' : 'ws'}://${host}${PATH}`);
    } catch {
      // Opened from a file, or inside a page that allows no connections.
      this.end(UNREACHABLE);
      return;
    }
    this.socket = socket;
    this.timer = window.setTimeout(() => socket.close(), PATIENCE);
    // A socket that has been given up may still have something to say.
    const mine = (): boolean => this.socket === socket;
    socket.onopen = () => {
      if (!mine()) return;
      this.say({ kind: 'hello', version: VERSION, code, make, look: this.look, sky: this.sky });
    };
    socket.onmessage = (e) => mine() && this.hear(JSON.parse(String(e.data)) as ToPlayer);
    socket.onclose = (e) => mine() && this.closed(e.code);
  }

  private closed(code: number): void {
    window.clearTimeout(this.timer);
    this.socket = null;
    const reason = REASONS[code];
    const again = this.state === 'on' || this.state === 'lost';
    if (reason || !again || this.tries >= TRIES) {
      this.end(reason ?? (again ? LOST : UNREACHABLE));
      return;
    }
    this.players.clear();
    this.state = 'lost';
    // Not all at the same moment.
    const wait = Math.min(8000, 400 * 2 ** this.tries++) * (0.7 + Math.random() * 0.6);
    this.timer = window.setTimeout(() => this.open(this.code, true), wait);
    this.events.changed();
  }

  private hear(m: ToPlayer): void {
    const { players, events } = this;
    if (m.kind === 'at') {
      events.report(m.id, m.at);
      return;
    }
    if (m.kind === 'sky') {
      this.sky = m.sky;
      events.sky(m.sky);
      return;
    }
    if (m.kind === 'welcome') {
      window.clearTimeout(this.timer);
      this.state = 'on';
      this.tries = 0;
      this.sent = -Infinity;
      this.code = m.code;
      this.sky = m.sky;
      players.clear();
      for (const p of m.players) players.set(p.id, p);
      events.sky(m.sky);
    } else if (m.kind === 'player') {
      const known = players.has(m.player.id);
      players.set(m.player.id, m.player);
      if (!known) events.arrived(m.player);
    } else {
      const gone = players.get(m.id);
      players.delete(m.id);
      if (gone) events.left(gone);
    }
    events.changed();
  }

  private say(what: ToServer): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(what));
  }

  /** Tells the others about a change of car, paint or name. */
  setLook(look: Look): void {
    if (same(look, this.look)) return;
    this.look = look;
    if (this.state === 'on') this.say({ kind: 'look', look });
  }

  setSky(sky: Sky): void {
    if (same(sky, this.sky)) return;
    this.sky = sky;
    if (this.state === 'on') this.say({ kind: 'sky', sky });
  }

  /** Call every frame; it sends as often as is useful. `resting` is when the car can't move. */
  report(now: number, resting: boolean, make: () => Report): void {
    if (this.state !== 'on') return;
    const due = now - this.sent >= (resting ? SLOW_BEAT : BEAT - 4);
    if (!due && resting === this.resting) return;
    this.sent = now;
    this.resting = resting;
    this.say({ kind: 'at', at: make() });
  }

  leave(): void {
    window.clearTimeout(this.timer);
    const { socket } = this;
    this.socket = null;
    socket?.close(1000);
    this.players.clear();
    this.tries = 0;
    if (this.state === 'off') return;
    this.state = 'off';
    this.events.changed();
  }

  private end(why: string): void {
    this.leave();
    this.events.ended(why);
  }
}
