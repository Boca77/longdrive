/** Small, allocation-free maths helpers shared by the simulation and world generation. */

export const TAU = Math.PI * 2;

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Hermite step. Also works with `edge0 > edge1` for a falling step. */
export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/** Frame-rate independent exponential approach. */
export const damp = (current: number, target: number, rate: number, dt: number): number =>
  lerp(target, current, Math.exp(-rate * dt));

/** Shortest signed difference `to - from`, wrapped to [-PI, PI]. */
export const angleDelta = (from: number, to: number): number => {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

/** Deterministic seeded generator (mulberry32), so every visitor gets the same city. */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.next();
  }

  int(lo: number, hiInclusive: number): number {
    return lo + Math.floor(this.next() * (hiInclusive - lo + 1));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    const item = items[Math.floor(this.next() * items.length)];
    if (item === undefined) throw new Error('Rng.pick called with an empty list');
    return item;
  }
}

/** Stirs a whole number into one in [0, 1). */
const scatter = (n: number): number => {
  const h = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Hash of an integer lattice point to [0, 1). */
export const hash2 = (ix: number, iz: number, seed = 0): number => {
  return scatter((Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1274126177)) | 0);
};

/** Smooth value noise in [-1, 1]. */
export const noise2 = (x: number, z: number, seed = 0): number => {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  // `hash2` of the four corners, whose sums differ only by what one step adds.
  const h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1274126177)) | 0;
  const a = scatter(h);
  const b = scatter((h + 374761393) | 0);
  const c = scatter((h + 668265263) | 0);
  const d = scatter((h + 1043026656) | 0);
  return (a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz) * 2 - 1;
};

export const fbm = (x: number, z: number, octaves: number, seed = 0): number => {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x, z, seed + i);
    norm += amp;
    amp *= 0.5;
    x = x * 2.03 + 17.1;
    z = z * 2.03 - 9.7;
  }
  return sum / norm;
};

/** How far a place lies the way that the slope of a lattice point goes. */
const lean = (ix: number, iz: number, seed: number, dx: number, dz: number): number => {
  const a = hash2(ix, iz, seed) * TAU;
  return Math.cos(a) * dx + Math.sin(a) * dz;
};

/** Smooth gradient noise in about [-1, 1]. Rounder than `noise2`, with no trace of its grid. */
export const swirl2 = (x: number, z: number, seed = 0): number => {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const near = lerp(lean(ix, iz, seed, fx, fz), lean(ix + 1, iz, seed, fx - 1, fz), ux);
  const far = lerp(lean(ix, iz + 1, seed, fx, fz - 1), lean(ix + 1, iz + 1, seed, fx - 1, fz - 1), ux);
  return lerp(near, far, uz) * 1.5;
};
