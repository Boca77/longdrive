/** The ground beneath bridges and ramps, which was measured from space and stands higher than some of them. */
import { smoothstep } from '../core/math';

/** What it takes to know where a deck runs. */
export interface Carried {
  n: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  /** Metres from its start. */
  s: Float32Array;
  half: number;
  walk: readonly [number, number];
}

const CELL = 32;
/** How far below a deck the ground stays, and how far to the side, as coarse as the land is drawn. */
const BELOW = 0.16;
const BESIDE = 4.5;
/** How steep the ground may rise from there. */
const STEEP = 0.7;
/** Higher than this above a deck it is another street that passes over it. */
const OTHER = 3;
/** How far from its ends a deck may still reach past them. */
const NEAR = 24;
const NONE: readonly number[] = [];

/** Whether a place lies beyond the start or the end of a deck, seen from a piece of it not far from there. */
function past(r: Carried, i: number, x: number, z: number): boolean {
  const last = r.n - 1;
  if (r.s[i]! < NEAR && (x - r.x[0]!) * (r.x[1]! - r.x[0]!) + (z - r.z[0]!) * (r.z[1]! - r.z[0]!) < 0)
    return true;
  const [dx, dz] = [r.x[last]! - r.x[last - 1]!, r.z[last]! - r.z[last - 1]!];
  return r.s[last]! - r.s[i + 1]! < NEAR && (x - r.x[last]!) * dx + (z - r.z[last]!) * dz > 0;
}

export class Cuttings {
  private readonly cells = new Map<number, number[]>();
  /** Whether the ground takes over at the start and at the end, and it is no other deck. */
  private readonly lands: [boolean, boolean][];

  /** Where the ground takes over, which way the street goes on from there, and how wide it is. */
  private readonly ways: { x: number; z: number; dx: number; dz: number; wide: number }[] = [];

  constructor(private readonly runs: readonly Carried[]) {
    const ends = runs.flatMap((r) => [0, r.n - 1].map((i) => [r.x[i]!, r.y[i]!, r.z[i]!] as const));
    this.lands = runs.map((_, k) => {
      const free = (e: number): boolean =>
        !ends.some(
          ([x, y, z], o) =>
            o !== e &&
            Math.abs(x - ends[e]![0]) + Math.abs(z - ends[e]![2]) < 0.5 &&
            Math.abs(y - ends[e]![1]) < 1,
        );
      return [free(k * 2), free(k * 2 + 1)];
    });
    runs.forEach((r, k) => {
      for (const [e, i, j] of [
        [0, 0, 1],
        [1, r.n - 1, r.n - 2],
      ] as const) {
        if (!this.lands[k]![e]) continue;
        const [dx, dz] = [r.x[i]! - r.x[j]!, r.z[i]! - r.z[j]!];
        const l = Math.hypot(dx, dz) || 1;
        this.ways.push({
          x: r.x[i]!,
          z: r.z[i]!,
          dx: dx / l,
          dz: dz / l,
          wide: r.half + Math.max(...r.walk) + 0.5,
        });
      }
      const pad = r.half + Math.max(...r.walk) + BESIDE + 4;
      for (let i = 0; i < r.n - 1; i++) {
        const [x0, x1] = [Math.min(r.x[i]!, r.x[i + 1]!) - pad, Math.max(r.x[i]!, r.x[i + 1]!) + pad];
        const [z0, z1] = [Math.min(r.z[i]!, r.z[i + 1]!) - pad, Math.max(r.z[i]!, r.z[i + 1]!) + pad];
        for (let u = Math.floor(x0 / CELL); u <= Math.floor(x1 / CELL); u++)
          for (let v = Math.floor(z0 / CELL); v <= Math.floor(z1 / CELL); v++) {
            const key = (u + 1024) * 4096 + v + 1024;
            const list = this.cells.get(key);
            if (list) list.push(k * 4096 + i);
            else this.cells.set(key, [k * 4096 + i]);
          }
      }
    });
  }

  /** How much of the ground may be taken away beside a deck: none where the street goes on from another. */
  private spare(x: number, z: number): number {
    let w = 1;
    for (const e of this.ways) {
      const [dx, dz] = [x - e.x, z - e.z];
      if (Math.abs(dx) + Math.abs(dz) > 48) continue;
      const on = dx * e.dx + dz * e.dz;
      if (on < -0.5 || on > 26) continue;
      const lat = Math.abs(dx * e.dz - dz * e.dx);
      w = Math.min(w, Math.max(smoothstep(12, 26, on), smoothstep(e.wide, e.wide + 3, lat)));
    }
    return w;
  }

  /**
   * Whether the carriageway of a deck comes down just here on ground of height `h`: no kerb may stand on it,
   * and nothing that lies on the ground may show through. Not so in the first `from` metres of it.
   */
  lane(x: number, z: number, h: number, from = 0): boolean {
    const key = (Math.floor(x / CELL) + 1024) * 4096 + Math.floor(z / CELL) + 1024;
    return (this.cells.get(key) ?? NONE).some((id) => {
      const r = this.runs[Math.floor(id / 4096)]!;
      const i = id % 4096;
      const [dx, dz] = [r.x[i + 1]! - r.x[i]!, r.z[i + 1]! - r.z[i]!];
      const t = ((x - r.x[i]!) * dx + (z - r.z[i]!) * dz) / (dx * dx + dz * dz || 1);
      if (t < 0 || t > 1) return false;
      const s = r.s[i]! + (r.s[i + 1]! - r.s[i]!) * t;
      if (s < from || s > r.s[r.n - 1]! - from) return false;
      const off = Math.hypot(x - r.x[i]! - dx * t, z - r.z[i]! - dz * t);
      return off < r.half - 0.15 && Math.abs(r.y[i]! + (r.y[i + 1]! - r.y[i]!) * t - h) < 1;
    });
  }

  /** How high the ground at a place is, if it was measured to be at `h`. */
  below(x: number, z: number, h: number): number {
    const key = (Math.floor(x / CELL) + 1024) * 4096 + Math.floor(z / CELL) + 1024;
    const list = this.cells.get(key);
    if (!list) return h;
    let out = h;
    let spare = -1;
    let near = Infinity;
    let least = h;
    let weight = 0;
    let last = -1;
    const settle = (): void => {
      if (near < Infinity) out = Math.min(out, h + (least - h) * weight);
      near = Infinity;
    };
    // Pieces of one deck stand next to each other in here, and only the closest of them counts.
    for (const id of list) {
      const k = Math.floor(id / 4096);
      const i = id % 4096;
      const r = this.runs[k]!;
      if (k !== last) settle();
      last = k;
      const [ax, az] = [r.x[i]!, r.z[i]!];
      const [dx, dz] = [r.x[i + 1]! - ax, r.z[i + 1]! - az];
      const t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1);
      const u = Math.min(1, Math.max(0, t));
      const off = Math.hypot(x - ax - dx * u, z - az - dz * u);
      // Past its ends the street lies on the ground.
      if (off >= near || past(r, i, x, z)) continue;
      near = off;
      const lat = (z - az) * dx - (x - ax) * dz;
      const beside = off - r.half - r.walk[lat > 0 ? 1 : 0] - 0.3;
      const y = r.y[i]! + (r.y[i + 1]! - r.y[i]!) * u;
      // A path takes less room than a street.
      least = y - BELOW + Math.max(0, beside - (r.half < 2 ? BESIDE / 3 : BESIDE)) * STEEP;
      weight = 0;
      if (h <= least || h - y > OTHER) continue;
      const s = r.s[i]! + (r.s[i + 1]! - r.s[i]!) * u;
      weight =
        (this.lands[k]![0] ? smoothstep(0, 1.5, s) : 1) *
        (this.lands[k]![1] ? smoothstep(0, 1.5, r.s[r.n - 1]! - s) : 1);
      if (beside <= 0) continue;
      if (spare < 0) spare = this.spare(x, z);
      weight *= spare;
    }
    settle();
    return out;
  }
}
