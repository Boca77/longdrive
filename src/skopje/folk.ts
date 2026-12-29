/** Who is out and about in Skopje: they turn up a little before one gets there, and are forgotten behind. */
import { clamp01, hash2, lerp, TAU } from '../core/math';
import { dressUp, type Path, People, type Person, STRIDE } from '../life/people';
import type { Driver } from '../life/traffic';
import { type Edge, Lay, Way } from './lie';
import { Land } from './tile';
import { squareAt, type SkopjeWorld } from './world';

const CELL = 64;
/** Metres from the player at which people turn up, and at which they are forgotten. */
const COME = 175;
const GO = 260;

/** Metres of pavement or path to each of those who walk there, in the middle of the city. */
const APART: Partial<Record<number, number>> = {
  [Way.Primary]: 55,
  [Way.Secondary]: 55,
  [Way.Tertiary]: 50,
  [Way.Residential]: 71,
  [Way.Unclassified]: 126,
  [Way.Living]: 55,
  [Way.Pedestrian]: 19,
  [Way.Footway]: 50,
};
/** Metres from the kerb to the middle of the pavement. */
const PAVEMENT: Partial<Record<number, number>> = {
  [Way.Primary]: 1.9,
  [Way.Secondary]: 1.9,
  [Way.Tertiary]: 1.4,
  [Way.Residential]: 0.8,
  [Way.Unclassified]: 0.5,
};
/** Where it is busiest, how far that reaches, and by how much. */
const BUSY = [
  { x: -110, z: 148, r: 420, k: 1.5 },
  { x: 330, z: -480, r: 480, k: 1.7 },
  { x: -905, z: -700, r: 380, k: 0.7 },
] as const;

/** A cell that is being filled. */
interface Job {
  near: boolean;
  steps: Generator<void, void>;
}

export class CityFolk extends People {
  /** Ways to walk along, by the cell of their middle. */
  private readonly walks = new Map<number, { edge: Edge; i: number }[]>();
  private readonly here = new Map<number, { x: number; z: number }>();
  private job: Job | null = null;

  constructor(private readonly city: SkopjeWorld) {
    super(city, true);
    for (const edge of city.lie.edges) {
      if (!APART[edge.way]) continue;
      const l = edge.line;
      // Cut into stretches of about one cell each.
      let run = 0;
      let from = 0;
      for (let i = 0; i + 3 < l.length; i += 2) {
        run += Math.hypot(l[i + 2]! - l[i]!, l[i + 3]! - l[i + 1]!);
        if (run < 90 && i + 5 < l.length) continue;
        const mid = from + ((i + 2 - from) >> 2) * 2;
        const k = this.key(l[mid]!, l[mid + 1]!);
        const list = this.walks.get(k);
        if (list) list.push({ edge, i: from });
        else this.walks.set(k, [{ edge, i: from }]);
        from = i + 2;
        run = 0;
      }
    }
  }

  /** How much is going on at a place, 1 being an ordinary street in the middle of the city. */
  private bustle(x: number, z: number): number {
    let k = lerp(1, 0.28, clamp01((Math.hypot(x, z) - 900) / 4200));
    for (const b of BUSY) k += b.k * clamp01(1.4 - Math.hypot(x - b.x, z - b.z) / b.r);
    return k;
  }

  override update(dt: number, car: Driver, drift = 0, wrecks: readonly Driver[] = []): void {
    this.move(car);
    super.update(dt, car, drift, wrecks);
  }

  /** Goes on filling the cells about a place, the nearest first, and empties those left behind. */
  private move(at: { x: number; z: number }): void {
    this.job ??= this.next(at);
    // Those close by have to be there soon. The others come into reach far off, and there is time.
    for (let i = this.job?.near ? 12 : 2; i > 0 && this.job; i--)
      if (this.job.steps.next().done) this.job = null;
    for (const [k, c] of this.here) {
      if (Math.hypot(c.x - at.x, c.z - at.z) < GO && this.city.settled(squareAt(c.x, c.z))) continue;
      this.here.delete(k);
      this.cells.delete(k);
    }
  }

  /** The nearest cell that is empty. */
  private next(at: { x: number; z: number }): Job | null {
    const n = Math.ceil(COME / CELL);
    let best: { k: number; x: number; z: number; d: number } | null = null;
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const x = (Math.floor(at.x / CELL) + i + 0.5) * CELL;
        const z = (Math.floor(at.z / CELL) + j + 0.5) * CELL;
        const d = Math.hypot(x - at.x, z - at.z);
        const k = this.key(x, z);
        if (d > (best?.d ?? COME) || this.here.has(k) || !this.city.settled(squareAt(x, z))) continue;
        best = { k, x, z, d };
      }
    }
    return best && { near: best.d < 1.5 * CELL, steps: this.fill(best.k, best.x, best.z) };
  }

  /** Puts people in a cell, a few at a time. */
  private *fill(k: number, x: number, z: number): Generator<void, void> {
    this.here.set(k, { x, z });
    const made: Person[] = [];
    /** Whoever has been added since the last time. */
    const gather = (): void => {
      made.push(...this.all);
      this.all.length = 0;
    };
    this.all.length = 0;
    const bustle = this.bustle(x, z);
    for (const w of this.walks.get(k) ?? []) {
      const kerb = PAVEMENT[w.edge.way];
      const { width } = w.edge;
      for (const lat of kerb === undefined
        ? [this.rng.range(-0.8, 0.8)]
        : [width / 2 + kerb, -width / 2 - kerb]) {
        this.walk(w.edge, w.i, bustle, lat);
        gather();
        yield;
      }
    }
    this.linger(x, z, bustle);
    gather();
    yield;
    const inside = (p: { x: number; z: number }): boolean => this.key(p.x, p.z) === k;
    for (const b of this.city.scatter.benches) {
      if (!b || !inside(b)) continue;
      for (const s of [-0.45, 0.4]) {
        if (!this.rng.chance(0.42)) continue;
        const [c, d] = [Math.cos(b.angle), Math.sin(b.angle)];
        this.add(
          b.x + c * s - d * 0.02,
          b.z + d * s + c * 0.02,
          b.angle + Math.PI / 2,
          'sit',
          dressUp(this.rng),
          {
            y: b.y,
            seat: 0.54,
            onChair: true,
          },
        );
      }
    }
    for (const s of this.city.stops.get(squareAt(x, z)) ?? []) {
      if (!inside(s)) continue;
      for (let i = this.rng.int(1, 4); i > 0; i--) {
        const [along, out] = [this.rng.range(-1.7, 1.7), this.rng.range(-0.4, -1.1)];
        const px = s.x + Math.cos(s.yaw) * along - Math.sin(s.yaw) * out;
        const pz = s.z + Math.sin(s.yaw) * along + Math.cos(s.yaw) * out;
        if (this.free(px, pz, s.y, 0.25))
          this.add(px, pz, s.yaw - Math.PI / 2 + this.rng.range(-0.5, 0.5), 'stand', dressUp(this.rng), {
            y: s.y,
          });
      }
    }
    // By where they are at home, which is all that is asked when looking who is near.
    gather();
    if (this.here.has(k)) this.cells.set(k, made);
  }

  /** People who walk up and down along a stretch of street, so far from its middle. */
  private walk(e: Edge, from: number, bustle: number, lat: number): void {
    const { rng } = this;
    const l = e.line;
    const runs: Path['points'][] = [[]];
    let far = 0;
    let next = 0;
    for (let i = from; i + 3 < l.length && far < 110; i += 2) {
      const [ax, az] = [l[i]!, l[i + 1]!];
      const [dx, dz] = [l[i + 2]! - ax, l[i + 3]! - az];
      const long = Math.hypot(dx, dz);
      if (long < 0.01) continue;
      for (; next <= far + long; next += STRIDE) {
        const t = (next - far) / long;
        const x = ax + dx * t - (dz / long) * lat;
        const z = az + dz * t + (dx / long) * lat;
        const deck = this.city.streetHeight(e, i / 2, t, x, z);
        const y = this.city.ground(x, deck + 0.6, z, this.sample).y;
        const on = this.city.layAt(x, z);
        const up = !!e.deck && y > this.city.lie.height(x, z) + 0.5;
        const fit = up || on === Lay.Walk || on === Lay.Plaza || on === Lay.Path || e.way === Way.Living;
        if (fit && this.free(x, z, y, 0.28)) runs.at(-1)!.push({ x, y, z });
        else if (runs.at(-1)!.length) runs.push([]);
      }
      far += long;
    }
    for (const points of runs) {
      if (points.length < 9) continue;
      const wanted = (points.length * STRIDE * bustle) / APART[e.way]!;
      const count = Math.min(14, Math.floor(wanted) + (rng.chance(wanted % 1) ? 1 : 0));
      const path: Path = { points, closed: false };
      for (let i = 0; i < count; i++) {
        const s = 0.6 + rng.next() * (points.length - 3);
        const p = points[Math.floor(s)]!;
        const one = this.add(p.x, p.z, 0, 'stand', dressUp(rng), {
          y: p.y,
          path,
          s,
          dir: rng.chance(0.5) ? 1 : -1,
          carry: rng.chance(0.22) ? 'bag' : null,
        });
        if (rng.chance(0.22))
          this.add(p.x, p.z, 0, 'stand', dressUp(rng), {
            y: p.y,
            path,
            s: s + 0.45,
            dir: one.dir,
            pace: one.pace,
          });
      }
    }
  }

  /** Those with nowhere to go: on squares, and in the parks. */
  private linger(x: number, z: number, bustle: number): void {
    const { rng } = this;
    for (let i = 0; i < 14; i++) {
      const [px, pz] = [x + rng.range(-31, 31), z + rng.range(-31, 31)];
      const square = this.city.layAt(px, pz) === Lay.Plaza;
      const land = this.city.landAt(px, pz);
      const park = !square && this.city.layAt(px, pz) === Lay.None && land === Land.Park;
      if (!square && !park) continue;
      if (!rng.chance((park ? 0.1 : 0.14) * Math.min(2, bustle))) continue;
      const { y } = this.city.ground(px, this.city.lie.height(px, pz) + 0.8, pz, this.sample);
      if (!this.free(px, pz, y, 0.5)) continue;
      const luck = hash2(Math.round(px), Math.round(pz));
      if (luck < 0.16) this.child(px, pz, 7);
      else if (park && luck < 0.45) {
        for (const k of [0, 1])
          this.add(px + k * 0.9, pz + k * 0.4, rng.range(0, TAU), 'sit', dressUp(rng), { y, seat: 0.1 });
      } else this.add(px, pz, rng.range(0, TAU), 'stand', dressUp(rng), { y, roam: 11 });
    }
  }
}
