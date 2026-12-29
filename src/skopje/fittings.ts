/**
 * What people have screwed onto their houses over the years: sills and gutters, pipes that carry off the rain, boxes
 * that cool the rooms, dishes, cables, washing out to dry and flowers on the rail. Only seen from close by.
 */
import { hash2 } from '../core/math';
import { BAYS } from '../render/city/facade';
import { type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { coloursOf, surround } from './relief';

/** A wall of windows, as the frame of the builder has it: along x, with z out of it, and 0 where the grid begins. */
export interface Grid {
  long: number;
  /** How far below the grid the ground is, and how high the wall goes on above it. */
  foot: number;
  top: number;
  floors: number;
  step: number;
  style: number;
  /** Two numbers to tell walls apart by. */
  seed: number;
  k: number;
  /** The number of the house as its panes know it, to find out about their windows. */
  own: number;
  wall: Rgb;
  /** Which bay of the ground floor has a door in place of its window, or -1. */
  door?: number;
  /** Whether there is a frame round each window. */
  framed?: boolean;
  /** The middles of the ways in, where nothing may hang. */
  gates?: readonly number[];
}

const TIN = rgb(0xb9b9b4);
const ZINC = rgb(0x9da1a1);
const STONE = rgb(0xc6c0b4);
const COOLER = rgb(0xe4e1d8);
const GRILLE = rgb(0x4e5254);
const BLACK = rgb(0x232425);
const DISH = rgb(0xd6d5d0);
const LEAVES = [0x4d6b2f, 0x5c7a35, 0x3f5c2c].map(rgb);
const BLOOMS = [0xc23a3a, 0xd96a8a, 0xe0b23c, 0xefe9e0].map(rgb);
const CLOTHES = [0xe9e6df, 0x3f6d94, 0xa83a35, 0x5a5e66, 0xd9c7a0, 0x6f8f8c, 0x2c3440, 0xc98aa0].map(rgb);

const fract = (v: number): number => v - Math.floor(v);

/** The same as `hash12` of the shaders, with as many digits as they have. */
export function luckOf(x: number, y: number): number {
  const { fround } = Math;
  const [a, b] = [x, y].map((v) => fround(fract(fround(fround(v) * fround(0.1031)))));
  // Three numbers in the shader, of which the last is the first again.
  const [p, q] = [fround(a! * fround(b! + fround(33.33))), fround(b! * fround(a! + fround(33.33)))];
  const d = fround(fround(p + q) + fround(a! * fround(a! + fround(33.33))));
  return fract(fround(fround(fround(a! + d) + fround(b! + d)) * fround(a! + d)));
}

/** What the shader makes of the number of a house whose panes are `STEADY`, and its luck, see `facade.ts`. */
export const ownOf = (seed: number): number => (seed % 211) * 0.25;
export function houseLuck(seed: number): number {
  return luckOf(ownOf(seed), 7);
}

/** A tube with six sides that stands upright in front of a wall. */
function pipe(g: GeoBuilder, u: number, y0: number, y1: number, z: number, r: number, c: Rgb): void {
  g.cylinder(u, y0, z, r, y1, r, 6, c, { cap: false });
}

/** A ledge of which one sees the front, the top and the bottom, and its ends. */
function ledge(g: GeoBuilder, u0: number, y0: number, u1: number, y1: number, d: number, c: Rgb): void {
  g.quad([u0, y0, d], [u1, y0, d], [u1, y1, d], [u0, y1, d], c);
  g.quad([u0, y1, d], [u1, y1, d], [u1, y1, 0], [u0, y1, 0], c);
  g.quad([u0, y0, 0], [u1, y0, 0], [u1, y0, d], [u0, y0, d], shade(c, 0.6));
  g.quad([u1, y0, d], [u1, y0, 0], [u1, y1, 0], [u1, y1, d], c);
  g.quad([u0, y0, 0], [u0, y0, d], [u0, y1, d], [u0, y1, 0], c);
}

/** The box that cools a room, on its two brackets, with the fan behind its grille and the pipe into the wall. */
export function cooler(g: GeoBuilder, u: number, y: number, seed = 0): void {
  const [w, h, a, b] = [0.82, 0.56, 0.12, 0.42];
  const c = shade(COOLER, 0.82 + 0.18 * hash2(seed, 3, 8));
  g.box(u, y, a, u + w, y + h, b, c, { bottom: true });
  const [mx, my, r] = [u + 0.31, y + h / 2, 0.23];
  const n = 10;
  for (let i = 0; i < n; i++) {
    const [s, t] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
    const at = (q: number, k: number, z: number): P3 => [mx + Math.cos(q) * k, my + Math.sin(q) * k, z];
    g.tri([mx, my, b + 0.004], at(s, r, b + 0.004), at(t, r, b + 0.004), GRILLE);
    if (i % 2)
      g.quad(
        at(s, 0.05, b + 0.012),
        at(s, r, b + 0.012),
        at(s + 0.1, r, b + 0.012),
        at(s + 0.1, 0.05, b + 0.012),
        c,
      );
  }
  for (const e of [u + 0.1, u + w - 0.14]) g.box(e, y - 0.05, 0, e + 0.04, y, b, GRILLE, { bottom: true });
  // Wrapped in white tape, and a hose that drips on whoever walks below.
  g.beam([u + w + 0.02, y + 0.16, 0.24], [u + w + 0.1, y + 0.75, 0.05], 0.025, DISH);
  g.beam([u + w - 0.05, y + 0.02, 0.2], [u + w - 0.03, y - 0.9, 0.04], 0.012, BLACK);
}

/** A dish that looks for its satellite in the south-east, on an arm out of the wall. */
export function dish(g: GeoBuilder, u: number, y: number, z: number, r = 0.42): void {
  const { cos, sin } = g.at;
  // Which way that is, along this wall and out of it.
  const [ex, ez] = [0.55, 0.83];
  let [du, dz] = [ex * cos + ez * sin, -ex * sin + ez * cos];
  // On a wall that faces away from there it is turned as far as it goes.
  if (dz < 0.25) [du, dz] = [Math.sign(du || 1) * 0.95, 0.3];
  const l = Math.hypot(du, 0.7, dz);
  const f: P3 = [du / l, 0.7 / l, dz / l];
  const side: P3 = [f[2] / Math.hypot(f[0], f[2]), 0, -f[0] / Math.hypot(f[0], f[2])];
  const up: P3 = [f[1] * side[2], f[2] * side[0] - f[0] * side[2], -f[1] * side[0]];
  const m: P3 = [u, y, z + 0.42];
  const at = (q: number, k: number, by: number): P3 => [
    m[0] + (side[0] * Math.cos(q) + up[0] * Math.sin(q)) * k + f[0] * by,
    m[1] + (side[1] * Math.cos(q) + up[1] * Math.sin(q)) * k + f[1] * by,
    m[2] + (side[2] * Math.cos(q) + up[2] * Math.sin(q)) * k + f[2] * by,
  ];
  const n = 12;
  for (let i = 0; i < n; i++) {
    const [s, t] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
    const [a, b, c, d] = [at(s, r * 0.55, 0.03), at(t, r * 0.55, 0.03), at(t, r, 0.1), at(s, r, 0.1)];
    g.tri(at(0, 0, 0), a, b, DISH);
    g.quad(a, d, c, b, DISH);
    g.tri(at(0, 0, -0.01), b, a, shade(DISH, 0.6));
    g.quad(b, c, d, a, shade(DISH, 0.6));
  }
  g.beam([u, y - 0.25, z], [u, y - 0.25, z + 0.36], 0.02, ZINC);
  g.beam([u, y - 0.25, z + 0.36], m, 0.02, ZINC);
  g.beam(at(-Math.PI / 2, r, 0.08), at(-Math.PI / 2, r * 0.25, 0.5), 0.012, ZINC);
  g.beam(at(-Math.PI / 2, r * 0.3, 0.44), at(-Math.PI / 2, r * 0.18, 0.54), 0.035, GRILLE);
}

/** Sills under the windows, and what hangs beside them. `busy` is how much of that there is. */
export function fitted(g: GeoBuilder, w: Grid, busy: number): void {
  const { long, step, style, seed, k } = w;
  if (style > 4 || style < 1) return;
  const bays = Math.max(1, Math.round(long / BAYS[style]!));
  const bay = long / bays;
  const some = (a: number, b: number): number => hash2(seed * 11 + a * 3 + k * 101, b * 7 + k, 57);
  // Nobody can tell from the street what it is like higher up.
  const floors = Math.min(w.floors, 7);
  const sill = some(1, 2) < 0.6 ? STONE : TIN;
  const trim = coloursOf(w.wall, w.own).light;
  for (let f = 0; f < floors; f++) {
    if (style === 3) {
      ledge(g, -long / 2, (f + 0.3) * step - 0.06, long / 2, (f + 0.3) * step, 0.11, sill);
    }
    for (let i = 0; i < bays; i++) {
      if (f === 0 && i === w.door) continue;
      const u = (i + 0.5) * bay - long / 2;
      // Behind the small ones is but a bathroom.
      const small = style < 3 && luckOf(i * 1.7, w.own * 0.371 * 3.1) < 0.14;
      const half = small ? 0.12 * bay : 0.29 * bay;
      if (style < 3 && !small) {
        const y = (f + 0.32) * step;
        ledge(g, u - half - 0.05, y - 0.055, u + half + 0.05, y, 0.12, sill);
      }
      if (w.framed && style < 3) {
        const low = small ? 0.52 : 0.32;
        surround(g, u - half, (f + low) * step, u + half, (f + 0.82) * step, trim);
      }
      const luck = some(i + 9, f + 3);
      if (luck < busy * 0.16)
        cooler(g, u + (luck < busy * 0.08 ? -0.4 : half - 0.5), (f + 0.32) * step - 0.72, i + f);
      else if (luck > 1 - busy * 0.05 && bay - half * 2 > 0.7)
        dish(g, u + bay / 2, (f + 0.62) * step, 0, 0.36);
      else if (style < 3 && !small && luck > 0.6 && luck < 0.6 + busy * 0.06)
        flowers(g, u - half * 0.8, u + half * 0.8, (f + 0.32) * step, 0.06, i * 7 + f);
    }
  }
}

/** A trough of flowers, between two places along the wall and with its middle so far out of it. */
export function flowers(g: GeoBuilder, u0: number, u1: number, y: number, z: number, seed: number): void {
  g.box(u0, y, z - 0.08, u1, y + 0.15, z + 0.09, rgb(hash2(seed, 1, 5) < 0.6 ? 0x8a5a40 : 0xd8d2c4), {
    top: rgb(0x3b2f26),
  });
  const n = Math.max(3, Math.round((u1 - u0) / 0.13));
  const bloom = BLOOMS[Math.floor(hash2(seed, 2, 5) * BLOOMS.length)]!;
  for (let i = 0; i < n; i++) {
    const u = u0 + ((i + 0.5) / n) * (u1 - u0);
    const [h, a, b] = [0.12 + 0.16 * hash2(seed, i, 6), hash2(seed, i, 7) - 0.5, hash2(seed, i, 8)];
    const c = LEAVES[i % LEAVES.length]!;
    const tip: P3 = [u + a * 0.12, y + 0.14 + h, z + 0.05 + b * 0.12];
    // Three leaves round a stalk, that hang over the edge.
    for (const t of [0.3, 2.4, 4.5]) {
      const [p, q]: P3[] = [t, t + 1.3].map((v): P3 => [
        u + Math.cos(v + a) * 0.12,
        y + 0.1 - 0.08 * b,
        z + 0.02 + Math.sin(v + a) * 0.12,
      ]);
      g.tri(q!, p!, tip, shade(c, 0.7), c);
    }
    if (b > 0.45) {
      const r = 0.035;
      g.quad(
        [tip[0] - r, tip[1] - r, tip[2] + 0.02],
        [tip[0] + r, tip[1] - r, tip[2] + 0.02],
        [tip[0] + r, tip[1] + r, tip[2]],
        [tip[0] - r, tip[1] + r, tip[2]],
        bloom,
      );
    }
  }
}

/** Washing on a line in front of a balcony, from both sides. */
export function washing(g: GeoBuilder, u0: number, u1: number, y: number, z: number, seed: number): void {
  for (const e of [0, 0.22]) g.beam([u0, y, z + e], [u1, y, z + e], 0.006, DISH);
  for (const u of [u0, u1]) g.beam([u, y, z - 0.3], [u, y, z + 0.25], 0.014, ZINC);
  let u = u0 + 0.08;
  for (let i = 0; u < u1 - 0.3; i++) {
    const [a, b] = [hash2(seed, i, 11), hash2(seed, i, 12)];
    const wide = 0.24 + 0.5 * a * a;
    const long = 0.35 + 0.55 * b;
    if (u + wide > u1) break;
    if (a > 0.12) {
      const c = CLOTHES[Math.floor(b * 7919) % CLOTHES.length]!;
      const e = z + (i % 2 ? 0.22 : 0);
      // Cloth never hangs quite flat.
      const n = 3;
      for (let j = 0; j < n; j++) {
        const [p, q] = [u + (wide * j) / n, u + (wide * (j + 1)) / n];
        const [d, f] = [j % 2 ? 0.03 : -0.02, j % 2 ? -0.02 : 0.03];
        const low = y - long * (1 - 0.05 * j);
        g.quad([p, low, e + d], [q, low, e + f], [q, y, e], [p, y, e], shade(c, 0.92), c);
        g.quad([q, low, e + f], [p, low, e + d], [p, y, e], [q, y, e], shade(c, 0.7), shade(c, 0.8));
      }
    }
    u += wide + 0.05 + 0.1 * b;
  }
}

/** Rain pipes at the ends of a wall, cables across it, and boxes for the current and the gas at its foot. */
export function plumbed(g: GeoBuilder, w: Grid, busy: number): void {
  const { long, foot, top, seed, k } = w;
  if (long < 5) return;
  const some = (n: number): number => hash2(seed * 5 + n, k * 13 + Math.round(long), 71);
  const c = some(1) < 0.4 ? ZINC : some(1) < 0.75 ? shade(w.wall, 0.86) : rgb(0x6e4a3a);
  // Before shops they run down at an end only, and boxes would stand in front of the window.
  const shops = foot > 2;
  const n = shops ? 1 : Math.max(1, Math.round(long / 24));
  for (let i = 0; i < n; i++) {
    const u =
      n > 1
        ? ((i + 0.5) / n - 0.5) * long + 0.5 * (long / n) - 0.25
        : (some(2) < 0.5 ? -1 : 1) * (long / 2 - 0.22);
    if (w.gates?.some((e) => Math.abs(e - u) < 1.5)) continue;
    pipe(g, u, 0.35 - foot, top - 0.25, 0.1, 0.05, c);
    // The hopper under the gutter, the clamps, and the shoe that lets it out onto the pavement.
    g.box(u - 0.12, top - 0.32, 0.01, u + 0.12, top - 0.06, 0.22, c, { bottom: true });
    for (let y = 1.2 - foot; y < top - 0.5; y += 2.4)
      g.box(u - 0.07, y, 0, u + 0.07, y + 0.05, 0.165, shade(c, 0.8), { bottom: true });
    g.beam([u, 0.4 - foot, 0.1], [u, 0.22 - foot, 0.24], 0.045, c);
    // The lowest part is of cast iron, that a car may lean on.
    pipe(g, u, 0.35 - foot, 1.7 - foot, 0.1, 0.06, rgb(0x55524e));
  }
  if (some(3) < busy) {
    // Cables that were in a hurry: along under a row of windows, and down at one end.
    const y = 0.16 * w.step + (w.floors > 2 ? w.step : 0);
    const [a, b] = [-long / 2 + 0.3, long / 2 - 0.6];
    const m = Math.max(2, Math.round((b - a) / 3));
    for (let i = 0; i < m; i++) {
      const at = (j: number): P3 => [a + ((b - a) * j) / m, y + (j % 2 ? -0.03 : 0.02), 0.025];
      g.beam(at(i), at(i + 1), 0.011, BLACK);
    }
    g.beam([a, y, 0.025], [a + 0.04, 0.3 - foot, 0.025], 0.011, BLACK);
    g.beam([b, y, 0.025], [b, top - 0.4, 0.025], 0.011, BLACK);
  }
  const place = (some(5) - 0.5) * (long - 2.5);
  if (some(4) < 0.5 && !shops && !w.gates?.some((e) => Math.abs(e - place) < 1.8)) {
    const u = place;
    const y = 0.6 - foot;
    const grey = some(6) < 0.5 ? rgb(0xa9aca8) : rgb(0xd6d1c4);
    g.box(u - 0.3, y, 0, u + 0.3, y + 0.85, 0.17, grey, { bottom: true });
    g.quad(
      [u - 0.26, y + 0.04, 0.173],
      [u + 0.26, y + 0.04, 0.173],
      [u + 0.26, y + 0.81, 0.173],
      [u - 0.26, y + 0.81, 0.173],
      shade(grey, 0.88),
    );
    g.quad(
      [u + 0.16, y + 0.4, 0.178],
      [u + 0.21, y + 0.4, 0.178],
      [u + 0.21, y + 0.5, 0.178],
      [u + 0.16, y + 0.5, 0.178],
      BLACK,
    );
    g.beam([u, y, 0.06], [u, y - 0.6, 0.06], 0.03, ZINC);
  }
}

/** The tin on top of a wall that goes on past the roof. */
export function coping(g: GeoBuilder, long: number, y: number, c = ZINC): void {
  const [a, b] = [-long / 2 - 0.07, long / 2 + 0.07];
  g.quad(
    [a, y - 0.09, 0.075],
    [b, y - 0.09, 0.075],
    [b, y + 0.035, 0.075],
    [a, y + 0.035, 0.075],
    shade(c, 0.9),
  );
  g.quad([a, y + 0.035, 0.075], [b, y + 0.035, 0.075], [b, y + 0.05, -0.32], [a, y + 0.05, -0.32], c);
  g.quad([a, y - 0.09, 0], [b, y - 0.09, 0], [b, y - 0.09, 0.075], [a, y - 0.09, 0.075], shade(c, 0.45));
  g.quad([b, y - 0.3, -0.32], [a, y - 0.3, -0.32], [a, y + 0.05, -0.32], [b, y + 0.05, -0.32], shade(c, 0.7));
}

/** Half a tube along the eaves, open to the sky, with the hooks that hold it. The wall is `d` behind it. */
export function gutter(g: GeoBuilder, u0: number, u1: number, y: number, d: number, c = ZINC): void {
  const r = 0.075;
  const n = 5;
  const at = (i: number, k: number): [number, number] => {
    const a = Math.PI + (i / n) * Math.PI;
    return [y + Math.sin(a) * k, d + r - Math.cos(a) * -k];
  };
  for (let i = 0; i < n; i++) {
    const [[y0, z0], [y1, z1]] = [at(i, r), at(i + 1, r)];
    g.quad([u0, y0, z0], [u1, y0, z0], [u1, y1, z1], [u0, y1, z1], c);
    g.quad([u1, y0, z0], [u0, y0, z0], [u0, y1, z1], [u1, y1, z1], shade(c, 0.6));
  }
  for (const [u, e] of [
    [u0, -1],
    [u1, 1],
  ] as const)
    g.quad(
      [u, y - r, d + r - e * r * 0.8],
      [u, y - r, d + r + e * r * 0.8],
      [u, y, d + r + e * r],
      [u, y, d + r - e * r],
      c,
    );
}

/** What stands about on a level roof, in the frame of its middle: pipes for the air, aerials and dishes. */
export function aloft(g: GeoBuilder, long: number, wide: number, seed: number): void {
  const some = (n: number): number => hash2(seed * 3 + n, 17, 83);
  const n = Math.min(9, 2 + Math.floor((long * wide) / 45));
  for (let i = 0; i < n; i++) {
    const u = (some(i) * 2 - 1) * long * 0.8;
    const v = (some(i + 20) * 2 - 1) * wide * 0.72;
    const sort = some(i + 40);
    if (sort < 0.35) {
      // A stack of bricks that the flues of one staircase come out of.
      const h = 0.9 + some(i + 60) * 0.7;
      g.box(u - 0.55, 0, v - 0.3, u + 0.55, h, v + 0.3, rgb(sort < 0.18 ? 0xa3684e : 0xc9c1b2));
      g.box(u - 0.63, h, v - 0.38, u + 0.63, h + 0.09, v + 0.38, rgb(0xaaa399), { bottom: true });
      for (const e of [-0.3, 0, 0.3]) g.cylinder(u + e, h + 0.09, v, 0.09, h + 0.35, 0.08, 6, rgb(0x8d5a45));
    } else if (sort < 0.6) {
      g.cylinder(u, 0, v, 0.08, 0.8, 0.08, 7, ZINC, { cap: false });
      g.cylinder(u, 0.78, v, 0.17, 0.95, 0.03, 7, ZINC);
    } else if (sort < 0.82) aerial(g, u, v, 2.2 + some(i + 60) * 1.8, some(i + 80) * 3);
    else {
      g.beam([u, 0, v], [u, 0.9, v], 0.03, ZINC);
      dish(g, u, 1.15, v, 0.5);
    }
  }
}

/** An old aerial, still up although nobody has watched by it for years. */
export function aerial(g: GeoBuilder, u: number, v: number, high: number, turn: number): void {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  g.beam([u, 0, v], [u, high, v], 0.022, ZINC);
  const at = (a: number, b: number, y: number): P3 => [u + a * c - b * s, y, v + a * s + b * c];
  g.beam(at(-0.6, 0, high - 0.1), at(0.9, 0, high - 0.1), 0.013, ZINC);
  for (let i = 0; i < 7; i++) {
    const a = -0.55 + i * 0.23;
    const b = 0.42 - i * 0.035;
    g.beam(at(a, -b, high - 0.1), at(a, b, high - 0.1), 0.008, ZINC);
  }
}
