/**
 * What one sees of the zoo from the car park on Ilinden, after Street View of May 2025: the house over the gate with
 * its sign, the museum of natural history with two paintings on its boxes, the giraffe, the walls to both sides, and
 * the car park itself. `u` runs along the front to the right as one looks at it, from the corner where the two houses
 * meet, and `v` out to the street.
 */
import { hash2 } from '../core/math';
import { type GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';
import { clump, set } from './kit';
import { Lay } from './lie';
import { type Builder, from, mass, onWalls, type Spot, stop, within } from './masonry';
import type { Monument } from './monuments';
import { shelf, walls, type Yard } from './raise';
import { long, signOn } from './signs';
import { PLANTED, Stripe, ThingKind, type Tile } from './tile';

type P2 = readonly [number, number];

export const FRONT: Spot = { x: -1336.7, z: -976.4, angle: 0.6004 };

const CREAM = rgb(0xe9e3d3);
const CONCRETE = rgb(0xc3b596);
const PEBBLES = rgb(0x9d8b70);
const RAW = rgb(0xa39a87);
const BRICK = rgb(0x704034);
const RUST = rgb(0x86352a);
const DARK = rgb(0x33363a);
const FASCIA = rgb(0x74777a);
const PANE = rgb(0x5b7482);
const GLASS = rgb(0x2b3338);
const TAR = rgb(0x807c74);
const WHITE = rgb(0xf4f3ee);
const PINK = rgb(0xe4406a);
const NAVY = rgb(0x262e5c);
const STEEL = rgb(0x9da3a6);
const LEAF = rgb(0x4c7a34);
const TUB = rgb(0xd8bc78);
const HEDGE = rgb(0x5c8a35);

const count = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/** A flat shape that looks to `v`, without hollows as seen from its middle. */
function flat(g: GeoBuilder, points: readonly P2[], v: number, c: Rgb): void {
  const n = points.length;
  const [mu, mt] = [0, 1].map((k) => points.reduce((s, p) => s + p[k]!, 0) / n) as [number, number];
  let area = 0;
  points.forEach(([a, b], i) => {
    const [p, q] = points[(i + 1) % n]!;
    area += a * q - p * b;
  });
  points.forEach((p, i) => {
    const q = points[(i + 1) % n]!;
    const [a, b] = area > 0 ? [p, q] : [q, p];
    g.tri([mu, mt, v], [a[0], a[1], v], [b[0], b[1], v], c);
  });
}
const oval = (u: number, t: number, a: number, b: number, n = 16, lean = 0): P2[] =>
  count(n).map((i) => {
    const w = (i / n) * Math.PI * 2;
    const [p, q] = [Math.cos(w) * a, Math.sin(w) * b];
    return [u + p * Math.cos(lean) - q * Math.sin(lean), t + p * Math.sin(lean) + q * Math.cos(lean)];
  });
const board = (u0: number, t0: number, u1: number, t1: number): P2[] => [
  [u0, t0],
  [u1, t0],
  [u1, t1],
  [u0, t1],
];
/** The same on the other side of `u`, which keeps two halves of a face alike. */
const mirror = (points: readonly P2[], u: number): P2[] => points.map(([a, b]) => [2 * u - a, b]);

/** Writes on something that looks to the street, from `u` on. */
function say(y: Yard, u: number, h: number, v: number, text: string, dot: number, c: Rgb): number {
  const wide = long(text, dot);
  const [x, z] = from(FRONT, u + wide / 2, v);
  signOn(y.solid, { x, y: h, z, angle: FRONT.angle, out: 0.02 }, text, wide, dot * 9.5, c);
  return u + wide;
}

// ----------------------------------------------------------------------------------------------- the house at the gate

/** The two ways through below the house. Cars get in by the first, and stiles stand in the second. */
export const PASSAGES = [
  [-21.9, -18.5],
  [-18.1, -14.8],
] as const;
const [LEFT, BACK] = [-29.1, -9.6];

/** The sign: acacias with the animals below them, cut out in red and white. */
function emblem(y: Yard, h: number): void {
  const v = 2.3;
  within(y, FRONT, h, (g) => {
    const crowns = [
      [-21.6, 5.35, 0.95, 0.24, -0.12],
      [-20.3, 6.05, 1.75, 0.42, 0.16],
      [-18.9, 6.45, 1.5, 0.36, 0.05],
      [-17.1, 6.35, 1.6, 0.42, -0.1],
      [-16.9, 7.05, 1.05, 0.3, 0.14],
    ] as const;
    const animals: (readonly [number, number, number, number, number])[] = [
      [-21.2, 4.62, 0.42, 0.24, 0],
      [-20.55, 4.6, 0.3, 0.2, 0],
      [-16.65, 4.85, 0.44, 0.3, 0],
      [-15.6, 5, 0.6, 0.4, 0],
      [-15.05, 5.3, 0.3, 0.24, 0],
    ];
    const trunks: (readonly [number, number, number, number])[] = [
      [-20.05, 4.4, -20.5, 5.9],
      [-20.05, 4.8, -19.3, 6.2],
      [-17.75, 4.4, -17.5, 6.1],
      [-17.7, 4.9, -16.6, 6.2],
      [-21.75, 4.4, -21.6, 5.2],
      // Two giraffes, and the trunks of the elephants.
      [-19.15, 4.4, -19.05, 5.35],
      [-18.45, 4.4, -18.6, 5.6],
      [-16.95, 4.4, -16.95, 4.9],
      [-15.05, 4.5, -14.95, 5.2],
    ];
    flat(g, board(-22.3, 4.15, -14.75, 4.55), v, WHITE);
    for (const [a, b, c, d] of trunks) g.beam([a, b, v - 0.2], [c, d, v - 0.2], 0.17, WHITE);
    for (const [u, t, a, b, l] of [...crowns, ...animals]) {
      flat(g, oval(u, t, a + 0.13, b + 0.13, 18, l), v, WHITE);
      flat(g, oval(u, t, a, b, 18, l), v + 0.03, PINK);
    }
    for (const [a, b, c, d] of trunks) g.beam([a, b, v + 0.02], [c, d, v + 0.02], 0.07, PINK);
    for (const [u, t, k] of [
      [-19.12, 4.75, 1],
      [-18.45, 4.85, -1],
    ] as const) {
      flat(g, oval(u, t, 0.26, 0.17, 10, 0.3 * k), v + 0.06, PINK);
      for (const e of [-0.18, 0.18]) g.beam([u + e, 4.3, v], [u + e, t, v], 0.035, PINK);
    }
    for (const [u, t] of [
      [-16.9, 4.75],
      [-16.4, 4.75],
      [-15.95, 4.8],
      [-15.25, 4.8],
    ] as const)
      g.beam([u, 4.3, v], [u, t, v], 0.08, PINK);
    // Letters as thick as a hand.
    g.beam([-18.6, 4.05, v], [-17.35, 4.05, v], 0.15, WHITE);
    g.beam([-17.4, 4.05, v], [-18.55, 3.15, v], 0.16, WHITE);
    g.beam([-18.65, 3.1, v], [-17.3, 3.1, v], 0.15, WHITE);
    for (const u of [-16.55, -15.2]) {
      flat(g, oval(u, 3.58, 0.68, 0.62, 22), v + 0.1, WHITE);
      flat(g, oval(u, 3.58, 0.3, 0.27, 16), v + 0.12, FASCIA);
    }
  });
  for (const e of [0, 0.035]) say(y, -22.1 + e, h + 2.98, v + 0.02 + e, 'SKOPJE', 0.092, WHITE);
}

/** Glass below a roof of grey sheets, brick beside it, and windows between fins of pale concrete above. */
export const zooHouse: Builder = (y, p) => {
  const h = p.high + 0.05;
  const [first, top] = [h + 3.1, h + 7.3];
  mass(y, p.rings, first, top, CREAM, { roof: TAR, rim: 0 });
  y.cap(p.rings, first, shade(FASCIA, 1.2), true);
  const sides = walls(p.rings);
  onWalls(y, p.rings, 3, (g, l, k) => {
    g.box(-l / 2 - 0.4, top - 0.05, -0.6, l / 2 + 0.4, top + 0.22, 0.55, RUST, { bottom: true });
    const street = sides[k]!.n[1] > 0.7;
    if (l < 14) return;
    const n = 8;
    const step = l / n;
    for (const i of count(n)) {
      const u = -l / 2 + (i + 0.5) * step;
      shelf(g, u - 0.95, first + 1.5, u + 0.95, top - 0.75, 0.04, PANE);
      g.box(u - 0.03, first + 1.5, 0, u + 0.03, top - 0.75, 0.09, DARK);
      g.box(u - 0.95, first + 2.35, 0, u + 0.95, first + 2.41, 0.09, DARK);
      // Fins that go right down between the windows, and short ones that end below the sill.
      for (const e of [-1.72, -1.32, 1.1, 1.5])
        shelf(g, u + e, first - 0.1, u + e + 0.2, top - 0.1, 0.5, CREAM);
      for (const e of [-0.72, -0.22, 0.28, 0.72])
        shelf(g, u + e, first, u + e + 0.16, first + 1.3, 0.42, CREAM, CREAM, shade(CREAM, 0.8));
      shelf(g, u - 1.1, first + 1.32, u + 1.1, first + 1.5, 0.3, CREAM);
      if (street && i !== 3) g.box(u + 0.25, first + 0.72, 0.42, u + 1, first + 1.26, 0.75, WHITE);
      if (i % 3 === 0) shelf(g, u + 1.3, first - 0.4, u + 1.44, top, 0.62, RUST);
    }
  });
  const low = p.low - 1 - h;
  within(y, FRONT, h, (g) => {
    const room = (u0: number, u1: number, c: Rgb): void => g.box(u0, low, BACK, u1, 3.1, 0, c);
    room(LEFT, PASSAGES[0][0], FASCIA);
    room(PASSAGES[1][1], 0, BRICK);
    for (const v of [-0.45, -4.9, BACK]) g.box(-18.5, low, v, -18.1, 3.1, v + 0.45, CREAM);
    g.box(PASSAGES[1][1], 0, 0, PASSAGES[1][1] + 0.35, 3, 0.06, PINK);
    // The tobacconist's.
    shelf(g, -28.8, 0.15, -22.3, 2.75, 0.05, GLASS);
    for (const u of [-28.8, -27.2, -25.6, -24.1, -22.4]) shelf(g, u, 0, u + 0.12, 2.9, 0.1, STEEL);
    shelf(g, -23.95, 0.15, -22.45, 1.6, 0.09, rgb(0xd9d23a));
    g.quad([-31.6, 2.55, 3.1], [-23.6, 2.55, 3.1], [-23.6, 3.02, 2.15], [-31.6, 3.02, 2.15], DARK);
    g.quad([-23.6, 2.53, 3.1], [-31.6, 2.53, 3.1], [-31.6, 3, 2.15], [-23.6, 3, 2.15], shade(DARK, 0.7));
    // The room at its left end, and the windows where tickets are sold.
    g.box(-32.4, low, -4, LEFT, 3.1, 1.2, FASCIA);
    shelf(g, -14.2, 1.1, -11, 2.3, 0.06, GLASS);
    shelf(g, -14.2, 0.95, -11, 1.1, 0.3, WHITE);
    for (const u of [-13.4, -12.6, -11.8]) shelf(g, u, 1.1, u + 0.07, 2.3, 0.1, STEEL);
    shelf(g, -14.2, 0, -11, 0.95, 0.05, shade(STEEL, 1.1));
    shelf(g, -10.4, low, -10.1, 3.1, 0.5, CREAM);
    // The roof before it all.
    g.box(-32.4, 3.02, -0.5, -8.8, 4.35, 2.2, FASCIA, { bottom: true, top: TAR });
    for (let u = -31; u < -9; u += 1.55) g.box(u, 3.02, 2.2, u + 0.025, 4.35, 2.215, shade(FASCIA, 0.7));
    g.box(-27.6, 3.1, 2.2, -22.5, 4.25, 2.23, DARK);
    flat(g, board(-26.2, 3.35, -25.75, 3.85), 2.26, rgb(0xe6c23c));
    flat(g, board(-23.7, 3.25, -22.65, 4.1), 2.25, rgb(0xe6c23c));
    flat(g, board(-23.62, 3.33, -22.73, 4.02), 2.27, DARK);
    flat(g, board(-14.05, 3.5, -13.75, 3.8), 2.24, WHITE);
    // Stiles in the second of the ways in.
    for (const u of [-17.4, -16.4, -15.5]) {
      g.box(u - 0.12, 0, -2.6, u + 0.12, 1.05, -1.5, STEEL);
      g.beam([u + 0.1, 0.8, -2], [u + 0.62, 0.8, -2], 0.03, STEEL);
    }
    // The cash machine in its painted wall.
    g.box(-8.6, low, 1.7, -7.2, 2.7, 3, rgb(0xd9dcdc));
    g.box(-8.45, 1.0, 3, -7.35, 2.1, 3.04, GLASS);
    g.box(-8.4, 2.15, 3, -7.4, 2.5, 3.05, rgb(0x2358a6));
    g.box(-10.8, low, 2.4, -8.65, 2.6, 2.6, rgb(0xcfe4ee));
    flat(g, oval(-10, 1.1, 0.6, 0.5), 2.63, rgb(0x64b06a));
    flat(g, oval(-9.3, 1.7, 0.4, 0.45), 2.64, rgb(0x3f7fc0));
  });
  const yellow = rgb(0xe6c23c);
  say(y, -25.6, h + 3.63, 2.25, 'ГРАДСКО', 0.04, yellow);
  say(y, -25.6, h + 3.27, 2.25, 'ТОБАКО', 0.04, yellow);
  say(y, -23.52, h + 3.52, 2.28, '24', 0.05, yellow);
  say(y, -13.5, h + 3.4, 2.22, 'ЈУ ЗООЛОШКА ГРАДИНА СКОПЈЕ', 0.03, WHITE);
  emblem(y, h);
  // Shut everywhere but for the two ways through.
  const wall = (u0: number, u1: number, v0: number, v1: number, up = h + 3.1): void =>
    stop(y, FRONT, u0, v0, u1, v1, h - 3, up);
  wall(LEFT, PASSAGES[0][0], BACK, 0);
  wall(PASSAGES[1][1], 0, BACK, 0);
  for (const v of [-0.45, -4.9, BACK]) wall(-18.5, -18.1, v, v + 0.45);
  wall(-17.52, -14.8, -2.6, -1.5, h + 1);
  wall(-32.4, LEFT, -4, 1.2);
  wall(-10.8, -7.2, 1.7, 3, h + 2.6);
  stop(y, FRONT, LEFT, BACK, 0, 0, first, top);
};

// ----------------------------------------------------------------------------------------------- the museum

/** Colours of the two paintings. */
const [TEAL, MINT, LILAC, SKY, ROSE, CORAL, BONE, SAND, BLUE, WINE] = [
  0x55b9a0, 0xa6dcc6, 0x9186c4, 0x86b4dc, 0xd77aa0, 0xd4685c, 0xeadfb4, 0xb59a5a, 0x3b5ca8, 0x9c3246,
].map(rgb) as [Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb];

/** A box that hangs from the wall with a painting on it, a frieze of angles above and a row of teeth below. */
function box(g: GeoBuilder, u0: number, u1: number, ground: Rgb, paint: (v: number) => void): void {
  const out = 1.7;
  g.box(u0, 2.85, 0, u1, 7.35, out, shade(CONCRETE, 1.05), { bottom: true });
  g.box(u0 - 0.2, 7.35, -8, u1 + 0.2, 7.65, out + 0.35, RUST, { bottom: true, top: TAR });
  const v = out + 0.02;
  flat(g, board(u0 + 0.1, 3.3, u1 - 0.1, 6.75), v, ground);
  flat(g, board(u0, 6.75, u1, 7.35), v, TEAL);
  for (let u = u0 + 0.15; u < u1 - 0.5; u += 0.62) {
    flat(g, board(u, 7.12, u + 0.5, 7.24), v + 0.02, RUST);
    flat(g, board(u, 6.86, u + 0.11, 7.12), v + 0.02, RUST);
    flat(g, board(u + 0.11, 6.86, u + 0.36, 6.95), v + 0.02, RUST);
  }
  flat(g, board(u0, 2.85, u1, 3.3), v, MINT);
  const n = Math.round((u1 - u0) / 0.7);
  for (const i of count(n)) {
    const [a, w] = [u0 + (i * (u1 - u0)) / n, (u1 - u0) / n];
    const c = [CORAL, BLUE, TEAL, CORAL, SKY][i % 5]!;
    g.tri([a, 3.28, v + 0.02], [a + w / 2, 2.88, v + 0.02], [a + w, 3.28, v + 0.02], c);
  }
  paint(v + 0.02);
  // The three brackets of its roof.
  for (const u of [u0 - 0.05, (u0 + u1) / 2 - 0.2, u1 - 0.35])
    g.box(u, 6.85, out, u + 0.4, 7.36, out + 0.3, RUST);
}

/** The skull of a cat with long teeth, between two beasts in feathers. */
function skull(g: GeoBuilder, u: number, v: number): void {
  const k = (n: number): number => v + n * 0.015;
  for (const s of [1, -1]) {
    const m = (q: readonly P2[]): P2[] => (s > 0 ? [...q] : mirror(q, u));
    const at = (a: number, b: number): P2 => [u + a, b];
    // The ground is cut up into large triangles.
    flat(g, m([at(4, 3.3), at(4, 5.1), at(2.4, 3.3)]), k(0), SKY);
    flat(g, m([at(4, 5.1), at(4, 6.75), at(2.6, 6.75)]), k(0), ROSE);
    flat(g, m([at(2.6, 6.75), at(4, 5.1), at(2, 5.6)]), k(1), rgb(0xf0dfe6));
    flat(g, m([at(1.3, 6.75), at(2.6, 6.75), at(2, 5.6)]), k(1), LILAC);
    for (const i of count(6)) {
      const a = 0.35 + i * 0.36;
      const c = [CORAL, BLUE, MINT, ROSE, TEAL, WINE][i]!;
      flat(g, m(oval(u + 2.35 + Math.cos(a) * 0.72, 5.5 + Math.sin(a) * 0.7, 0.5, 0.17, 10, a)), k(3 + i), c);
    }
    // The beast: a head that looks to the middle, its ear, eye and tooth.
    flat(g, m([at(2.9, 5.4), at(1.75, 5.75), at(1.2, 4.6), at(1.75, 4.2), at(2.8, 4.6)]), k(10), TEAL);
    flat(g, m([at(2.3, 5.1), at(1.65, 5.2), at(1.15, 4.35), at(1.5, 4.05), at(2.2, 4.3)]), k(11), BONE);
    flat(g, m([at(1.95, 5.6), at(2.45, 5.5), at(2.45, 6.35)]), k(12), CORAL);
    flat(g, m(oval(u + 1.95, 5.15, 0.2, 0.11, 8, 0.4)), k(13), NAVY);
    flat(g, m([at(1.35, 4.35), at(1.62, 4.35), at(1.4, 3.45)]), k(13), WHITE);
    flat(g, m([at(2.2, 4.5), at(3, 4.7), at(2.7, 3.6)]), k(9), WINE);
  }
  flat(g, oval(u, 5, 1.35, 1.75, 24), k(14), NAVY);
  flat(g, oval(u, 5.55, 1.05, 0.95, 22), k(15), BONE);
  flat(
    g,
    [
      [u - 0.72, 5.2],
      [u + 0.72, 5.2],
      [u + 0.5, 4.1],
      [u - 0.5, 4.1],
    ],
    k(16),
    BONE,
  );
  for (const s of [1, -1]) {
    flat(g, oval(u + s * 0.52, 5.62, 0.31, 0.37, 14, s * 0.4), k(17), rgb(0x6a4c3a));
    flat(
      g,
      [
        [u + s * 0.2, 4.35],
        [u + s * 0.5, 4.35],
        [u + s * 0.42, 3.5],
      ],
      k(18),
      WHITE,
    );
    flat(g, oval(u + s * 0.16, 4.2, 0.11, 0.09, 8), k(18), WHITE);
  }
  flat(
    g,
    [
      [u - 0.22, 4.7],
      [u + 0.22, 4.7],
      [u, 5.18],
    ],
    k(18),
    rgb(0x3c2a2a),
  );
  flat(g, oval(u, 3.62, 0.5, 0.17, 12), k(17), SAND);
}

/** A mask as at a carnival: leaves on its brow, round eyes, and a long red chin. */
function mask(g: GeoBuilder, u: number, v: number): void {
  const k = (n: number): number => v + n * 0.015;
  for (const i of count(5)) {
    const t = 3.3 + i * 0.69;
    flat(
      g,
      [
        [u + 3.35, t],
        [u + 4.5, t],
        [u + 4.5, t + 0.69],
        [u + 3.35, t + 0.69],
      ],
      k(0),
      i % 2 ? SKY : MINT,
    );
    g.tri([u + 3.4, t, k(1)], [u + 4.35, t + 0.34, k(1)], [u + 3.4, t + 0.69, k(1)], BLUE);
  }
  flat(g, board(u + 2.75, 3.3, u + 3.4, 6.75), k(0), WHITE);
  for (const i of count(9)) {
    const a = i * 0.7;
    const [p, q] = [u - 0.4 + Math.cos(a) * 2.6, 4.95 + Math.sin(a) * 1.35];
    flat(
      g,
      [
        [p - 0.35, q - 0.2],
        [p + 0.35, q - 0.2],
        [p, q + 0.32],
      ],
      k(1),
      [TEAL, SKY, LILAC][i % 3]!,
    );
  }
  flat(g, oval(u + 0.1, 4.75, 1.75, 1.5, 24), k(2), shade(TEAL, 0.75));
  flat(
    g,
    [
      [u - 1.35, 5.6],
      [u + 1.35, 5.6],
      [u + 1.5, 4.7],
      [u + 0.6, 3.6],
      [u, 3.4],
      [u - 0.6, 3.6],
      [u - 1.5, 4.7],
    ],
    k(3),
    CORAL,
  );
  for (const i of count(9))
    flat(
      g,
      oval(u - 0.8 + (i % 3) * 0.8, 3.95 + Math.floor(i / 3) * 0.42, 0.26, 0.13, 10, i),
      k(4),
      [ROSE, WINE, BONE][i % 3]!,
    );
  for (const s of [1, -1]) {
    flat(g, oval(u + s * 1.25, 5.65, 0.75, 0.32, 14, s * 0.5), k(5), SKY);
    flat(g, oval(u + s * 0.62, 5.25, 0.5, 0.33, 14, s * 0.2), k(6), WHITE);
    flat(g, oval(u + s * 0.62, 5.25, 0.27, 0.27, 12), k(7), BLUE);
    flat(g, oval(u + s * 0.62, 5.25, 0.12, 0.12, 8), k(8), NAVY);
    flat(g, oval(u + s * 0.45, 6, 0.6, 0.22, 12, s * 1.15), k(9), s > 0 ? SAND : BONE);
    flat(g, oval(u + s * 2.1, 5.5, 0.32, 0.13, 10), k(5), ROSE);
    flat(g, oval(u + s * 2.25, 4.3, 0.28, 0.12, 10), k(5), ROSE);
  }
  flat(g, oval(u, 6.05, 0.28, 0.66, 14), k(10), BONE);
  flat(g, oval(u, 4.72, 0.22, 0.3, 10), k(9), WHITE);
}

/** Fat letters of silver with a black rim, one leaning on the other. */
function tag(g: GeoBuilder, u0: number, u1: number, v: number, high: number, text: string): void {
  const w = (u1 - u0) / text.length;
  for (const [half, c, out] of [
    [0.19, DARK, 0],
    [0.115, rgb(0xc3c9ca), 0.05],
  ] as const)
    [...text].forEach((l, i) => {
      const [lean, up] = [(hash2(i, u0, 3) - 0.5) * 0.35, 0.3 + 0.2 * hash2(i, u0, 4)];
      for (const q of STROKES[l] ?? [])
        for (let k = 2; k < q.length; k += 2) {
          // The beams are square: what they are too thick is in the wall.
          const at = (e: number): P3 => [
            u0 + (i + 0.16 + q[e]! * 0.95) * w + lean * q[e + 1]!,
            up + q[e + 1]! * (high - 0.4),
            v + out - half,
          ];
          g.beam(at(k - 2), at(k), half, c);
        }
    });
}

/** Everything on the side to the street. */
function face(y: Yard, h: number, low: number): void {
  const down = low - h;
  within(y, FRONT, h, (g) => {
    // The tower: glass below, and five storeys of washed pebbles between bands of concrete.
    const [w, d] = [11.3, -12.5];
    g.box(0.3, down, d, w - 0.3, 3, 0.2, GLASS);
    for (const u of [0.3, 3.7, 7.2, 10.6]) g.box(u, down, 0.1, u + 0.35, 3, 0.45, CONCRETE);
    for (const u of [2, 5.4, 6.3, 8.9]) shelf(g, u, 0, u + 0.06, 2.9, 0.24, STEEL);
    shelf(g, 0.7, 1.75, 10.6, 1.82, 0.24, STEEL);
    g.box(4.2, 0.1, 0.2, 6.9, 1.7, 0.23, shade(PANE, 0.8));
    g.box(-0.1, 3, d, w + 0.1, 3.45, 1.35, CONCRETE, { bottom: true });
    g.box(0, 3.45, d, w, 12.9, 1.2, PEBBLES);
    for (const t of [5.2, 6.25, 8.45, 10.65, 12.65])
      g.box(-0.12, t, d, w + 0.12, t + 0.26, 1.34, CONCRETE, { bottom: true });
    for (const u of [2, 5.6, 9]) g.box(u, 3.5, 1.2, u + 0.03, 12.6, 1.215, shade(PEBBLES, 1.2));
    g.box(-0.25, 12.9, d, w + 0.25, 13.15, 1.5, RUST, { bottom: true, top: TAR });
    const holes = (u: number, t: number, s = 0.24): void => {
      for (const i of [0, 1, 2]) g.box(u + i * 0.68, t, 1.2, u + i * 0.68 + s, t + s, 1.23, DARK);
    };
    for (const u of [1.9, 7.7]) holes(u, 5.8);
    holes(1.9, 4.35, 0.3);
    for (const t of [7.3, 9.5, 11.7]) holes(7.6, t);
    // A clock on a wedge.
    const [a, b, c] = [2.7, 4, 3.6];
    for (const [p, q] of [
      [
        [a, 1.2],
        [c, 2.3],
      ],
      [
        [c, 2.3],
        [b, 1.2],
      ],
    ] as const)
      g.quad([p[0], 8.9, p[1]], [q[0], 8.9, q[1]], [q[0], 10.6, q[1]], [p[0], 10.6, p[1]], WHITE);
    g.tri([a, 10.6, 1.2], [c, 10.6, 2.3], [b, 10.6, 1.2], WHITE);
    g.tri([a, 8.9, 1.2], [b, 8.9, 1.2], [c, 8.9, 2.3], shade(WHITE, 0.7));
    // On both sides of it a gallery hangs out behind, with a red post.
    for (const s of [0, 1]) {
      const [p, q] = s ? [w, w + 1.5] : [-1.5, 0];
      g.box(p, 8.2, d, q, 10.6, -3, PEBBLES, { bottom: true });
      g.box(p - 0.05, 10.6, d, q + 0.05, 11.4, -2.95, CONCRETE);
      g.box(p - 0.2, 12.3, d - 0.2, q + 0.2, 12.55, -2.7, RUST, { bottom: true, top: TAR });
      g.box(s ? q - 0.15 : p, 5, -3.1, s ? q : p + 0.15, 12.3, -2.95, RUST);
    }
    // Plain brick with paint on it, and a pillar of river stones below each box.
    tag(g, 12.3, 16.6, 0.03, 1.9, 'ПГЕЖ');
    shelf(g, 11.35, down, 11.5, 6.3, 0.16, RUST);
    for (const [u0, u1, ground] of [
      [17.2, 25.2, LILAC],
      [30.4, 39.4, MINT],
    ] as const) {
      const m = (u0 + u1) / 2;
      box(g, u0, u1, ground, (v) => (u0 < 20 ? skull(g, m, v) : mask(g, m, v)));
      g.box(m - 3.4, 2.2, 0, m - 1.6, 2.65, 0.03, GLASS);
      for (const i of count(26)) {
        const [e, t] = [hash2(i, u0, 3), (i / 26) * 2.9];
        clump(
          g,
          m - 0.2 + (i % 3) * 0.36,
          t,
          0.75 + (e - 0.5) * 0.3,
          0.27,
          shade(rgb(0xa8926c), 0.75 + 0.5 * e),
          0.6,
        );
      }
      g.box(m - 0.35, down, 0.2, m + 0.7, 2.9, 1, rgb(0x6f6048));
      // A mosaic of broken stone along the wall.
      for (const i of count(44)) {
        const u = m + 1 + (i % 22) * 0.27;
        const e = hash2(i, u0, 9);
        shelf(
          g,
          u,
          i < 22 ? 0.75 : 1.35,
          u + 0.26,
          i < 22 ? 1.35 : 1.95,
          0.04,
          shade(rgb(0x9a9c84), 0.75 + 0.5 * e),
        );
      }
    }
    // Fins of concrete between them, over the brick.
    for (const [u0, u1] of [
      [25.2, 30.4],
      [39.4, 45.4],
    ] as const) {
      g.box(u0, 5.75, 0, u1, 6.3, 0.95, CONCRETE, { bottom: true });
      g.box(u0, 2.75, 0, u1, 2.95, 0.5, shade(CONCRETE, 0.8), { bottom: true });
      for (let u = u0 + 0.12; u < u1 - 0.2; u += 0.62)
        g.box(u, 2.75, 0.1, u + 0.26, 5.75, 0.85, CONCRETE, { bottom: true });
    }
    tag(g, 35.6, 39.4, 0.04, 1.6, 'РОКЕР');
    tag(g, 41, 44.6, 0.03, 1.7, 'ДОСЕ');
    shelf(g, 45.3, down, 45.48, 6.4, 1, RUST);
    // The hall: brick far back in a frame of raw concrete.
    const [e0, e1, up] = [45.5, 71.2, 8.1];
    g.box(e0, 6.3, -20, 53.4, up, 0, BRICK, { top: TAR });
    // The bands of the other sides stop where its frame begins.
    shelf(g, e0, 2, e1 - 1, up - 0.7, 0.02, BRICK);
    g.box(e0, up - 0.75, -1, e1, up + 0.15, 2.1, RAW, { bottom: true });
    g.box(e0, 2.7, 0, e0 + 0.6, up, 2.1, RAW, { bottom: true });
    g.box(e1 - 1.1, down, 0, e1, up, 2.1, RAW);
    // It widens to the inside like a funnel.
    g.quad(
      [e1 - 3.4, 0, 0.03],
      [e1 - 1.1, 0, 2.05],
      [e1 - 1.1, up - 0.7, 2.05],
      [e1 - 2.6, up - 0.7, 0.03],
      RAW,
    );
    for (let u = e0 + 1.2; u < e1 - 2.6; u += 0.9)
      g.box(u, up - 1.15, 0, u + 0.18, up - 0.75, 1.9, RAW, { bottom: true });
    for (const u of [60, 62.4, 64.8]) {
      g.box(u, 3.3, 0, u + 1.7, 4.8, 0.9, RAW, { bottom: true });
      g.box(u + 0.22, 3.52, 0.9, u + 1.48, 4.58, 0.92, GLASS);
    }
    tag(g, 46.6, 50, 0.03, 1.8, 'КРАП');
    tag(g, 57, 67.4, 0.03, 2.2, 'ДАПКОРЕЦ');
    for (const i of count(44)) {
      const [p, q] = [hash2(i, 5, 1), hash2(i, 6, 1)];
      g.box(46.5 + p * 20, 4.8 + q * 2.2, 0, 46.9 + p * 20, 4.86 + q * 2.2, 0.02, shade(BRICK, 1.35));
    }
  });
  const iron = rgb(0x3c372f);
  const right = (text: string, u: number, t: number, dot: number): number =>
    say(y, u - long(text, dot), h + t, 1.23, text, dot, iron);
  right('ПРИРОДОНАУЧЕН', 9.2, 4.2, 0.056);
  right('МУЗЕЈ', 10.5, 3.6, 0.056);
  const [mx, mz] = from(FRONT, 5.65, -5.6);
  y.block(mx, mz, 5.7, 6.9, FRONT.angle, h - 3, h + 13);
  for (const u of [21.4, 35.1]) stop(y, FRONT, u - 0.5, 0, u + 0.6, 1.1, h - 2, h + 2.8);
  stop(y, FRONT, 70.1, 0, 71.2, 2.1, h - 2, h + 8);
}

export const museum: Builder = (y, p) => {
  const h = p.high + 0.05;
  const hall = p.x > -1290;
  const [band, top] = hall ? [h + 5.1, h + 8.1] : [h + 5.7, h + 6.3];
  y.stop(p, top);
  mass(y, p.rings, p.low - 1, band, BRICK, { rim: 0 });
  mass(y, p.rings, band, top, hall ? shade(RAW, 0.8) : CONCRETE, {
    roof: TAR,
    rim: 0.3,
    ledge: hall ? RAW : RUST,
  });
  const sides = walls(p.rings);
  onWalls(y, p.rings, 4, (g, l, k) => {
    // To the street the hall looks quite different, and what is further along its side is a door of glass in the brick.
    if (!hall || sides[k]!.n[1] > 0.7) return;
    for (let u = -l / 2 + 0.5; u < l / 2 - 0.6; u += 1.25)
      shelf(g, u, band + 0.1, u + 0.55, top - 0.5, 0.5, RAW, RAW, shade(RAW, 0.8));
    shelf(g, -l / 2, top - 0.6, l / 2, top + 0.3, 0.55, RAW);
    if (sides[k]!.n[0] > 0.7) {
      shelf(g, l / 2 - 5.2, 0 + h - 0.5, l / 2 - 3.2, band, 0.06, GLASS);
      shelf(g, l / 2 - 1, p.low - 1, l / 2, top, 0.56, RAW);
    }
  });
  if (!hall) face(y, h, p.low - 1);
};

// ----------------------------------------------------------------------------------------------- before the houses

/** The giraffe on its round bed, nine metres high: brown fields with pale seams between them. */
export function giraffe(y: Yard, p: Spot, h: number): void {
  const [seam, field] = [rgb(0xd8c08e), rgb(0xb2673a)];
  const R = 3.5;
  within(y, p, h, (g) => {
    g.cylinder(0, -1, 0, R, 0.6, R - 0.05, 28, rgb(0xa29c90));
    g.cylinder(0, 0.55, 0, R - 0.4, 0.8, R - 0.7, 20, rgb(0x6c8a42));
    for (const i of count(20)) {
      const a = (i / 20) * Math.PI * 2;
      const q = R - 0.75 - 0.4 * hash2(i, 2, 8);
      clump(g, Math.cos(a) * q, 0.85, Math.sin(a) * q, 0.32 + 0.15 * hash2(i, 3, 8), HEDGE);
    }
    const mid = (t: number): number => 0.7 * Math.sin(t * 1.3) * t * 0.8;
    const wide = (t: number): number => 0.33 + 0.62 * (1 - t) ** 2.4;
    const high = (t: number): number => 0.65 + t * 7.5;
    const n = 14;
    for (const i of count(n)) {
      const [a, b] = [i / n, (i + 1) / n];
      const at = (t: number, q: number, out: number): P3 => {
        const r = wide(t) * out;
        return [mid(t) + Math.cos(q) * r, high(t), Math.sin(q) * r];
      };
      const m = 6;
      for (const k of count(m * 2)) {
        const [q0, q1] = [k, k + 1].map((e) => (e / (m * 2)) * Math.PI * 2) as [number, number];
        g.quad(at(a, q1, 1), at(a, q0, 1), at(b, q0, 1), at(b, q1, 1), seam);
      }
      for (const k of count(m)) {
        const q = ((k + (i % 2) / 2) / m) * Math.PI * 2;
        const [half, e] = [(Math.PI / m) * 0.84, 0.09 / n];
        const [c, d] = [a + e, b - e];
        g.quad(at(c, q, 1.07), at(c, q - half, 1.03), at(d, q - half, 1.03), at(d, q, 1.07), field);
        g.quad(at(c, q + half, 1.03), at(c, q, 1.07), at(d, q, 1.07), at(d, q + half, 1.03), field);
      }
    }
    const [x, t] = [mid(1), high(1)];
    clump(g, x + 0.1, t + 0.25, 0, 0.47, field);
    g.beam([x + 0.2, t + 0.28, 0], [x + 0.95, t + 0.14, 0], 0.24, shade(field, 1.1));
    clump(g, x + 1.05, t + 0.1, 0, 0.27, seam);
    for (const s of [1, -1]) {
      g.beam([x, t + 0.5, s * 0.16], [x - 0.08, t + 1.1, s * 0.2], 0.07, seam);
      g.beam([x - 0.15, t + 0.45, s * 0.3], [x - 0.4, t + 0.75, s * 0.85], 0.14, field);
      clump(g, x + 0.42, t + 0.42, s * 0.26, 0.08, DARK);
    }
  });
  stop(y, p, -R, -R * 0.7, R, R * 0.7, h - 1, h + 1.2);
  stop(y, p, -R * 0.7, -R, R * 0.7, R, h - 1, h + 1.2);
}

/** Tubs with yuccas, flags, hoops for bicycles and signs. */
function forecourt(y: Yard): void {
  const g = y.solid;
  const put = (u: number, v: number, turn: number, draw: () => void): number => {
    const [x, z] = from(FRONT, u, v);
    const h = y.lie.height(x, z) + 0.13;
    set(g, x, h, z, FRONT.angle + turn);
    draw();
    g.reset();
    return h;
  };
  for (const [u, v] of [
    [-6.4, 4.8],
    [-6.6, 7.6],
    [-7.4, 10.4],
    [-8.4, 13.2],
    [-9.6, 16],
  ] as const) {
    const h = put(u, v, 0.35, () => {
      g.box(-0.85, -0.3, -0.45, 0.85, 0.75, 0.45, TUB, { base: shade(TUB, 0.85) });
      g.box(-0.72, 0.75, -0.32, 0.72, 0.77, 0.32, rgb(0x57452f));
      for (const s of [-0.35, 0.35])
        for (const i of count(18)) {
          const [a, e] = [i * 2.4, 0.35 + 0.65 * ((i % 6) / 6)];
          const far = 0.85 * Math.cos(e * 1.3);
          g.beam([s, 1.05, 0], [s + Math.cos(a) * far, 1.05 + e * 0.75, Math.sin(a) * far], 0.02, LEAF);
        }
    });
    const [x, z] = from(FRONT, u, v);
    y.block(x, z, 0.85, 0.45, FRONT.angle + 0.35, h - 1, h + 0.75);
  }
  for (const [i, c] of [0xc8242b, 0xc8242b, 0x2f5f9e].entries())
    put(-27.4 + i * 1.1, 11.5 - i * 1.4, 0, () => {
      g.cylinder(0, -0.3, 0, 0.07, 8.6, 0.04, 8, STEEL);
      const [a, b]: P3[] = [
        [0.05, 8.4, 0],
        [0.65, 7.7, 0.12],
      ];
      for (const s of [0, 1]) {
        const q: [P3, P3, P3, P3] = [[0.05, 6.5, 0], [0.55, 6.2, 0.15], b!, a!];
        if (s) q.reverse();
        g.quad(...q, rgb(c));
      }
      if (!i) for (const s of [1, -1]) flat(g, oval(0.3, 7.3, 0.14, 0.14, 8), 0.1 * s + 0.06, rgb(0xf2c230));
    });
  for (const i of count(5))
    put(-26.4 + i * 0.75, 15.2, 0.25, () => {
      const yellow = rgb(0xd9a92e);
      for (const k of count(8)) {
        const [a, b] = [k, k + 1].map((e) => (e / 8) * Math.PI) as [number, number];
        g.beam(
          [0, 0.35 + Math.sin(a) * 0.55, -Math.cos(a) * 0.4],
          [0, 0.35 + Math.sin(b) * 0.55, -Math.cos(b) * 0.4],
          0.03,
          yellow,
        );
      }
      for (const v of [-0.4, 0.4]) g.beam([0, -0.1, v], [0, 0.35, v], 0.03, yellow);
    });
  // Thujas, thick down to the grass.
  for (const [u, v, tall] of [
    [26.4, 4.6, 5.2],
    [27.4, 4.9, 5],
    [28.3, 4.6, 4.6],
    [31.6, 4.7, 5.4],
    [32.6, 4.9, 5.2],
    [41, 4.7, 4.4],
    [42, 4.5, 4],
    [50.4, 4.7, 5.8],
    [51.4, 4.9, 5.6],
    [52.3, 4.7, 5.2],
  ] as const)
    put(u, v, 0, () => {
      const c = shade(rgb(0x3a5a30), 0.85 + 0.3 * hash2(u, 1, 2));
      for (const k of count(9)) {
        const t = k / 8;
        const wide = 0.62 * Math.sin(Math.PI * (0.22 + 0.7 * t)) + 0.12;
        clump(
          g,
          0.12 * Math.sin(k * 2.1 + u),
          0.35 + t * (tall - 0.7),
          0.1 * Math.cos(k * 1.7),
          wide,
          c,
          1.15,
        );
      }
    });
  for (const [u, v] of [
    [-5.6, 4],
    [58.6, 3.4],
    [66.4, 3.4],
  ] as const)
    put(u, v, 0, () => {
      g.cylinder(0, -0.2, 0, 0.035, 2.7, 0.035, 6, STEEL);
      g.box(-0.32, 2, 0.02, 0.32, 2.7, 0.06, rgb(0x2252a8), { bottom: true });
      g.box(-0.09, 2.1, 0.06, -0.02, 2.6, 0.075, WHITE);
      g.box(-0.02, 2.52, 0.06, 0.14, 2.6, 0.075, WHITE);
      g.box(-0.02, 2.3, 0.06, 0.14, 2.38, 0.075, WHITE);
      g.box(0.1, 2.3, 0.06, 0.17, 2.6, 0.075, WHITE);
    });
}

// ----------------------------------------------------------------------------------------------- the walls

type Line = readonly P2[];

/** A wall in pieces that stand level each, with whatever `draw` makes of one that long. It looks to its right. */
function pieces(
  line: Line,
  step: number,
  high: number,
  draw: (g: GeoBuilder, l: number, i: number, n: number) => void,
  detail?: (g: GeoBuilder, l: number, i: number, n: number) => void,
): Monument {
  const [a, b] = [line[0]!, line[1]!];
  const all = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const n = Math.max(1, Math.round(all / step));
  const each = (g: GeoBuilder, lie: { height(x: number, z: number): number }, what: typeof draw): void => {
    for (const i of count(n)) {
      const q = (i + 0.5) / n;
      const [x, z] = [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q];
      set(g, x, lie.height(x, z), z, angle);
      what(g, all / n, i, n);
    }
    g.reset();
  };
  return {
    x: (a[0] + b[0]) / 2,
    z: (a[1] + b[1]) / 2,
    angle,
    build: (y, p, h) => {
      each(y.solid, y.lie, draw);
      y.block(p.x, p.z, all / 2, 0.15, angle, h - 1.5, h + high, false);
    },
    detail: detail && ((g, _p, _h, lie) => each(g, lie, detail)),
  };
}

/** Folded slabs of raw concrete beside the museum, and pales of iron behind them. */
export function ribbed(line: Line): Monument {
  return pieces(line, 1.2, 2, (g, l, i) => {
    const c = shade(RAW, 0.86 + 0.2 * hash2(i, 4, 4));
    g.box(-l / 2, -0.6, -0.14, l / 2, 1.95, 0.02, c);
    for (const s of [-1, 0, 1])
      g.box((s * l) / 3 - 0.11, -0.6, 0.02, (s * l) / 3 + 0.11, 2, 0.16, shade(c, 1.12));
    for (const s of count(6))
      g.beam([-l / 2 + (s * l) / 6, 1.8, -0.3], [-l / 2 + (s * l) / 6, 3, -0.3], 0.022, DARK);
    g.beam([-l / 2, 2.7, -0.3], [l / 2, 2.7, -0.3], 0.025, DARK);
  });
}

/** Little pictures of the city, one to a square: what they show, in a square from -1 to 1. */
function picture(g: GeoBuilder, kind: number, u: number, t: number, r: number, v: number, c: Rgb): void {
  const f = (q: readonly P2[], up = 0): void =>
    flat(
      g,
      q.map(([a, b]) => [u + a * r, t + b * r]),
      v + up,
      c,
    );
  const line = (q: readonly number[]): void => {
    for (let i = 2; i < q.length; i += 2)
      g.beam([u + q[i - 2]! * r, t + q[i - 1]! * r, v], [u + q[i]! * r, t + q[i + 1]! * r, v], r * 0.09, c);
  };
  if (kind === 0)
    for (const s of [-0.45, 0.45])
      for (const k of [0, 0.4, 0.8])
        f([
          [s - 0.38, k - 0.6],
          [s + 0.38, k - 0.6],
          [s, k],
        ]);
  else if (kind === 1) {
    // Three arrows that chase each other.
    for (const k of count(3)) {
      const at = (a: number, q: number): P2 => [Math.cos(a) * q, Math.sin(a) * q];
      const a = (k * Math.PI * 2) / 3 + 0.5;
      line([...at(a, 0.65), ...at(a + 1.3, 0.65)]);
      f([at(a + 1.2, 0.95), at(a + 1.2, 0.35), at(a + 1.75, 0.65)]);
    }
  } else if (kind === 2) {
    f([
      [-0.8, 0.1],
      [0.8, 0.1],
      [0, 0.75],
    ]);
    line([-0.6, 0.1, -0.6, -0.7, 0.6, -0.7, 0.6, 0.1]);
    f([
      [-0.15, -0.7],
      [0.15, -0.7],
      [0.15, -0.2],
      [-0.15, -0.2],
    ]);
  } else if (kind === 3) {
    line([-0.8, 0, 0.6, 0]);
    f([
      [0.3, 0.45],
      [0.3, -0.45],
      [0.9, 0],
    ]);
  } else if (kind === 4) {
    // A bus from the side.
    f([
      [-0.8, -0.35],
      [0.8, -0.35],
      [0.8, 0.15],
      [-0.8, 0.15],
    ]);
    line([-0.75, 0.2, -0.7, 0.55, 0.7, 0.55, 0.75, 0.2]);
    for (const s of [-0.45, 0.45]) f(oval(s, -0.45, 0.2, 0.2, 10));
  } else if (kind === 5) {
    // A bear.
    line([-0.6, 0.3, -0.6, -0.4, 0, -0.75, 0.6, -0.4, 0.6, 0.3, -0.6, 0.3]);
    for (const s of [-0.5, 0.5]) f(oval(s, 0.5, 0.25, 0.25, 8));
    for (const s of [-0.25, 0.25]) f(oval(s, 0, 0.1, 0.1, 6));
    f(oval(0, -0.35, 0.2, 0.14, 8));
  } else if (kind === 6) for (const k of [-0.6, -0.2, 0.2, 0.6]) line([-0.4, k, 0.4, k]);
  else {
    // The Stone Bridge.
    f([
      [-0.95, 0.1],
      [0.95, 0.1],
      [0, 0.5],
    ]);
    for (const s of [-0.75, -0.25, 0.25, 0.75]) line([s, 0.2, s, -0.5]);
  }
}

/** Boards with the pictures of the city, white and dark blue, green towards the park, and creepers over them. */
export function printed(line: Line): Monument {
  const side = 0.98;
  const luck = (i: number, k: number, q: number): number => hash2(i, k, 50 + q);
  const look = (i: number, n: number, k: number): { back: Rgb; ink: Rgb; kind: number } => {
    const l = luck(i, k, 1);
    const green = i > n - 14;
    const kind = Math.floor(luck(i, k, 2) * 8);
    if (l < 0.42) return { back: NAVY, ink: WHITE, kind };
    if (green && l < 0.8) return { back: rgb(l < 0.6 ? 0x4b9a5b : 0xa9d3a0), ink: NAVY, kind };
    return { back: WHITE, ink: NAVY, kind: l > 0.85 ? -1 : kind };
  };
  const name = (i: number): boolean => i % 13 === 5;
  return pieces(
    line,
    side,
    3,
    (g, l, i, n) => {
      g.box(-l / 2, -0.6, -0.08, l / 2, 3.05, 0, WHITE);
      for (const k of [0, 1, 2]) {
        const { back } = name(i) && k === 1 ? { back: NAVY } : look(i, n, k);
        if (back !== WHITE) flat(g, board(-l / 2, 0.1 + k * side, l / 2, 0.1 + (k + 1) * side), 0.012, back);
      }
      // Creepers hang over it in places.
      const vine = luck(Math.floor(i / 5), 3, 3);
      if (vine > 0.68)
        for (const k of count(4)) {
          const q = hash2(i, k, 90);
          clump(
            g,
            (q - 0.5) * l,
            3 - k * 0.62 * (0.6 + q * 0.5),
            0.05,
            0.55 + 0.2 * q,
            shade(LEAF, 0.8 + 0.4 * q),
            0.8,
          );
        }
    },
    (g, l, i, n) => {
      for (const k of [0, 1, 2]) {
        const { ink, kind } = look(i, n, k);
        const t = 0.1 + (k + 0.5) * side;
        if (name(i) && k === 1) {
          [0.13, -0.27].forEach((e, j) =>
            letters(g, ['ГРАД', 'СКОПЈЕ'][j]!, -l / 2 + 0.08, t + e, 0.13, 0.03),
          );
        } else if (kind >= 0) picture(g, kind, 0, t, 0.36, 0.022, ink);
      }
    },
  );
}

/** The few letters of the name, drawn where one stands, as the frame of the wall is already set. */
const STROKES: Record<string, readonly (readonly number[])[]> = {
  Г: [[0, 0, 0, 1, 0.7, 1]],
  Р: [[0, 0, 0, 1, 0.7, 1, 0.7, 0.5, 0, 0.5]],
  А: [
    [0, 0, 0.35, 1, 0.7, 0],
    [0.15, 0.35, 0.55, 0.35],
  ],
  Д: [
    [0, -0.15, 0, 0.1, 0.7, 0.1, 0.7, -0.15],
    [0.1, 0.1, 0.2, 1, 0.6, 1, 0.6, 0.1],
  ],
  С: [[0.7, 1, 0, 1, 0, 0, 0.7, 0]],
  К: [
    [0, 0, 0, 1],
    [0.7, 1, 0, 0.5, 0.7, 0],
  ],
  О: [[0, 0, 0, 1, 0.7, 1, 0.7, 0, 0, 0]],
  П: [[0, 0, 0, 1, 0.7, 1, 0.7, 0]],
  Ј: [[0.6, 1, 0.6, 0, 0, 0, 0, 0.2]],
  Ж: [
    [0.4, 0, 0.4, 1],
    [0, 1, 0.8, 0],
    [0.8, 1, 0, 0],
  ],
  Ц: [[0, 1, 0, 0, 0.7, 0, 0.7, 1]],
  Е: [
    [0.7, 1, 0, 1, 0, 0, 0.7, 0],
    [0, 0.5, 0.6, 0.5],
  ],
};
function letters(
  g: GeoBuilder,
  text: string,
  u: number,
  t: number,
  high: number,
  v: number,
  c = WHITE,
): void {
  [...text].forEach((l, i) => {
    for (const q of STROKES[l] ?? [])
      for (let k = 2; k < q.length; k += 2) {
        const at = (e: number): P3 => [u + (i * 1.02 + q[e]!) * high, t + q[e + 1]! * high * 1.6, v];
        g.beam(at(k - 2), at(k), high * 0.11, c);
      }
  });
}

/** Three large posters on the way to the car park in the west. */
export function posters(line: Line): Monument {
  const grounds = [rgb(0xe99a7c), WHITE, rgb(0x3d5fc4)];
  return pieces(line, 5, 4, (g, l, i) => {
    g.box(-l / 2 + 0.03, 0.35, -0.1, l / 2 - 0.03, 4.1, 0, grounds[i]!, { bottom: true });
    for (const s of [-1, 0, 1])
      g.box(s * (l / 2 - 0.1) - 0.05, -0.5, -0.2, s * (l / 2 - 0.1) + 0.05, 4.3, -0.1, STEEL);
    if (i === 0) {
      flat(
        g,
        [
          [-l / 2 + 0.03, 1.4],
          [0.2, 4.1],
          [-l / 2 + 0.03, 4.1],
        ],
        0.012,
        PINK,
      );
      flat(g, oval(-1.2, 2.5, 0.75, 1.1, 18, 0.4), 0.024, rgb(0xf6c3cf));
      flat(g, board(0.7, 1, 1.8, 3.6), 0.03, rgb(0x3a3440));
      for (const k of count(6))
        flat(
          g,
          oval(1.05 + (k % 2) * 0.4, 1.35 + k * 0.38, 0.22, 0.2, 10),
          0.045,
          [CORAL, TEAL, rgb(0xe6c23c)][k % 3]!,
        );
    } else if (i === 1) {
      flat(g, oval(0, 2, 0.95, 0.9, 22), 0.02, rgb(0x72b844));
      flat(g, oval(0, 2, 0.68, 0.55, 18), 0.035, WHITE);
      flat(g, oval(0, 1.2, 0.35, 0.22, 12), 0.05, rgb(0x2f5fb0));
      for (const k of count(14)) {
        const a = k * 2.4;
        const [u, t] = [Math.cos(a) * (1.3 + (k % 3) * 0.35), 2.2 + Math.sin(a) * 1.35];
        flat(g, oval(u, t, 0.22, 0.08, 8, a), 0.02, [CORAL, SKY, SAND][k % 3]!);
      }
    } else {
      flat(g, board(-0.6, 3.35, 0.6, 3.7), 0.02, rgb(0xd8322c));
      for (const [u, t, s] of [
        [-1.55, 2.9, 1],
        [1.4, 1.5, -1],
      ] as const) {
        // A seal, and the bubbles round the letters.
        flat(g, oval(u, t, 0.75, 0.3, 16, 0.5 * s), 0.02, rgb(0xb9c4dc));
        flat(g, oval(u + 0.55 * s, t + 0.45, 0.28, 0.26, 12), 0.03, rgb(0xcdd6e8));
      }
      for (const k of count(10))
        flat(
          g,
          oval(-1.2 + (k % 5) * 0.58, k < 5 ? 2.5 : 1.95, 0.22, 0.22, 10),
          0.05,
          [WHITE, MINT, rgb(0xf4c9d4)][k % 3]!,
        );
    }
  });
}

/** Wire on high posts below the trees. */
export function meshed(line: Line): Monument {
  return pieces(line, 3, 3.6, (g, l, i) => {
    g.beam([-l / 2, -0.4, 0], [-l / 2, 4.2, 0], 0.04, STEEL);
    for (const t of [0.2, 1.9, 3]) g.beam([-l / 2, t, 0], [l / 2, t, 0], 0.02, STEEL);
    for (const k of count(20))
      g.beam([-l / 2 + (k * l) / 20, 0.1, 0], [-l / 2 + (k * l) / 20, 1.8, 0], 0.012, DARK);
    if (i % 2) clump(g, 0, 1.4, -1.2, 1.5, shade(LEAF, 1.1));
  });
}

/** Leaves of steel pales in a frame that stand open to the inside, and a poster of the city beside them. */
export function palisade(y: Yard, p: Spot & { half: number }, h: number, c = STEEL): void {
  const { half } = p;
  within(y, p, h, (g) => {
    for (const s of [-1, 1]) {
      const u = s * (half + 0.2);
      g.box(u - 0.12, -0.6, -0.12, u + 0.12, 3, 0.12, rgb(0x6b5a4c));
      const leaf = s * (half - 0.05);
      for (const t of [0.35, 2.3]) g.beam([leaf, t, -0.2], [leaf, t, -half], 0.04, c);
      for (let v = 0.25; v <= half; v += 0.2) g.beam([leaf, 0.12, -v], [leaf, 2.75, -v], 0.028, c);
    }
  });
  for (const s of [-1, 1]) {
    const u = s * (half + 0.2);
    stop(y, p, u - 0.15, -0.15, u + 0.15, 0.15, h - 1, h + 3);
  }
}
export function cityPoster(line: Line): Monument {
  return pieces(line, 9, 2.6, (g, l) => {
    g.box(-l / 2, 0, -0.06, l / 2, 2.55, 0.05, rgb(0x5c9a68), { bottom: true });
    flat(g, board(-l / 2, 1, l / 2, 1.75), 0.065, NAVY);
    for (const k of count(7))
      flat(
        g,
        board(-l / 2 + k * 0.3, 0.1 + (k % 3) * 0.3, -l / 2 + k * 0.3 + 0.3, 0.4 + (k % 3) * 0.3),
        0.07,
        k % 2 ? rgb(0xc9e3a8) : NAVY,
      );
    letters(g, 'ГРАД', -l / 2 + 0.2, 1.42, 0.17, 0.09);
    letters(g, 'СКОПЈЕ', -l / 2 + 0.2, 1.08, 0.17, 0.09);
  });
}

// ----------------------------------------------------------------------------------------------- the car park

/** Where cars get in between the bays, so many metres along the front. */
const [ROAD0, ROAD1] = [109, 125];

/** Paving, lawns, bays with cars in them, and what grows there. */
export function furnishFront(tile: Tile): void {
  if (FRONT.x < tile.x0 || FRONT.x >= tile.x0 + 512 || FRONT.z < tile.z0 || FRONT.z >= tile.z0 + 512) return;
  const ring = (q: readonly P2[]): Float32Array => new Float32Array(q.flatMap(([u, v]) => from(FRONT, u, v)));
  const lay = (kind: number, q: readonly P2[]): void =>
    void tile.surfaces.push({ lay: kind, rings: [ring(q)] });
  // Through below the house, and out before the giraffe.
  lay(Lay.Plaza, board(PASSAGES[0][0], -13, PASSAGES[1][1], 1.5));
  lay(Lay.Plaza, board(-25, 13, -9.2, 19.6));
  // A pavement along the museum, and a lawn with a kerb that lets one in at the door.
  lay(Lay.Walk, board(-6, 0, 57.5, 2.9));
  lay(Lay.Walk, board(3.2, 2.8, 7.6, 6.4));
  lay(Lay.Verge, board(-6, 2.9, 3.2, 6.4));
  lay(Lay.Verge, board(7.6, 2.9, 54, 6.4));
  const tree = (u: number, v: number, kind: number, tall: number): void => {
    const [x, z] = from(FRONT, u, v);
    tile.trees.push({ x, z, kind, size: (tall * 9) / 128 });
  };
  for (const [u, v, tall] of [
    [-3.4, 4.7, 2.6],
    [-1.2, 4.4, 2.8],
    [1.2, 4.6, 1.9],
    [2.4, 5, 1.5],
    [8.6, 4.8, 1.8],
    [10.2, 4.5, 1.7],
    [12.6, 4.8, 1.9],
    [17, 4.8, 2],
    [19, 4.7, 2.2],
    [21, 4.9, 2.1],
  ] as const)
    tree(u, v, PLANTED.Bush, tall);
  for (const [u, v] of [
    [-28.6, 5.2],
    [-29.8, 7],
    [-25.2, 4.2],
  ] as const)
    tree(u, v, PLANTED.Bush, 1.7);
  for (const i of count(7)) {
    const [x, z] = from(FRONT, -24.4 + i * 2.5, 19.2);
    tile.things.push({ x, z, kind: ThingKind.Bollard, angle: 0, r: 1 });
  }
  // The bays: by the wall, by the lawn along the boulevard, and a row that stands in the middle of it all.
  const lines = (at: number, v0: number, v1: number): void =>
    void tile.stripes.push({
      kind: Stripe.Edge,
      line: ring([
        [at, v0],
        [at, v1],
      ]),
    });
  const taken = tile.cars.map(({ x, z }) => [x, z] as const);
  const park = (u: number, v: number, turn: number, luck: number): void => {
    const [x, z] = from(FRONT, u, v);
    if (hash2(Math.round(u * 10), Math.round(v), 19) > luck) return;
    if (taken.some(([a, b]) => Math.hypot(a - x, b - z) < 2.5)) return;
    tile.cars.push({ x, z, yaw: FRONT.angle + turn });
  };
  const way = (u: number): boolean => u > ROAD0 && u < ROAD1;
  for (let u = 58.5; u < 158; u += 2.62) {
    if (way(u)) continue;
    const back = hash2(Math.round(u), 7, 7) < 0.3 ? 1 : -1;
    // The hall comes further forward than the wall beside it.
    const near = u < 73 ? 6 : 3.9;
    lines(u - 1.31, near - 2.4, near + 2.4);
    park(u, near, (back * Math.PI) / 2, 0.82);
  }
  for (let u = 45.4; u < 160; u += 2.64) {
    lines(u - 1.32, 15.6, 20.6);
    park(u, 18.1, Math.PI / 2, 0.8);
  }
  for (let u = 74; u < 150; u += 5.3) if (!way(u) && !way(u - 3) && !way(u + 3)) park(u, 13.7, 0, 0.55);
}

/** What stands by itself, for `monuments.ts` to put up; the rectangles take away what the map has there. */
export const BEFORE: readonly Monument[] = [
  { x: -1358, z: -972.1, angle: -0.3, clear: [-4, -4, 4, 4], build: giraffe },
  { ...FRONT, clear: [-30, 0.5, -4, 14], build: forecourt },
  {
    ...FRONT,
    x: from2(FRONT, 25, 0)[0],
    z: from2(FRONT, 25, 0)[1],
    clear: [-28, 0.2, 32, 6.5],
    build: () => {},
  },
];
function from2(p: Spot, u: number, v: number): [number, number] {
  // As `masonry.ts` may still be loading when this runs.
  const [c, s] = [Math.cos(p.angle), Math.sin(p.angle)];
  return [p.x + u * c - v * s, p.z + u * s + v * c];
}
