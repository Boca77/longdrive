/** The line to the relay: says where the car is, and keeps track of everybody else on the map. */
import {
  FULL,
  type Heard,
  type Look,
  type MeetEntry,
  NOTE,
  type Note,
  OUTDATED,
  RATE,
  readNote,
  REFUSED,
  type Said,
  IDLE,
  VERSION,
  writeNote,
} from './protocol';
import { Remote } from './remote';
import type { MapId } from '../world/which';

/** Whether this copy of the game has a relay beside it. See `deploy/README.md`. */
export const ONLINE = import.meta.env.VITE_ONLINE === '1';

/** What the relay says about races. */
export type RaceNews = Extract<Heard, { t: 'meets' | 'grid' | 'go' | 'gate' | 'done' | 'out' }>;
/** And what is said to it. */
export type RaceWord = Extract<Said, { t: 'meet' | 'start' | 'ready' | 'gate' | 'done' | 'quit' }>;

export type LinkState = 'off' | 'connecting' | 'on' | 'full' | 'outdated' | 'idle';

/** Seconds before it is tried again, longer every time. */
const WAITS = [1, 2, 5, 10, 20, 30];
/** Milliseconds between notes from somebody who is only standing there. */
const SELDOM = 1000;

export class Link {
  readonly others = new Map<number, Remote>();
  state: LinkState = 'off';
  /** Told of everybody who comes or goes after the first moment. */
  onCompany: (name: string, here: boolean) => void = () => undefined;
  onHorn: (who: Remote) => void = () => undefined;
  /** What is said about races, once `meets` is up to date. */
  onRace: (what: RaceNews) => void = () => undefined;
  /** Races on this map that can be joined. */
  meets: readonly MeetEntry[] = [];
  /** The number the relay knows this game by. */
  id = 0;
  onState: (state: LinkState) => void = () => undefined;
  private socket: WebSocket | null = null;
  private look: Look | null = null;
  private map: MapId = 'riviera';
  private tries = 0;
  private timer = 0;
  private last = -Infinity;
  private since = 0;
  private readonly bytes = new DataView(new ArrayBuffer(NOTE));

  constructor(private readonly address: string) {}

  /** Joins the others, unless it has already. */
  open(map: MapId, look: Look): void {
    this.map = map;
    this.dress(look);
    if (this.socket || this.timer) return;
    this.tries = 0;
    this.connect();
  }

  close(): void {
    window.clearTimeout(this.timer);
    this.timer = 0;
    const { socket } = this;
    this.socket = null;
    socket?.close();
    this.others.clear();
    this.meets = [];
    this.become('off');
  }

  /** Tells the others about another car, or other paint. */
  dress(look: Look): void {
    if (this.look && (Object.keys(look) as (keyof Look)[]).every((k) => look[k] === this.look![k])) return;
    this.look = look;
    if (this.state === 'on') this.say({ t: 'look', ...look });
  }

  horn(): void {
    if (this.state === 'on') this.say({ t: 'horn' });
  }

  race(what: RaceWord): void {
    if (this.state === 'on') this.say(what);
  }

  /** Whether it is time for another note. */
  due(now: number, away: boolean): boolean {
    // A little early, or at 60 frames a second every other one would come a frame late.
    return this.state === 'on' && now - this.last >= (away ? SELDOM : 1000 / RATE) - 6;
  }

  send(note: Omit<Note, 'id' | 'at'>, now: number): void {
    const { socket, bytes } = this;
    if (this.state !== 'on' || !socket || socket.bufferedAmount > NOTE * 8) return;
    this.last = now;
    writeNote(bytes, 0, { ...note, id: 0, at: Math.round(now) });
    socket.send(bytes.buffer);
  }

  private say(what: Said): void {
    this.socket?.send(JSON.stringify(what));
  }

  private become(state: LinkState): void {
    if (state === this.state) return;
    this.state = state;
    this.onState(state);
  }

  private connect(): void {
    this.timer = 0;
    this.become('connecting');
    const socket = new WebSocket(this.address);
    socket.binaryType = 'arraybuffer';
    this.socket = socket;
    socket.onopen = () =>
      socket === this.socket && this.say({ t: 'hello', v: VERSION, map: this.map, ...this.look! });
    socket.onmessage = (e) => {
      if (socket !== this.socket) return;
      if (typeof e.data === 'string') this.listen(JSON.parse(e.data) as Heard);
      else this.follow(e.data as ArrayBuffer);
    };
    socket.onclose = (e) => {
      if (socket !== this.socket) return;
      this.socket = null;
      this.others.clear();
      this.meets = [];
      const why = ({ [FULL]: 'full', [OUTDATED]: 'outdated', [IDLE]: 'idle' } as const)[e.code];
      if (why) return this.become(why);
      if (e.code === REFUSED) return this.become('off');
      this.become('connecting');
      const wait = WAITS[Math.min(this.tries++, WAITS.length - 1)]!;
      // Not all at the same moment, should the relay have been away for everybody.
      this.timer = window.setTimeout(() => this.connect(), wait * (700 + Math.random() * 600));
    };
  }

  private listen(what: Heard): void {
    const { others } = this;
    if (what.t === 'welcome') {
      this.tries = 0;
      this.since = performance.now();
      this.id = what.id;
      this.last = -Infinity;
      this.become('on');
    } else if (what.t === 'driver') {
      const { name, car, paint, sticker } = what;
      const look = { name, car, paint, sticker };
      const known = others.get(what.id);
      if (known) return known.dress(look);
      others.set(what.id, new Remote(what.id, look));
      // Those who were here already are told of all at once.
      if (performance.now() - this.since > 1500) this.onCompany(name, true);
    } else if (what.t === 'gone') {
      const who = others.get(what.id);
      others.delete(what.id);
      if (who) this.onCompany(who.look.name, false);
    } else if (what.t === 'horn') {
      const who = others.get(what.id);
      if (who) this.onHorn(who);
    } else {
      if (what.t === 'meets') this.meets = what.meets;
      this.onRace(what);
    }
  }

  private follow(data: ArrayBuffer): void {
    const view = new DataView(data);
    const now = performance.now();
    for (let at = 0; at + NOTE <= data.byteLength; at += NOTE) {
      const note = readNote(view, at);
      this.others.get(note.id)?.hear(note, now);
    }
  }
}

/** Where the relay is: beside the page. */
export const relayAddress = (): string => {
  const at = new URL('./ws', location.href);
  at.protocol = at.protocol.replace('http', 'ws');
  at.hash = at.search = '';
  return at.href;
};
