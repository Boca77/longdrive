/** Races that drivers run against each other: who wants one, who is in, when it starts and how it ends. */
import { type Heard, type MeetEntry, MOST_RACING, racesOf, type Said } from '../src/net/protocol';
import type { MapId } from '../src/world/which';

/** How long to wait for those who are slow to get to the line, in milliseconds. */
const PATIENCE = 15_000;
/** What is counted down before anybody may drive. */
const COUNT = 3000;
/** No race takes longer than this. */
const LONGEST = 25 * 60_000;
/** Seconds by which a time may differ from what it looked like from here: that is how long notes can take. */
const SLACK = 2.5;

export interface Racer {
  id: number;
  map: MapId;
}

interface Meet extends MeetEntry {
  map: MapId;
  phase: 'open' | 'grid' | 'run';
  ready: Set<number>;
  done: Set<number>;
  timer: ReturnType<typeof setTimeout> | null;
  /** When it was driven off. */
  from: number;
}

export type RaceTalk = Extract<Said, { t: 'meet' | 'start' | 'ready' | 'gate' | 'done' | 'quit' }>;

export class Meets {
  private all: Meet[] = [];

  /** `tell` speaks to one driver, and `announce` to everybody on a map. */
  constructor(
    private readonly tell: (id: number, what: Heard) => void,
    private readonly announce: (map: MapId, what: Heard) => void,
    private readonly patience = PATIENCE,
  ) {}

  /** The races on a map that can still be joined. */
  open(map: MapId): Heard {
    const meets = this.all.filter((m) => m.map === map && m.phase === 'open');
    return { t: 'meets', meets: meets.map(({ race, ids }) => ({ race, ids })) };
  }

  hear(d: Racer, what: RaceTalk): void {
    if (what.t === 'meet') return this.join(d, what.race);
    const m = this.of(d);
    if (!m) return;
    if (what.t === 'quit') this.leave(d);
    else if (what.t === 'start') {
      if (m.phase === 'open' && m.ids[0] === d.id && m.ids.length > 1) this.line(m);
    } else if (what.t === 'ready') {
      if (m.phase !== 'grid') return;
      m.ready.add(d.id);
      this.check(m);
    } else if (m.phase !== 'run' || m.done.has(d.id)) return;
    else if (what.t === 'gate') this.others(m, d.id, { t: 'gate', id: d.id, n: what.n });
    else {
      // Everybody's own clock counts, as long as it is about right.
      const seen = (Date.now() - m.from) / 1000;
      const time = Math.max(1, Math.min(seen, Math.max(seen - SLACK, what.time)));
      m.done.add(d.id);
      for (const id of m.ids) this.tell(id, { t: 'done', id: d.id, time });
      this.check(m);
    }
  }

  leave(d: Racer): void {
    const m = this.of(d);
    if (!m) return;
    m.ids = m.ids.filter((id) => id !== d.id);
    if (m.phase !== 'open' && !m.done.has(d.id)) this.others(m, d.id, { t: 'out', id: d.id });
    this.check(m);
    if (m.phase === 'open') this.announce(m.map, this.open(m.map));
  }

  close(): void {
    for (const m of this.all.splice(0)) if (m.timer) clearTimeout(m.timer);
  }

  private of(d: Racer): Meet | undefined {
    return this.all.find((m) => m.ids.includes(d.id));
  }

  private others(m: Meet, from: number, what: Heard): void {
    for (const id of m.ids) if (id !== from) this.tell(id, what);
  }

  private join(d: Racer, race: string): void {
    if (!racesOf(d.map).includes(race)) return;
    const mine = this.of(d);
    if (mine?.race === race && mine.phase === 'open') return;
    const open = this.all.find((m) => m.map === d.map && m.race === race && m.phase === 'open');
    if (open && open.ids.length >= MOST_RACING) return;
    if (mine) this.leave(d);
    if (open) open.ids.push(d.id);
    else
      this.all.push({
        race,
        map: d.map,
        ids: [d.id],
        phase: 'open',
        ready: new Set(),
        done: new Set(),
        timer: null,
        from: 0,
      });
    this.announce(d.map, this.open(d.map));
  }

  /** Sends everybody to the line. */
  private line(m: Meet): void {
    m.phase = 'grid';
    for (const id of m.ids) this.tell(id, { t: 'grid', race: m.race, ids: m.ids });
    this.announce(m.map, this.open(m.map));
    m.timer = setTimeout(() => this.go(m), this.patience);
  }

  private go(m: Meet): void {
    if (m.timer) clearTimeout(m.timer);
    m.phase = 'run';
    m.from = Date.now() + COUNT;
    for (const id of m.ids) this.tell(id, { t: 'go' });
    m.timer = setTimeout(() => this.end(m), LONGEST);
  }

  private end(m: Meet): void {
    if (m.timer) clearTimeout(m.timer);
    this.all = this.all.filter((o) => o !== m);
  }

  /** Whether everybody is ready, or through, or gone. */
  private check(m: Meet): void {
    if (!m.ids.length) this.end(m);
    else if (m.phase === 'grid' && m.ids.every((id) => m.ready.has(id))) this.go(m);
    else if (m.phase === 'run' && m.ids.every((id) => m.done.has(id))) this.end(m);
  }
}
