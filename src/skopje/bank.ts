/** Where the banks of the Vardar run in the city, and how high the quay lies there. What it is built of is in `quay.ts`. */
import { clamp, lerp, smoothstep } from '../core/math';
import type { Reader } from './read';
import { builtOver, inSquare, SHORE } from './terrace';

/** Metres from the water: to where the stones end, to the wall, over it, and to the end of the promenade. */
export const FOOT = 2.4;
export const WALL = 9;
export const TOP = 9.4;
export const EDGE = 15.4;
/** Where the lower walk ends if there is grass behind it. */
export const GREEN = 6;
/** How far behind the promenade the land is as it always was, and how far out into the river. */
const BLEND = 13;
const BED = 16;
/** The lower walk lies this high above the water, and the city at least so much above the walk. */
export const RISE = 1.75;
export const WIDE = 3.3;
export const LANDING = 4;
const HASH = 32;
export interface Stair {
  /** Where it leaves the promenade, and where it comes down. */
  from: number;
  to: number;
}

export class Bank {
  readonly n: number;
  readonly x: Float32Array;
  readonly z: Float32Array;
  /** Which way it is to the city. */
  readonly nx: Float32Array;
  readonly nz: Float32Array;
  /** From 0, grass, to 1, a wall. */
  readonly wall: Float32Array;
  /** From 0 at both ends to 1. */
  readonly fade: Float32Array;
  readonly low: Float32Array;
  readonly high: Float32Array;
  readonly bridges: [number, number][];
  readonly stairs: Stair[] = [];
  /** From and to where there is no wall, as the square comes down to the water there; see `terrace.ts`. */
  open: readonly [number, number] = [0, 0];
  /** Metres from one station to the next. */
  readonly step: number;

  constructor(
    readonly north: boolean,
    r: Reader,
    at: { x0: number; z0: number; unit: number },
  ) {
    const n = (this.n = r.vu());
    const list = (): Float32Array => new Float32Array(n);
    [this.x, this.z, this.nx, this.nz] = [list(), list(), list(), list()];
    [this.wall, this.fade, this.low, this.high] = [list(), list(), list(), list()];
    let [x, z] = [0, 0];
    for (let i = 0; i < n; i++) {
      x += r.vs();
      z += r.vs();
      this.x[i] = at.x0 + x / at.unit;
      this.z[i] = at.z0 + z / at.unit;
      this.wall[i] = r.u8() / 8;
      this.fade[i] = r.u8() / 8;
    }
    let long = 0;
    for (let i = 1; i < n; i++) long += Math.hypot(this.x[i]! - this.x[i - 1]!, this.z[i]! - this.z[i - 1]!);
    this.step = long / (n - 1);
    for (let i = 0; i < n; i++) {
      const [a, b] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
      const [dx, dz] = [this.x[b]! - this.x[a]!, this.z[b]! - this.z[a]!];
      const l = (Math.hypot(dx, dz) || 1) * (north ? -1 : 1);
      this.nx[i] = -dz / l;
      this.nz[i] = dx / l;
    }
    this.bridges = Array.from({ length: r.vu() }, () => [r.vu() / 4, r.vu() / 4]);
    for (let k = r.vu(); k > 0; k--) this.stairs.push({ from: r.vu() / 4, to: 0 });
  }

  /** Something that is known at every station, at a place between two. */
  mix(list: Float32Array, s: number): number {
    const u = clamp(s / this.step, 0, this.n - 1.001);
    const i = Math.floor(u);
    return lerp(list[i]!, list[i + 1]!, u - i);
  }

  /** A place so far along and so far from the water. */
  at(s: number, d: number): [number, number] {
    return [this.mix(this.x, s) + this.mix(this.nx, s) * d, this.mix(this.z, s) + this.mix(this.nz, s) * d];
  }

  /** How far it is along the bank to where the wall is missing. */
  toOpen(s: number): number {
    const [a, b] = this.open;
    return b > a ? Math.max(a - s, s - b, 0) : Infinity;
  }

  bridged(s: number, pad = 0): boolean {
    return this.bridges.some(([a, b]) => s > a - pad && s < b + pad);
  }

  /** Metres along the bank to the next bridge that streets cross. Those for feet alone are narrow. */
  toBridge(s: number): number {
    let far = Infinity;
    for (const [a, b] of this.bridges) if (b - a > 10) far = Math.min(far, Math.max(a - s, s - b, 0));
    return far;
  }

  stair(s: number, pad = 0): Stair | null {
    return this.stairs.find((t) => s > t.from - LANDING - pad && s < t.to + pad) ?? null;
  }
}

export class Quay {
  readonly banks: Bank[] = [];
  private readonly cells = new Map<number, [number, number][]>();
  /** What `probe` has found. */
  private bank!: Bank;
  private d = 0;
  private s = 0;

  constructor(
    r: Reader,
    at: { x0: number; z0: number; unit: number },
    level: (x: number, z: number) => number,
    /** The land as it was measured. */
    land: (x: number, z: number) => number,
  ) {
    for (let k = r.vu(); k > 0; k--) this.banks.push(new Bank(!this.banks.length, r, at));
    this.banks.forEach((b, k) => {
      const raw = new Float32Array(b.n);
      for (let i = 0; i < b.n; i++) {
        b.low[i] = level(b.x[i]!, b.z[i]!) + RISE;
        raw[i] = land(b.x[i]! + b.nx[i]! * 17, b.z[i]! + b.nz[i]! * 17);
      }
      let [from, to] = [Infinity, -Infinity];
      for (let i = 0; i < b.n; i++) {
        const [a, v] = inSquare(b.x[i]!, b.z[i]!);
        if (b.north || a < SHORE - 12 || v > 49.5 || v < -48.2) continue;
        from = Math.min(from, i * b.step);
        to = Math.max(to, i * b.step);
      }
      if (to > from) {
        b.open = [from, to];
        b.stairs.splice(0, Infinity, ...b.stairs.filter((t) => b.toOpen(t.from) > 12));
      }
      for (let i = 0; i < b.n; i++) {
        // The city lies as high as it does further back, evened out along the river.
        let [sum, all] = [0, 0];
        for (let j = Math.max(0, i - 5); j <= Math.min(b.n - 1, i + 5); j++) {
          const w = 6 - Math.abs(i - j);
          sum += raw[j]! * w;
          all += w;
        }
        b.high[i] = Math.max(
          sum / all,
          b.low[i]! + (b.wall[i]! > 0.5 ? lerp(1.8, 2.7, clamp(b.toOpen(i * b.step) / 50, 0, 1)) : 0.5),
        );
      }
      for (const t of b.stairs) t.to = t.from + (b.mix(b.high, t.from) - b.mix(b.low, t.from)) * 2.7;
      for (let i = 0; i < b.n - 1; i++) {
        const seen = new Set<number>();
        for (let e = -BED - 2; e <= EDGE + BLEND + 2; e += HASH / 4)
          for (const j of [i, i + 1]) seen.add(this.key(b.x[j]! + b.nx[j]! * e, b.z[j]! + b.nz[j]! * e));
        for (const key of seen)
          for (let u = -1; u <= 1; u++)
            for (let v = -1; v <= 1; v++) {
              const at = key + u * 4096 + v;
              const list = this.cells.get(at) ?? [];
              if (!list.length) this.cells.set(at, list);
              if (!list.some(([p, q]) => p === k && q === i)) list.push([k, i]);
            }
      }
    });
  }

  private key(x: number, z: number): number {
    return (Math.floor(x / HASH) + 1024) * 4096 + Math.floor(z / HASH) + 1024;
  }

  /** Looks for the bank a place belongs to. */
  private probe(x: number, z: number): boolean {
    const list = this.cells.get(this.key(x, z));
    if (!list) return false;
    let best = Infinity;
    for (const [k, i] of list) {
      const b = this.banks[k]!;
      const [ax, az] = [b.x[i]!, b.z[i]!];
      const [dx, dz] = [b.x[i + 1]! - ax, b.z[i + 1]! - az];
      const l2 = dx * dx + dz * dz;
      const u = ((x - ax) * dx + (z - az) * dz) / l2;
      if ((u < 0 && i === 0) || (u > 1 && i === b.n - 2)) continue;
      const t = clamp(u, 0, 1);
      const [ox, oz] = [x - ax - dx * t, z - az - dz * t];
      const d = Math.hypot(ox, oz);
      if (d >= best) continue;
      best = d;
      this.bank = b;
      this.d = ox * lerp(b.nx[i]!, b.nx[i + 1]!, t) + oz * lerp(b.nz[i]!, b.nz[i + 1]!, t) < 0 ? -d : d;
      this.s = (i + t) * b.step;
    }
    return this.d > -BED && this.d < EDGE + BLEND && best < Infinity;
  }

  /** How high it lies there, when the land was measured to be `raw`. */
  height(x: number, z: number, raw: number, stairs = true): number {
    if (!this.probe(x, z)) return raw;
    const { bank: b, d, s } = this;
    const fade = b.mix(b.fade, s);
    return fade ? lerp(raw, this.profile(b, s, d, raw, stairs), fade) : raw;
  }

  /** The cut through the bank. */
  profile(b: Bank, s: number, d: number, raw: number, stairs = true): number {
    const low = b.mix(b.low, s);
    const water = low - RISE;
    if (d < -4) return lerp(raw, Math.min(raw, water - 1.3), smoothstep(-BED, -11, d));
    if (d < FOOT) return lerp(Math.min(raw, water - 1.3), low, (d + 4) / (FOOT + 4));
    const wall = b.mix(b.wall, s);
    const [w0, w1] = [lerp(GREEN, WALL, wall), lerp(EDGE, TOP, wall)];
    const high = b.mix(b.high, s);
    if (d < w0) {
      if (wall < 1 || d < WALL - WIDE) return low;
      const t = stairs && b.stair(s);
      return t ? lerp(high, low, clamp((s - t.from) / (t.to - t.from), 0, 1)) : low;
    }
    if (d < w1) return lerp(low, high, (d - w0) / (w1 - w0));
    // By the bridges the streets lie as they always did.
    const near = smoothstep(4, 22, b.toBridge(s));
    return lerp(high, raw, smoothstep(EDGE, EDGE + lerp(1.5, BLEND, near), d));
  }

  /** Whether this comes near a square of the city. */
  touches(x0: number, z0: number, size: number): boolean {
    for (let x = x0; x < x0 + size; x += HASH)
      for (let z = z0; z < z0 + size; z += HASH) if (this.cells.has(this.key(x, z))) return true;
    return false;
  }

  /** Whether a triangle of the bare land is better left out, as it would show through what is built here. */
  hides(p: readonly number[]): boolean {
    if (builtOver(p)) return true;
    let [lo, hi, top] = [Infinity, -Infinity, 0];
    for (let i = 0; i < p.length; i += 2) {
      if (!this.probe(p[i]!, p[i + 1]!)) return false;
      lo = Math.min(lo, this.d);
      hi = Math.max(hi, this.d);
      top = Math.max(top, this.bank.mix(this.bank.wall, this.s));
    }
    return hi > -3 && lo < lerp(GREEN + 1, TOP + 0.2, top);
  }
}
