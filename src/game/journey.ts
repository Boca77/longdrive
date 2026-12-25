/** Where the player has been so far, and how far they have driven. Kept between visits. */
import type { Sight } from '../world/sights';

// The game's first name. It stays, or everybody would lose what they have saved.
const KEY = 'longdrive:journey:v1';
/** Metres past its edge at which a place has been left. */
const LEFT = 30;
/** Seconds one has to have been there, so that nothing is found by flying past at an angle. */
const STAY = 0.4;
/** Seconds before a place says its name again. */
const AGAIN = 100;

export interface Log {
  found: string[];
  /** Metres. */
  driven: number;
}

export interface Arrival {
  sight: Sight;
  /** Never been here before. */
  first: boolean;
  /** That was the last one. */
  all: boolean;
}

/** Accepts anything and keeps only what makes sense. */
export function sanitiseLog(raw: unknown, ids: readonly string[]): Log {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const found = Array.isArray(r['found']) ? r['found'] : [];
  const { driven } = r;
  return {
    found: ids.filter((id) => found.includes(id)),
    driven: typeof driven === 'number' && driven > 0 && driven < 1e10 ? driven : 0,
  };
}

export class Journey {
  readonly log: Log;
  /** The place the car is at. */
  here: Sight | null = null;
  private stay = 0;
  private time = 0;
  private unsaved = 0;
  private readonly said = new Map<string, number>();
  /** Found on other maps. */
  private readonly others: string[];

  constructor(readonly sights: readonly Sight[]) {
    let raw: unknown = null;
    try {
      raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    } catch {
      // Damaged or blocked: a new journey, then.
    }
    this.log = sanitiseLog(
      raw,
      sights.map((s) => s.id),
    );
    const found: unknown = (raw as Partial<Log> | null)?.found;
    this.others = (Array.isArray(found) ? found : [])
      .filter((id): id is string => typeof id === 'string' && !sights.some((s) => s.id === id))
      .slice(0, 500);
  }

  /** Everywhere there is to have been, on all maps. */
  get places(): number {
    return this.log.found.length + this.others.length;
  }

  has(sight: Sight): boolean {
    return this.log.found.includes(sight.id);
  }

  /** Adds to the metres driven. */
  drive(metres: number): void {
    this.log.driven += metres;
    if ((this.unsaved += metres) > 400) this.save();
  }

  /** Tells when the car has come to a place worth mentioning. */
  update(dt: number, car: { x: number; z: number }): Arrival | null {
    this.time += dt;
    const away = (s: Sight): number => Math.hypot(s.x - car.x, s.z - car.z) - s.r;
    if (this.here && away(this.here) > LEFT) this.here = null;
    // Of two that overlap, the smaller is the more particular.
    let at: Sight | null = null;
    for (const s of this.sights) if (away(s) < 0 && (!at || s.r < at.r)) at = s;
    if (!at || at === this.here) {
      this.stay = 0;
      return null;
    }
    if ((this.stay += dt) < STAY) return null;
    this.stay = 0;
    this.here = at;
    const first = !this.has(at);
    const quiet = !first && this.time - (this.said.get(at.id) ?? -Infinity) < AGAIN;
    this.said.set(at.id, this.time);
    if (first) {
      this.log.found.push(at.id);
      this.save();
    }
    return quiet ? null : { sight: at, first, all: first && this.log.found.length === this.sights.length };
  }

  save(): void {
    this.unsaved = 0;
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...this.log, found: [...this.log.found, ...this.others] }));
    } catch {
      // Storage may be full or blocked; the journey is then forgotten at the end of this visit.
    }
  }
}
