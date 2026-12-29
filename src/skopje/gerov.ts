/**
 * Luka Gerov street in Gjorče Petrov after photographs from the street: the low walls in the middle of the boulevard,
 * the thicket behind its net by the roundabout, wire and rust as far as Mark Twain street, the way over the railway
 * between its rails, the gardens with their gates, shops and sheds, the school behind coloured boards, and the church
 * that nobody has plastered yet. What lies there and what the map can hold is written down by `tools/skopje/gerov.py`.
 */
import { hash2 } from '../core/math';
import { type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { curb, disc, fenced, hedge, type Rails, rod, tube } from './kit';
import type { Lie } from './lie';
import { type Builder, from, mass, rect, round, type Spot, stop, within } from './masonry';
import type { Monument } from './monuments';
import type { Yard } from './raise';
import { DOTS, signOn } from './signs';

const deg = Math.PI / 180;

const WHITE = rgb(0xeeece6);
const RED = rgb(0xc2302c);
const BLUE = rgb(0x1f56a8);
const BLACK = rgb(0x26282b);
const YELLOW = rgb(0xe5bb2e);
const GLASS = rgb(0x2a3439);
const OCHRE = rgb(0xc9953a);
const RUST = rgb(0x7b4a33);
const GUARD = rgb(0x786a5f);
const TIMBER = rgb(0x6a5242);
const STEEL = rgb(0x969b9e);
const IRON = rgb(0x2b2d2f);
const CONCRETE = rgb(0xa8a297);
const RAW = rgb(0xb7ac98);
const COPPER = rgb(0xb06c4a);
const BRICK = rgb(0xb1613f);
const TILES = rgb(0x9a4f38);
const BLOCKS = rgb(0xbdb9ae);
const NET = rgb(0x1d3a30);

type P2 = readonly [number, number];

// --- The street -----------------------------------------------------------------------------

/** The middle of the street from the roundabout on: x, z, and how far one has gone. */
const WAY: readonly (readonly [number, number, number])[] = [
  [-5970.1, -1481.7, 0],
  [-5987.2, -1498.1, 23.7],
  [-6001.7, -1511.8, 43.7],
  [-6017.3, -1526.1, 64.9],
  [-6028.2, -1537.3, 80.5],
  [-6031.6, -1541.3, 85.7],
  [-6040.1, -1553.5, 100.6],
  [-6043.7, -1563.1, 110.9],
  [-6045.8, -1573.5, 121.4],
  [-6046.1, -1587.2, 135.2],
  [-6045.9, -1616.1, 164],
  [-6050.2, -1646.3, 194.6],
  [-6086.6, -1741.6, 296.6],
  [-6109.6, -1795.2, 354.8],
  [-6115.4, -1809.4, 370.2],
  [-6181, -1974, 547.4],
  [-6192.4, -2003.4, 578.9],
  [-6205.2, -2031.8, 610],
  [-6215.7, -2055.1, 635.6],
  [-6230, -2079, 663.5],
  [-6243.6, -2101.1, 689.4],
  [-6252.4, -2113.2, 704.4],
  [-6273.2, -2139.9, 738.3],
  [-6287.9, -2158.6, 762],
  [-6299.9, -2173.5, 781.2],
  [-6317.8, -2193.1, 807.7],
  [-6321.5, -2197.2, 813.3],
  [-6334.6, -2212.8, 833.6],
  [-6363.1, -2244.6, 876.3],
  [-6403.1, -2288.3, 935.5],
  [-6412.6, -2299.2, 950],
  [-6439.3, -2328.9, 990],
  [-6498, -2395.3, 1078.6],
  [-6538, -2440.5, 1139],
];

/** Which way the street goes there. */
function course(s: number): number {
  let i = 1;
  while (i < WAY.length - 1 && WAY[i]![2] < s) i++;
  const [a, b] = [WAY[i - 1]!, WAY[i]!];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

/** A place so far along the street, and so far to the right of its middle. */
function on(s: number, v = 0): P2 {
  let i = 1;
  while (i < WAY.length - 1 && WAY[i]![2] < s) i++;
  const [a, b] = [WAY[i - 1]!, WAY[i]!];
  const t = (s - a[2]) / (b[2] - a[2]);
  // Round the bends, not in steps.
  const [p, q] = [course(s - 1.5), course(s + 1.5)];
  const turn = Math.atan2(Math.sin(p) + Math.sin(q), Math.cos(p) + Math.cos(q));
  return [a[0] + (b[0] - a[0]) * t - Math.sin(turn) * v, a[1] + (b[1] - a[1]) * t + Math.cos(turn) * v];
}

const spot = (s: number, v: number, turn = 0): Spot => {
  const [x, z] = on(s, v);
  return { x, z, angle: course(s) + turn * deg };
};

/** A line beside the street, with a corner wherever the street has one. */
const beside = (s0: number, s1: number, v: number): P2[] =>
  [s0, ...WAY.map((w) => w[2]).filter((s) => s > s0 + 1.5 && s < s1 - 1.5), s1].map((s) => on(s, v));

/** How high the deck of the bridge is, next to a place on it. */
function deckAt(lie: Lie, x: number, z: number): number {
  let [best, high] = [1e9, lie.height(x, z)];
  for (const id of [2702, 2699]) {
    const { line, deck } = lie.edges[id] ?? {};
    if (!line || !deck) continue;
    for (let i = 0; i < deck.length; i++) {
      const d = Math.hypot(line[i * 2]! - x, line[i * 2 + 1]! - z);
      if (d < best && !Number.isNaN(deck[i]!)) [best, high] = [d, deck[i]!];
    }
  }
  return high;
}

// --- What is built from ---------------------------------------------------------------------

type Draw = (g: GeoBuilder, lie: Lie, line: readonly P2[]) => void;
interface Run {
  /** Seen from afar as well, or only from close by. */
  far?: Draw;
  near?: Draw;
  /** So high that a car does not get through. */
  high?: number;
}

/** Something long, cut into pieces so that each stands in the square that it belongs to. */
function run(line: readonly P2[], o: Run): Monument[] {
  const out: Monument[] = [];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(long / 34));
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let k = 0; k < n; k++) {
      const at = (t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const [p, q, [x, z]] = [at(k / n), at((k + 1) / n), at((k + 0.5) / n)];
      out.push({
        x,
        z,
        angle,
        build: (y, _p, h) => {
          o.far?.(y.solid, y.lie, [p, q]);
          y.solid.reset();
          if (o.high) y.block(x, z, long / n / 2, 0.08, angle, h - 2, h + o.high, false);
        },
        detail: (g, _p, _h, lie) => o.near?.(g, lie, [p, q]),
      });
    }
  }
  return out;
}

const fence =
  (f: Rails): Draw =>
  (g, lie, line) =>
    fenced(g, lie, line, f);

/** Threads of wire that cross, as in a net. */
const mesh =
  (high: number, step: number, c: Rgb, low = 0.06): Draw =>
  (g, lie, line) => {
    const [a, b] = [line[0]!, line.at(-1)!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(l / step));
    const at = (t: number, up: number): P3 => {
      const [x, z] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      return [x, lie.height(x, z) + up, z];
    };
    for (let k = 0; k < n; k++) {
      rod(g, at(k / n, low), at((k + 1) / n, high), 0.007, c);
      rod(g, at((k + 1) / n, low), at(k / n, high), 0.007, c);
    }
  };

/** Sheets that stand side by side: steel in folds, or cloth on a net. */
const sheet =
  (high: number, c: Rgb, fold = 0.5, worn = 0.12, low = 0): Draw =>
  (g, lie, line) => {
    const [a, b] = [line[0]!, line.at(-1)!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(l / fold));
    const [nx, nz] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    const at = (k: number, up: number): P3 => {
      const [x, z] = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      const out = k % 2 ? 0.05 : 0;
      return [x + nx * out, lie.height(x, z) + up, z + nz * out];
    };
    for (let k = 0; k < n; k++) {
      const luck = hash2(Math.round(a[0]) + (k >> 2), Math.round(a[1]), 17);
      const tone = shade(c, 1 - worn + 2 * worn * luck + (k % 2 ? 0.05 : 0));
      const [p, q, r, s] = [at(k, low - 0.1), at(k + 1, low - 0.1), at(k + 1, high), at(k, high)];
      g.quad(p, q, r, s, shade(tone, 0.85), tone);
      g.quad(q, p, s, r, shade(tone, 0.85), tone);
    }
  };

const wall =
  (high: number, wide: number, c: Rgb): Draw =>
  (g, lie, line) =>
    curb(g, lie, line, high, wide, c);

const all =
  (...draws: Draw[]): Draw =>
  (g, lie, line) =>
    draws.forEach((d) => d(g, lie, line));

const POSTS = (c: Rgb, high: number, every: number, half = 0.03, at: readonly number[] = []): Rails => ({
  every,
  high,
  half,
  post: c,
  rails: at.map((h) => [h, 0.018] as const),
  rail: c,
});
/** Yellow turned brown: two rails on posts. */
const RAILING: Rails = {
  ...POSTS(OCHRE, 1.06, 2.5, 0.04),
  rails: [
    [1.04, 0.036],
    [0.55, 0.032],
  ],
};
/** Black iron that ends in spears. */
const SPEARS: Rails = {
  ...POSTS(IRON, 1.45, 2.4, 0.045),
  rails: [
    [0.25, 0.03],
    [1.2, 0.03],
  ],
  boards: [1.42, 0.03, 0.11],
  board: IRON,
};
const pickets = (c: Rgb, high = 1): Rails => ({
  ...POSTS(shade(c, 0.85), high, 2.2, 0.035),
  rails: [
    [0.28, 0.03],
    [high - 0.22, 0.03],
  ],
  boards: [high, 0.055, 0.075],
  board: c,
});

/** Two beams one above the other, brown with rust and dust. */
const guard: Draw = (g, lie, line) => {
  fenced(g, lie, line, { ...POSTS(shade(GUARD, 0.7), 0.74, 2.8, 0.06) });
  const [a, b] = [line[0]!, line.at(-1)!];
  const at = ([x, z]: P2, up: number): P3 => [x, lie.height(x, z) + up, z];
  g.beam(at(a, 0.71), at(b, 0.71), 0.085, GUARD);
  g.beam(at(a, 0.51), at(b, 0.51), 0.085, shade(GUARD, 0.8));
};

/** One thing by itself. */
const one = (p: Spot, build: Monument['build'], detail?: Monument['detail']): Monument => ({
  ...p,
  build,
  ...(detail ? { detail } : {}),
});

/** A roof as thick as `t` through four corners, which go round against the clock when seen from above. */
function slab(g: GeoBuilder, p: readonly [P3, P3, P3, P3], t: number, c: Rgb, side = shade(c, 0.7)): void {
  const low = p.map(([a, b, d]): P3 => [a, b - t, d]) as [P3, P3, P3, P3];
  g.quad(p[0], p[1], p[2], p[3], c);
  g.quad(low[3], low[2], low[1], low[0], shade(c, 0.5));
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    g.quad(low[i]!, low[j]!, p[j]!, p[i]!, side);
  }
}

/** A roof with its ridge along u, and the gables below it. */
function saddle(
  g: GeoBuilder,
  l: number,
  w: number,
  y: number,
  rise: number,
  over: number,
  c: Rgb,
  gable: Rgb,
): void {
  const drop = (rise / w) * over;
  const [L, W] = [l + over, w + over];
  slab(
    g,
    [
      [-L, y - drop, W],
      [L, y - drop, W],
      [L, y + rise, 0],
      [-L, y + rise, 0],
    ],
    0.12,
    c,
  );
  slab(
    g,
    [
      [L, y - drop, -W],
      [-L, y - drop, -W],
      [-L, y + rise, 0],
      [L, y + rise, 0],
    ],
    0.12,
    c,
  );
  g.tri([l, y, w], [l, y, -w], [l, y + rise - 0.06, 0], gable);
  g.tri([-l, y, -w], [-l, y, w], [-l, y + rise - 0.06, 0], gable);
}

/** Rows of tiles, or folds of sheet, on such a roof. */
function rows(
  g: GeoBuilder,
  l: number,
  w: number,
  y: number,
  rise: number,
  over: number,
  c: Rgb,
  step: number,
): void {
  const W = w + over;
  const low = y - (rise / w) * over;
  for (let u = -l - over; u < l + over; u += step)
    for (const s of [1, -1]) rod(g, [u, low + 0.02, s * W], [u, y + rise + 0.02, 0], 0.03, c);
}

/** A window on a wall that looks along v, to the side `s`. */
function pane(
  g: GeoBuilder,
  u: number,
  y: number,
  v: number,
  w: number,
  h: number,
  s: number,
  frame = WHITE,
): void {
  const box = (d: number, o: number, c: Rgb): void => {
    const [a, b] = s > 0 ? [v, v + d] : [v - d, v];
    g.box(u - w / 2 - o, y - o, a, u + w / 2 + o, y + h + o, b, c, { bottom: true });
  };
  box(0.05, 0.08, frame);
  box(0.07, 0, GLASS);
  g.box(u - 0.03, y, s > 0 ? v : v - 0.09, u + 0.03, y + h, s > 0 ? v + 0.09 : v, frame);
}

/** A hut with walls, and a roof of its own. */
interface Hut {
  long: number;
  wide: number;
  high: number;
  wall: Rgb;
  roof: Rgb;
  /** How far the ridge is above the eaves; without one the roof falls to the side v by a little. */
  rise?: number;
  over?: number;
  gable?: Rgb;
  /** Rows on the roof. */
  step?: number;
}
function hut(y: Yard, p: Spot, h: number, o: Hut): void {
  const { long: l, wide: w, high, over = 0.35 } = o;
  mass(y, rect(p, -l, -w, l, w), h - 1, h + high, o.wall, { rim: 0, roof: o.roof });
  within(y, p, h, (g) => {
    if (o.rise) {
      saddle(g, l, w, high, o.rise, over, o.roof, o.gable ?? o.wall);
      if (o.step) rows(g, l, w, high, o.rise, over, shade(o.roof, 0.82), o.step);
    } else
      slab(
        g,
        [
          [-l - over, high + 0.1, w + over],
          [l + over, high + 0.1, w + over],
          [l + over, high + 0.4, -w - over],
          [-l - over, high + 0.4, -w - over],
        ],
        0.12,
        o.roof,
      );
  });
  stop(y, p, -l, -w, l, w, h - 2, h + high + (o.rise ?? 0));
}

type Words = readonly (readonly [text: string, c: Rgb, share: number])[];

/** Lines of writing on something flat that looks along v from there, one below the other. */
function words(
  g: GeoBuilder,
  p: Spot,
  y: number,
  wide: number,
  high: number,
  lines: Words,
  out: number,
): void {
  const total = lines.reduce((a, l) => a + l[2], 0);
  let top = y + high;
  for (const [text, c, share] of lines) {
    const h = (high * share) / total;
    top -= h;
    if (text) signOn(g, { x: p.x, y: top, z: p.z, angle: p.angle, out }, text, wide * 0.9, h, c);
  }
}

/** A board that looks along v, with writing on it, and the same on its back if wished. */
function board(
  g: GeoBuilder,
  p: Spot,
  y: number,
  wide: number,
  high: number,
  c: Rgb,
  lines: Words,
  both = false,
  rim?: Rgb,
): void {
  const put = (o: number, d: number, tone: Rgb): void => {
    const [a, b] = [from(p, -wide / 2 - o, 0), from(p, wide / 2 + o, 0)];
    const [nx, nz] = [-Math.sin(p.angle) * d, Math.cos(p.angle) * d];
    const at = ([x, z]: readonly [number, number], s: number, up: number): P3 => [x + nx * s, up, z + nz * s];
    const [y0, y1] = [y - o, y + high + o];
    g.quad(at(a, 1, y0), at(b, 1, y0), at(b, 1, y1), at(a, 1, y1), tone);
    g.quad(at(b, -1, y0), at(a, -1, y0), at(a, -1, y1), at(b, -1, y1), both ? tone : shade(tone, 0.7));
    g.quad(at(a, 1, y1), at(b, 1, y1), at(b, -1, y1), at(a, -1, y1), shade(tone, 0.9));
    g.quad(at(a, -1, y0), at(b, -1, y0), at(b, 1, y0), at(a, 1, y0), shade(tone, 0.6));
    for (const [e, s] of [
      [a, 1],
      [b, -1],
    ] as const)
      g.quad(at(e, -s, y0), at(e, s, y0), at(e, s, y1), at(e, -s, y1), shade(tone, 0.8));
  };
  g.reset();
  if (rim) put(0.06, 0.035, rim);
  put(0, 0.05, c);
  words(g, p, y, wide, high, lines, 0.06);
  if (both) words(g, { ...p, angle: p.angle + Math.PI }, y, wide, high, lines, 0.06);
}

/** Cloth with print on it, hung on a fence from `a` to `b`, to be read from its right. */
function banner(
  a: P2,
  b: P2,
  y0: number,
  y1: number,
  c: Rgb,
  lines: Words,
  extra?: (g: GeoBuilder, l: number) => void,
): Monument {
  const p: Spot = { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return one(p, (y, _p, h) => {
    board(y.solid, p, h + y0, l, y1 - y0, c, lines);
    within(y, p, h, (g) => {
      for (let u = -l / 2; u <= l / 2 + 0.01; u += l / Math.max(1, Math.round(l / 2.6)))
        g.cylinder(u, -0.4, -0.1, 0.035, y1 + 0.05, 0.035, 5, IRON);
      extra?.(g, l / 2);
    });
    stop(y, p, -l / 2, -0.12, l / 2, 0.1, h - 1, h + y1);
  });
}

/** A round sign. */
function plate(g: GeoBuilder, y: number, r: number, c: Rgb, draw: (v: number) => void): void {
  disc(g, 0, y, 0.03, r, WHITE, 20);
  disc(g, 0, y, 0.036, r * 0.93, c, 20);
  draw(0.044);
}

/** Letters on the road, as those who come along the street read them. */
function painted(
  g: GeoBuilder,
  lie: Lie,
  s: number,
  v: number,
  text: string,
  wide: number,
  long: number,
): void {
  const cell = wide / (text.length * 6 - 1);
  const at = (a: number, b: number): P3 => {
    const [x, z] = on(a, b);
    return [x, lie.height(x, z) + 0.075, z];
  };
  [...text].forEach((letter, k) => {
    const lines = DOTS[letter]!;
    for (let j = 0; j < 7; j++)
      for (let i = 0; i < 5; i++) {
        if (!(parseInt(lines[j]!, 32) & (16 >> i))) continue;
        const b = v - wide / 2 + (k * 6 + i) * cell;
        const a = s + ((6 - j) / 7) * long;
        g.quad(at(a, b), at(a, b + cell), at(a + long / 7, b + cell), at(a + long / 7, b), PAINT);
      }
  });
}
const PAINT = rgb(0xdddbd2);

// --- Poles and wires ------------------------------------------------------------------------

/** A coil of cable that somebody has left hanging there. */
function coil(g: GeoBuilder, x: number, y: number, z: number, r: number): void {
  const at = (k: number, t: number): P3 => {
    const a = (k / 10) * Math.PI * 2;
    return [x + Math.cos(a) * r * t, y + Math.sin(a) * r * t, z];
  };
  for (const t of [1, 0.85, 0.72]) for (let k = 0; k < 10; k++) rod(g, at(k, t), at(k + 1, t), 0.02, BLACK);
}

interface Pole {
  at: P2;
  high: number;
  coil?: boolean;
  /** How far its top is off, along x and z. */
  lean?: P2;
}
const top = (p: Pole, h: number, down = 0): P3 => [
  p.at[0] + (p.lean?.[0] ?? 0),
  h + p.high - down,
  p.at[1] + (p.lean?.[1] ?? 0),
];

/** Poles of wood, and from each to the next a bundle of cables that sag as they like. */
function poles(list: readonly Pole[], cables = 4): Monument[] {
  return list.map((p, i) =>
    one({ x: p.at[0], z: p.at[1], angle: 0 }, (y, _p, h) => {
      const g = y.solid;
      const [t, b]: P3[] = [top(p, h), [p.at[0], h - 0.4, p.at[1]]];
      g.beam(b!, t!, 0.115, TIMBER);
      const q = list[i + 1] ?? list[i - 1]!;
      const [dx, dz] = [q.at[0] - p.at[0], q.at[1] - p.at[1]];
      const l = Math.hypot(dx, dz) || 1;
      const across: P2 = [-dz / l, dx / l];
      for (const down of [0.35, 1.05]) {
        const m = top(p, h, down);
        g.beam(
          [m[0] - across[0] * 0.5, m[1], m[2] - across[1] * 0.5],
          [m[0] + across[0] * 0.5, m[1], m[2] + across[1] * 0.5],
          0.04,
          shade(TIMBER, 0.8),
        );
      }
      if (p.coil) coil(g, p.at[0], h + p.high * 0.72, p.at[1] + 0.16, 0.42);
      y.block(p.at[0], p.at[1], 0.14, 0.14, 0, h - 1, h + p.high, false);
      if (!list[i + 1]) return;
      const there = y.lie.height(q.at[0], q.at[1]);
      for (let k = 0; k < cables; k++) {
        const down = 0.3 + 0.38 * k;
        const side = ((k % 3) - 1) * 0.42;
        const [u, v] = [top(p, h, down), top(q, there, down + 0.2 * ((k * 0.618) % 1))];
        const sag = 0.5 + 0.35 * ((k * 0.618) % 1) + l * 0.012;
        const at = (n: number): P3 => {
          const a = n / 6;
          return [
            u[0] + (v[0] - u[0]) * a + across[0] * side,
            u[1] + (v[1] - u[1]) * a - sag * 4 * a * (1 - a),
            u[2] + (v[2] - u[2]) * a + across[1] * side,
          ];
        };
        for (let n = 0; n < 6; n++) rod(g, at(n), at(n + 1), 0.016, BLACK);
      }
    }),
  );
}

/** A lamp of steel that bends over the road, up on the bridge. */
const crook = (s: number, v: number, lamp = true): Monument =>
  one(spot(s, v, v < 0 ? 90 : -90), (y, p) => {
    const h = deckAt(y.lie, p.x, p.z) + 0.1;
    within(y, p, h, (g) => {
      const c = lamp ? STEEL : TIMBER;
      g.cylinder(0, -0.6, 0, 0.1, 7.7, 0.055, 7, c, { cap: false });
      if (!lamp) return;
      tube(
        g,
        [
          [0, 7.6, 0],
          [0.45, 8.35, 0],
          [1.4, 8.6, 0],
          [2.1, 8.62, 0],
        ],
        0.04,
        c,
      );
      g.box(1.75, 8.52, -0.13, 2.5, 8.66, 0.13, shade(STEEL, 0.8), { bottom: true });
    });
    y.block(p.x, p.z, 0.12, 0.12, 0, h - 1, h + 8, false);
  });

// --- The boulevard and the roundabout -------------------------------------------------------

const PLANTER: readonly P2[] = [
  [-5773.1, -1440.2],
  [-5790, -1444.5],
  [-5806.7, -1447.4],
  [-5823.9, -1448.8],
  [-5836.4, -1448.8],
  [-5837.2, -1447.9],
  [-5839.4, -1447.9],
  [-5840.2, -1448.6],
  [-5850, -1448.3],
  [-5858.6, -1447.7],
  [-5867.5, -1446.9],
];
const IRONWORK: readonly P2[] = [
  [-5775.4, -1457.3],
  [-5784.4, -1459.6],
  [-5794.1, -1461.6],
  [-5804, -1463.3],
  [-5813.2, -1464.2],
  [-5823, -1464.8],
  [-5832.7, -1464.9],
  [-5839.4, -1464.8],
];

/** A low wall of blocks with ribs, and its coping. */
const ribbed: Draw = (g, lie, line) => {
  const [a, b] = [line[0]!, line.at(-1)!];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [nx, nz] = [(-(b[1] - a[1]) / l) * 0.13, ((b[0] - a[0]) / l) * 0.13];
  for (let k = 0; k < l / 0.24; k++) {
    const t = Math.min(1, (k * 0.24) / l);
    const [x, z] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const h = lie.height(x, z);
    for (const s of [1, -1])
      rod(g, [x + nx * s, h, z + nz * s], [x + nx * s, h + 0.4, z + nz * s], 0.035, RAW);
  }
};

const tripod = (x: number, z: number): Monument =>
  one({ x, z, angle: 0.4 }, (y, p, h) =>
    within(y, p, h, (g) => {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        g.beam(
          [Math.cos(a) * 1.1, -0.1, Math.sin(a) * 1.1],
          [Math.cos(a) * 0.12, 1.9, Math.sin(a) * 0.12],
          0.045,
          rgb(0x2f5a3c),
        );
      }
    }),
  );

/** The boulevard: a middle behind low walls, and gardens behind iron on a wall. */
const BOULEVARD: readonly Monument[] = [
  ...run(PLANTER, { far: wall(0.42, 0.26, shade(RAW, 0.92)), near: ribbed, high: 0.45 }),
  tripod(-5846.5, -1445.7),
  tripod(-5857, -1445.2),
  ...run(IRONWORK, {
    far: all(wall(0.45, 0.24, CONCRETE), fence(POSTS(IRON, 1.45, 2.4, 0.045, [0.25, 1.2]))),
    near: fence(SPEARS),
    high: 1.5,
  }),
  ...run(
    [
      [-5839.4, -1464.8],
      [-5842.6, -1464.7],
    ],
    { far: fence(pickets(WHITE, 1.3)), high: 1.3 },
  ),
  // What the board on the lamp says: who sells doors.
  one({ x: -5820.7, z: -1462.1, angle: 90 * deg }, (y, p, h) =>
    board(
      y.solid,
      p,
      h + 4.3,
      1.5,
      0.95,
      WHITE,
      [
        ['CERTUS', BLACK, 1.1],
        ['078 320 340', BLACK, 1],
      ],
      true,
      IRON,
    ),
  ),
  // Water that the sun heats on the roof.
  one({ x: -5812, z: -1485.5, angle: 0 }, (y, p, h) =>
    within(y, p, h + 5, (g) => {
      slab(
        g,
        [
          [-1.1, 0, 1],
          [1.1, 0, 1],
          [1.1, 0.9, -0.4],
          [-1.1, 0.9, -0.4],
        ],
        0.08,
        rgb(0x2c3e50),
      );
      g.box(-1.2, 0.85, -0.8, 1.2, 1.35, -0.3, rgb(0xc8cccd), { bottom: true });
      for (const u of [-1, 1]) g.beam([u, -1.2, -0.5], [u, 0.9, -0.5], 0.03, STEEL);
    }),
  ),
];

const NETTED: readonly P2[] = [
  on(8, 7.8),
  [-5960.9, -1487.4],
  [-5953.4, -1480.3],
  [-5942.4, -1466.7],
  [-5930.8, -1460.7],
  [-5916, -1459.7],
  [-5900, -1462.2],
];

const ROUNDABOUT: readonly Monument[] = [
  ...run(NETTED, {
    far: all(sheet(1.85, NET, 0.6, 0.16), fence(POSTS(shade(TIMBER, 0.9), 2, 2.6, 0.045))),
    high: 1.9,
  }),
  ...run(
    [
      [-5956, -1484],
      [-5944, -1470],
      [-5932, -1463.4],
    ],
    { near: (g, lie, line) => hedge(g, lie, line, 2.35, 1.3, 0.3) },
  ),
  banner([-5960.4, -1486.4], [-5957.6, -1483.7], 0.55, 1.65, rgb(0xb9bfc4), [
    ['TITAN', BLUE, 2],
    ['078 215 500', BLACK, 1],
  ]),
  // Brown wood with wires, and before it the sign that says who may walk and ride here.
  ...poles(
    [
      { at: [-5911.5, -1458.4], high: 9.4 },
      { at: [-5945.6, -1471.5], high: 8.6 },
      { at: on(9, 8.6), high: 8.4 },
      { at: on(48, 7.2), high: 8.2, coil: true },
      { at: on(86, 7.4), high: 8 },
    ],
    3,
  ),
  one({ x: -5911.9, z: -1456.6, angle: -78 * deg }, (y, p, h) => {
    within(y, p, h, (g) => {
      {
        g.beam([0.35, -0.2, 0], [0, 2.75, 0], 0.045, rgb(0xb9a184));
        plate(g, 2.4, 0.42, BLUE, (v) => {
          g.box(-0.24, 2.36, v - 0.01, 0.24, 2.39, v, WHITE);
          for (const [u, r] of [
            [-0.12, 0.07],
            [0.1, 0.055],
          ] as const) {
            disc(g, u, 2.63, v, r * 0.7, WHITE, 8);
            g.box(u - 0.04, 2.42, v - 0.01, u + 0.04, 2.6, v, WHITE);
          }
          for (const u of [-0.12, 0.12]) disc(g, u, 2.2, v, 0.08, WHITE, 10);
          g.box(-0.12, 2.2, v - 0.01, 0.12, 2.23, v, WHITE);
        });
      }
    });
    y.block(p.x, p.z, 0.06, 0.06, 0, h - 1, h + 2.7, false);
  }),
  one({ x: -5933.1, z: -1446.5, angle: -78 * deg }, (y, p, h) =>
    board(
      y.solid,
      p,
      h + 4.6,
      1.05,
      1.15,
      RED,
      [
        ['K', WHITE, 1.7],
        ['KAM', WHITE, 1],
      ],
      true,
    ),
  ),
  // Which side of the island to pass on.
  ...[1, 0].map((s) =>
    one({ x: -5955.6, z: -1459.3 + s * 0.02, angle: (135 + s * 180) * deg }, (y, p, h) => {
      within(y, p, h + 0.15, (g) => {
        g.box(-0.13, 0, -0.03, 0.13, 1.35, 0.03, WHITE);
        for (let i = 0; i < 4; i++)
          for (const e of [1, -1])
            g.quad(
              [0, 0.14 + i * 0.32, 0.035],
              [0.13 * e, 0.02 + i * 0.32, 0.035],
              [0.13 * e, 0.18 + i * 0.32, 0.035],
              [0, 0.3 + i * 0.32, 0.035],
              RED,
            );
        g.cylinder(0, 0, 0, 0.03, 1.7, 0.03, 6, STEEL);
        plate(g, 1.75, 0.36, BLUE, (v) => {
          for (const e of [1, -1]) {
            g.beam([0, 1.98, v], [e * 0.13, 1.6, v], 0.025, WHITE);
            const [a, b, c]: P3[] = [
              [e * 0.03, 1.62, v + 0.01],
              [e * 0.23, 1.66, v + 0.01],
              [e * 0.17, 1.46, v + 0.01],
            ];
            if (e > 0) g.tri(a!, c!, b!, WHITE);
            else g.tri(a!, b!, c!, WHITE);
          }
        });
      });
      if (s) y.block(p.x, p.z, 0.1, 0.1, 0, h - 1, h + 2, false);
    }),
  ),
  one({ x: -5953.2, z: -1449.3, angle: 100 * deg }, (y, p, h) =>
    board(y.solid, p, h + 4.2, 2.3, 1.1, WHITE, [], true, STEEL),
  ),
  ...run(
    [
      [-5968.6, -1437],
      [-5969.6, -1455.6],
      [-5974, -1465.4],
      [-5979.6, -1472.6],
    ],
    { far: fence(POSTS(rgb(0x4c7a58), 0.85, 2.2, 0.03, [0.83, 0.45])), high: 0.85 },
  ),
  // Black wire along the pavement, and behind it a hut of green sheets.
  ...run(beside(10, 60, 8), {
    far: fence(POSTS(TIMBER, 1.9, 2.8, 0.05, [1.85])),
    near: mesh(1.85, 0.32, IRON),
    high: 1.9,
  }),
  one(spot(27, 13), (y, p, h) =>
    hut(y, p, h, { long: 3.2, wide: 2, high: 2.7, wall: rgb(0x55705a), roof: rgb(0x4d8a63) }),
  ),
  // The way to the flats, and a cafe behind its fence.
  one(spot(38.5, -6.6, 90), (y, p, h) => {
    within(y, p, h, (g) => {
      for (const u of [-0.75, 0.75]) g.cylinder(u, -0.3, 0, 0.04, 3.6, 0.04, 6, STEEL);
    });
    board(y.solid, p, h + 2.6, 1.9, 0.95, BLUE, [
      ['КРСТО РАКОВСКИ', WHITE, 1],
      ['КАРПОШ 4', WHITE, 1],
    ]);
    stop(y, p, -0.8, -0.05, 0.8, 0.05, h - 1, h + 3);
  }),
  ...poles(
    [
      { at: on(43, -5.6), high: 8.6, coil: true },
      { at: on(47.5, -6), high: 8.8 },
    ],
    3,
  ),
  ...run(beside(41, 57, -6.8), { far: fence(pickets(rgb(0x3f6b4a), 1.1)), high: 1.1 }),
];

// --- Towards Mark Twain street --------------------------------------------------------------

const SHED = spot(135.6, 8.9);

const CORNER: readonly Monument[] = [
  ...run([...beside(105, 156, -8), [-6056.8, -1604], [-6088, -1601]], {
    far: fence(POSTS(rgb(0xb0a35a), 1.3, 2.8, 0.035, [1.26, 0.1])),
    near: mesh(1.25, 0.34, rgb(0xa9a58c)),
    high: 1.3,
  }),
  ...run(beside(83, 118, 6.9), {
    far: all(wall(0.5, 0.25, shade(CONCRETE, 0.8)), fence(POSTS(RUST, 1.75, 2.4, 0.035, [1.7, 0.6]))),
    near: mesh(1.68, 0.26, RUST, 0.55),
    high: 1.75,
  }),
  // Something was sold here once.
  one(spot(96, 8, 78), (y, p, h) => {
    within(y, p, h, (g) => {
      for (const u of [-1, 1]) g.cylinder(u, -0.3, 0, 0.06, 5, 0.06, 6, RUST);
    });
    board(
      y.solid,
      p,
      h + 2.2,
      2.4,
      2.8,
      rgb(0xa8958a),
      [
        ['', RUST, 1.2],
        ['KAMA', rgb(0xa23b34), 1],
        ['УЛ. ЦРНИЧКА', rgb(0x7a2f2a), 0.7],
      ],
      true,
      RUST,
    );
    within(y, p, h, (g) => {
      for (let i = 0; i < 26; i++) {
        const [a, b, r] = [hash2(i, 1, 9), hash2(i, 2, 9), 0.08 + 0.22 * hash2(i, 3, 9)];
        const [u, t] = [(a - 0.5) * 2.1, 3.7 + b * 1.15];
        g.quad(
          [u - r, t - r * 0.7, 0.062],
          [u + r, t - r, 0.062],
          [u + r * 0.8, t + r, 0.062],
          [u - r * 0.7, t + r * 0.8, 0.062],
          shade(RUST, 0.7 + 0.7 * hash2(i, 4, 9)),
        );
      }
    });
  }),
  // A tyre on a pole, and what the power company wants to say.
  one(spot(99.9, -6.2, 90), (y, p, h) =>
    within(y, p, h, (g) => {
      const at = (k: number, r: number, v: number): P3 => [
        0.5 + Math.cos((k / 14) * 2 * Math.PI) * r,
        0.95 + Math.sin((k / 14) * 2 * Math.PI) * r,
        v,
      ];
      for (let k = 0; k < 14; k++) {
        for (const v of [0.1, -0.1]) {
          const q = [at(k, 0.2, v), at(k, 0.36, v), at(k + 1, 0.36, v), at(k + 1, 0.2, v)] as const;
          if (v > 0) g.quad(...q, BLACK);
          else g.quad(q[3], q[2], q[1], q[0], BLACK);
        }
        g.quad(
          at(k, 0.36, 0.1),
          at(k, 0.36, -0.1),
          at(k + 1, 0.36, -0.1),
          at(k + 1, 0.36, 0.1),
          shade(BLACK, 1.3),
        );
        g.quad(
          at(k + 1, 0.2, 0.1),
          at(k + 1, 0.2, -0.1),
          at(k, 0.2, -0.1),
          at(k, 0.2, 0.1),
          shade(BLACK, 0.8),
        );
      }
    }),
  ),
  ...poles(
    [
      { at: on(99.5, -6.2), high: 8.4, coil: true },
      { at: on(118, -6.6), high: 8.6 },
      { at: on(149, -6.9), high: 9, lean: [0.3, 1.1] },
      { at: [-6051.6, -1625], high: 9 },
    ],
    5,
  ),
  one(spot(104, -5.6, 90), (y, p, h) => {
    within(y, p, h, (g) => g.cylinder(0, -0.3, 0, 0.06, 5.6, 0.06, 6, STEEL));
    board(
      y.solid,
      { ...p },
      h + 4.1,
      1.2,
      1.5,
      rgb(0xd9d7cf),
      [
        ['EVN', RED, 1.4],
        ['200 M', BLACK, 1],
      ],
      true,
      IRON,
    );
  }),
  // The long shed: blocks, and a roof of sheets that hangs over the pavement.
  one(SHED, (y, p, h) => {
    hut(y, p, h, { long: 13, wide: 2, high: 2.7, wall: BLOCKS, roof: rgb(0x9d9a92), over: 0.45 });
    within(y, p, h, (g) => {
      for (let t = 0.3; t < 2.6; t += 0.3)
        g.box(-13.01, t, -2.012, 13.01, t + 0.02, 2.012, shade(BLOCKS, 0.75), { bottom: true });
      for (let u = -13; u < 13; u += 0.8) g.beam([u, 3.14, -2.4], [u, 2.84, 2.4], 0.025, shade(BLOCKS, 0.7));
    });
  }),
  // Blue sheets round the yard of whoever sells things to build with.
  ...run([on(149.4, 6.9), on(158.4, 6.9), [-6036.2, -1607.2]], {
    far: sheet(2.4, rgb(0x27466b), 0.3, 0.14),
    high: 2.4,
  }),
  banner(on(157.6, 6.75), on(151, 6.75), 0.75, 2.15, BLACK, [
    ['CATNIC', rgb(0xe2572b), 1.6],
    ['BUILD IT BETTER', rgb(0xb9b6ad), 0.6],
  ]),
  banner([-6010, -1605.2], [-6022.6, -1605.9], 0.9, 2.5, rgb(0x2a7fc4), [['KNAUF INSULATION', WHITE, 1]]),
  banner([-6022.8, -1606], [-6035.6, -1607], 0.9, 2.7, rgb(0x2a7fc4), [['KNAUF', WHITE, 1]], (g, l) => {
    // A house with warm walls, as they print it.
    const v = 0.07;
    for (let i = 0; i < 4; i++) g.box(-l + 1 + i * 0.75, 1.15, v, -l + 1.5 + i * 0.75, 2.2, v + 0.01, WHITE);
    g.box(l - 2.8, 1.1, v, l - 1.2, 1.8, v + 0.01, rgb(0x23364d));
    g.tri([l - 3.1, 1.8, v + 0.01], [l - 0.9, 1.8, v + 0.01], [l - 2, 2.45, v + 0.01], rgb(0x1c2836));
  }),
  ...run(
    [
      [-6036, -1606.8],
      [-6010, -1605],
    ],
    { far: wall(0.75, 0.3, shade(CONCRETE, 0.7)) },
  ),
  one({ x: -6021, z: -1597.6, angle: 3 * deg }, (y, p, h) => {
    hut(y, p, h, { long: 11, wide: 3.6, high: 4.6, wall: rgb(0x7d2f2a), roof: rgb(0x6d2a27), rise: 0.9 });
    within(y, p, h, (g) => {
      for (let t = 0.4; t < 4.5; t += 0.42)
        g.box(-11.03, t, -3.63, 11.03, t + 0.1, 3.63, rgb(0x5f2320), { bottom: true });
    });
  }),
  ...[0, 1, 2, 3].map((i) =>
    one({ x: -6034 + i * 1.7, z: -1605.4, angle: (20 + i * 9) * deg }, (y, p, h) => {
      within(y, p, h, (g) => {
        g.cylinder(0, 0, 0, 0.045, 7.6 - i * 0.3, 0.03, 6, STEEL);
        const c = [rgb(0x2a7fc4), WHITE, rgb(0xc9ccd0), rgb(0x8d2f2c)][i]!;
        for (const s of [1, -1]) {
          const q = (u: number, t: number): P3 => [u, t, 0.02 * s];
          const [a, b] = s > 0 ? [0.04, 0.85] : [0.85, 0.04];
          g.quad(q(a, 4.2 + a), q(b, 4.2 + b), q(b, 7 - b * 0.7), q(a, 7 - a * 0.7), c, shade(c, 1.1));
        }
      });
      y.block(p.x, p.z, 0.06, 0.06, 0, h - 1, h + 7, false);
    }),
  ),
  // The tavern by the crossing: its name in red on black, and the cook in front with his hat on.
  one({ x: -6056, z: -1622, angle: -38 * deg }, (y, p, h) => {
    within(y, p, h, (g) => {
      for (const u of [-2.3, 2.3]) g.cylinder(u, -0.3, 0, 0.06, u < 0 ? 5.2 : 3.4, 0.06, 6, STEEL);
    });
    board(
      y.solid,
      p,
      h + 2.3,
      5,
      0.95,
      BLACK,
      [
        ['КАМИН КАМА', RED, 1.3],
        ['КАФАНА - KOMPANIJA ATANASOVSKI', RED, 0.6],
      ],
      true,
    );
    const [x, z] = from(p, -1.6, 0);
    board(y.solid, { ...p, x, z }, h + 4.1, 1.9, 0.55, WHITE, [['ADING', BLACK, 1]], true, BLACK);
    stop(y, p, -2.4, -0.08, 2.4, 0.08, h - 1, h + 3);
  }),
  one({ x: -6059.3, z: -1619.4, angle: -38 * deg }, (y, p, h) => {
    within(y, p, h, (g) => {
      const skin = rgb(0xd9a583);
      const at = (u0: number, t0: number, u1: number, t1: number, c: Rgb, d = 0.05): void =>
        g.box(u0, t0, -d, u1, t1, d, c, { bottom: true });
      at(-0.62, 0, 0.62, 0.75, RED);
      at(-0.55, 0.75, 0.55, 1.5, WHITE);
      at(-0.86, 0.95, -0.55, 1.35, WHITE);
      at(0.55, 1, 0.9, 1.4, WHITE);
      at(-0.4, 0.55, 0.4, 1.25, shade(WHITE, 0.95), 0.06);
      at(-0.32, 1.38, 0.32, 1.52, RED, 0.06);
      for (const s of [1, -1]) {
        const v = 0.055 * s;
        const spin = (u: number, t: number, r: number, c: Rgb): void => {
          for (let k = 0; k < 14; k++) {
            const e = (j: number): P3 => [
              u + Math.cos((j / 14) * 2 * Math.PI) * r,
              t + Math.sin((j / 14) * 2 * Math.PI) * r,
              v,
            ];
            if (s > 0) g.tri([u, t, v], e(k), e(k + 1), c);
            else g.tri([u, t, v], e(k + 1), e(k), c);
          }
        };
        spin(0, 1.78, 0.32, skin);
        for (const [u, r] of [
          [-0.25, 0.22],
          [0.02, 0.28],
          [0.28, 0.22],
        ] as const)
          spin(u, 2.35, r, WHITE);
      }
      at(-0.3, 1.98, 0.3, 2.3, WHITE);
      at(-0.2, 1.66, 0.2, 1.72, BLACK, 0.062);
    });
    y.block(p.x, p.z, 0.5, 0.1, p.angle, h - 1, h + 2.4, false);
  }),
  one({ x: -6076, z: -1636.6, angle: 4 * deg }, (y, p, h) => {
    const green = rgb(0x2f6b45);
    hut(y, p, h, {
      long: 7,
      wide: 4,
      high: 2.5,
      wall: rgb(0xcdbf9c),
      roof: green,
      rise: 1.9,
      over: 0.8,
      gable: rgb(0x8a6a48),
      step: 0.5,
    });
    within(y, p, h, (g) => {
      for (let i = 0; i < 5; i++) pane(g, -5.4 + i * 2.7, 0.9, 4, 1.7, 1.2, 1, TIMBER);
      for (const u of [-9.6, -7.6])
        for (const v of [2, 4.6]) g.cylinder(u, -0.2, v, 0.06, 2.4, 0.06, 5, TIMBER);
      slab(
        g,
        [
          [-10, 2.3, 5],
          [-7.2, 2.3, 5],
          [-7.2, 3.1, 1.6],
          [-10, 3.1, 1.6],
        ],
        0.1,
        green,
      );
    });
  }),
];

// --- Over the railway -----------------------------------------------------------------------

/** A frame of steel over the road, with a camera on it. */
const gantry = one(spot(283, 0), (y, p, h) => {
  within(y, p, h, (g) => {
    for (const v of [-5.3, 5.3]) {
      g.box(-0.14, -1.5, v - 0.14, 0.14, 5.9, v + 0.14, STEEL);
      g.beam([0, 5.1, v], [0, 5.75, v * 0.86], 0.06, STEEL);
      stop(y, p, -0.14, v - 0.14, 0.14, v + 0.14, h - 2, h + 6);
    }
    g.box(-0.13, 5.62, -5.4, 0.13, 5.9, 5.4, STEEL, { bottom: true });
    g.box(-0.2, 5.9, -0.7, 0.2, 6.15, -0.2, IRON);
    g.box(-0.35, 5.95, 0, 0.1, 6.1, 0.18, IRON);
    g.box(-0.2, 3.4, 5.44, 0.2, 4.1, 5.75, rgb(0xc6c8c4), { bottom: true });
  });
});

const OVERPASS: readonly Monument[] = [
  ...run(beside(196, 298, 3.85), { far: guard, high: 0.8 }),
  ...run(beside(196, 298, -3.85), { far: guard, high: 0.8 }),
  ...run(beside(371, 476, 3.85), { far: guard, high: 0.8 }),
  ...run(beside(371, 470, -3.85), { far: guard, high: 0.8 }),
  ...run(beside(178, 298.5, 5), { far: fence(RAILING), high: 1.1 }),
  ...run(beside(185, 298.5, -5), { far: fence(RAILING), high: 1.1 }),
  ...run(beside(371, 505, 5), { far: fence(RAILING), high: 1.1 }),
  ...run(beside(371, 492, -4.7), { far: fence(RAILING), high: 1.1 }),
  gantry,
  crook(311, -4.55),
  crook(345, -4.55),
  crook(322, 4.55, false),
  crook(352, 4.55, false),
  ...run(beside(418, 474, -6), { near: (g, lie, line) => hedge(g, lie, line, 1.5, 0.9, 0.16) }),
  // Who sells cookers.
  one(spot(468, -5.5, 55), (y, p, h) => {
    within(y, p, h, (g) => {
      for (const s of [1, -1]) {
        const at = (k: number, r: number): P3 => [
          Math.cos((k / 18) * 2 * Math.PI) * r * 0.8,
          4.4 + Math.sin((k / 18) * 2 * Math.PI) * r,
          0.05 * s,
        ];
        for (let k = 0; k < 18; k++) {
          const [a, b] = s > 0 ? [k, k + 1] : [k + 1, k];
          g.tri([0, 4.4, 0.05 * s], at(a, 0.95), at(b, 0.95), WHITE);
          g.quad(at(a, 0.95), at(a, 1.05), at(b, 1.05), at(b, 0.95), rgb(0xd07a2c));
        }
      }
      for (const u of [-0.5, 0.5]) g.cylinder(u, -0.5, 0, 0.035, 3.7, 0.035, 6, rgb(0xd07a2c));
    });
    words(y.solid, p, h + 4.25, 1.4, 0.36, [['GORENJE', BLACK, 1]], 0.07);
    words(y.solid, { ...p, angle: p.angle + Math.PI }, h + 4.25, 1.4, 0.36, [['GORENJE', BLACK, 1]], 0.07);
  }),
];

// --- North of the bridge --------------------------------------------------------------------

const FOOT: readonly Monument[] = [
  one(spot(512, 7, 78), (y, p, h) => {
    within(y, p, h, (g) => {
      for (const u of [-0.9, 0.9]) g.cylinder(u, -0.3, 0, 0.05, 3.4, 0.05, 6, STEEL);
    });
    board(
      y.solid,
      p,
      h + 0.9,
      1.9,
      2.5,
      rgb(0xe8dfd6),
      [
        ['НАСЕЛБА', RED, 0.8],
        ['ДАМЕ', RED, 1.4],
        ['ГРУЕВ', RED, 1.4],
        ['ДОБРЕ ДОЈДОВТЕ', BLACK, 0.6],
      ],
      true,
      rgb(0xc98f86),
    );
    stop(y, p, -1, -0.08, 1, 0.08, h - 1, h + 3.4);
  }),
  // The undertaker: a white box, and a lean-to of red where the coffins are.
  one(spot(517, 26, 90), (y, p, h) => {
    hut(y, p, h, { long: 4.2, wide: 2.6, high: 2.9, wall: WHITE, roof: rgb(0xb9b6ae), over: 0.15 });
    within(y, p, h, (g) => {
      for (const v of [-2.2, 2.2])
        for (const u of [-10.4, -7.4]) g.beam([u, -0.2, v], [u, 2.6, v], 0.05, TIMBER);
      slab(
        g,
        [
          [-11, 2.75, 3],
          [-4, 2.75, 3],
          [-4, 3, -3],
          [-11, 3, -3],
        ],
        0.16,
        rgb(0x9a2f2a),
      );
      g.box(-10.4, 0, -2.3, -4.3, 2.6, -2.2, rgb(0x6f6a62), { bottom: true });
      for (let i = 0; i < 4; i++)
        g.box(-10 + i * 1.4, 0, -1.6, -9 + i * 1.4, 1.5, -1.2, i % 2 ? TIMBER : rgb(0x3a3634));
    });
    words(
      y.solid,
      p,
      h + 0.5,
      8,
      2,
      [
        ['ПОГРЕБАЛНА', rgb(0x62686c), 1],
        ['ОПРЕМА', rgb(0x62686c), 1],
      ],
      2.62,
    );
    stop(y, p, -11, -2.4, -4.2, -2, h - 1, h + 2.8);
  }),
  // The transformer, under paint from top to bottom.
  one(spot(567, 13), (y, p, h) => {
    hut(y, p, h, { long: 2.6, wide: 2, high: 2.8, wall: rgb(0xa79c8f), roof: rgb(0x6f6a64), over: 0.3 });
    within(y, p, h, (g) => {
      const inks = [BLACK, WHITE, rgb(0x5f3a34), rgb(0x3e3c3a)];
      for (const s of [1, -1])
        for (let i = 0; i < 16; i++) {
          const [a, b, c] = [hash2(i, 5, 3 + s), hash2(i, 6, 3 + s), hash2(i, 7, 3 + s)];
          const [u, t] = [-2.3 + a * 4.4, 0.4 + b * 1.7];
          tube(
            g,
            [
              [u, t, 2.03 * s],
              [u + 0.3, t + 0.5 * c, 2.03 * s],
              [u + 0.45, t - 0.1, 2.03 * s],
              [u + 0.7, t + 0.3, 2.03 * s],
            ],
            0.025,
            inks[i % 4]!,
          );
        }
      g.box(-2.62, 0.1, -0.6, -2.58, 2.1, 0.6, rgb(0x55504a));
    });
    const front: Spot = { ...p, angle: p.angle + Math.PI };
    board(
      y.solid,
      { x: from(p, -1, -3.2)[0], z: from(p, -1, -3.2)[1], angle: front.angle + 0.3 },
      h + 0.8,
      0.8,
      1.1,
      WHITE,
      [
        ['ТИХА', BLACK, 1],
        ['ГУМИ', BLACK, 1],
      ],
      true,
    );
  }),
  // Tyres are changed here, and the oil as well.
  banner(
    [-6176.4, -1997.6],
    [-6160.2, -1992.4],
    0.75,
    1.95,
    rgb(0x283a63),
    [['LIQUI MOLY - MADE IN GERMANY', WHITE, 1]],
    (g, l) => {
      g.box(-l + 0.2, 0.85, 0.06, -l + 1.5, 1.85, 0.075, RED);
      g.box(l - 1.5, 0.85, 0.06, l - 0.2, 1.85, 0.075, RED);
    },
  ),
  banner([-6160, -1992.2], [-6153.6, -1976.4], 0.75, 1.95, rgb(0x283a63), [
    ['БЕСПЛАТНА ПРОМЕНА НА МАСЛО', WHITE, 1],
  ]),
  banner(
    [-6173.5, -2006],
    [-6161.5, -1999.5],
    0.75,
    2.1,
    rgb(0x31446c),
    [['   СЕРВИС ЗА ГУМИ', WHITE, 1]],
    (g, l) => {
      g.box(-l + 0.2, 0.85, 0.06, -l + 1.8, 2, 0.075, RED);
      for (let i = 0; i < 9; i++)
        g.box(-l + i * 1.8, 2.1, -0.3, -l + 1.2 + i * 1.8, 2.45, -0.2, rgb(0x8a3a34));
    },
  ),
  one({ x: -6158.5, z: -1998, angle: 20 * deg }, (y, p, h) => {
    hut(y, p, h, {
      long: 5,
      wide: 3,
      high: 3,
      wall: rgb(0xc9c4b8),
      roof: rgb(0xd9dbdb),
      rise: 1.2,
      over: 0.5,
      step: 0.45,
    });
  }),
  // A garage on the corner, with the name of the street on it.
  one({ x: -6194.6, z: -1957.2, angle: 158 * deg }, (y, p, h) => {
    hut(y, p, h, {
      long: 2.8,
      wide: 1.9,
      high: 2.5,
      wall: rgb(0xc9b496),
      roof: TILES,
      rise: 1.1,
      over: 0.4,
      step: 0.32,
    });
    within(y, p, h, (g) => {
      for (const s of [-1, 1]) {
        g.box(2.8 * s - 0.03, 0, -1.3, 2.8 * s + 0.03, 2.05, 1.3, rgb(0x8f989c));
        for (let v = -1.2; v < 1.3; v += 0.3)
          g.box(2.8 * s - 0.05, 0, v - 0.02, 2.8 * s + 0.05, 2.05, v + 0.02, shade(STEEL, 0.7));
        g.box(2.8 * s - 0.05, 2.3, -0.45, 2.8 * s + 0.05, 2.75, 0.45, BLUE, { bottom: true });
      }
    });
  }),
  ...run(
    [
      [-6189.4, -1954.8],
      [-6185.4, -1944.8],
    ],
    { far: fence(SPEARS), high: 1.4 },
  ),
];

// --- Between the gardens --------------------------------------------------------------------

/** The poles of wood along the east side, which carry whatever anybody has hung on them. */
const WIRES = poles(
  [
    { at: on(515, 8.6), high: 8.4 },
    { at: on(561, 8.8), high: 9.6, coil: true },
    { at: on(590, 4.55), high: 8.6 },
    { at: on(619, 4.55), high: 8.8, lean: [0.2, 0.3] },
    { at: on(656, 4.5), high: 8.4, coil: true },
    { at: on(691, 4.5), high: 8.6 },
    { at: on(722, 4.5), high: 8.8, lean: [-0.5, 0.2] },
    { at: on(753, 4.5), high: 8.4 },
    { at: on(774, 4.5), high: 8.8, coil: true },
    { at: on(800, 4.4), high: 8.4, lean: [0.3, 0.1] },
    { at: on(822, 4.6), high: 8.6 },
  ],
  6,
);

/** A big gate of iron: a frame, bars, and rings between them. */
const gate = (s0: number, s1: number, v: number, c = IRON, high = 1.6): Monument[] =>
  run(beside(s0, s1, v), {
    far: fence({
      ...POSTS(c, high, 1.6, 0.045),
      rails: [
        [0.15, 0.035],
        [high * 0.55, 0.03],
        [high - 0.05, 0.035],
      ],
      boards: [high, 0.025, 0.12],
      board: c,
    }),
    high,
  });

/** Iron with bars on a low wall, between piers of concrete. */
const ironwall = (s0: number, s1: number, v: number, c = CONCRETE): Monument[] =>
  run(beside(s0, s1, v), {
    far: all(
      wall(0.55, 0.24, c),
      fence(POSTS(c, 1.5, 3.2, 0.13)),
      fence({
        ...POSTS(IRON, 1.45, 3.2, 0.03),
        rails: [
          [0.68, 0.022],
          [1.3, 0.022],
        ],
      }),
    ),
    near: fence({ ...POSTS(IRON, 1.4, 3.2, 0.03), boards: [1.42, 0.022, 0.12], board: IRON }),
    high: 1.5,
  });
/** A hedge that nobody has cut for a while. */
const green = (s0: number, s1: number, v: number, high: number): Monument[] =>
  run(beside(s0, s1, v), { far: (g, lie, line) => hedge(g, lie, line, high, 1, 0.2), high });

const GARDENS: readonly Monument[] = [
  ...WIRES,
  ...ironwall(553.5, 563, -5),
  ...ironwall(566, 592, -5, rgb(0xb8b2a6)),
  ...ironwall(641.5, 651, -5, rgb(0xb59a80)),
  ...ironwall(668, 683, -5, rgb(0xa89a88)),
  ...ironwall(747, 757, 5),
  ...ironwall(760, 775, 5),
  ...green(586, 605.4, 5.3, 1.8),
  ...green(614.6, 630.5, 5.3, 1.8),
  ...green(813, 828.5, -5.4, 1.7),
  // The front of a shop in thin stone.
  one({ x: -6225.5, z: -2085.6, angle: Math.atan2(-16.3, -11.1) }, (y, p, h) =>
    within(y, p, h, (g) => {
      const stone = rgb(0xa79c92);
      g.box(0, -0.3, -0.14, 7.6, 2.95, -0.01, stone);
      for (let t = 0; t < 2.9; t += 0.11)
        for (let u = 0; u < 7.4; u += 0.8) {
          const l = hash2(Math.round(t * 10), Math.round(u * 10), 41);
          g.box(u, t, -0.16, u + 0.78, t + 0.095, -0.13, shade(stone, 0.75 + 0.5 * l), { bottom: true });
        }
      for (const u of [2.1, 5.2]) {
        g.box(u - 1.2, 1.15, -0.2, u + 1.2, 2.35, -0.12, BLACK, { bottom: true });
        g.box(u - 1.1, 1.25, -0.22, u + 1.1, 2.25, -0.19, GLASS, { bottom: true });
        for (const e of [-0.6, 0.4])
          g.box(u + e, 1.45, -0.23, u + e + 0.4, 2, -0.21, WHITE, { bottom: true });
      }
    }),
  ),
  ...run(beside(606, 614, 5), {
    far: all(wall(0.4, 0.25, rgb(0xb6a7a2)), fence(pickets(rgb(0xd5d2ca), 1.5))),
    high: 1.5,
  }),
  // White walls with a gable of bare brick, and birches in front.
  one({ x: -6226.5, z: -2031, angle: course(620) }, (y, p, h) => {
    mass(y, rect(p, -5, -4.5, 5, 4.5), h - 1, h + 5.4, rgb(0xe6e4de), { rim: 0, roof: TILES });
    within(y, { ...p, angle: p.angle + Math.PI / 2 }, h, (g) => {
      saddle(g, 4.5, 5, 5.4, 2.9, 0.5, TILES, BRICK);
      rows(g, 4.5, 5, 5.4, 2.9, 0.5, shade(TILES, 0.8), 0.34);
      for (let t = 5.6; t < 8; t += 0.22)
        for (const s of [1, -1]) {
          const w = 5 * (1 - (t - 5.4) / 2.9);
          g.box(s * 4.5 - 0.01, t, -w, s * 4.5 + 0.01, t + 0.03, w, shade(BRICK, 0.75));
        }
      g.box(-1, 7.6, -0.3, -0.5, 9.2, 0.3, BRICK);
    });
    within(y, p, h, (g) => {
      for (const [u, t] of [
        [-2.4, 3.4],
        [1.6, 3.4],
        [-2.6, 0.9],
        [2.2, 0.9],
      ] as const)
        pane(g, u, t, 4.5, 1.5, 1.3, 1);
      g.box(-0.4, 3.2, 4.5, 0.4, 3.75, 4.8, WHITE, { bottom: true });
      for (const u of [-3, 0, 3]) pane(g, u, 3.4, -4.5, 1.4, 1.3, -1);
    });
    stop(y, p, -5, -4.5, 5, 4.5, h - 2, h + 7);
  }),
  // A roof of sheet over the cars, bent down at its edge, before a low house.
  one(spot(650.5, 10.4), (y, p, h) => {
    within(y, p, h, (g) => {
      const c = rgb(0x9aa09f);
      slab(
        g,
        [
          [-9.4, 3.2, 4.4],
          [9.4, 3.2, 4.4],
          [9.4, 2.95, -4.2],
          [-9.4, 2.95, -4.2],
        ],
        0.08,
        c,
      );
      slab(
        g,
        [
          [-9.4, 2.95, -4.2],
          [9.4, 2.95, -4.2],
          [9.4, 2.55, -4.9],
          [-9.4, 2.55, -4.9],
        ],
        0.08,
        shade(c, 0.9),
      );
      for (let u = -9.2; u < 9.4; u += 0.6) rod(g, [u, 2.97, -4.2], [u, 3.22, 4.4], 0.025, shade(c, 0.75));
      for (const u of [-9, -4.5, 0, 4.5, 9]) {
        g.beam([u, -0.2, -4.1], [u, 2.95, -4.1], 0.06, RUST);
        g.beam([u, 2.86, -4.2], [u, 3.1, 4.3], 0.05, RUST);
      }
      g.box(-9.4, 0, 4.2, 9.4, 3, 4.4, BLOCKS);
      g.box(-9.4, 0, -3, -9.2, 2.9, 4.4, shade(BLOCKS, 0.9));
    });
    for (const u of [-9, -4.5, 0, 4.5, 9]) stop(y, p, u - 0.08, -4.2, u + 0.08, -4, h - 1, h + 3);
    stop(y, p, -9.4, 4.2, 9.4, 4.4, h - 1, h + 3);
  }),
  // Milk, pies, and a gable of dark wood on posts.
  one(spot(701.4, -11.4), (y, p, h) => {
    const wood = rgb(0x4a372c);
    mass(y, rect(p, -4.3, -3.4, 4.3, 2), h - 1, h + 2.9, rgb(0x8f7a5f), { rim: 0, roof: wood });
    within(y, { ...p, angle: p.angle + Math.PI / 2 }, h, (g) => {
      saddle(g, 3.6, 4.4, 2.95, 1.75, 0.7, rgb(0x55504c), wood);
      for (let v = -4.2; v < 4.3; v += 0.3)
        g.box(3.6, 2.9, v - 0.015, 3.63, 2.95 + 1.75 * (1 - Math.abs(v) / 4.4), v + 0.015, shade(wood, 0.6));
    });
    within(y, p, h, (g) => {
      const f = 3.4;
      g.box(-4.3, 0, 2, 4.3, 0.85, f, rgb(0xb59a6c));
      for (let t = 0.12; t < 0.85; t += 0.14) g.box(-4.31, t, 2, 4.31, t + 0.015, f + 0.012, rgb(0x8f774f));
      g.box(-4.3, 0.85, 2, 4.3, 2.9, f - 0.05, GLASS);
      for (const u of [-4.25, -2.9, -1.55, -0.2, 1.3, 2.8, 4.25])
        g.box(u - 0.07, 0, f - 0.1, u + 0.07, 2.95, f + 0.06, wood);
      g.box(-4.3, 2.7, f - 0.1, 4.3, 2.95, f + 0.06, wood);
      // Pies and rolls in the window, as big as wheels.
      const food = [rgb(0xd9a25a), rgb(0xc9503a), rgb(0xe8c98a), rgb(0xb9713c), rgb(0xe2b04c)];
      for (let i = 0; i < 5; i++) {
        const u = [-3.6, -2.2, 0.55, 2.05, 3.5][i]!;
        g.box(u - 0.55, 1.75, f - 0.04, u + 0.55, 2.65, f + 0.01, rgb(0xefe3cf), { bottom: true });
        for (let k = 0; k < 5; k++)
          disc(
            g,
            u - 0.36 + 0.18 * k,
            2.2 + 0.24 * Math.sin(k * 2.4 + i),
            f + 0.02 + k * 0.002,
            0.17,
            food[(k + i) % 5]!,
            10,
          );
      }
      g.box(-1.5, 0, f - 0.02, -0.25, 2.3, f + 0.03, rgb(0x3a241c));
      g.box(-1.3, 1, f + 0.02, -0.45, 2.1, f + 0.04, GLASS);
      for (const u of [-4.6, 4.6]) g.beam([u, -0.2, 4], [u, 2.8, 4], 0.05, wood);
    });
    const g = y.solid;
    const [x, z] = from(p, 0, 3.62);
    board(g, { ...p, x, z }, h + 3.05, 3.1, 0.95, rgb(0xd8cdb4), [
      ['МЛЕЧЕН РЕСТОРАН', rgb(0xc8542e), 1],
      ['ВКУСНО', RED, 1.1],
    ]);
    words(
      g,
      { ...p, x: from(p, 1.3, 3.4)[0], z: from(p, 1.3, 3.4)[1] },
      h + 1.25,
      1.9,
      0.42,
      [['БУРЕК', RED, 1]],
      0.05,
    );
    words(
      g,
      { ...p, x: from(p, 3.1, 3.4)[0], z: from(p, 3.1, 3.4)[1] },
      h + 1.25,
      1.9,
      0.42,
      [['ПЕЧИВА', YELLOW, 1]],
      0.05,
    );
    stop(y, p, -4.3, -3.4, 4.3, 3.4, h - 2, h + 4);
  }),
  ...run(beside(696.5, 700, -5.9), { far: fence(POSTS(rgb(0x8f8a7c), 1.1, 1.6, 0.05, [1.05, 0.6, 0.2])) }),
  // The wall with the name of the lane, and the number of somebody who digs.
  ...run(beside(708.6, 715, -5.1), { far: wall(2.05, 0.22, rgb(0xb3aba0)), high: 2 }),
  one(spot(712, -4.96), (y, p, h) => {
    board(y.solid, { ...p, x: from(p, -2.2, 0)[0], z: from(p, -2.2, 0)[1] }, h + 1.45, 0.75, 0.42, BLUE, [
      ['УЛИЦА', WHITE, 1],
      ['15', WHITE, 1],
    ]);
    words(
      y.solid,
      { ...p, x: from(p, 0.7, 0)[0], z: from(p, 0.7, 0)[1] },
      h + 0.45,
      3.6,
      1.1,
      [
        ['СЕПРОКОПА', WHITE, 1],
        ['078231537', WHITE, 1],
      ],
      0.02,
    );
    within(y, p, h, (g) => g.box(-3.5, 0, -0.3, -3, 2.1, 0.08, BRICK));
  }),
  // Rust, then sheds of whatever there was.
  ...run(beside(738.6, 747.4, -5), {
    far: all(
      sheet(0.95, rgb(0x6b3b2c), 0.16, 0.06),
      fence(POSTS(rgb(0x5a3226), 1.7, 2.2, 0.05, [1.65, 1.3])),
    ),
    near: mesh(1.65, 0.3, rgb(0x5a3226), 0.95),
    high: 1.7,
  }),
  one(spot(751.6, -7), (y, p, h) => {
    hut(y, p, h, { long: 2.7, wide: 1.9, high: 3, wall: rgb(0x7f8584), roof: rgb(0x8f8c84) });
    within(y, p, h, (g) => {
      for (let u = -2.6; u < 2.7; u += 0.24) g.box(u - 0.03, 0, 1.9, u + 0.03, 3, 1.94, rgb(0x6a706f));
      g.box(1.2, 0, 1.9, 2.5, 2.2, 1.97, rgb(0xa9aca8));
    });
  }),
  one(spot(756, -7.4), (y, p, h) => {
    hut(y, p, h, { long: 1.6, wide: 1.9, high: 3.7, wall: rgb(0xa07a52), roof: rgb(0x8f8c84) });
    within(y, p, h, (g) => {
      for (let u = -1.5; u < 1.6; u += 0.2) g.box(u - 0.01, 0, 1.9, u + 0.01, 3.7, 1.93, rgb(0x6f5234));
    });
  }),
  ...run(beside(768.6, 780.4, -5.1), { far: wall(2, 0.24, rgb(0xb5afa5)), high: 2 }),
  one(spot(774.5, -4.96), (y, p, h) => {
    const g = y.solid;
    within(y, p, h, () => {
      for (let t = 0.22; t < 2; t += 0.22)
        g.box(-5.8, t, 0, 5.8, t + 0.018, 0.02, rgb(0x827c72), { bottom: true });
      for (let t = 0; t < 9; t++)
        for (let u = -5.6 + (t % 2) * 0.22; u < 5.8; u += 0.44)
          g.box(u, t * 0.22, 0, u + 0.015, t * 0.22 + 0.22, 0.02, rgb(0x827c72));
      tube(
        g,
        [
          [-5.4, 1.5, 0.05],
          [-4.7, 1.75, 0.05],
          [-4, 1.4, 0.05],
          [-4.6, 1, 0.05],
          [-5.2, 0.7, 0.05],
        ],
        0.08,
        BLACK,
      );
      tube(
        g,
        [
          [-5.2, 1.3, 0.06],
          [-4.6, 1.3, 0.06],
          [-4.3, 0.9, 0.06],
        ],
        0.06,
        RED,
      );
      g.box(5.1, 0, -0.35, 5.8, 2.5, 0.1, rgb(0xdcd8ce));
    });
    words(
      g,
      { ...p, x: from(p, 1, 0)[0], z: from(p, 1, 0)[1] },
      h + 0.9,
      5,
      0.55,
      [['STOP PARKING', rgb(0x7c2b27), 1]],
      0.04,
    );
  }),
  // The other one for milk and pies: tables under white cloth.
  one(spot(793.4, -5.75), (y, p, h) => {
    within(y, p, h, (g) => {
      const c = rgb(0xe9e6e2);
      const [L, W] = [6.2, 1.75];
      slab(
        g,
        [
          [-L, 2.35, W],
          [L, 2.35, W],
          [L, 3.1, -W],
          [-L, 3.1, -W],
        ],
        0.04,
        c,
      );
      g.box(-L, 1.95, W - 0.02, L, 2.33, W + 0.02, c, { bottom: true });
      for (const u of [-L, -2, 2, L])
        for (const v of [-W, W - 0.05]) g.beam([u, -0.1, v], [u, v > 0 ? 2.3 : 3, v], 0.04, IRON);
      for (let i = 0; i < 5; i++) {
        const u = -4.9 + i * 2.4;
        g.box(u - 0.4, 0.7, -0.6, u + 0.4, 0.75, 0.2, rgb(0x4c3b30), { bottom: true });
        g.beam([u, 0, -0.2], [u, 0.7, -0.2], 0.04, IRON);
        for (const e of [-0.65, 0.65]) {
          g.box(u + e - 0.2, 0.42, -0.4, u + e + 0.2, 0.46, 0, rgb(0x3a3230), { bottom: true });
          g.box(u + e * 1.3 - 0.02, 0, -0.4, u + e * 1.3 + 0.02, 0.9, 0, rgb(0x3a3230));
        }
      }
      for (const u of [1.6, 3.6]) g.beam([u, 3, -0.6], [u, 4.6, -0.6], 0.035, STEEL);
    });
    const g = y.solid;
    words(
      g,
      { ...p, x: from(p, -3.2, 1.77)[0], z: from(p, -3.2, 1.77)[1] },
      h + 1.95,
      5,
      0.38,
      [['КАЈ ЦЕЛЕ', RED, 1]],
      0.01,
    );
    words(
      g,
      { ...p, x: from(p, 3, 1.77)[0], z: from(p, 3, 1.77)[1] },
      h + 1.98,
      5.6,
      0.32,
      [['МЛЕЧЕН РЕСТОРАН', rgb(0x7d3a5e), 1]],
      0.01,
    );
    board(
      g,
      { ...spot(796, -6.4, 90) },
      h + 3.7,
      2,
      1,
      WHITE,
      [
        ['МЛЕЧЕН РЕСТОРАН', RED, 0.6],
        ['КАЈ ЦЕЛЕ', BLUE, 1],
      ],
      true,
      RED,
    );
    for (const u of [-6.2, -2, 2, 6.2]) stop(y, p, u - 0.05, 1.65, u + 0.05, 1.75, h - 1, h + 2.3);
    stop(y, p, -6.2, -1.8, 6.2, -1.7, h - 1, h + 3);
  }),
];

// --- The flats ------------------------------------------------------------------------------

const LAWNS: readonly Monument[] = [
  ...run(beside(842, 866, -5.1), {
    far: all(wall(0.35, 0.22, CONCRETE), fence(pickets(rgb(0x47604f), 1.55))),
    high: 1.55,
  }),
  one(spot(840.8, -5.1), (y, p, h) => {
    within(y, p, h, (g) => g.box(-0.4, -0.5, -0.4, 0.4, 2.1, 0.4, CONCRETE));
    stop(y, p, -0.4, -0.4, 0.4, 0.4, h - 1, h + 2);
  }),
  one(spot(866.6, -5.1, 90), (y, p, h) => {
    within(y, p, h, (g) => g.box(-0.3, -0.5, -0.3, 0.3, 2.5, 0.3, CONCRETE));
    board(
      y.solid,
      p,
      h + 2.5,
      1.3,
      0.75,
      BLUE,
      [
        ['ИЛИНДЕН', WHITE, 1],
        ['ДООЕЛ', WHITE, 1],
      ],
      true,
      WHITE,
    );
    stop(y, p, -0.3, -0.3, 0.3, 0.3, h - 1, h + 2.5);
  }),
  // The transformer by the stop, white under a red roof, its doors full of holes.
  one(spot(840.5, 10.2), (y, p, h) => {
    hut(y, p, h, { long: 3.6, wide: 2, high: 2.8, wall: rgb(0xcfc8bb), roof: rgb(0xa53a34), over: 0.4 });
    within(y, p, h, (g) => {
      for (const u of [-2.3, -0.9, 0.5, 2.4]) {
        g.box(u - 0.6, 0.2, -2.05, u + 0.6, 2.3, -1.99, rgb(0x8f8375));
        for (let t = 0.35; t < 2.2; t += 0.2)
          for (let k = 0; k < 5; k++)
            g.box(u - 0.5 + k * 0.22, t, -2.07, u - 0.38 + k * 0.22, t + 0.1, -2.04, rgb(0x5b5148), {
              bottom: true,
            });
      }
      tube(
        g,
        [
          [1.9, 0.8, -2.1],
          [2.1, 1.2, -2.1],
          [2.4, 0.8, -2.1],
          [2.7, 1.2, -2.1],
          [3, 0.8, -2.1],
        ],
        0.05,
        rgb(0xd2559a),
      );
    });
  }),
  one(spot(832.6, 11), (y, p, h) => {
    hut(y, p, h, {
      long: 3,
      wide: 1.8,
      high: 1.9,
      wall: shade(CONCRETE, 0.95),
      roof: shade(CONCRETE, 0.8),
      over: 0.1,
    });
    within(y, p, h, (g) => {
      for (const [a, c] of [
        [-1.8, 0xd2559a],
        [0, 0x3a3a3c],
        [1.7, 0xd2559a],
      ] as const)
        tube(
          g,
          [
            [a - 0.6, 0.6, -1.84],
            [a - 0.3, 1.2, -1.84],
            [a, 0.6, -1.84],
            [a + 0.3, 1.2, -1.84],
            [a + 0.6, 0.6, -1.84],
          ],
          0.05,
          rgb(c),
        );
    });
  }),
  // A gate under tiles of its own, and iron on both sides of it.
  ...gate(882, 891, -5.1),
  one(spot(895.4, -6.2), (y, p, h) => {
    within(y, p, h, (g) => {
      for (const u of [-3.4, 3.4])
        for (const v of [-0.9, 0.9]) g.box(u - 0.2, -0.4, v - 0.2, u + 0.2, 2.5, v + 0.2, rgb(0xb79a80));
      saddle(g, 3.8, 1.3, 2.5, 0.75, 0.25, TILES, rgb(0xb79a80));
      rows(g, 3.8, 1.3, 2.5, 0.75, 0.25, shade(TILES, 0.8), 0.3);
    });
    for (const u of [-3.4, 3.4]) stop(y, p, u - 0.2, -1.1, u + 0.2, 1.1, h - 1, h + 2.5);
  }),
  ...gate(899.4, 913, -5.1),
  // Green cloth over the cars at the corner.
  one(spot(945.6, -9), (y, p, h) => {
    within(y, p, h, (g) => {
      const c = rgb(0x3f9f7c);
      for (const [a, b] of [
        [-3.4, 0],
        [0, 3.4],
      ] as const) {
        const m = a < 0 ? [2.6, 3] : [3, 2.55];
        slab(
          g,
          [
            [a, m[0]!, 3.2],
            [b, m[1]!, 3.2],
            [b, m[1]! + 0.1, -3.4],
            [a, m[0]! + 0.1, -3.4],
          ],
          0.03,
          c,
        );
      }
      for (const u of [-3.3, 0, 3.3])
        for (const v of [-3.3, 3.1]) g.beam([u, -0.2, v], [u, 2.7, v], 0.035, RUST);
    });
    for (const u of [-3.3, 0, 3.3]) stop(y, p, u - 0.05, 3, u + 0.05, 3.2, h - 1, h + 2.6);
  }),
  ...gate(943, 949, -5.3, IRON, 1.25),
];

// --- The school -----------------------------------------------------------------------------

/** Where the path to its door is. */
const DOOR = 996.4;
const [PALE, FADED, WORN] = [rgb(0xbfbdb2), rgb(0x8f3a31), rgb(0xc29a38)];
const COLOURS = [PALE, PALE, FADED, WORN, PALE, shade(PALE, 0.9), WORN, PALE] as const;

const boards: Monument[] = [];
for (let s = 952, i = 0; s < 1063; i++) {
  // Gaps for the path to the door, and nothing where a lane comes in.
  if (s >= DOOR - 6 && s < DOOR + 6) {
    s = DOOR + 6;
    continue;
  }
  const end = Math.min(1064, s + 4.6, s < DOOR ? DOOR - 6 : 1e9);
  boards.push(
    ...run(beside(s, end - 0.12, -7), {
      far: all(
        wall(0.28, 0.25, CONCRETE),
        fence({
          ...POSTS(shade(COLOURS[i % 8]!, 0.85), 1.35, 2.2, 0.035),
          rails: [
            [0.55, 0.03],
            [1.15, 0.03],
          ],
        }),
      ),
      near: fence(pickets(COLOURS[i % 8]!, 1.35)),
      high: 1.35,
    }),
  );
  s = end;
}

const tub = (s: number, v: number, c: Rgb): Monument =>
  one(spot(s, v), (y, p, h) => {
    within(y, p, h, (g) => {
      g.box(-0.62, 0.15, -0.45, 0.62, 1.1, 0.45, c, { base: shade(c, 0.75), bottom: true });
      g.box(-0.68, 1.1, -0.52, 0.68, 1.3, 0.5, shade(c, 1.12), { bottom: true });
    });
    stop(y, p, -0.65, -0.5, 0.65, 0.5, h - 1, h + 1.3);
  });

const SCHOOL: readonly Monument[] = [
  one(spot(951.5, 0), (y) => {
    const g = y.solid;
    g.reset();
    painted(g, y.lie, 950.2, 1.5, 'ШКОЛО', 2.6, 3.6);
    const at = (s: number, v: number): P3 => {
      const [x, z] = on(s, v);
      return [x, y.lie.height(x, z) + 0.075, z];
    };
    const line = (s0: number, v0: number, s1: number, v1: number): void =>
      g.quad(at(s0, v0 - 0.07), at(s0, v0 + 0.07), at(s1, v1 + 0.07), at(s1, v1 - 0.07), PAINT);
    // A lane of crosses before the zebra: here nobody stops.
    line(945.4, 0.1, 958, 0.1);
    line(945.4, 2.8, 958, 2.8);
    for (const s of [945.6, 954.6]) {
      line(s, 0.2, s + 3.2, 2.7);
      line(s, 2.7, s + 3.2, 0.2);
    }
  }),
  // Rubber to slow one down.
  ...[974, 1024].map((s) =>
    one(spot(s, 0), (y, p, h) =>
      within(y, p, h + 0.05, (g) => {
        for (const v of [-1.5, 1.5]) {
          const c = rgb(0x7c5049);
          slab(
            g,
            [
              [-0.9, 0.05, v + 0.9],
              [0.9, 0.05, v + 0.9],
              [0.9, 0.05, v - 0.9],
              [-0.9, 0.05, v - 0.9],
            ],
            0.05,
            c,
          );
          for (const u of [-0.5, 0, 0.5]) g.box(u - 0.1, 0.05, v - 0.7, u + 0.1, 0.054, v - 0.45, WHITE);
        }
      }),
    ),
  ),
  ...boards,
  tub(DOOR - 7.2, -8.3, rgb(0x2f6b48)),
  tub(DOOR - 8.8, -8.3, rgb(0x2f6b48)),
  tub(DOOR - 10.4, -8.3, rgb(0x2a5f43)),
  tub(DOOR + 7, -8.3, YELLOW),
  tub(DOOR + 8.7, -8.3, rgb(0x2f8a4c)),
  tub(DOOR + 10.4, -8.3, rgb(0x5a4a8a)),
  // The door: glass between white bars, and the name on red above it.
  one(spot(DOOR + 0.4, -33.6), (y, p, h) => {
    mass(y, rect(p, -5, -2.2, 5, 1.6), h - 1, h + 7.4, rgb(0xd7c9b4), {
      rim: 0.35,
      roof: rgb(0x8c8a84),
      ledge: rgb(0x6f8f80),
    });
    within(y, p, h, (g) => {
      const f = 1.6;
      g.box(-5.1, 0, f, 5.1, 0.18, f + 2.2, CONCRETE);
      g.box(-5.1, 0.18, f, 5.1, 0.36, f + 1.6, CONCRETE);
      g.box(-5.15, 3.15, f, 5.15, 4.05, f + 0.35, RED, { bottom: true });
      g.box(-2.8, 0.36, f, 2.9, 3.15, f + 0.06, GLASS);
      for (const u of [-2.8, -1.6, -0.5, 0.6, 1.7, 2.9])
        g.box(u - 0.05, 0.36, f, u + 0.05, 3.15, f + 0.12, WHITE);
      for (const t of [0.36, 2.35, 3.05]) g.box(-2.8, t, f, 2.9, t + 0.1, f + 0.11, WHITE, { bottom: true });
      for (let i = 0; i < 4; i++)
        g.box(
          -1.5 + i * 0.95,
          2.5,
          f + 0.06,
          -0.8 + i * 0.95,
          2.95,
          f + 0.08,
          [RED, YELLOW, BLUE, rgb(0x3f9f7c)][i]!,
        );
      for (const u of [-3.6, -1.2, 1.2, 3.6]) pane(g, u, 4.75, f, 1.9, 1.7, 1);
    });
    const [x, z] = from(p, 0.8, 1.98);
    board(y.solid, { ...p, x, z }, h + 3.2, 5.2, 0.8, rgb(0xe9e3dc), [
      ['ОСНОВНО УЧИЛИШТЕ', BLACK, 0.6],
      ['СТРАШО ПИНЏУР', RED, 1],
    ]);
    stop(y, p, -5, -2.2, 5, 1.6, h - 2, h + 7.5);
  }),
  // By the lot: doors again, and a playground in the wood.
  one(spot(977.5, 5.5, 96), (y, p, h) => {
    within(y, p, h, (g) => {
      for (const u of [-1.2, 1.2]) g.cylinder(u, -0.3, 0, 0.07, 6.6, 0.07, 7, STEEL);
    });
    board(
      y.solid,
      p,
      h + 5.3,
      2.3,
      1.25,
      WHITE,
      [
        ['CERTUS', BLACK, 1.1],
        ['078 320 340', BLACK, 1],
      ],
      true,
      rgb(0x2f6b48),
    );
    board(
      y.solid,
      p,
      h + 3.9,
      2.3,
      1.3,
      rgb(0xe9ebe0),
      [
        ['WOODLAND', rgb(0x5f8f3c), 1.1],
        ['PLAYGROUND', rgb(0xc9803a), 0.9],
        ['071 270 612', BLACK, 0.6],
      ],
      true,
      rgb(0x2f6b48),
    );
    stop(y, p, -1.3, -0.1, 1.3, 0.1, h - 1, h + 6);
  }),
  // The yard of the church: slabs of concrete between posts, with what the neighbours have to say.
  ...run(beside(1006, 1041, 5.4), {
    far: all(wall(1.95, 0.1, rgb(0x9f978a)), fence({ ...POSTS(shade(CONCRETE, 0.9), 2.1, 2, 0.09) })),
    near: (g, lie, line) => {
      for (const t of [0.65, 1.3]) {
        const [a, b] = [line[0]!, line.at(-1)!];
        g.beam(
          [a[0], lie.height(a[0], a[1]) + t, a[1]],
          [b[0], lie.height(b[0], b[1]) + t, b[1]],
          0.06,
          rgb(0x8a8276),
        );
      }
    },
    high: 2,
  }),
  ...(
    [
      [1010, 'КЕНА', RED, 3.6, 1.2],
      [1016.5, 'ELENA LUKA', BLACK, 3.2, 0.55],
      [1022.5, 'ВЛАДО', BLACK, 2.6, 0.5],
      [1029, 'ЕЦЕРИ', rgb(0x6d2623), 4, 1.1],
      [1036, 'ДАМЕ ГРУЕВ', BLACK, 3.4, 0.6],
    ] as const
  ).map(([s, text, c, wide, high]) =>
    one(spot(s, 5.26, 180), (y, p, h) => words(y.solid, p, h + 0.55, wide, high, [[text, c, 1]], 0.03)),
  ),
  ...run(beside(1043, 1064, 5.4), { far: fence(pickets(rgb(0xdad7c8), 1)), high: 1 }),
  one(spot(1034, 7, 100), (y, p, h) => {
    within(y, p, h, (g) => g.cylinder(0, -0.3, 0, 0.07, 5, 0.07, 6, STEEL));
    board(y.solid, p, h + 3.7, 2.6, 0.85, RED, [['KAM MARKET', WHITE, 1]], true);
  }),
  // The house beyond the lights has a white porch two storeys high.
  one({ x: -6512.4, z: -2390.8, angle: Math.atan2(-2387.2 + 2395.6, -6517.1 + 6508.9) }, (y, p, h) => {
    within(y, p, h, (g) => {
      const c = rgb(0xece9e2);
      {
        const v = -1.7;
        for (let i = 0; i < 5; i++) {
          const u = -5.6 + i * 2.8;
          g.cylinder(u, -0.2, v, 0.17, 5.9, 0.14, 8, c);
          y.block(from(p, u, v)[0], from(p, u, v)[1], 0.16, 0.16, 0, h - 1, h + 6, false);
        }
        g.box(-5.8, 2.9, v - 0.2, 5.8, 3.1, 0, c, { bottom: true });
        g.box(-5.8, 5.85, v - 0.2, 5.8, 6.15, 0, c, { bottom: true });
        for (let u = -5.6; u <= 5.6; u += 0.28) g.box(u - 0.03, 3.1, v - 0.03, u + 0.03, 3.95, v + 0.03, c);
        g.box(-5.7, 3.95, v - 0.05, 5.7, 4.05, v + 0.05, c, { bottom: true });
      }
    });
  }),
];

// --- The church -----------------------------------------------------------------------------

/** An opening with a round head in a wall that looks along v, to the side `s`: its edge pale, and dark inside. */
function arch(
  g: GeoBuilder,
  u: number,
  y: number,
  v: number,
  w: number,
  h: number,
  s: number,
  rim = RAW,
): void {
  const half = (o: number, d: number, c: Rgb): void => {
    const r = w / 2 + o;
    const z = v + s * d;
    const n = 8;
    const at = (k: number): P3 => [
      u + Math.cos((k / n) * Math.PI) * r,
      y + h - w / 2 + Math.sin((k / n) * Math.PI) * r,
      z,
    ];
    const [a, b, m]: P3[] = [
      [u - r, y - o, z],
      [u + r, y - o, z],
      [u, y + h - w / 2, z],
    ];
    if (s > 0) g.quad(a!, b!, at(0), at(n), c);
    else g.quad(b!, a!, at(n), at(0), c);
    for (let k = 0; k < n; k++)
      if (s > 0) g.tri(m!, at(k), at(k + 1), c);
      else g.tri(m!, at(k + 1), at(k), c);
  };
  half(0.14, 0.03, rim);
  half(0, 0.05, rgb(0x2b2826));
}

/** Eight walls with a window in each, and a roof of copper: over the crossing, and on top of the tower. */
function lantern(
  y: Yard,
  p: Spot,
  u: number,
  v: number,
  y0: number,
  y1: number,
  r: number,
  open: boolean,
): void {
  const [x, z] = from(p, u, v);
  const eight = (k: number): ReturnType<typeof round> => round(p, u, v, r * k, 8, Math.PI / 8);
  if (!open) mass(y, eight(1), y0, y1, RAW, { rim: 0, roof: RAW });
  const g = y.solid;
  for (let i = 0; i < 8; i++) {
    const a = p.angle + (i / 8) * Math.PI * 2;
    if (open) {
      const c = a + Math.PI / 8;
      g.reset();
      g.cylinder(x + Math.cos(c) * r * 0.9, y0, z + Math.sin(c) * r * 0.9, r * 0.13, y1, r * 0.13, 8, RAW, {
        cap: false,
      });
    } else
      within(y, { x, z, angle: a - Math.PI / 2 }, 0, (q) =>
        arch(
          q,
          0,
          y0 + (y1 - y0) * 0.22,
          r * Math.cos(Math.PI / 8),
          r * 0.34,
          (y1 - y0) * 0.66,
          1,
          shade(RAW, 1.1),
        ),
      );
  }
  mass(y, eight(1.1), y1, y1 + r * 0.12, shade(RAW, 1.05), { rim: 0, roof: COPPER });
  g.reset();
  g.cylinder(x, y1 + r * 0.12, z, r * 1.16, y1 + r * 0.34, r * 0.98, 16, COPPER, { cap: false });
  y.dome(x, y1 + r * 0.32, z, r * 0.98, COPPER, 0.72, 16);
  const tip = y1 + r * 1.02;
  g.cylinder(x, tip - 0.1, z, 0.12, tip + 0.4, 0.05, 8, COPPER);
  y.cross(x, tip + 0.35, z, r > 2.4 ? 1.6 : 1.3, p.angle, rgb(0x4a4642));
}

/** The church of the quarter: concrete and brick, as the builders have left it, under roofs of copper. */
const church: Builder = (y, plot) => {
  const h = plot.high;
  const low = plot.low - 1;
  const p: Spot = { x: -6435.4, z: -2379.4, angle: -42 * deg };
  const wallAt = (u0: number, v0: number, u1: number, v1: number, top: number, c = RAW): void => {
    mass(y, rect(p, u0, v0, u1, v1), low, top, c, { rim: 0, roof: COPPER });
    stop(y, p, u0, v0, u1, v1, low - 2, top);
  };
  // A low ring of aisles, and out of it the arms of a cross with a gable at each end.
  wallAt(-9, -7, 8, 7, h + 4.6);
  wallAt(-10, -3.6, 9, 3.6, h + 7.4, BRICK);
  wallAt(-3.6, -8, 3.6, 8, h + 7.4, BRICK);
  mass(y, round(p, 9, 0, 3, 12), low, h + 5.4, BRICK, { rim: 0.2, roof: COPPER, ledge: RAW });
  within(y, p, h, (g) => {
    // The aisles are roofed towards the middle.
    for (const s of [1, -1])
      for (const [a, b] of [
        [-9.5, -3.6],
        [3.6, 8.5],
      ] as const) {
        const q: [P3, P3, P3, P3] =
          s > 0
            ? [
                [a, 4.5, 7.6],
                [b, 4.5, 7.6],
                [b, 6.2, 3.6],
                [a, 6.2, 3.6],
              ]
            : [
                [b, 4.5, -7.6],
                [a, 4.5, -7.6],
                [a, 6.2, -3.6],
                [b, 6.2, -3.6],
              ];
        slab(g, q, 0.18, COPPER, RAW);
      }
    saddle(g, 9.8, 3.6, 7.4, 2.1, 0.55, COPPER, BRICK);
  });
  within(y, { ...p, angle: p.angle + Math.PI / 2 }, h, (g) =>
    saddle(g, 8, 3.6, 7.4, 2.1, 0.55, COPPER, BRICK),
  );
  // Ribs of concrete round every gable, and windows with round heads.
  for (const [turn, far] of [
    [0, 8],
    [180, 8],
    [90, 10],
    [270, 9],
  ] as const)
    within(y, { ...p, angle: p.angle + turn * deg }, h, (g) => {
      const v = far + 0.02;
      for (const u of [-3.4, 3.4]) g.box(u - 0.28, -0.5, v - 0.2, u + 0.28, 7.5, v + 0.14, RAW);
      g.box(-3.7, 4.5, v - 0.2, 3.7, 4.9, v + 0.16, RAW, { bottom: true });
      g.box(-3.7, 7.1, v - 0.2, 3.7, 7.45, v + 0.16, RAW, { bottom: true });
      for (const s of [1, -1]) g.beam([s * 3.9, 7.35, v + 0.1], [0, 9.65, v + 0.1], 0.2, RAW);
      if (far === 9) return;
      arch(g, 0, 5.2, v, 1.1, 3.3, 1, shade(RAW, 1.1));
      for (const u of [-1.9, 1.9]) arch(g, u, 5.1, v, 0.8, 1.7, 1, shade(RAW, 1.1));
      if (far === 10) {
        g.box(-1, 0, v, 1, 3, v + 0.1, TIMBER);
        arch(g, 0, 3, v + 0.02, 1.6, 1.4, 1);
      } else for (const u of [-1.7, 0, 1.7]) arch(g, u, 1.4, v, 0.8, 2.4, 1, shade(RAW, 1.1));
    });
  within(y, p, h, (g) => {
    for (const s of [1, -1])
      for (const u of [-7.6, -5.4, 5.6]) {
        arch(g, u, 1.3, 7 * s, 0.9, 2.3, s);
        g.box(u - 1.25, -0.4, 7 * s - 0.12, u - 0.95, 4.5, 7 * s + 0.12, shade(RAW, 0.9));
      }
  });
  mass(y, rect(p, -3.3, -3.3, 3.3, 3.3), h + 7, h + 9.9, RAW, { rim: 0, roof: COPPER });
  lantern(y, p, 0, 0, h + 9.6, h + 13.4, 3.25, false);

  // The tower stands by itself: a wide foot with a skirt of copper, a tall shaft, and bells between columns.
  const [tu, tv] = [-11, -12.2];
  const box = (r: number, y0: number, y1: number, c: Rgb): void =>
    mass(y, rect(p, tu - r, tv - r, tu + r, tv + r), y0, y1, c, { rim: 0, roof: c });
  box(2.75, low, h + 5.6, RAW);
  const [tx, tz] = from(p, tu, tv);
  const t: Spot = { x: tx, z: tz, angle: p.angle };
  const skirt = (y0: number, y1: number, a: number, b: number): void =>
    within(y, t, 0, (g) => {
      const at = (i: number, r: number, up: number): P3 => {
        const [cu, cv] = [
          [-1, 1],
          [1, 1],
          [1, -1],
          [-1, -1],
        ][i % 4]!;
        return [cu! * r, up, cv! * r];
      };
      for (let i = 0; i < 4; i++) {
        g.quad(at(i, a, y0), at(i + 1, a, y0), at(i + 1, b, y1), at(i, b, y1), COPPER);
        g.quad(at(i + 1, a, y0), at(i, a, y0), at(i, b, y0), at(i + 1, b, y0), shade(RAW, 0.7));
      }
    });
  box(2.95, h + 5.3, h + 5.65, shade(RAW, 1.08));
  skirt(h + 5.65, h + 6.9, 3.35, 2.1);
  box(2.1, h + 5.6, h + 17, RAW);
  box(2.4, h + 16.8, h + 17.2, shade(RAW, 1.08));
  skirt(h + 17.2, h + 17.9, 2.75, 1.9);
  for (let i = 0; i < 4; i++)
    within(y, { ...t, angle: t.angle + i * 90 * deg }, h, (g) => {
      for (const u of [-1.95, 1.95]) g.box(u - 0.2, 6.2, 1.9, u + 0.2, 16.8, 2.2, shade(RAW, 1.05));
      for (const f of [7.6, 10.7, 13.8])
        for (const u of f > 13 ? [-0.65, 0.65] : [0]) arch(g, u, f, 2.1, 0.62, 1.7, 1, shade(RAW, 1.08));
      for (const u of [-1.2, 1.2]) arch(g, u, 1.6, 2.75, 0.8, 2, 1, shade(RAW, 1.08));
    });
  lantern(y, t, 0, 0, h + 17.6, h + 20.4, 2, true);
  stop(y, t, -2.75, -2.75, 2.75, 2.75, low - 2, h + 18);
};

/** The church by its number on the map. */
export const GEROV: Partial<Record<number, Builder>> = { 140: church };

/** Everything along the street that stands by itself. */
export const LUKA_GEROV: readonly Monument[] = [
  ...BOULEVARD,
  ...ROUNDABOUT,
  ...CORNER,
  ...OVERPASS,
  ...FOOT,
  ...GARDENS,
  ...LAWNS,
  ...SCHOOL,
];
