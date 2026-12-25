/** The long bridge that carries the railway through the middle of the city, as `tools/skopje/station.py` found it. */
import { clamp } from '../core/math';
import type { Reader } from './read';

/** A long band: its middle line, what is square to that, and how far it is to its sides. */
export interface Band {
  n: number;
  x: Float32Array;
  z: Float32Array;
  ax: Float32Array;
  az: Float32Array;
  half: Float32Array;
  y: Float32Array;
  /** Metres from its beginning. */
  s: Float32Array;
}

/** A place on a band: metres along it, metres to the right of its middle, and what is known there. */
export interface Along {
  s: number;
  lat: number;
  half: number;
  y: number;
}

interface Scale {
  x0: number;
  z0: number;
  unit: number;
  fine: number;
}

function readBand(r: Reader, { x0, z0, unit, fine }: Scale, high: boolean): Band {
  const n = r.vu();
  const list = (): Float32Array => new Float32Array(n);
  const b: Band = { n, x: list(), z: list(), ax: list(), az: list(), half: list(), y: list(), s: list() };
  let [x, z] = [0, 0];
  for (let i = 0; i < n; i++) {
    b.x[i] = x0 + (x += r.vs()) / unit;
    b.z[i] = z0 + (z += r.vs()) / unit;
    b.half[i] = r.vu() / unit;
    if (high) b.y[i] = r.vu() / fine;
    if (i) b.s[i] = b.s[i - 1]! + Math.hypot(b.x[i]! - b.x[i - 1]!, b.z[i]! - b.z[i - 1]!);
  }
  for (let i = 0; i < n; i++) {
    const [p, q] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
    const [dx, dz] = [b.x[q]! - b.x[p]!, b.z[q]! - b.z[p]!];
    const l = Math.hypot(dx, dz) || 1;
    b.ax[i] = -dz / l;
    b.az[i] = dx / l;
  }
  return b;
}

/** Where a place is on a band, if it is no further than `pad` from its sides. */
export function along(b: Band, x: number, z: number, pad = 0): Along | null {
  let best: Along | null = null;
  let near = Infinity;
  for (let i = 0; i < b.n - 1; i++) {
    const [px, pz] = [b.x[i]!, b.z[i]!];
    const [dx, dz] = [b.x[i + 1]! - px, b.z[i + 1]! - pz];
    const l2 = dx * dx + dz * dz || 1;
    const raw = ((x - px) * dx + (z - pz) * dz) / l2;
    const t = clamp(raw, 0, 1);
    const d = Math.hypot(x - px - dx * t, z - pz - dz * t);
    if (d >= near) continue;
    near = d;
    const half = b.half[i]! + (b.half[i + 1]! - b.half[i]!) * t;
    const past = (i === 0 && raw < 0) || (i === b.n - 2 && raw > 1);
    const lat = ((z - pz) * dx - (x - px) * dz) / Math.sqrt(l2);
    best =
      d > half + pad || (past && d > pad)
        ? null
        : {
            s: b.s[i]! + (b.s[i + 1]! - b.s[i]!) * t,
            lat,
            half,
            y: b.y[i]! + (b.y[i + 1]! - b.y[i]!) * t,
          };
  }
  return best;
}

/** How high the platforms are above the tracks. */
export const STEP = 0.62;

export class Viaduct {
  readonly top: Band;
  readonly platforms: Band[] = [];
  private readonly box: readonly [number, number, number, number];

  constructor(r: Reader, scale: Scale) {
    this.top = readBand(r, scale, true);
    for (let k = r.vu(); k > 0; k--) {
      const b = readBand(r, scale, false);
      for (let i = 0; i < b.n; i++) b.y[i] = (along(this.top, b.x[i]!, b.z[i]!, 30)?.y ?? 0) + STEP;
      this.platforms.push(b);
    }
    const { x, z } = this.top;
    this.box = [Math.min(...x) - 60, Math.min(...z) - 60, Math.max(...x) + 60, Math.max(...z) + 60];
  }

  /** The place on it, if there is one: `null` for all that is beside it. */
  find(x: number, z: number, pad = 0): Along | null {
    const [x0, z0, x1, z1] = this.box;
    return x < x0 || z < z0 || x > x1 || z > z1 ? null : along(this.top, x, z, pad);
  }

  /** Whether any of it can be in a square that begins there. */
  meets(x: number, z: number, wide: number): boolean {
    const [x0, z0, x1, z1] = this.box;
    return x < x1 && z < z1 && x + wide > x0 && z + wide > z0;
  }
}
