/** Outlines of high buildings: rectangles with their corners rounded, up to full circles. */
import type { Tier } from '../../world/city';
import { add3, type Spot, unit3 } from '../curves';
import type { GeoBuilder, P3, Rgb } from '../geo';

/** Radii: front left, front right, back right, back left. */
export type Radii = readonly [number, number, number, number];

/** A stretch of outline between two changes of direction, or round one corner. */
export interface Stretch {
  spots: Spot[];
  arc: boolean;
  /** Front, right, back, left. For a corner, the side after it. */
  side: 0 | 1 | 2 | 3;
}

const OUT: readonly P3[] = [
  [0, 0, 1],
  [1, 0, 0],
  [0, 0, -1],
  [-1, 0, 0],
];

/** The outline in order: each corner, then the wall after it. */
export function stretches(t: Tier, r: Radii): Stretch[] {
  const cx = [t.x0, t.x1, t.x1, t.x0];
  const cz = [t.z1, t.z1, t.z0, t.z0];
  const arcs = OUT.map((b, i) => {
    const a = OUT[(i + 3) % 4]!;
    const k = r[i as 0]!;
    const m: P3 = [cx[i]! - (a[0] + b[0]) * k, 0, cz[i]! - (a[2] + b[2]) * k];
    // Rounder corners take more steps.
    const n = k > 6 ? 9 : k > 2 ? 6 : 4;
    return Array.from({ length: n + 1 }, (_, j) => {
      const w = (j / n) * (Math.PI / 2);
      const o: P3 = [a[0] * Math.cos(w) + b[0] * Math.sin(w), 0, a[2] * Math.cos(w) + b[2] * Math.sin(w)];
      return { p: add3(m, o, k), n: o };
    });
  });
  const out: Stretch[] = [];
  for (const i of [0, 1, 2, 3] as const) {
    if (r[i] > 0) out.push({ spots: arcs[i]!, arc: true, side: i });
    const from = arcs[i]!.at(-1)!.p;
    const to = arcs[(i + 1) % 4]![0]!.p;
    const n = OUT[i]!;
    if (Math.hypot(to[0] - from[0], to[2] - from[2]) < 0.4) continue;
    out.push({
      spots: [
        { p: from, n },
        { p: to, n },
      ],
      arc: false,
      side: i,
    });
  }
  return out;
}

/** The whole outline as one closed path, at a height. */
export function ringOf(t: Tier, r: Radii, y: number): Spot[] {
  const out: Spot[] = [];
  for (const s of stretches(t, r)) {
    for (const { p, n } of s.spots) {
      const was = out.at(-1);
      // Walls meet their corners in the same spot, facing the same way.
      if (
        was &&
        Math.hypot(was.p[0] - p[0], was.p[2] - p[2]) < 1e-3 &&
        was.n[0] * n[0] + was.n[2] * n[2] > 0.99
      ) {
        continue;
      }
      out.push({ p: [p[0], y, p[2]], n });
    }
  }
  const first = out[0]!;
  out.push({ p: first.p, n: first.n });
  return out;
}

/** An outline drawn in towards the middle of its tier, and moved to another height. */
export const drawn = (path: readonly Spot[], t: Tier, k: number, y: number, tilt = 0): Spot[] => {
  const cx = (t.x0 + t.x1) / 2;
  const cz = (t.z0 + t.z1) / 2;
  return path.map(({ p, n }) => ({
    p: [cx + (p[0] - cx) * k, y, cz + (p[2] - cz) * k],
    n: tilt ? unit3([n[0] * Math.cos(tilt), Math.sin(tilt), n[2] * Math.cos(tilt)]) : n,
  }));
};

/** Fills a closed outline in, facing up or down. */
export function lid(g: GeoBuilder, path: readonly Spot[], color: Rgb, down = false): void {
  let x = 0;
  let z = 0;
  for (let i = 0; i < path.length - 1; i++) {
    x += path[i]!.p[0];
    z += path[i]!.p[2];
  }
  const n: P3 = [0, down ? -1 : 1, 0];
  const m = g.vertex([x / (path.length - 1), path[0]!.p[1], z / (path.length - 1)], n, color);
  const ids = path.map((s) => g.vertex(s.p, n, color));
  for (let i = 0; i < ids.length - 1; i++) {
    if (down) g.face(m, ids[i + 1]!, ids[i]!);
    else g.face(m, ids[i]!, ids[i + 1]!);
  }
}

/** Smooth skin between outlines of the same shape, from the lowest up. */
export function loft(g: GeoBuilder, rings: readonly (readonly Spot[])[], color: (k: number) => Rgb): void {
  const ids = rings.map((ring, k) => ring.map((s) => g.vertex(s.p, s.n, color(k / (rings.length - 1)))));
  for (let k = 0; k < rings.length - 1; k++) {
    for (let i = 0; i < rings[k]!.length - 1; i++) {
      const [a, b, c, d] = [ids[k]![i]!, ids[k]![i + 1]!, ids[k + 1]![i + 1]!, ids[k + 1]![i]!];
      g.face(a, b, c);
      g.face(a, c, d);
    }
  }
}
