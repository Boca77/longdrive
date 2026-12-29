/**
 * The plain block of flats. It began as what `raise.ts` makes of any such house; press G in the bench for how that looks.
 * Its outline, height and colours are still the same. What is new is that the wall has holes in it: windows lie as deep
 * as a hand is long, in frames, behind sills and shutters, and there is a door behind every balcony.
 *
 * All heights along a wall are from the foot of the house, see `Side`. The glass is still painted by a shader, which knows
 * about rooms, curtains and lamps, but only what one sees of it through the holes.
 */
import { hash2 } from '../../src/core/math';
import { PLAIN, SHOPS } from '../../src/render/city/facade';
import {
  blend,
  type Frame,
  frame,
  type GeoBuilder,
  type P3,
  type Rgb,
  rgb,
  shade,
} from '../../src/render/geo';
import { balcony, LEAN } from '../../src/skopje/balcony';
import { aerial, cooler, dish } from '../../src/skopje/fittings';
import { measure, pick, type Plot, type Yard } from '../../src/skopje/raise';
import { type House, Kind, Roof, Tint } from '../../src/skopje/tile';
import { block, face, ledge, lengthOf, letters, pane, sidesOf, under, type Wall } from './kit';

/** Five storeys, 34 by 11 m, after one near (-1550, -608); here it stands beside the mall, in line with its front. */
export const FLATS: House = {
  kind: Kind.Flats,
  roof: Roof.Flat,
  tint: Tint.None,
  top: 16.2,
  seed: 41,
  mark: 0,
  name: '',
  shops: true,
  wall: [0.5767, 0.4485, 0.2848],
  rings: [new Float32Array([-1363.03, 325.58, -1356.14, 291.98, -1366.96, 289.76, -1373.86, 323.36])],
};

const hues = (...list: number[]): Rgb[] => list.map(rgb);

/** The shader lays bricks wherever a wall is as red as the first of these, and plaster where it is like the second. */
const BRICK: Rgb = [0.5306, 0.4054, 0.2473];
const PLASTER: Rgb = [0.535, 0.436, 0.272];
const CREAM = rgb(0xe3dac8);
const STONE = rgb(0xb9b2a5);
const PLINTH = rgb(0x6d6862);
const PAVING = rgb(0xa9a49b);
const TAR = rgb(0x868482);
const ZINC = rgb(0xa3a7a7);
const METAL = rgb(0xb9bcbb);
const IRON = rgb(0x37393b);
const WHITE = rgb(0xecebe5);
const WOOD = rgb(0x6b4630);
const LAMP = rgb(0xffe9c4);
/** Dark and blue enough to mirror the sky, see `GLOSS` in `openAir.ts`. */
const MIRROR = rgb(0x1c3240);
const CLAY = rgb(0x9c6248);
/**
 * What people have painted, hung out and put up. None is a plain green: the material of the walls takes that for leaves,
 * see `ROOFS` in `materials.ts`.
 */
const PATCHES = hues(0xe6d3a0, 0xd9b59c, 0xd5d8d4, 0xe8dfcf);
const AWNINGS = hues(0xb5452f, 0xd19a3e, 0x3f7f86, 0x9c3530, 0x4a6f94);
const CLOTHES = hues(0xe9e6df, 0x4a7396, 0xa83a35, 0x5a5e66, 0xd9c7a0, 0x8b6f8f, 0x39424e, 0xc98aa0);
const JUNK = hues(0xd8d2c4, 0x7a5236, 0x8c9092, 0xb08f62);
const LEAVES = hues(0x5a7a38, 0x4d6b2f, 0x668040);
const BLOOMS = hues(0xc8372f, 0xd9688a, 0xe6b83c, 0xefe9e0);

const SHOP = 3.5;
const FLOORS = 4;
/** How far the glass of windows and of shops lies in, and where one stands before the latter. */
const DEEP = 0.2;
const BACK = 0.45;
const STEP = 0.24;
/** How far balconies stand out. */
const OUT = 1.15;

/** Numbers behind which the shader sees a bare room, see `h` and `k` there. */
const LOBBY = 58;

const luck = (a: number, b: number, c = 0): number => hash2(FLATS.seed * 7 + a, b * 13 + 3, 31 + c);

/** A wall one works on: where it stands, and which of the four it is. */
interface Face {
  y: Yard;
  g: GeoBuilder;
  here: Frame;
  long: number;
  k: number;
  /** How high a storey and the whole house are. */
  step: number;
  top: number;
}

export function flats(y: Yard): void {
  const p = measure(y.lie, FLATS);
  const g = y.solid;
  const foot = p.low - 0.1;
  const step = (p.top - foot - SHOP) / FLOORS;
  const sides = sidesOf(p.rings);
  // The stairs are on its longest side, and most of the balconies across from there.
  const back = sides.reduce((a, b) => (b.w.long > a.w.long ? b : a));
  y.stop(p);
  // The step before the shops, and the slab over them.
  ledge(g, sides, foot - 0.5, foot + STEP, -BACK - 0.05, 0.1, STONE, { top: PAVING });
  ledge(g, sides, foot + SHOP - 0.2, foot + SHOP - 0.16, 0, 0.22, PLINTH);
  ledge(g, sides, foot + SHOP - 0.16, foot + SHOP + 0.02, 0, 0.3, CREAM);
  sides.forEach(({ w }, k) => {
    face(g, w, foot);
    const f: Face = { y, g, here: g.at, long: w.long, k, step, top: p.top - foot };
    if (sides[k] === back) behind(f);
    else before(f);
  });
  crown(g, p, sides);
  y.cap(p.rings, p.top + 0.2, shade(TAR, 0.93));
  roof(y, p, back.w);
  g.reset();
}

// --- Walls ------------------------------------------------------------------------------------

/** An opening: its left and right, bottom and top, and into how many panes it is divided. */
interface Hole {
  u0: number;
  u1: number;
  y0: number;
  y1: number;
  panes: number;
  door?: boolean;
}

/** A stretch of wall in one plane, weathered from its upper edge down. */
function sheet(
  { y, here }: Pick<Face, 'y' | 'here'>,
  a: P3,
  b: P3,
  y1: number,
  n: readonly [number, number],
  c: Rgb,
  seed: number,
): void {
  const at = ([x, , z]: P3, v: number): { p: P3; n: P3 } => ({ p: [x, v, z], n: [n[0], 0, n[1]] });
  // The part of a storey below its windows, so that the shader paints none, and high enough not to be damp.
  const low = [at(a, a[1]), at(b, b[1])];
  y.panes.band(here, low, [at(a, y1), at(b, y1)], 2.02, 2.2, 3, (seed % 997) + PLAIN, c, c, 1);
}

/** A wall with holes in it, `out` from the rest. What stands between them has one colour, what is above and below another. */
function pierced(
  f: Face,
  [u0, y0, u1, y1]: readonly [number, number, number, number],
  holes: readonly Hole[],
  out: number,
  between: Rgb,
  over: Rgb,
  seed: number,
): void {
  const cuts = [u0, ...holes.flatMap((h) => [h.u0, h.u1]), u1].sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) {
    const [a, b] = [cuts[i - 1]!, cuts[i]!];
    if (b - a < 0.01) continue;
    const mid = (a + b) / 2;
    const mine = holes.filter((h) => h.u0 < mid && h.u1 > mid).sort((p, q) => p.y0 - q.y0);
    let from = y0;
    for (const [lo, hi] of [...mine.map((h) => [h.y0, h.y1] as const), [y1, y1] as const]) {
      if (lo - from > 0.01)
        sheet(f, [a, from, out], [b, from, out], lo, [0, 1], mine.length ? over : between, seed + i * 7);
      from = hi;
    }
  }
}

/**
 * Glass between two places on the ground, seen from the side that `n` points to. The shader divides a wall into bays with
 * bars at a quarter and at three quarters of each; so this folds the outer parts away into the house, and those bars with
 * them, which are not always of the same colour as the frames.
 */
function glazed(
  { y, here }: Pick<Face, 'y' | 'here'>,
  a: readonly [number, number],
  b: readonly [number, number],
  n: readonly [number, number],
  y0: number,
  y1: number,
  seed: number,
): void {
  const half = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + 0.6;
  const line = [
    [a[0] - n[0] * half, a[1] - n[1] * half],
    a,
    b,
    [b[0] - n[0] * half, b[1] - n[1] * half],
  ] as const;
  const at = (v: number): { p: P3; n: P3 }[] => line.map(([x, z]) => ({ p: [x, v, z], n: [n[0], 0, n[1]] }));
  const floor = 1 + (seed % 5);
  y.panes.band(here, at(y0), at(y1), floor + 0.35, floor + 0.79, 3, seed % 997, PLASTER, PLASTER, 1);
}

/** What the owner of a flat has chosen. */
interface Owner {
  frames: Rgb;
  blinds: Rgb;
  /** New insulation: its colour, or none. */
  patch: Rgb | null;
  n: number;
}

function ownerOf(k: number, flat: number, floor: number): Owner {
  const n = k * 101 + flat * 17 + floor * 5;
  const [a, b, c] = [luck(n, 1), luck(n, 2), luck(n, 3)];
  return {
    frames: a < 0.62 ? WHITE : a < 0.88 ? WOOD : IRON,
    blinds: a < 0.62 ? (b < 0.7 ? rgb(0xdcd8cd) : rgb(0xb39a72)) : b < 0.6 ? rgb(0x9a7a55) : rgb(0xc9c3b4),
    patch: c < 0.17 ? pick(PATCHES, Math.floor(c * 1000)) : null,
    n,
  };
}

/** The sides of a hole, its sill, the frame with the glass in it, and a shutter that may be down. */
function opening(
  f: Face,
  h: Hole,
  all: readonly Hole[],
  out: number,
  wall: Rgb,
  own: Owner,
  n: number,
): void {
  const { g } = f;
  const { u0, u1, y0, y1 } = h;
  const z = -DEEP;
  // Where a door and a window lie side by side there is only wall below the window.
  const ends = (at: number, side: 'u0' | 'u1'): number => {
    const next = all.find((o) => o !== h && Math.abs(o[side] - at) < 0.01);
    return next ? Math.max(y0, next.y0) : y1;
  };
  const [left, right] = [ends(u0, 'u1'), ends(u1, 'u0')];
  if (left > y0) g.quad([u0, y0, out], [u0, y0, z], [u0, left, z], [u0, left, out], shade(wall, 0.95));
  if (right > y0) g.quad([u1, y0, z], [u1, y0, out], [u1, right, out], [u1, right, z], shade(wall, 0.95));
  g.quad([u0, y1, z], [u1, y1, z], [u1, y1, out], [u0, y1, out], shade(wall, 0.6), shade(wall, 0.8));
  if (h.door) block(g, u0, y0 - 0.02, u1, y0 + 0.04, z, out + 0.02, STONE);
  else {
    const [a, b] = [left < y1 ? 0 : 0.05, right < y1 ? 0 : 0.05];
    block(g, u0 - a, y0 - 0.05, u1 + b, y0, z, out + 0.09, STONE);
  }
  const c = own.frames;
  const lintel = y1 - 0.18;
  glazed(f, [u0, z], [u1, z], [0, 1], h.door ? y0 + 0.6 : y0, lintel, own.n * 3 + n * 11);
  frames(g, u0, h.door ? y0 + 0.04 : y0, u1, lintel, z, h.panes, c);
  if (h.door) {
    block(g, u0 + 0.05, y0 + 0.05, u1 - 0.05, y0 + 0.66, z, z + 0.045, shade(c, 0.9));
    pane(g, u0 + 0.16, y0 + 0.16, u1 - 0.16, y0 + 0.55, z + 0.05, shade(c, 0.8));
  }
  // The box that the shutter is rolled up in, and the shutter.
  block(g, u0, lintel, u1, y1, z, z + 0.15, shade(own.blinds, 0.94));
  const down = luck(own.n + n, 5, n);
  const drop = down < 0.42 ? 0 : down < 0.85 ? (down - 0.42) * 1.6 : 1;
  if (drop) slats(g, u0 + 0.02, u1 - 0.02, lintel - (lintel - y0) * drop, lintel, z + 0.1, 0.085, own.blinds);
}

/** The frame of a window, with bars between its panes, a rim round those that open, and their handles. */
function frames(
  g: GeoBuilder,
  u0: number,
  y0: number,
  u1: number,
  y1: number,
  z: number,
  n: number,
  c: Rgb,
): void {
  const [t, d] = [0.055, 0.06];
  block(g, u0, y0, u1, y0 + t, z, z + d, c);
  block(g, u0, y1 - t, u1, y1, z, z + d, c);
  for (let i = 0; i <= n; i++) {
    const u = u0 + ((u1 - u0) * i) / n;
    const [a, b] = i === 0 ? [u, u + t] : i === n ? [u - t, u] : [u - 0.05, u + 0.05];
    g.box(a, y0, z, b, y1, z + d, c);
    if (i > 0 && i < n)
      block(g, u - 0.075, (y0 + y1) / 2 - 0.06, u - 0.055, (y0 + y1) / 2 + 0.06, z, z + 0.09, METAL);
  }
  // Each has a rim of its own, a little further in.
  const e = 0.035;
  for (let i = 0; i < n; i++) {
    const a = u0 + ((u1 - u0) * i) / n + (i ? 0.05 : t);
    const b = u0 + ((u1 - u0) * (i + 1)) / n - (i < n - 1 ? 0.05 : t);
    const low = shade(c, 0.82);
    for (const [p, q, r, s] of [
      [a, y0 + t, b, y0 + t + e],
      [a, y1 - t - e, b, y1 - t],
      [a, y0 + t, a + e, y1 - t],
      [b - e, y0 + t, b, y1 - t],
    ] as const)
      pane(g, p, q, r, s, z + 0.035, low);
  }
}

/** Slats that lie over each other like tiles: shutters of windows, and gratings before shops. */
function slats(
  g: GeoBuilder,
  u0: number,
  u1: number,
  y0: number,
  y1: number,
  z: number,
  high: number,
  c: Rgb,
): void {
  const n = Math.max(1, Math.round((y1 - y0) / high));
  // Seen from below there would be gaps between them.
  pane(g, u0, y0, u1, y1, z - 0.004, shade(c, 0.35));
  for (let i = 0; i < n; i++) {
    const [a, b] = [y0 + ((y1 - y0) * i) / n, y0 + ((y1 - y0) * (i + 1)) / n];
    g.quad([u0, a, z + 0.016], [u1, a, z + 0.016], [u1, b, z], [u0, b, z], c, shade(c, 0.66));
  }
  block(g, u0, y0 - 0.035, u1, y0 + 0.01, z - 0.01, z + 0.03, shade(c, 0.7));
}

/** Beams at every floor and posts between the bays: the bones of the house, which stand out a little. */
function bones(f: Face, u0: number, u1: number, posts: readonly number[]): void {
  const { g, step, top } = f;
  for (let i = 1; i < FLOORS; i++) {
    const at = SHOP + i * step;
    block(g, u0, at - 0.17, u1, at + 0.03, 0, 0.055, CREAM);
  }
  for (const u of posts) {
    const [a, b] = [Math.max(-f.long / 2, u - 0.17), Math.min(f.long / 2, u + 0.17)];
    g.box(a, SHOP, 0, b, top - 0.1, 0.13, CREAM);
  }
}

/** A pipe for the rain, with its hopper and its clamps. */
function drain({ g, top }: Face, u: number, c: Rgb): void {
  g.cylinder(u, SHOP + 0.02, 0.1, 0.048, top - 0.3, 0.048, 7, c, { cap: false });
  g.box(u - 0.12, top - 0.36, 0.01, u + 0.12, top - 0.1, 0.22, c, { bottom: true });
  for (let v = SHOP + 0.9; v < top - 0.6; v += 1.6)
    g.box(u - 0.068, v, 0, u + 0.068, v + 0.045, 0.16, shade(c, 0.75), { bottom: true });
}

// --- The sides with balconies -----------------------------------------------------------------

/** The front and both ends: rooms with wide windows, and others with a door out onto a balcony. */
function before(f: Face): void {
  const { g, long, k, step } = f;
  const wide = long > 20;
  const kinds = wide ? 'WBBWWBBW' : 'WBW';
  const n = kinds.length;
  const bay = long / n;
  const line = (i: number): number => -long / 2 + i * bay;
  for (let floor = 0; floor < FLOORS; floor++) {
    const y = SHOP + floor * step;
    [...kinds].forEach((kind, i) => {
      const own = ownerOf(k, wide ? i >> 1 : 0, floor);
      const c = line(i) + bay / 2;
      const seed = own.n + i;
      if (kind === 'W') {
        const half = wide ? 1.3 : 0.95;
        cell(
          f,
          line(i),
          line(i + 1),
          y,
          [{ u0: c - half, u1: c + half, y0: y + 0.88, y1: y + 2.5, panes: wide ? 3 : 2 }],
          own,
          i,
        );
        if (luck(seed, 7) < 0.4) cooler(g, c - 0.5 + luck(seed, 8) * 0.4, y + 0.16, i + floor);
        else if (luck(seed, 7) > 0.8) trough(f, c - 0.8, c + 0.8, y + 0.88, 0.02, seed);
        return;
      }
      // The door is on the side of the next balcony, so that two of them mirror each other.
      const s = i % 2 ? 1 : -1;
      const [a, b, e] = [c + s * 1.25, c + s * 0.35, c - s * 1.25];
      const [lo, hi] = [y + 0.05, y + 2.5];
      const holes: Hole[] = [
        { u0: Math.min(a, b), u1: Math.max(a, b), y0: lo, y1: hi, panes: 1, door: true },
        { u0: Math.min(b, e), u1: Math.max(b, e), y0: y + 0.88, y1: hi, panes: 2 },
      ];
      cell(f, line(i), line(i + 1), y, holes, own, i);
      balconyAt(f, c, y, floor, own, seed);
    });
  }
  bones(f, -long / 2, long / 2, wide ? [0, 2, 4, 6, 8].map(line) : [line(0), line(3)]);
  if (wide) {
    drain(f, line(2) + 0.24, ZINC);
    drain(f, line(6) + 0.24, ZINC);
    shops(f, [0, 1, 2, 4, 5, 7, 8].map(line), FRONT);
  } else shops(f, (k < 2 ? [0, 1, 3] : [0, 2, 3]).map(line), ENDS[k < 2 ? 0 : 1]!);
}

/** One room of one storey as seen from outside. */
function cell(
  f: Face,
  u0: number,
  u1: number,
  y: number,
  holes: readonly Hole[],
  own: Owner,
  i: number,
): void {
  const { g, step } = f;
  const out = own.patch ? 0.05 : 0;
  const plain = own.patch ?? PLASTER;
  const [y0, y1] = [y + 0.02, y + step - 0.1];
  pierced(f, [u0, y0, u1, y1], holes, out, own.patch ?? BRICK, plain, own.n * 5 + i * 31);
  if (out)
    for (const [u, s] of [
      [u0, -1],
      [u1, 1],
    ] as const)
      g.quad(
        [u, y0, s > 0 ? out : 0],
        [u, y0, s > 0 ? 0 : out],
        [u, y1, s > 0 ? 0 : out],
        [u, y1, s > 0 ? out : 0],
        plain,
      );
  holes.forEach((h, n) => opening(f, h, holes, out, plain, own, i * 3 + n));
}

function balconyAt(f: Face, c: number, y: number, floor: number, own: Owner, seed: number): void {
  const { g, step } = f;
  const [l, r] = [c - 1.65, c + 1.65];
  const more = luck(seed, 11);
  const closed = more < 0.3;
  const rail = own.patch ?? blend(PLASTER, CREAM, 0.75);
  const last = floor === FLOORS - 1;
  balcony(g, { l, r, y, d: OUT, rail, slab: shade(CREAM, 0.88) }, closed || more > 0.8 ? 'wall' : 'low');
  if (closed) {
    veranda(f, l + 0.03, r - 0.03, y, own, seed, last);
    if (luck(seed, 12) < 0.4) trough(f, l + 0.4, r - 0.4, y + LEAN - 0.16, OUT + 0.1, seed);
    return;
  }
  // The lamp over the door.
  g.glow = luck(seed, 17) < 0.3 ? 0.9 : 0;
  g.box(c - 0.08, y + 2.72, 0, c + 0.08, y + 2.86, 0.12, LAMP, { bottom: true, base: LAMP });
  g.glow = 0;
  if (more < 0.52 && !last) {
    const c1 = pick(AWNINGS, Math.floor(more * 997));
    awning(f, l + 0.08, r - 0.08, y + step - 0.18, y + step - 1.02, 0.55, OUT + 0.28, c1, more < 0.4 ? 9 : 1);
  }
  const what = luck(seed, 13);
  if (what < 0.32) washing(f, l + 0.15, r - 0.15, y + LEAN - 0.06, OUT + 0.1, seed);
  else if (what < 0.7) trough(f, l + 0.2, what < 0.5 ? r - 0.2 : c + 0.3, y + LEAN - 0.16, OUT + 0.1, seed);
  else if (what < 0.8) dish(g, what < 0.75 ? l + 0.3 : r - 0.3, y + 1.25, OUT - 0.1);
  // What stands out there all the year.
  if (luck(seed, 14) < 0.55) {
    const u = luck(seed, 15) < 0.5 ? l + 0.2 : r - 0.85;
    const high = 0.8 + 0.8 * luck(seed, 16);
    g.box(u, y, 0.08, u + 0.62, y + high, 0.5, pick(JUNK, seed));
    pane(g, u + 0.03, y + 0.05, u + 0.3, y + high - 0.05, 0.505, shade(pick(JUNK, seed), 0.85));
    pane(g, u + 0.32, y + 0.05, u + 0.59, y + high - 0.05, 0.505, shade(pick(JUNK, seed), 0.85));
  }
}

/** A balcony that has been glazed in to have a room more: glass on three sides, from the rail to the next slab. */
function veranda(f: Face, l: number, r: number, y: number, own: Owner, seed: number, last: boolean): void {
  const { g, step } = f;
  const c = own.frames;
  const d = OUT - 0.05;
  const [y0, y1] = [y + LEAN, y + step - 0.14];
  const head = y1 - 0.24;
  // What one of them folds away must not lie in the same plane as the next.
  glazed(f, [l + 0.03, d], [r - 0.03, d], [0, 1], y0, head, seed * 3);
  glazed(f, [r, d - 0.03], [r, 0], [1, 0], y0, head, seed * 3 + 1);
  glazed(f, [l, 0], [l, d - 0.03], [-1, 0], y0, head, seed * 3 + 2);
  frames(g, l, y0, r, head, d, 4, c);
  for (const s of [-1, 1]) {
    const u = s > 0 ? r : l;
    const [a, b] = [Math.min(u, u + s * 0.05), Math.max(u, u + s * 0.05)];
    for (const [z0, z1] of [
      [0, 0.06],
      [d / 2 - 0.03, d / 2 + 0.03],
      [d - 0.02, d + 0.06],
    ] as const)
      g.box(a, y0, z0, b, head, z1, c);
    block(g, a, y0, b, y0 + 0.06, 0, d, c);
  }
  // A panel over the glass, and a roof of tin where there is no slab above.
  g.box(l - 0.05, head, 0, r + 0.05, y1, d + 0.06, shade(c, 0.93), { bottom: true });
  if (last) g.box(l - 0.12, y1, 0, r + 0.12, y1 + 0.05, d + 0.18, ZINC, { bottom: true });
  // One or two of them have a blind down.
  const [i, at] = [Math.floor(luck(seed, 21) * 4), (r - l) / 4];
  if (luck(seed, 22) < 0.6)
    slats(
      g,
      l + i * at + 0.06,
      l + (i + 1) * at - 0.06,
      head - 0.35 - 0.8 * luck(seed, 23),
      head,
      d + 0.03,
      0.085,
      own.blinds,
    );
}

// --- Cloth and flowers ------------------------------------------------------------------------

/** Cloth stretched between four corners, from both sides. It is no roof, so it is not made of what roofs are made of. */
function cloth({ y, here }: Face, a: P3, b: P3, c: P3, d: P3, tone: Rgb): void {
  const [u, v] = [
    [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    [d[0] - a[0], d[1] - a[1], d[2] - a[2]],
  ] as const;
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
    y.panes.band(here, low.map(at), high.map(at), 0, 1, 6, 4096 + 7, lit, lit, 1);
  }
}

/** An awning on two arms, in stripes if there are more than one, with a hem that hangs down. */
function awning(
  f: Face,
  u0: number,
  u1: number,
  hi: number,
  lo: number,
  z0: number,
  z1: number,
  c: Rgb,
  stripes: number,
): void {
  const { g } = f;
  const at = (i: number): number => u0 + ((u1 - u0) * i) / stripes;
  // It is rolled up near the wall, so it starts from there, and it sags a little halfway.
  const start = z0 < 0.3 ? z0 : 0.06;
  const mid = [(hi + lo) / 2 - 0.04, (start + z1) / 2] as const;
  for (let i = 0; i < stripes; i++) {
    const tone = i % 2 ? CREAM : c;
    const [a, b] = [at(i), at(i + 1)];
    cloth(f, [a, lo, z1], [b, lo, z1], [b, mid[0], mid[1]], [a, mid[0], mid[1]], tone);
    cloth(f, [a, mid[0], mid[1]], [b, mid[0], mid[1]], [b, hi, start], [a, hi, start], tone);
    cloth(f, [a, lo - 0.2, z1 + 0.01], [b, lo - 0.2, z1 + 0.01], [b, lo, z1], [a, lo, z1], shade(tone, 0.92));
  }
  g.beam([u0, lo, z1], [u1, lo, z1], 0.022, METAL);
  for (const u of [u0 + 0.03, u1 - 0.03]) g.beam([u, lo, z1], [u, lo - 0.05, 0.02], 0.015, METAL);
  block(g, u0, hi - 0.03, u1, hi + 0.09, 0, start + 0.05, METAL);
}

/** Something round and low, such as a bunch of leaves or an apple. */
function tuft(g: GeoBuilder, x: number, y: number, z: number, r: number, high: number, c: Rgb): void {
  const n = 6;
  const at = (i: number, k: number, v: number): P3 => {
    const a = ((i + x * 7) / n) * Math.PI * 2;
    return [x + Math.cos(a) * r * k, y + v * high, z + Math.sin(a) * r * k];
  };
  for (let i = 0; i < n; i++) {
    g.quad(at(i + 1, 0.85, 0), at(i, 0.85, 0), at(i, 1, 0.5), at(i + 1, 1, 0.5), shade(c, 0.75), c);
    g.tri(at(i + 1, 1, 0.5), at(i, 1, 0.5), [x, y + high, z], c, shade(c, 1.12));
  }
}

/** A trough with flowers in it, that grow over its edge. `y` is where its middle hangs, `z` how far out it does. */
function trough({ g }: Face, u0: number, u1: number, at: number, z: number, seed: number): void {
  const pot = luck(seed, 31) < 0.6 ? CLAY : rgb(0xd8d2c4);
  g.box(u0, at, z, u1, at + 0.17, z + 0.17, pot, { bottom: true, top: rgb(0x3b2f26) });
  const n = Math.max(2, Math.round((u1 - u0) / 0.24));
  const bloom = pick(BLOOMS, Math.floor(luck(seed, 32) * 97));
  for (let i = 0; i < n; i++) {
    const [a, b] = [luck(seed + i, 33), luck(seed + i, 34)];
    if (a < 0.1) continue;
    const u = u0 + ((i + 0.5) / n) * (u1 - u0);
    const r = 0.1 + 0.06 * a;
    tuft(g, u, at + 0.13, z + 0.1, r, r * (0.9 + b * 0.8), pick(LEAVES, i));
    for (let j = 0; j < 4; j++) {
      const [e, h] = [
        (j - 1.5) * 0.055 + (a - 0.5) * 0.04,
        0.03 + r * (0.35 + luck(seed + i * 5, 35 + j) * 0.8),
      ];
      pane(g, u + e - 0.022, at + 0.13 + h, u + e + 0.022, at + 0.174 + h, z + 0.1 + r * 1.02, bloom);
    }
  }
}

/** Washing on two lines: sheets, towels, shirts by their hems and trousers by their legs. */
function washing({ g }: Face, u0: number, u1: number, y: number, z: number, seed: number): void {
  for (const u of [u0, u1]) g.beam([u, y, z - 0.12], [u, y, z + 0.32], 0.012, ZINC);
  for (const e of [0.06, 0.28]) g.beam([u0, y, z + e], [u1, y, z + e], 0.005, WHITE);
  let u = u0 + 0.1;
  for (let i = 0; u < u1 - 0.35; i++) {
    const [a, b] = [luck(seed + i, 41), luck(seed + i, 42)];
    const c = pick(CLOTHES, Math.floor(b * 7919));
    const e = z + (i % 2 ? 0.28 : 0.06);
    const hung = (l: number, r: number, hi: number, lo: number, tone: Rgb): void => {
      // Cloth never hangs quite flat.
      const m = (l + r) / 2;
      for (const [p, q, d0, d1] of [
        [l, m, -0.02, 0.03],
        [m, r, 0.03, -0.015],
      ] as const)
        g.quad(
          [p, y - lo, e + d0],
          [q, y - lo, e + d1],
          [q, y - hi, e],
          [p, y - hi, e],
          shade(tone, 0.85),
          tone,
        );
    };
    const wide = a < 0.25 ? 0.75 : a < 0.6 ? 0.44 : a < 0.8 ? 0.36 : 0.26;
    if (u + wide > u1 - 0.05) break;
    if (a < 0.25) hung(u, u + wide, 0, 0.75, blend(c, WHITE, 0.3));
    else if (a < 0.6) {
      hung(u + 0.1, u + wide - 0.1, 0, 0.58, c);
      for (const [l, r] of [
        [u, u + 0.1],
        [u + wide - 0.1, u + wide],
      ] as const)
        hung(l, r, 0.4, 0.58, shade(c, 0.9));
    } else if (a < 0.8) {
      hung(u, u + wide, 0, 0.22, shade(c, 0.8));
      hung(u, u + 0.16, 0.22, 0.88, shade(c, 0.8));
      hung(u + 0.2, u + wide, 0.22, 0.88, shade(c, 0.8));
    } else hung(u, u + wide, 0, 0.4 + b * 0.2, c);
    u += wide + 0.06 + 0.12 * b;
  }
}

// --- The side with the stairs -----------------------------------------------------------------

/** Kitchens and bathrooms, and between them the stairs, with a ladder of small windows and the way in below. */
function behind(f: Face): void {
  const { g, long, k, step, top } = f;
  const half = 1.4;
  const bay = ((long / 2 - half * 2) / 4) * 2;
  const edges: number[] = [];
  for (const s of [-1, 1]) {
    const mid = (s * long) / 4;
    for (const t of [-1, 1]) {
      // From the stairs outwards: the kitchen with the bathroom, then a bedroom.
      for (let q = 0; q < 2; q++) {
        const [a, b] = [mid + t * (half + q * (bay / 2)), mid + t * (half + (q + 1) * (bay / 2))];
        const [u0, u1] = [Math.min(a, b), Math.max(a, b)];
        const c = (a + b) / 2;
        for (let floor = 0; floor < FLOORS; floor++) {
          const y = SHOP + floor * step;
          const flat = (s + 1) * 2 + (t + 1);
          const own = ownerOf(k, flat, floor);
          const i = flat * 2 + q;
          const head = y + 2.5;
          const holes: Hole[] =
            q === 1
              ? [{ u0: c - 0.95, u1: c + 0.95, y0: y + 0.88, y1: head, panes: 2 }]
              : [
                  {
                    u0: c - t * 0.1 - 0.7 + t * 0.45,
                    u1: c - t * 0.1 + 0.7 + t * 0.45,
                    y0: y + 1.02,
                    y1: head,
                    panes: 2,
                  },
                  { u0: c - t * 1.12 - 0.3, u1: c - t * 1.12 + 0.3, y0: y + 1.75, y1: head, panes: 1 },
                ];
          cell(f, u0, u1, y, holes, own, i);
          const h = holes[0]!;
          const seed = own.n + i;
          if (luck(seed, 7) < 0.45) cooler(g, (h.u0 + h.u1) / 2 - 0.45, y + 0.2, i + floor);
          else if (q === 0 && luck(seed, 7) < 0.8) washing(f, h.u0 - 0.1, h.u1 + 0.1, y + 0.88, 0.16, seed);
        }
        bones(f, u0, u1, []);
        if (q === 1) edges.push(t < 0 ? u0 : u1);
        if (q === 0) edges.push(t < 0 ? u1 : u0);
      }
    }
    stairs(f, mid, half);
    drain(f, mid - half - 0.24, rgb(0x7d5a48));
    entrance(f, mid, half, s < 0 ? 'ВЛЕЗ I' : 'ВЛЕЗ II');
    const [a, b] = [mid - long / 4, mid + long / 4];
    const four = BEHIND.slice(s < 0 ? 0 : 4);
    shops(f, [a, a + bay / 2, a + bay], four);
    shops(f, [b - bay, b - bay / 2, b], four.slice(2));
  }
  bones(f, 0, 0, edges);
  // A cable that was in a hurry.
  const v = SHOP + 0.45;
  const at = (u: number): P3 => [u, v + (Math.round(u * 3) % 2 ? 0.02 : -0.02), 0.145];
  for (let u = -long / 2 + 0.4; u < long / 2 - 1.5; u += 1.4) g.beam(at(u), at(u + 1.4), 0.011, IRON);
  g.beam([long / 2 - 0.4, v, 0.145], [long / 2 - 0.4, top - 0.4, 0.145], 0.011, IRON);
}

function stairs(f: Face, mid: number, half: number): void {
  const { g, top } = f;
  const holes: Hole[] = Array.from({ length: 7 }, (_, i) => {
    const y0 = SHOP + 0.75 + i * 1.6;
    return { u0: mid - 0.8, u1: mid + 0.8, y0, y1: y0 + 1.1, panes: 4 };
  });
  pierced(
    f,
    [mid - half, SHOP, mid + half, top],
    holes,
    0,
    PLASTER,
    shade(PLASTER, 0.9),
    71 + Math.round(mid),
  );
  const z = -DEEP;
  holes.forEach(({ u0, u1, y0, y1 }, i) => {
    g.quad([u0, y0, 0], [u0, y0, z], [u0, y1, z], [u0, y1, 0], shade(CREAM, 0.9));
    g.quad([u1, y0, z], [u1, y0, 0], [u1, y1, 0], [u1, y1, z], shade(CREAM, 0.9));
    g.quad([u0, y1, z], [u1, y1, z], [u1, y1, 0], [u0, y1, 0], shade(CREAM, 0.55), shade(CREAM, 0.75));
    block(g, u0 - 0.08, y0 - 0.1, u1 + 0.08, y0, z, 0.1, CREAM);
    // Blocks of glass, thick and a little milky, behind which the light on the stairs is on now and then.
    g.glow = luck(i, 51, Math.round(mid)) < 0.45 ? 0.75 : 0.12;
    pane(g, u0, y0, u1, y1, z, rgb(0x7f959b));
    g.glow = 0;
    for (let q = 1; q < 8; q++) {
      const u = u0 + ((u1 - u0) * q) / 8;
      g.box(u - 0.012, y0, z, u + 0.012, y1, z + 0.03, STONE);
    }
    for (let q = 1; q < 5; q++) {
      const v = y0 + ((y1 - y0) * q) / 5;
      g.box(u0, v - 0.012, z, u1, v + 0.012, z + 0.03, STONE);
    }
  });
}

/** The way in: set back under a slab, with a lamp, bells, and a door of glass and metal. */
function entrance(f: Face, mid: number, half: number, name: string): void {
  const { g } = f;
  const [w, hi, z] = [0.98, 2.55, -1];
  const wall = shade(CREAM, 0.92);
  const [l, r] = [mid - w, mid + w];
  pierced(
    f,
    [mid - half, 0, mid + half, SHOP - 0.2],
    [{ u0: l, u1: r, y0: 0, y1: hi, panes: 1 }],
    0,
    PLASTER,
    PLASTER,
    23,
  );
  g.quad([l, 0, 0], [l, 0, z], [l, hi, z], [l, hi, 0], wall);
  g.quad([r, 0, z], [r, 0, 0], [r, hi, 0], [r, hi, z], wall);
  g.quad([l, hi, z], [r, hi, z], [r, hi, 0], [l, hi, 0], shade(CREAM, 0.7));
  block(g, l, 0, r, STEP + 0.01, z, 0.45, STONE);
  g.box(l - 0.3, 0, 0.1, r + 0.3, 0.17, 0.85, STONE, { top: PAVING });
  g.glow = 1;
  under(g, mid, hi - 0.01, z / 2, 0.16, 0.16, LAMP);
  g.glow = 0;
  glazed(f, [l, z + 0.02], [r, z + 0.02], [0, 1], STEP, hi, LOBBY);
  // One leaf that opens, a pane beside it and another over both.
  const over = 2.12;
  const split = mid + 0.22;
  for (const [a, b] of [
    [l, l + 0.07],
    [split - 0.05, split + 0.05],
    [r - 0.07, r],
  ] as const)
    g.box(a, STEP, z, b, hi, z + 0.09, METAL);
  for (const v of [STEP, over, hi - 0.07]) block(g, l, v, r, v + 0.07, z, z + 0.09, METAL);
  block(g, l + 0.07, STEP, split - 0.05, STEP + 0.38, z, z + 0.07, METAL);
  g.beam([split - 0.13, 1.05, z + 0.13], [split - 0.13, 1.6, z + 0.13], 0.017, IRON);
  // Notices on the door, letter boxes to the left of it, and the bells outside.
  pane(g, l + 0.3, 1.45, l + 0.51, 1.74, z + 0.03, WHITE);
  pane(g, l + 0.56, 1.5, l + 0.71, 1.7, z + 0.03, rgb(0xe8d9a0));
  for (let i = 0; i < 8; i++) {
    const [a, v] = [z + 0.2 + (i % 4) * 0.17, 1.2 + Math.floor(i / 4) * 0.3];
    g.box(l, v, a, l + 0.05, v + 0.27, a + 0.15, rgb(0x8d5f3c), { bottom: true });
  }
  block(g, r + 0.1, 1.25, r + 0.3, 1.75, 0, 0.03, METAL);
  for (let i = 0; i < 8; i++) {
    const [a, v] = [r + 0.14 + (i % 2) * 0.08, 1.3 + Math.floor(i / 2) * 0.08];
    pane(g, a, v, a + 0.045, v + 0.04, 0.034, IRON);
  }
  // The slab, with the name of the stairs along its edge.
  const [e, d] = [half - 0.05, 1.25];
  block(g, mid - e, 2.72, mid + e, 2.9, 0, d, CREAM);
  g.box(mid - e - 0.03, 2.9, 0, mid + e + 0.03, 2.93, d + 0.03, ZINC, { bottom: true });
  letters(g, name, mid, 2.745, 0.13, d, d + 0.012, IRON);
  g.glow = 1;
  under(g, mid, 2.71, 0.6, 0.12, 0.12, LAMP);
  g.glow = 0;
}

// --- The shops --------------------------------------------------------------------------------

interface Tenant {
  name: string;
  /** Picks what is seen behind the glass, see `trade` in `facade.ts`. */
  number: number;
  board: Rgb;
  /** Letters that shine on a board, a board that shines itself, or a painted one. */
  sign: 'lit' | 'box' | 'plain';
  awning?: Rgb;
  /** What it puts out on the pavement. */
  out?: 'crates' | 'plants';
  /** Whether it has closed for good. */
  shut?: boolean;
}

/** From left to right: along the front, at the two ends, and along the back. */
const FRONT: readonly Tenant[] = [
  { name: 'ПЕКАРА', number: 60, board: rgb(0x9a5a2c), sign: 'lit', awning: rgb(0xb5452f) },
  { name: 'ФРИЗЕР', number: 28, board: rgb(0x2f3236), sign: 'lit' },
  { name: 'МАРКЕТ', number: 10, board: rgb(0xb5402c), sign: 'box', out: 'crates' },
  { name: 'КЛУЧЕВИ', number: 42, board: rgb(0xd9a93c), sign: 'plain', shut: true },
  { name: 'КАФЕ', number: 19, board: rgb(0x4a3226), sign: 'lit', awning: rgb(0x6d4a35), out: 'plants' },
  { name: 'ФОТО', number: 66, board: rgb(0x3d6ea0), sign: 'box' },
];
const ENDS: readonly (readonly Tenant[])[] = [
  [
    { name: 'ЧЕВЛИ', number: 47, board: rgb(0x3b3531), sign: 'lit' },
    { name: 'ОПТИКА', number: 65, board: rgb(0x2f7f86), sign: 'lit' },
  ],
  [
    { name: 'БУРЕК', number: 21, board: rgb(0xc98a2c), sign: 'box' },
    { name: 'КНИГИ', number: 43, board: rgb(0x6d3a34), sign: 'plain' },
  ],
];
const BEHIND: readonly Tenant[] = [
  { name: 'БИРО', number: 6, board: rgb(0x55606a), sign: 'plain', shut: true },
  { name: 'ТЕКСТИЛ', number: 26, board: rgb(0x7a4a63), sign: 'plain' },
  { name: 'ТУТУН', number: 78, board: rgb(0x9c3530), sign: 'plain' },
  { name: 'ПАПИР', number: 42, board: rgb(0x3d6ea0), sign: 'lit', awning: rgb(0x4a6f94) },
  { name: 'АПТЕКА', number: 65, board: rgb(0x2f7f86), sign: 'box' },
  { name: 'СЕРВИС', number: 25, board: rgb(0x6b6d6e), sign: 'plain', shut: true },
  { name: 'ИГРАЧКИ', number: 47, board: rgb(0xd19a3e), sign: 'plain' },
  { name: 'МОДА', number: 12, board: rgb(0x2f3236), sign: 'lit' },
];

/** One shop from each of these lines to the next, with a pier of brick on every line. */
function shops(f: Face, lines: readonly number[], tenants: readonly Tenant[]): void {
  const { g } = f;
  const pier = 0.24;
  const top = SHOP - 0.2;
  lines.forEach((u, i) => {
    // At a corner there is only half of it.
    const [a, b] = [i ? u - pier : u, i < lines.length - 1 ? u + pier : u];
    sheet(f, [a, 0, 0], [b, 0, 0], top, [0, 1], BRICK, 90 + i * 3 + f.k);
    const c = shade(BRICK, 0.85);
    if (i) g.quad([a, 0, -BACK], [a, 0, 0], [a, top, 0], [a, top, -BACK], c);
    if (i < lines.length - 1) g.quad([b, 0, 0], [b, 0, -BACK], [b, top, -BACK], [b, top, 0], c);
    block(g, a - (i ? 0.02 : 0), 0, b + (i < lines.length - 1 ? 0.02 : 0), 0.55, -0.1, 0.025, PLINTH);
    if (i < lines.length - 1) shop(f, u + pier, lines[i + 1]! - pier, top, tenants[i]!);
  });
}

function shop(f: Face, a: number, b: number, top: number, t: Tenant): void {
  const { y, g, here } = f;
  const { shut } = t;
  const z = -BACK;
  const [lo, hi] = [STEP, 2.68];
  if (shut) {
    pane(g, a, lo, b, hi, z, IRON);
    slats(g, a + 0.08, b - 0.08, lo + 0.04, hi, z + 0.12, 0.11, METAL);
    for (const u of [a, b - 0.08]) g.box(u, lo, z, u + 0.08, hi, z + 0.18, IRON);
  } else {
    const at = (u: number, v: number): { p: P3; n: P3 } => ({ p: [u, v, z], n: [0, 0, 1] });
    y.panes.band(
      here,
      [at(a, lo), at(b, lo)],
      [at(a, hi), at(b, hi)],
      0.1,
      0.8,
      SHOPS,
      t.number,
      IRON,
      IRON,
      2,
    );
    // The shader has a door in the last quarter; before the rest there is a low wall, and all of it is framed.
    const door = b - (b - a) / 4;
    block(g, a, lo, door - 0.03, lo + 0.42, z, z + 0.1, shade(blend(t.board, STONE, 0.7), 0.8));
    block(g, a, lo + 0.42, door - 0.03, lo + 0.46, z, z + 0.14, STONE);
    for (const u of [a + 0.03, (a + b) / 2, door, b - 0.03])
      g.box(u - 0.03, lo, z, u + 0.03, hi, z + 0.07, IRON);
    block(g, a, hi - 0.5, b, hi - 0.45, z, z + 0.07, IRON);
    g.beam([door + 0.12, lo + 0.85, z + 0.1], [door + 0.12, lo + 1.35, z + 0.1], 0.016, METAL);
    block(g, door + 0.06, lo, b - 0.06, lo + 0.015, z + 0.1, 0.02, IRON);
  }
  board(g, t, a, b, hi, top);
  if (shut) return;
  if (t.awning)
    awning(f, a + 0.05, b - 0.05, hi + 0.02, hi - 0.5, 0.07, 0.95, t.awning, Math.round((b - a) / 0.42) | 1);
  else if (t.sign !== 'plain') blade(f, t, a - 0.12);
  const end = b - (b - a) / 4 - 0.2;
  if (t.out === 'crates')
    for (let i = 0; a + 0.3 + (i + 1) * 0.62 < end; i++) {
      const [u, c] = [a + 0.3 + i * 0.62, pick(hues(0xc8372f, 0xe08a2c, 0xe6c23c, 0x7a3f56, 0xd9a05a), i)];
      g.box(u, 0.1, 0.12, u + 0.55, 0.62, 0.62, rgb(0x8f6d48));
      g.box(u + 0.03, 0.62, 0.15, u + 0.52, 0.66, 0.59, c);
      for (let q = 0; q < 6; q++)
        tuft(
          g,
          u + 0.12 + (q % 3) * 0.155,
          0.63,
          0.26 + (q >> 1) * 0.2,
          0.09,
          0.11,
          shade(c, 0.85 + q * 0.05),
        );
    }
  if (t.out === 'plants')
    for (const u of [a + 0.35, end - 0.2]) {
      g.cylinder(u, 0.1, 0.45, 0.2, 0.55, 0.27, 9, CLAY, { top: rgb(0x3b2f26) });
      y.dome(u, 0.52, 0.45, 0.34, pick(LEAVES, 0), 1.5, 9);
    }
}

function board(
  g: GeoBuilder,
  { name, board: c, sign, shut }: Tenant,
  a: number,
  b: number,
  y0: number,
  y1: number,
): void {
  const z = 0.07;
  const box = sign === 'box';
  const high = Math.min(0.36, (b - a - 0.7) / lengthOf(name));
  const [mid, at] = [(a + b) / 2, (y0 + y1 - high) / 2];
  // Those that have closed for good have left their board, but not the light in it.
  const lit = shut ? 0 : 1;
  g.box(a, y0, -BACK, b, y1, z - 0.03, shade(IRON, 1.3), { bottom: true });
  if (box) {
    // Any more, and at night it would be as bright as its letters.
    g.glow = 0.1 * lit;
    pane(g, a + 0.06, y0 + 0.06, b - 0.06, y1 - 0.05, z, shut ? shade(c, 0.7) : c);
    g.glow = 0.8 * lit;
    letters(g, name, mid, at, high, z, z + 0.012, WHITE, 0.2);
  } else {
    block(g, a + 0.04, y0 + 0.04, b - 0.04, y1 - 0.03, 0, z, c);
    g.glow = (sign === 'lit' ? 0.75 : 0) * lit;
    const ink = c[0] > 0.5 ? IRON : WHITE;
    letters(g, name, mid, at, high, z, z + (sign === 'lit' ? 0.06 : 0.012), ink, 0.18);
  }
  g.glow = 0;
  if (sign === 'plain')
    // Two lamps on arms shine down on it.
    for (const s of [-1, 1]) {
      const u = mid + (s * (b - a)) / 4;
      g.beam([u, y1 - 0.02, z], [u, y1 + 0.02, 0.42], 0.012, IRON);
      g.box(u - 0.09, y1 - 0.05, 0.36, u + 0.09, y1 + 0.03, 0.48, IRON);
      g.glow = lit;
      under(g, u, y1 - 0.055, 0.42, 0.07, 0.045, LAMP);
      g.glow = 0;
    }
}

/** A small sign that stands out from the wall, for those who come along the pavement. */
function blade(f: Face, { name, board: c }: Tenant, u: number): void {
  const { g, here } = f;
  const [y0, y1, z0, z1, t] = [2.42, 3.02, 0.12, 0.72, 0.07];
  g.glow = 0.1;
  g.box(u - t, y0, z0, u + t, y1, z1, c, { bottom: true });
  g.glow = 0;
  for (const v of [y0 + 0.1, y1 - 0.1]) g.beam([u, v, 0], [u, v, z0], 0.015, IRON);
  const angle = Math.atan2(here.sin, here.cos);
  const mid = (z0 + z1) / 2;
  for (const s of [-1, 1]) {
    const [x, z] = [u + s * t, mid];
    const at = [here.x + x * here.cos - z * here.sin, here.z + x * here.sin + z * here.cos] as const;
    g.at = frame(at[0], here.y, at[1], angle - (s * Math.PI) / 2);
    g.glow = 0.8;
    letters(g, name[0]!, 0, y0 + 0.13, 0.34, 0, 0.012, c[0] > 0.5 ? IRON : WHITE, 0.2);
    g.glow = 0;
  }
  g.at = here;
}

// --- The roof ---------------------------------------------------------------------------------

/** The slab that the house ends with, the low wall round the roof, and tin on that. */
function crown(g: GeoBuilder, p: Plot, sides: ReturnType<typeof sidesOf>): void {
  const y = p.top;
  ledge(g, sides, y - 0.1, y - 0.05, 0, 0.34, PLINTH);
  ledge(g, sides, y - 0.05, y + 0.16, 0, 0.42, CREAM);
  ledge(g, sides, y + 0.16, y + 0.19, 0, 0.45, ZINC);
  ledge(g, sides, y + 0.19, y + 0.6, -0.2, 0.02, shade(PLASTER, 0.95), { back: true });
  ledge(g, sides, y + 0.6, y + 0.65, -0.25, 0.07, ZINC, { back: true });
}

/** Four walls of the same stuff as the house, in the frame of the roof. */
function hut(
  on: Pick<Face, 'y' | 'here'>,
  [x0, z0, x1, z1]: readonly [number, number, number, number],
  high: number,
  c: Rgb,
): void {
  sheet(on, [x0, 0, z1], [x1, 0, z1], high, [0, 1], c, 5);
  sheet(on, [x1, 0, z1], [x1, 0, z0], high, [1, 0], c, 6);
  sheet(on, [x1, 0, z0], [x0, 0, z0], high, [0, -1], c, 7);
  sheet(on, [x0, 0, z0], [x0, 0, z1], high, [-1, 0], c, 8);
}

function roof(y: Yard, p: Plot, back: Wall): void {
  const g = y.solid;
  const here = frame(p.x, p.top + 0.2, p.z, p.angle);
  g.at = here;
  const on = { y, here };
  // On which side of the roof the stairs come up.
  const s = Math.sign(-back.n[0] * here.sin + back.n[1] * here.cos);
  for (const e of [-1, 1]) {
    const mid = (e * p.long) / 2;
    const [a, b] = [s * 0.4, s * (p.wide - 0.9)];
    const [z0, z1] = [Math.min(a, b), Math.max(a, b)];
    hut(on, [mid - 1.5, z0, mid + 1.5, z1], 2.35, PLASTER);
    g.box(mid - 1.7, 2.35, z0 - 0.2, mid + 1.7, 2.5, z1 + 0.2, CREAM, { bottom: true, top: TAR });
    // Its door faces the middle of the roof.
    const x = mid - e * 1.5;
    const [d0, d1] = [Math.min(x, x - e * 0.05), Math.max(x, x - e * 0.05)];
    g.box(d0, 0.12, z0 + 0.9, d1, 2.1, z0 + 1.8, rgb(0x6f7d84));
    g.box(d0 - 0.02, 0, z0 + 0.8, d1 + 0.02, 0.12, z0 + 1.9, STONE);
    g.glow = 1;
    g.box(Math.min(x, x - e * 0.1), 2.18, z0 + 1.25, Math.max(x, x - e * 0.1), 2.27, z0 + 1.45, LAMP, {
      bottom: true,
    });
    g.glow = 0;
    aerial(g, mid + e * 1.1, (z0 + z1) / 2, 5.2, e + 1.3);
    // Flues of one staircase, in brick, with a slab of concrete over them.
    for (const [u, v] of [
      [mid - 4.2, -s * 1.2],
      [mid + 4.2, -s * 1.2],
    ] as const) {
      hut(on, [u - 0.65, v - 0.32, u + 0.65, v + 0.32], 1.25, rgb(0xa3684e));
      g.box(u - 0.75, 1.25, v - 0.42, u + 0.75, 1.35, v + 0.42, STONE, { bottom: true });
      for (const q of [-0.4, 0, 0.4]) {
        g.cylinder(u + q, 1.35, v, 0.1, 1.62, 0.09, 7, CLAY);
        g.box(u + q - 0.13, 1.7, v - 0.13, u + q + 0.13, 1.73, v + 0.13, ZINC, { bottom: true });
      }
    }
    // Pipes for the air of bathrooms.
    for (const [u, v] of [
      [mid - 2.6, s * 2.4],
      [mid + 2.6, s * 2.4],
      [mid + 3.4, s * 1.7],
    ] as const) {
      g.cylinder(u, 0, v, 0.13, 0.08, 0.13, 8, TAR);
      g.cylinder(u, 0, v, 0.055, 0.7, 0.055, 7, ZINC, { cap: false });
      g.cylinder(u, 0.68, v, 0.12, 0.8, 0.02, 7, ZINC);
    }
  }
  // Dishes on a rail, all looking the same way.
  g.beam([-3.4, 0.55, -s * 3.6], [0.6, 0.55, -s * 3.6], 0.025, ZINC);
  for (const u of [-3.4, -1.4, 0.6]) {
    g.beam([u, 0, -s * 3.6], [u, 1.15, -s * 3.6], 0.025, ZINC);
    dish(g, u, 1.35, -s * 3.6 - 0.36, 0.45);
  }
  g.box(2.6, 0, s * 0.2, 3.5, 0.32, s * 0.2 + 0.9, ZINC, { top: shade(ZINC, 0.8) });
  // Water that the sun heats: black panes that lean towards the south, with a tank over them.
  for (const [u, v] of [
    [-15.1, -s * 0.4],
    [2.2, -s * 2.9],
    [15.1, -s * 0.4],
  ] as const) {
    const [x, z] = [here.x + u * here.cos - v * here.sin, here.z + u * here.sin + v * here.cos];
    g.at = frame(x, here.y, z);
    // Any less steep, and they would be drawn as roofs.
    const [lo, hi] = [
      [0.15, 0.5],
      [1.35, -0.3],
    ] as const;
    for (const e of [-1, 0]) {
      const [a, b] = [e * 1.02 + 0.02, e * 1.02 + 1];
      g.quad([a, lo[0], lo[1]], [b, lo[0], lo[1]], [b, hi[0], hi[1]], [a, hi[0], hi[1]], MIRROR);
      g.quad(
        [b, lo[0], lo[1] - 0.07],
        [a, lo[0], lo[1] - 0.07],
        [a, hi[0], hi[1] - 0.07],
        [b, hi[0], hi[1] - 0.07],
        ZINC,
      );
      for (const q of [a, b]) g.beam([q, ...lo], [q, ...hi], 0.03, METAL);
      for (const [v0, v1] of [lo, hi]) g.beam([a, v0, v1], [b, v0, v1], 0.03, METAL);
    }
    for (const q of [-0.9, 0.9]) {
      g.beam([q, 0, -0.55], [q, 1.35, -0.4], 0.025, ZINC);
      g.beam([q, 0, 0.5], [q, 0.2, 0.48], 0.025, ZINC);
    }
    barrel(g, 0.95, 1.55, -0.45, 0.25, WHITE);
  }
  g.at = here;
}

/** A tank that lies on its side along x. */
function barrel(g: GeoBuilder, half: number, y: number, z: number, r: number, c: Rgb): void {
  const n = 10;
  const at = (i: number, x: number): P3 => [
    x,
    y + Math.sin((i / n) * Math.PI * 2) * r,
    z + Math.cos((i / n) * Math.PI * 2) * r,
  ];
  for (let i = 0; i < n; i++) {
    g.quad(at(i, -half), at(i, half), at(i + 1, half), at(i + 1, -half), c);
    g.tri(at(i, half), [half, y, z], at(i + 1, half), shade(c, 0.85));
    g.tri(at(i, -half), at(i + 1, -half), [-half, y, z], shade(c, 0.85));
  }
}
