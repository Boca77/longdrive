/**
 * Balconies, built the way they are: a slab one can stand on, a rail with a thickness to it, and the door that leads
 * out. Before that they were boxes with a lid, which showed as soon as one looked at them from a hill or a bridge.
 */
import { type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { DARK_GLASS } from './look';

/** What keeps people from falling off: a wall, a low wall with a pipe over it, sheets between posts, or bars. */
export type Rail = 'wall' | 'low' | 'sheets' | 'bars';
const RAILS: readonly Rail[] = ['wall', 'low', 'sheets', 'bars'];

/** One of them for a whole house, by a number from 0 to 1. */
export const railOf = (luck: number): Rail => RAILS[luck < 0.3 ? 0 : luck < 0.5 ? 1 : luck < 0.72 ? 2 : 3]!;

export interface Balcony {
  /** Its left and right end along the wall, the floor, and how far it stands out. */
  l: number;
  r: number;
  y: number;
  d: number;
  /** Of the rail, and of the slab below it. */
  rail: Rgb;
  slab: Rgb;
}

/** How high one can lean on it. */
export const LEAN = 0.95;
const THICK = 0.14;
const PIPE = rgb(0x6b6d6e);
const WHITE = rgb(0xe2dfd7);
const WOOD = rgb(0x6b4630);

/** Two sides and the front, one after the other: from where to where, seen from outside. */
function edges(l: number, r: number, d: number): [P3, P3][] {
  return [
    [
      [l, 0, 0],
      [l, 0, d],
    ],
    [
      [l, 0, d],
      [r, 0, d],
    ],
    [
      [r, 0, d],
      [r, 0, 0],
    ],
  ];
}

const up = (p: P3, y: number): P3 => [p[0], y, p[2]];

/** A strip all along the outside from one height to another, and what one sees of it from within. */
function strip(
  g: GeoBuilder,
  l: number,
  r: number,
  d: number,
  y0: number,
  y1: number,
  c: Rgb,
  low = c,
): void {
  for (const [a, b] of edges(l, r, d)) g.quad(up(a, y0), up(b, y0), up(b, y1), up(a, y1), low, c);
}
function within(g: GeoBuilder, l: number, r: number, d: number, y0: number, y1: number, c: Rgb): void {
  for (const [a, b] of edges(l, r, d)) g.quad(up(b, y0), up(a, y0), up(a, y1), up(b, y1), c);
}

/** What lies on a wall that is `t` thick. */
function lid(g: GeoBuilder, l: number, r: number, d: number, t: number, y: number, c: Rgb): void {
  g.quad([l, y, d], [r, y, d], [r, y, d - t], [l, y, d - t], c);
  g.quad([l, y, d - t], [l + t, y, d - t], [l + t, y, 0], [l, y, 0], c);
  g.quad([r - t, y, d - t], [r, y, d - t], [r, y, 0], [r - t, y, 0], c);
}

/** A wall of concrete round it, with a coping that lets the rain drip off before it. */
function solid(g: GeoBuilder, b: Balcony, y1: number): void {
  const { l, r, y, d, rail } = b;
  const t = 0.09;
  strip(g, l, r, d, y, y1 - 0.05, rail, shade(rail, 0.93));
  within(g, l + t, r - t, d - t, y, y1, shade(rail, 0.86));
  const e = 0.025;
  strip(g, l - e, r + e, d + e, y1 - 0.05, y1, shade(rail, 1.04));
  lid(g, l - e, r + e, d + e, t + e, y1, shade(rail, 1.08));
}

/** A pipe to hold on to. */
function hold(g: GeoBuilder, b: Balcony, y: number, half: number, c: Rgb): void {
  for (const [p, q] of edges(b.l + half, b.r - half, b.d - half)) g.beam(up(p, y), up(q, y), half, c);
}

/** Uprights, about so far apart. */
function posts(g: GeoBuilder, b: Balcony, y0: number, y1: number, each: number, half: number, c: Rgb): void {
  const { l, r, d } = b;
  for (const [p, q] of edges(l + 0.02, r - 0.02, d - 0.02)) {
    const long = Math.abs(q[0] - p[0]) + Math.abs(q[2] - p[2]);
    const n = Math.max(1, Math.round(long / each));
    // The corner belongs to the next side.
    for (let i = 0; i < n; i++) {
      const x = p[0] + ((q[0] - p[0]) * i) / n;
      const z = p[2] + ((q[2] - p[2]) * i) / n;
      // Flat bars that face the street and the wall. Their narrow sides are too thin to be missed.
      const [ex, ez] = [((q[0] - p[0]) / long) * half, ((q[2] - p[2]) / long) * half];
      const [a, b]: [P3, P3] = [
        [x - ex, 0, z - ez],
        [x + ex, 0, z + ez],
      ];
      g.quad(up(a, y0), up(b, y0), up(b, y1), up(a, y1), c);
      g.quad(up(b, y0), up(a, y0), up(a, y1), up(b, y1), c);
    }
  }
}

/** Paint that is as green as a hedge would be given leaves, see `ROOFS` in materials.ts. */
const paint = (c: Rgb): Rgb => [c[0], c[1], Math.max(c[2], c[1] / 1.22)];
/** The same for boards and the like, of which the yellow ones may stay as yellow as they are. */
export function dyed(c: Rgb): Rgb {
  return c[1] > c[0] * 1.1 ? paint(c) : c;
}

/** The slab, the rail on it and all that. `fine` if it is low enough for anyone to count the bars. */
export function balcony(g: GeoBuilder, of: Balcony, kind: Rail, fine = true): void {
  const b = { ...of, rail: paint(of.rail), slab: paint(of.slab) };
  const { l, r, y, d, slab, rail } = b;
  // The edge of the slab, its floor, and its underside with the groove that keeps drips off the wall.
  strip(g, l, r, d, y - THICK, y, shade(slab, 0.96), shade(slab, 0.8));
  g.quad([l, y, d], [r, y, d], [r, y, 0], [l, y, 0], shade(slab, 0.7));
  g.quad([l, y - THICK, 0], [r, y - THICK, 0], [r, y - THICK, d], [l, y - THICK, d], shade(slab, 0.72));
  if (kind === 'wall') solid(g, b, y + LEAN);
  else if (kind === 'low') {
    solid(g, b, y + 0.58);
    posts(g, b, y + 0.58, y + LEAN - 0.05, 1.45, 0.018, PIPE);
    hold(g, b, y + LEAN - 0.025, 0.025, PIPE);
  } else if (kind === 'sheets') {
    posts(g, b, y, y + LEAN - 0.05, 0.97, 0.022, PIPE);
    hold(g, b, y + LEAN - 0.025, 0.028, PIPE);
    // They hang on the outside of the posts, with a gap below.
    const [a, c, e] = [y + 0.1, y + LEAN - 0.12, 0.012];
    strip(g, l - e, r + e, d + e, a, c, rail, shade(rail, 0.92));
    within(g, l - e, r + e, d + e - 0.004, a, c, shade(rail, 0.7));
  } else {
    posts(g, b, y + 0.09, y + LEAN - 0.05, fine ? 0.125 : 0.29, fine ? 0.009 : 0.014, rail);
    hold(g, b, y + LEAN - 0.025, 0.028, rail);
    hold(g, b, y + 0.09, 0.014, rail);
  }
}

/** The door out onto it, over a window that the wall has there: two leaves, or one and a pane beside it. */
export function door(g: GeoBuilder, u: number, wide: number, y: number, top: number, luck: number): void {
  const [l, r] = [u - wide / 2, u + wide / 2];
  const c = luck < 0.68 ? WHITE : WOOD;
  const [z, f] = [0.035, 0.07];
  const flat = (a: number, b: number, y0: number, y1: number, out: number, tone: Rgb, high = tone): void =>
    g.quad([a, y0, out], [b, y0, out], [b, y1, out], [a, y1, out], tone, high);
  // The frame stands a little out of the wall, and the panes lie in it.
  strip(g, l, r, z, y + 0.02, top, c);
  g.quad([l, top, z], [r, top, z], [r, top, 0], [l, top, 0], c);
  const mid = u + (luck * 7 - Math.floor(luck * 7) < 0.5 ? 0 : wide * 0.08);
  // Some have a lamp on behind them in the evening.
  g.glow = luck * 13 - Math.floor(luck * 13) < 0.4 ? 0.4 : 0;
  for (const [a, b] of [
    [l + f, mid - f / 2],
    [mid + f / 2, r - f],
  ] as const) {
    flat(a, b, y + 0.62, top - f, z + 0.004, DARK_GLASS);
  }
  g.glow = 0;
  for (const [a, b] of [
    [l + f, mid - f / 2],
    [mid + f / 2, r - f],
  ] as const)
    flat(a + 0.03, b - 0.03, y + 0.14, y + 0.52, z + 0.004, shade(c, 0.86));
  g.box(mid + 0.05, y + 1.02, z, mid + 0.075, y + 1.15, z + 0.05, PIPE);
}
