/** Points for driving with a flourish: leaps, slides on the handbrake, and gaps that were only just enough. */
import { clamp } from '../core/math';
import type { Mover } from '../world/colliders';

const KEY = 'cruisetta:stunts:v1';

/** Seconds and metres in the air from which a hop is a jump. */
const AIR = 0.5;
const LEAP = 12;
/** How far round the car has to be to count as sliding, when it no longer is, and when it has spun. */
const [ROUND, STRAIGHT, SPUN] = [0.2, 0.1, 1.75];
/** Metres that make a slide, and the speed it takes to begin one. */
const SLID = 12;
const BRISK = 9;
/** Closer than this, in metres, at more than this many metres a second between the two. */
const CLOSE = 0.9;
const RUSH = 12;
/** Seconds after a stunt in which another adds to it, and by how much one can multiply. */
const CHAIN = 4;
const MOST = 5;
/** A knock this hard is the end of a chain. */
const CRASH = 4;

export type StuntKind = 'jump' | 'slide' | 'near' | 'hoop';

/** What the car is doing, as far as this is concerned. */
export interface Driving {
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  grounded: boolean;
  tumbling: boolean;
  spec: { collisionOffsets: readonly number[]; collisionRadius: number };
}

export type StuntNews =
  /** One is done: metres for a jump or a slide, and how many there are in the chain now. */
  | { type: 'done'; kind: StuntKind; metres: number; points: number; chain: number }
  /** The chain has ended well. */
  | { type: 'banked'; points: number; best: boolean }
  | { type: 'lost' };

export interface StuntLog {
  points: number;
  /** The most that one chain has made. */
  best: number;
  /** Metres. */
  jump: number;
  slide: number;
  near: number;
  /** Hoops flown through. */
  hoop: number;
}

/** Accepts anything and keeps only what makes sense. */
export function sanitiseStunts(raw: unknown): StuntLog {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const count = (key: string): number => {
    const v = r[key];
    return typeof v === 'number' && v > 0 && v < 1e10 ? Math.floor(v) : 0;
  };
  return {
    points: count('points'),
    best: count('best'),
    jump: count('jump'),
    slide: count('slide'),
    near: count('near'),
    hoop: count('hoop'),
  };
}

/** Metres between the car's flanks and something else on the road. */
export function gapTo(car: Driving, m: Mover): number {
  const c = Math.cos(car.yaw);
  const s = Math.sin(car.yaw);
  let gap = Infinity;
  for (const o of car.spec.collisionOffsets) {
    const dx = car.x + c * o - m.x;
    const dz = car.z + s * o - m.z;
    const along = Math.max(0, Math.abs(dx * m.cos + dz * m.sin) - m.hx);
    const across = Math.max(0, Math.abs(dz * m.cos - dx * m.sin) - m.hz);
    gap = Math.min(gap, Math.hypot(along, across));
  }
  return gap - car.spec.collisionRadius;
}

const tens = (v: number): number => Math.round(v / 10) * 10;

export class Stunts {
  readonly log: StuntLog;
  /** Metres slid so far, while that is going on. */
  sliding = 0;
  private hoops = 0;
  private air = 0;
  private leap = 0;
  /** It has to touch the ground first after being put somewhere. */
  private settled = false;
  private calm = 0;
  private slide = false;
  private readonly passing = new Map<Mover, { gap: number; done: boolean }>();
  private chain = { points: 0, count: 0, left: 0 };

  constructor() {
    let raw: unknown = null;
    try {
      raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    } catch {
      // Damaged or blocked: from nothing, then.
    }
    this.log = sanitiseStunts(raw);
  }

  /** The car has been put somewhere else. What had been done until then still counts. */
  reset(): void {
    this.settled = this.slide = false;
    this.air = this.leap = this.sliding = this.hoops = 0;
    this.passing.clear();
  }

  /** It has gone through a hoop, which only counts in the air. */
  hoop(): void {
    if (this.air > 0) this.hoops++;
  }

  /** Once a frame. `hit` is the hardest knock since the last, `handbrake` whether it is pulled, or the car always slides. */
  update(dt: number, car: Driving, handbrake: boolean, movers: readonly Mover[], hit: number): StuntNews[] {
    const news: StuntNews[] = [];
    if (hit > CRASH || car.tumbling) {
      this.reset();
      if (this.chain.count) news.push({ type: 'lost' });
      this.chain = { points: 0, count: 0, left: 0 };
      return news;
    }
    const speed = Math.hypot(car.vx, car.vz);
    const add = (kind: StuntKind, metres: number, points: number): void => {
      const { chain, log } = this;
      chain.points += points;
      chain.count++;
      chain.left = CHAIN;
      if (kind === 'near' || kind === 'hoop') log[kind]++;
      else log[kind] = Math.max(log[kind], Math.round(metres));
      news.push({ type: 'done', kind, metres, points, chain: Math.min(chain.count, MOST) });
    };
    for (; this.hoops > 0; this.hoops--) add('hoop', 0, 150);
    this.jumping(dt, car, speed, add);
    this.skidding(dt, car, speed, handbrake, add);
    this.squeezing(car, speed, movers, hit, add);

    const { chain, log } = this;
    const busy = this.sliding > SLID / 2 || this.air > AIR / 2;
    if (chain.count && !busy && (chain.left -= dt) <= 0) {
      const points = chain.points * Math.min(chain.count, MOST);
      const best = points > log.best;
      log.points += points;
      log.best = Math.max(log.best, points);
      this.chain = { points: 0, count: 0, left: 0 };
      this.save();
      news.push({ type: 'banked', points, best });
    }
    return news;
  }

  private jumping(
    dt: number,
    car: Driving,
    speed: number,
    add: (kind: StuntKind, metres: number, points: number) => void,
  ): void {
    if (!car.grounded) {
      if (!this.settled) return;
      this.air += dt;
      this.leap += speed * dt;
      return;
    }
    this.settled = true;
    if (this.air > AIR && this.leap > LEAP) add('jump', this.leap, tens(this.leap * 5 + this.air * 40));
    this.air = this.leap = 0;
  }

  private skidding(
    dt: number,
    car: Driving,
    speed: number,
    handbrake: boolean,
    add: (kind: StuntKind, metres: number, points: number) => void,
  ): void {
    const c = Math.cos(car.yaw);
    const s = Math.sin(car.yaw);
    const angle = Math.abs(Math.atan2(car.vz * c - car.vx * s, car.vx * c + car.vz * s));
    if (!this.slide) {
      if (!handbrake || !car.grounded || speed < BRISK || angle < ROUND || angle > SPUN) return;
      this.slide = true;
      this.sliding = this.calm = 0;
    }
    if (angle > SPUN && speed > 3) {
      this.slide = false;
      this.sliding = 0;
      return;
    }
    const on = car.grounded && angle > STRAIGHT && speed > 4;
    this.calm = on ? 0 : this.calm + dt;
    if (on) this.sliding += speed * dt * clamp(angle / 0.35, 0.4, 1);
    if (this.calm < 0.3) return;
    if (this.sliding > SLID) add('slide', this.sliding, tens(this.sliding * 5));
    this.slide = false;
    this.sliding = 0;
  }

  private squeezing(
    car: Driving,
    speed: number,
    movers: readonly Mover[],
    hit: number,
    add: (kind: StuntKind, metres: number, points: number) => void,
  ): void {
    const { passing } = this;
    for (const m of movers) {
      const far = Math.abs(m.x - car.x) > 14 || Math.abs(m.z - car.z) > 14 || Math.abs(m.y0 - car.y) > 3;
      const was = passing.get(m);
      if (far && !was) continue;
      const gap = far ? Infinity : gapTo(car, m);
      // Touching is not missing.
      if (gap < 0.02 || (was && hit > 0.5 && gap < 2)) {
        passing.set(m, { gap: 0, done: true });
      } else if (gap < (was?.gap ?? CLOSE)) {
        if (was?.done || speed < RUSH || Math.hypot(car.vx - m.vx, car.vz - m.vz) < RUSH) continue;
        passing.set(m, { gap, done: false });
      } else if (was && gap > was.gap + 1) {
        if (!was.done) add('near', was.gap, tens(60 + 90 * (1 - was.gap / CLOSE)));
        was.done = true;
        if (far) passing.delete(m);
      }
    }
    // Some leave the road for good while they are close.
    if (passing.size > 24) for (const m of passing.keys()) if (!movers.includes(m)) passing.delete(m);
  }

  save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.log));
    } catch {
      // Storage may be full or blocked; the points are then forgotten at the end of this visit.
    }
  }
}
