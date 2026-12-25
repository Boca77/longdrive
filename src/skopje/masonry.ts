/** What landmarks are put together from: arcades, porticoes, parts of a plot. */
import { BLANK } from '../render/city/facade';
import { frame, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';
import { type Plot, walls, type Yard } from './raise';
import type { Rings } from './tile';

export type Builder = (y: Yard, p: Plot) => void;

export const WHITE = rgb(0xf3efe6);
export const CREAM = rgb(0xefe4cc);
export const GOLD = rgb(0xe0b652);
export const GLASS = rgb(0x86aab8);
export const DARK = rgb(0x3d3a3c);

/** Somewhere with a direction of its own. */
export interface Spot {
  x: number;
  z: number;
  angle: number;
}

export const from = (p: Spot, u: number, v: number): [number, number] => [
  p.x + u * Math.cos(p.angle) - v * Math.sin(p.angle),
  p.z + u * Math.sin(p.angle) + v * Math.cos(p.angle),
];

export const shape = (p: Spot, points: readonly (readonly [number, number])[]): Rings => [
  new Float32Array(points.flatMap(([u, v]) => from(p, u, v))),
];

export const rect = (p: Spot, u0: number, v0: number, u1: number, v1: number): Rings =>
  shape(p, [
    [u0, v0],
    [u1, v0],
    [u1, v1],
    [u0, v1],
  ]);

export const round = (p: Spot, u: number, v: number, r: number, n = 24, start = 0): Rings =>
  shape(
    p,
    Array.from({ length: n }, (_, i) => {
      const a = start + (i / n) * Math.PI * 2;
      return [u + Math.cos(a) * r, v + Math.sin(a) * r] as const;
    }),
  );

/** A box on the plot that stops whoever runs into it. */
export function stop(
  y: Yard,
  p: Spot,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  y0: number,
  y1: number,
): void {
  const [x, z] = from(p, (u0 + u1) / 2, (v0 + v1) / 2);
  y.block(x, z, Math.abs(u1 - u0) / 2, Math.abs(v1 - v0) / 2, p.angle, y0, y1);
}

export interface Wall {
  style?: number;
  floors?: number;
  seed?: number;
  roof?: Rgb;
  /** How far the wall goes on past the roof. */
  rim?: number;
  /** A ledge about the top. */
  ledge?: Rgb;
}

/** Walls with a level roof on them. */
export function mass(y: Yard, rings: Rings, y0: number, y1: number, c: Rgb, o: Wall = {}): void {
  const { style = BLANK, floors = 1, seed = 3, roof = shade(c, 0.8), rim = 0.5, ledge } = o;
  y.round(rings, y0, y1, 1, 1 + floors, style, seed, c);
  if (rim) y.round(rings, y1, y1 + rim, 0, 1, BLANK, seed, ledge ?? shade(c, 0.95));
  y.cap(rings, y1 + rim, roof);
}

/** A row of columns along u, from `y0` to `y1`, with foot and head. */
export function columns(
  g: GeoBuilder,
  u0: number,
  u1: number,
  v: number,
  n: number,
  y0: number,
  y1: number,
  r: number,
  c: Rgb,
): void {
  for (let i = 0; i < n; i++) {
    const u = n > 1 ? u0 + ((u1 - u0) * i) / (n - 1) : (u0 + u1) / 2;
    g.box(u - r * 1.35, y0, v - r * 1.35, u + r * 1.35, y0 + r * 0.7, v + r * 1.35, c);
    g.cylinder(u, y0 + r * 0.7, v, r, y1 - r, r * 0.84, 9, shade(c, 0.97), { cap: false });
    g.cylinder(u, y1 - r, v, r * 0.84, y1 - r * 0.4, r * 1.3, 9, c, { cap: false });
    g.box(u - r * 1.4, y1 - r * 0.4, v - r * 1.4, u + r * 1.4, y1, v + r * 1.4, c);
  }
}

/** A gable of stone over a row of columns, that looks to the side `s` of v. */
export function pediment(
  g: GeoBuilder,
  u0: number,
  u1: number,
  back: number,
  front: number,
  y: number,
  high: number,
  c: Rgb,
  roof: Rgb,
): void {
  const m = (u0 + u1) / 2;
  const s = Math.sign(front - back) || 1;
  const face = (v: number, k: number, y0: number, h: number, inset: number, tone: Rgb): void => {
    const [a, b]: [P3, P3] = [
      [u0 + inset, y0, v],
      [u1 - inset, y0, v],
    ];
    g.tri(k > 0 ? a : b, k > 0 ? b : a, [m, y0 + h, v], tone);
  };
  face(front, s, y, high, 0, c);
  face(front + 0.06 * s, s, y + high * 0.13, high * 0.68, (u1 - u0) * 0.13, shade(c, 0.84));
  const [f, b] = [front + 0.25 * s, back];
  const [lo, hi] = s > 0 ? [b, f] : [f, b];
  g.quad([u1 + 0.4, y, hi], [u1 + 0.4, y, lo], [m, y + high + 0.15, lo], [m, y + high + 0.15, hi], roof);
  g.quad([u0 - 0.4, y, lo], [u0 - 0.4, y, hi], [m, y + high + 0.15, hi], [m, y + high + 0.15, lo], roof);
}

export interface Arcade {
  /** Of each bay, how much is pier. */
  pier?: number;
  /** Where the arches spring from, else as high as fits with `crown` left over them. */
  spring?: number;
  crown?: number;
  sides?: number;
}

/**
 * A wall with round openings, from `u0` to `u1` and as thick as from `v0` to `v1`. Solid all round,
 * so that one may walk or drive through.
 */
export function arcade(
  g: GeoBuilder,
  u0: number,
  u1: number,
  v0: number,
  v1: number,
  y0: number,
  top: number,
  n: number,
  c: Rgb,
  { pier = 0.28, spring, crown = 0.6, sides = 8 }: Arcade = {},
): void {
  const w = (u1 - u0) / n;
  const r = (w * (1 - pier)) / 2;
  const s = spring ?? Math.max(y0 + 0.4, top - crown - r);
  const dim = shade(c, 0.82);
  const low = shade(c, 0.88);
  /** A piece of both faces, that goes up from `a` and `b` to the top. */
  const both = (a: number, ya: number, b: number, yb: number, foot: Rgb): void => {
    g.quad([a, ya, v1], [b, yb, v1], [b, top, v1], [a, top, v1], foot, c);
    g.quad([b, yb, v0], [a, ya, v0], [a, top, v0], [b, top, v0], foot, c);
  };
  for (let i = 0; i < n; i++) {
    const m = u0 + (i + 0.5) * w;
    both(m - w / 2, y0, m - r, y0, low);
    both(m + r, y0, m + w / 2, y0, low);
    g.quad([m - r, y0, v1], [m - r, y0, v0], [m - r, s, v0], [m - r, s, v1], dim);
    g.quad([m + r, y0, v0], [m + r, y0, v1], [m + r, s, v1], [m + r, s, v0], dim);
    for (let k = 0; k < sides; k++) {
      const at = (j: number): [number, number] => {
        const a = Math.PI * (1 - j / sides);
        return [m + Math.cos(a) * r, s + Math.sin(a) * r];
      };
      const [[a, ya], [b, yb]] = [at(k), at(k + 1)];
      both(a, ya, b, yb, c);
      g.quad([a, ya, v0], [b, yb, v0], [b, yb, v1], [a, ya, v1], dim);
    }
  }
  g.quad([u0, top, v1], [u1, top, v1], [u1, top, v0], [u0, top, v0], shade(c, 1.05));
  g.quad([u1, y0, v1], [u1, y0, v0], [u1, top, v0], [u1, top, v1], low, c);
  g.quad([u0, y0, v0], [u0, y0, v1], [u0, top, v1], [u0, top, v0], low, c);
}

/** Works in the frame of a plot, heights counted from `y`. */
export function within(y: Yard, p: Spot, height: number, draw: (g: GeoBuilder) => void): void {
  y.solid.at = frame(p.x, height, p.z, p.angle);
  draw(y.solid);
  y.solid.reset();
}

/** The four sides of a rectangle that is filled by a plot, moved in by some metres. */
export const inset = (p: Plot, d: number): [number, number, number, number] => [
  -p.long + d,
  -p.wide + d,
  p.long - d,
  p.wide - d,
];

/** What is put on every wall of a ring that is long enough, in the wall's own frame: u along it, v out. */
export function onWalls(
  y: Yard,
  rings: Rings,
  least: number,
  draw: (g: GeoBuilder, long: number, k: number) => void,
): void {
  walls(rings).forEach((w, k) => {
    if (w.long < least) return;
    y.solid.at = frame(
      (w.a[0] + w.b[0]) / 2,
      0,
      (w.a[1] + w.b[1]) / 2,
      Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]),
    );
    draw(y.solid, w.long, k);
  });
  y.solid.reset();
}

/** A ledge round a building. */
export function cornice(y: Yard, rings: Rings, y0: number, high: number, out: number, c: Rgb): void {
  onWalls(y, rings, 0.6, (g, l) => {
    const e = Math.min(out, l / 2);
    g.box(-l / 2 - e, y0, -0.1, l / 2 + e, y0 + high, out, c, { bottom: true, base: shade(c, 0.9) });
  });
}

/** Flat pillars on the walls, one every so many metres. */
export function pilasters(
  y: Yard,
  rings: Rings,
  y0: number,
  y1: number,
  step: number,
  wide: number,
  out: number,
  c: Rgb,
): void {
  onWalls(y, rings, 2.4, (g, l) => {
    const n = Math.max(1, Math.round(l / step));
    for (let i = 0; i <= n; i++) {
      const u = -l / 2 + wide / 2 + ((l - wide) * i) / n;
      g.box(u - wide / 2, y0, 0, u + wide / 2, y1, out, c);
      g.box(u - wide / 2 - 0.1, y1 - 0.5, 0, u + wide / 2 + 0.1, y1, out + 0.12, shade(c, 1.05), {
        bottom: true,
      });
    }
  });
}

/** Turned posts under a rail, along v = `v` in the frame that is set. */
export function balusters(
  g: GeoBuilder,
  u0: number,
  u1: number,
  v: number,
  y: number,
  c: Rgb,
  high = 0.95,
): void {
  g.box(u0, y, v - 0.17, u1, y + 0.16, v + 0.17, shade(c, 0.94));
  g.box(u0, y + high - 0.14, v - 0.19, u1, y + high, v + 0.19, c, { bottom: true });
  const n = Math.max(1, Math.round((u1 - u0) / 0.62));
  for (let i = 0; i <= n; i++) {
    const u = u0 + ((u1 - u0) * i) / n;
    const w = i % 5 ? 0.09 : 0.2;
    g.cylinder(u, y + 0.16, v, w * 0.8, y + high * 0.45, w * 1.25, 5, c, { cap: false });
    g.cylinder(u, y + high * 0.45, v, w * 1.25, y + high - 0.12, w * 0.7, 5, c, { cap: false });
  }
}

/** All round the edge of a roof. */
export function balustrade(y: Yard, rings: Rings, height: number, c: Rgb, back = 0.25): void {
  onWalls(y, rings, 1.2, (g, l) => balusters(g, -l / 2, l / 2, -back, height, c));
}

const IRON = [0.05, 0.05, 0.055] as const;

/** The lamps of the new centre: a white foot, a black post, and globes like grapes. */
export function candelabra(g: GeoBuilder, u: number, y: number, v: number, white: Rgb, high = 5.4): void {
  const iron: Rgb = [...IRON];
  g.cylinder(u, y - 0.2, v, 0.62, y + 0.25, 0.55, 8, white);
  g.cylinder(u, y + 0.25, v, 0.4, y + 1.05, 0.2, 8, white);
  g.cylinder(u, y + 1.05, v, 0.12, y + high, 0.07, 7, iron, { cap: false });
  g.cylinder(u, y + high * 0.48, v, 0.19, y + high * 0.56, 0.19, 7, white);
  const globe: Rgb = [0.93, 0.86, 0.7];
  for (let i = 0; i < 4; i++) {
    const [a, b] = [Math.cos((i * Math.PI) / 2) * 0.62, Math.sin((i * Math.PI) / 2) * 0.62];
    g.beam([u, y + high * 0.76, v], [u + a, y + high * 0.82, v + b], 0.035, iron);
    lantern(g, u + a, y + high * 0.82, v + b, globe, iron);
  }
  lantern(g, u, y + high, v, globe, iron);
}

function lantern(g: GeoBuilder, x: number, y: number, z: number, globe: Rgb, iron: Rgb): void {
  g.cylinder(x, y, z, 0.1, y + 0.4, 0.2, 6, globe, { cap: false });
  g.cylinder(x, y + 0.4, z, 0.24, y + 0.6, 0.03, 6, iron, { cap: false });
}
