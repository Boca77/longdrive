/** What fronts are put together from: walls stood up, boxes on them, and ledges that run round corners. */
import { BLANK, PANELS, PLAIN } from '../render/city/facade';
import { type Frame, frame, type GeoBuilder, type P3, type Rgb, shade } from '../render/geo';
import { walls, type Yard } from './raise';
import type { Rings } from './tile';

export type Wall = ReturnType<typeof walls>[number];
export type P2 = readonly [number, number];

/** Stands a wall up: along x, with z out of it, from the height of its foot. */
export function face(g: GeoBuilder, w: Wall, y: number): void {
  const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
  g.at = frame((w.a[0] + w.b[0]) / 2, y, (w.a[1] + w.b[1]) / 2, angle);
}

/** Something flat on a wall, `d` out from it. */
export function pane(g: GeoBuilder, u0: number, y0: number, u1: number, y1: number, d: number, c: Rgb): void {
  g.quad([u0, y0, d], [u1, y0, d], [u1, y1, d], [u0, y1, d], c);
}

/** A piece of wall without windows, of the same stuff as the house with that number. */
export function sheet(
  y: Yard,
  here: Frame,
  u0: number,
  y0: number,
  u1: number,
  y1: number,
  seed: number,
  c: Rgb,
  /** Whether it may be of bricks, which it is if it is as red as that. */
  bricks = true,
): void {
  if (u1 - u0 < 0.01 || y1 - y0 < 0.01) return;
  const at = (u: number): { p: P3; n: P3 } => ({ p: [u, y0, 0], n: [0, 0, 1] });
  // The part of a storey below its windows, so that the shader paints none.
  const size = [u1 - u0, (y1 - y0) / 0.18, 9] as const;
  y.panes.piece(here, [at(u0), at(u1)], y1, [0, 1], [2.02, 2.2], size, bricks ? 3 : 1, seed + PLAIN, c);
}

/** Cloth stretched between four corners, from both sides. It is no roof, so it is not made of what roofs are made of. */
export function cloth({ panes }: Yard, here: Frame, a: P3, b: P3, c: P3, d: P3, tone: Rgb): void {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]] as const;
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const;
  const l = Math.hypot(...n) || 1;
  for (const s of [1, -1]) {
    const at = (p: P3): { p: P3; n: P3 } => ({ p, n: [(n[0] / l) * s, (n[1] / l) * s, (n[2] / l) * s] });
    const [low, high] =
      s > 0
        ? [
            [a, b],
            [d, c],
          ]
        : [
            [b, a],
            [c, d],
          ];
    const lit = s > 0 ? tone : shade(tone, 0.6);
    panes.band(here, low!.map(at), high!.map(at), 0, 1, BLANK, PANELS + 7, lit, lit, 1);
  }
}

/** Something flat overhead, seen from below, such as a lamp in a ceiling. */
export function under(g: GeoBuilder, u: number, y: number, z: number, hu: number, hz: number, c: Rgb): void {
  g.quad([u - hu, y, z - hz], [u + hu, y, z - hz], [u + hu, y, z + hz], [u - hu, y, z + hz], c);
}

/** A box on a wall that itself lies `z0` out, or in. */
export function block(
  g: GeoBuilder,
  u0: number,
  y0: number,
  u1: number,
  y1: number,
  z0: number,
  z1: number,
  c: Rgb,
): void {
  g.box(u0, y0, z0, u1, y1, z1, c, { bottom: true });
}

/** How a corner moves for each metre that both of its walls are moved out. */
export const mitre = (m: P2, n: P2): P2 => {
  const k = 1 + m[0] * n[0] + m[1] * n[1];
  return [(m[0] + n[0]) / k, (m[1] + n[1]) / k];
};

/** A wall that knows how it meets its neighbours, so that what runs along it can go round the corner. */
export interface Side {
  w: Wall;
  /** Its left and its right end, so many metres out. */
  a: (out: number) => P2;
  b: (out: number) => P2;
}

export function sidesOf(rings: Rings): Side[] {
  const all = walls(rings);
  const same = (p: P2, q: P2): boolean => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.06;
  return all.map((w) => {
    const left = mitre((all.find((o) => same(o.b, w.a)) ?? w).n, w.n);
    const right = mitre((all.find((o) => same(o.a, w.b)) ?? w).n, w.n);
    return {
      w,
      a: (d) => [w.a[0] + left[0] * d, w.a[1] + left[1] * d],
      b: (d) => [w.b[0] + right[0] * d, w.b[1] + right[1] * d],
    };
  });
}

/** A ledge round the whole house, from `d0` to `d1` metres out. `back` closes its inner side as well. */
export function ledge(
  g: GeoBuilder,
  sides: readonly Side[],
  y0: number,
  y1: number,
  d0: number,
  d1: number,
  c: Rgb,
  { top = c, base = shade(c, 0.8), back = false }: { top?: Rgb; base?: Rgb; back?: boolean } = {},
): void {
  g.reset();
  for (const s of sides) {
    const at = (end: 'a' | 'b', d: number, y: number): P3 => {
      const [x, z] = s[end](d);
      return [x, y, z];
    };
    g.quad(at('a', d1, y0), at('b', d1, y0), at('b', d1, y1), at('a', d1, y1), c);
    g.quad(at('a', d1, y1), at('b', d1, y1), at('b', d0, y1), at('a', d0, y1), top);
    g.quad(at('a', d0, y0), at('b', d0, y0), at('b', d1, y0), at('a', d1, y0), base);
    if (back) g.quad(at('b', d0, y0), at('a', d0, y0), at('a', d0, y1), at('b', d0, y1), c);
  }
}
