/**
 * Where people go on a free day: the zoo with its giraffe and the museum of natural history beside it, and the water
 * park by the arena, whose pools and slides lie as they are on the map. How high the slides are is a guess.
 */
import { BLANK, SHOPS } from '../render/city/facade';
import { type GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';
import { type Builder, from, mass, onWalls, round, type Spot, stop, within } from './masonry';
import { shelf, walls, type Yard } from './raise';
import { long, signOn } from './signs';
import type { Rings } from './tile';

const CREAM = rgb(0xe2dccb);
const SAND = rgb(0xcbbb98);
const BRICK = rgb(0x8a4a37);
const DARK = rgb(0x3f4348);
const PANE = rgb(0x4f626c);
const RUST = rgb(0x7c3226);
const GREEN = rgb(0x4cae3a);
const TAR = rgb(0x807c74);
const WATER = rgb(0x3fb3cf);
const TILE = rgb(0xe8eef0);
const GREY = rgb(0x7e7b78);
const WOOD = rgb(0x6d4a30);

/** The wall that looks to the boulevard. */
const toStreet = (n: readonly [number, number]): boolean => n[1] * 0.826 - n[0] * 0.564 > 0.9;

/** The house at the gate of the zoo: glass below, and windows between fins of pale concrete above. */
const zoo: Builder = (y, p) => {
  const ground = p.high + 0.05;
  const [first, top] = [ground + 3.9, ground + 7.6];
  y.stop(p, top);
  y.round(p.rings, p.low - 1, first, 1, 2, SHOPS, 6, DARK);
  mass(y, p.rings, first, top, CREAM, { roof: TAR, rim: 0 });
  const sides = walls(p.rings);
  onWalls(y, p.rings, 3, (g, l, k) => {
    g.box(-l / 2 - 0.5, top, -0.6, l / 2 + 0.5, top + 0.35, 0.8, RUST, { bottom: true });
    if (l < 14) {
      shelf(g, -l / 2, p.low - 1, l / 2, first, 0.1, BRICK);
      return;
    }
    const n = Math.round(l / 3.5);
    for (let i = 0; i < n; i++) {
      const u = -l / 2 + ((i + 0.5) * l) / n;
      shelf(g, u - 0.95, first + 0.9, u + 0.95, top - 0.5, 0.05, PANE);
      for (const e of [-1.62, -1.12, 1.02, 1.5]) shelf(g, u + e, first, u + e + 0.18, top, 0.4, CREAM);
    }
    if (!toStreet(sides[k]!.n)) return;
    g.box(-l / 2 + 2, first - 0.7, 0, l / 2, first + 0.55, 1.9, DARK, { bottom: true });
    for (let u = -l / 2 + 2.4; u < l / 2; u += 5)
      g.box(u - 0.2, ground - 0.6, 1.3, u + 0.2, first, 1.7, DARK);
  });
  const w = sides.find((q) => toStreet(q.n) && q.long > 14);
  if (!w) return;
  const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
  const front: Spot = { x: (w.a[0] + w.b[0]) / 2, z: (w.a[1] + w.b[1]) / 2, angle };
  let u = -7.5;
  for (const [word, dot] of [
    ['SKOPJE', 0.1],
    ['ZOO', 0.17],
  ] as const) {
    const wide = long(word, dot);
    const [x, z] = from(front, u + wide / 2, 1.9);
    signOn(y.solid, { x, y: first - 0.5, z, angle, out: 0.09 }, word, wide, dot * 9.5, GREEN);
    u += wide + 0.7;
  }
};

const [RED, PINK, YELLOW, TEAL, NAVY] = [0xa8283c, 0xd8558c, 0xe9b52e, 0x35a59a, 0x3b3277].map(rgb) as [
  Rgb,
  Rgb,
  Rgb,
  Rgb,
  Rgb,
];

/** Bright paint on a box that hangs from the wall: large leaves about a flower. */
function painted(g: GeoBuilder, u: number, y0: number, ground: Rgb, leaf: Rgb, eye: Rgb): void {
  const [w, h, out] = [5, 5.2, 1.7];
  g.box(u - w, y0, 0, u + w, y0 + h + 0.7, out, RUST, { bottom: true });
  shelf(g, u - w + 0.15, y0 + 0.1, u + w - 0.15, y0 + h, out + 0.04, ground);
  const m = y0 + h / 2;
  const v = out + 0.07;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const at = (b: number, r: number): P3 => [u + Math.cos(b) * r * 1.75, m + Math.sin(b) * r, v];
    g.tri(at(a - 0.24, 1.05), at(a, i % 2 ? 2.45 : 2.1), at(a + 0.24, 1.05), i % 3 ? leaf : NAVY);
    g.tri(at(a, 0), at(a - 0.28, 1), at(a + 0.28, 1), i % 2 ? eye : shade(eye, 0.8));
  }
}

/** The museum: brick with a pale band under the roof, and at one end a tower of five slabs. */
const museum: Builder = (y, p) => {
  const ground = p.high + 0.05;
  const [band, top] = [ground + 4.2, ground + 7.2];
  y.stop(p, top);
  mass(y, p.rings, p.low - 1, band, BRICK, { rim: 0 });
  mass(y, p.rings, band, top, SAND, { roof: TAR, rim: 0.5, ledge: RUST });
  const sides = walls(p.rings);
  onWalls(y, p.rings, 4, (g, l, k) => {
    for (let u = -l / 2 + 0.4; u < l / 2 - 0.3; u += 0.95)
      shelf(g, u, band + 0.2, u + 0.35, top - 0.1, 0.16, shade(SAND, 0.86));
    if (!toStreet(sides[k]!.n) || l < 30) return;
    painted(g, l / 2 - 26, ground + 2.7, RED, PINK, YELLOW);
    painted(g, l / 2 - 7.5, ground + 2.7, TEAL, YELLOW, PINK);
  });
  const w = sides.find((q) => toStreet(q.n) && q.long > 30);
  if (!w) return;
  const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
  const o: Spot = { x: w.a[0], z: w.a[1], angle };
  const slab = 2.75;
  const [mx, mz] = from(o, 8.6, -7.4);
  y.block(mx, mz, 8.4, 8.6, angle, p.low - 3, ground + 3.4 + 5 * slab);
  within(y, o, 0, (g) => {
    g.box(1, p.low - 1, -15, 16.2, ground + 3.4, 0.7, PANE);
    for (let u = 1.2; u < 16.4; u += 2.9) g.box(u, p.low - 1, -15.2, u + 0.35, ground + 3.4, 1, SAND);
    for (let f = 0; f < 5; f++) {
      const h = ground + 3.4 + f * slab;
      const e = 0.25 + f * 0.16;
      g.box(0.6, h, -15.4, 16.6, h + 0.3, 0.8, DARK);
      g.box(0.4 - e, h + 0.3, -15.6 - e, 16.8 + e, h + slab, 1 + e, SAND, { bottom: true });
      // Holes no larger than a hand, by threes.
      if (f)
        for (const u of [5, 11])
          for (const k of [0, 0.75, 1.5])
            g.box(u + k, h + 1.4, 1 + e, u + k + 0.4, h + 1.75, 1.04 + e, DARK, { bottom: true });
    }
    // A terrace under a roof of its own at the back of the top.
    const h = ground + 3.4 + 5 * slab;
    g.box(-0.9, h - 1.5, -16.9, 18, h - 1.1, -7, DARK, { bottom: true });
    g.box(-1.1, h, -17, 18.2, h + 0.4, 2.2, RUST, { bottom: true, top: TAR });
  });
};

/** The giraffe on its round bed before the gate, nine metres high. */
function giraffe(y: Yard, p: Spot, h: number): void {
  const [hide, patch] = [rgb(0xd9b36c), rgb(0x74421f)];
  within(y, p, h, (g) => {
    g.cylinder(0, -1, 0, 2.9, 0.55, 2.8, 20, rgb(0x9b958a));
    g.cylinder(0, 0.5, 0, 2.5, 0.75, 2.3, 16, rgb(0x54422f));
    const at = (t: number): P3 => [Math.sin(t * 1.5) * 0.35, 0.6 + t * 7.6, 0];
    const wide = (t: number): number => 0.78 - 0.44 * t;
    for (let i = 0; i < 9; i++) {
      const [a, b] = [i / 9, (i + 1) / 9];
      const [[x, l]] = [at(a)];
      g.cylinder(x, l, 0, wide(a), at(b)[1] + 0.05, wide(b), 12, hide, { cap: false });
      for (let k = 0; k < 7; k++) {
        const q = ((k + (i % 2) / 2) / 7) * Math.PI * 2;
        const r = wide(a) * 0.985;
        g.beam(
          [x + Math.cos(q) * r, l + 0.12, Math.sin(q) * r],
          [x + Math.cos(q) * wide(b) * 0.97, at(b)[1] - 0.1, Math.sin(q) * wide(b) * 0.97],
          0.17 - i * 0.008,
          patch,
        );
      }
    }
    const [x, t] = at(1);
    g.beam([x - 0.3, t + 0.15, 0], [x + 0.75, t + 0.3, 0], 0.36, hide);
    g.beam([x + 0.7, t + 0.24, 0], [x + 1.35, t, 0], 0.22, shade(hide, 0.9));
    for (const s of [1, -1]) {
      g.beam([x, t + 0.4, s * 0.17], [x - 0.08, t + 1.05, s * 0.2], 0.06, patch);
      g.beam([x - 0.15, t + 0.3, s * 0.3], [x - 0.35, t + 0.62, s * 0.8], 0.1, hide);
      g.beam([x + 0.45, t + 0.42, s * 0.3], [x + 0.55, t + 0.42, s * 0.34], 0.07, DARK);
    }
  });
  stop(y, p, -2.8, -2.8, 2.8, 2.8, h - 1, h + 1.2);
}

/** Something on four legs: `long` from its chest to its tail. */
function beast(g: GeoBuilder, x: number, z: number, turn: number, size: number, c: Rgb, trunk = true): void {
  const [co, si] = [Math.cos(turn), Math.sin(turn)];
  const at = (u: number, h: number, v: number): P3 => [
    x + (u * co - v * si) * size,
    h * size,
    z + (u * si + v * co) * size,
  ];
  g.beam(at(-0.75, 1.15, 0), at(0.65, 1.2, 0), 0.48 * size, c);
  g.beam(at(0.6, 1.4, 0), at(1.15, 1.5, 0), 0.34 * size, c);
  for (const u of [-0.6, 0.5])
    for (const v of [-0.3, 0.3]) g.beam(at(u, -0.2, v), at(u, 0.95, v), 0.16 * size, c);
  g.beam(at(-0.78, 1.3, 0), at(-0.95, 0.6, 0), 0.04 * size, shade(c, 0.8));
  if (!trunk) return;
  g.beam(at(1.12, 1.4, 0), at(1.42, 0.9, 0), 0.13 * size, c);
  g.beam(at(1.42, 0.92, 0), at(1.4, 0.3, 0), 0.09 * size, c);
  for (const s of [1, -1])
    g.beam(at(0.75, 1.5, s * 0.36), at(0.6, 1.2, s * 0.62), 0.17 * size, shade(c, 0.93));
}

/** Two elephants behind a fence of posts. */
function elephants(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    beast(g, 0, 0, 0.6, 1.75, GREY);
    beast(g, -9, 6, 2.5, 1.35, shade(GREY, 1.08));
    for (let i = -6; i <= 6; i++) {
      g.cylinder(i * 2.4, -0.6, 13, 0.11, 1.5, 0.11, 6, WOOD);
      if (i < 6) for (const t of [0.6, 1.2]) g.beam([i * 2.4, t, 13], [i * 2.4 + 2.4, t, 13], 0.05, WOOD);
    }
  });
}

/** A round pool with a rock in it, and the sea lions on that. */
function seaLions(y: Yard, p: Spot, h: number): void {
  const rim = h + 1;
  y.round(round(p, 0, 0, 9.6, 28), h - 1.5, rim, 0, 1, BLANK, 3, TILE);
  y.cap(round(p, 0, 0, 9.6, 28), rim - 0.3, WATER);
  within(y, p, 0, (g) => {
    g.cylinder(-3, h, -2, 3.2, h + 1.9, 1.7, 9, rgb(0x9d968a));
    for (const [x, z, t] of [
      [-3.4, -2, 0.4],
      [-2.1, -1.2, 2.2],
    ] as const) {
      const [c, s] = [Math.cos(t), Math.sin(t)];
      g.beam([x - c, h + 2.05, z - s], [x + c * 0.4, h + 2.3, z + s * 0.4], 0.27, DARK);
      g.beam([x + c * 0.4, h + 2.3, z + s * 0.4], [x + c * 0.7, h + 3, z + s * 0.7], 0.19, DARK);
    }
  });
  y.block(p.x, p.z, 7.6, 7.6, 0, h - 2, rim);
  y.block(p.x, p.z, 7.6, 7.6, Math.PI / 4, h - 2, rim);
}

/** The great cage of the eagles: hoops up to a point, and the net on them. */
function eagles(y: Yard, p: Spot, h: number): void {
  const n = 12;
  within(y, p, h, (g) => {
    const at = (i: number, [r, t]: readonly [number, number]): P3 => {
      const a = (i / n) * Math.PI * 2;
      return [Math.cos(a) * r, t, Math.sin(a) * r];
    };
    const line = [
      [8, -0.5],
      [8, 4],
      [6.2, 6.8],
      [3.2, 8.5],
      [0, 9],
    ] as const;
    for (let i = 0; i < n; i++)
      for (let k = 0; k + 1 < line.length; k++) {
        g.beam(at(i, line[k]!), at(i, line[k + 1]!), 0.06, DARK);
        if (k && k < 4) g.beam(at(i, line[k]!), at(i + 1, line[k]!), 0.03, DARK);
      }
    g.beam([0, -0.5, 0], [0.3, 4.2, 0.2], 0.2, WOOD);
    g.beam([0.2, 3.2, 0], [2.6, 4.8, 1], 0.1, WOOD);
    g.beam([2.1, 4.6, 0.8], [2.3, 5.3, 0.9], 0.17, shade(WOOD, 0.7));
  });
  y.block(p.x, p.z, 6.4, 6.4, 0, h - 2, h + 4);
}

const BLUE = rgb(0x2f7fc4);

/** A slide from one height to another along a line on the ground, on posts. */
function chute(
  y: Yard,
  line: readonly P2[],
  h0: number,
  h1: number,
  half: number,
  c: Rgb,
  posts = true,
): void {
  const g = y.solid;
  const far = [0];
  for (let i = 1; i < line.length; i++)
    far.push(far[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
  const all = far.at(-1)!;
  // Steep at first, and level where it runs out.
  const high = (d: number): number => h1 + (h0 - h1) * (1 - d / all) ** 1.35;
  const steps = Math.ceil(all / 2.2);
  const at = (k: number): { x: number; z: number; y: number } => {
    const d = (all * k) / steps;
    let i = 1;
    while (i < line.length - 1 && far[i]! < d) i++;
    const t = (d - far[i - 1]!) / (far[i]! - far[i - 1]! || 1);
    const [a, b] = [line[i - 1]!, line[i]!];
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, y: high(d) };
  };
  const side = (k: number): readonly [number, number] => {
    const [a, b] = [at(Math.max(0, k - 1)), at(Math.min(steps, k + 1))];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return [-(b.z - a.z) / l, (b.x - a.x) / l];
  };
  for (let k = 0; k < steps; k++) {
    const [a, b, n, m] = [at(k), at(k + 1), side(k), side(k + 1)];
    const p = (e: number, up: number): P3 => [a.x + n[0] * e, a.y + up, a.z + n[1] * e];
    const q = (e: number, up: number): P3 => [b.x + m[0] * e, b.y + up, b.z + m[1] * e];
    const face = (s: P3, t: P3, u: P3, v: P3, tone: Rgb): void => {
      g.quad(s, t, u, v, tone);
      g.quad(v, u, t, s, shade(tone, 0.8));
    };
    face(p(half, 0), q(half, 0), q(-half, 0), p(-half, 0), shade(WATER, 1.15));
    for (const s of [1, -1])
      face(p(s * half, 0), q(s * half, 0), q(s * half * 1.12, 0.45), p(s * half * 1.12, 0.45), c);
    if (posts && k % 3 === 1 && a.y - y.lie.height(a.x, a.z) > 1.2)
      g.cylinder(a.x, y.lie.height(a.x, a.z) - 0.5, a.z, 0.12, a.y - 0.05, 0.12, 6, TILE, { cap: false });
  }
}

type P2 = readonly [number, number];
const ring = (line: readonly P2[]): Rings => [new Float32Array(line.flat())];

const POOLS: readonly (readonly P2[])[] = [
  [
    [-2363.5, -1571.8],
    [-2365.8, -1568],
    [-2369.9, -1555],
    [-2370.4, -1549.5],
    [-2362.8, -1544.8],
    [-2355.5, -1544],
    [-2348, -1544.8],
    [-2348.3, -1568.9],
  ],
  [
    [-2424.4, -1546.9],
    [-2424.6, -1535.7],
    [-2417, -1535.6],
    [-2416.7, -1546.7],
  ],
  [
    [-2403.9, -1588.9],
    [-2405.4, -1587.4],
    [-2405.4, -1584.6],
    [-2399.1, -1582.8],
    [-2394.4, -1583.7],
    [-2393, -1585.1],
    [-2393, -1588.2],
  ],
  [
    [-2391.6, -1576.3],
    [-2388.8, -1576.8],
    [-2385.7, -1576.8],
    [-2380.2, -1574.4],
    [-2377.1, -1567.2],
    [-2379, -1557.9],
    [-2385.2, -1552.5],
    [-2392.6, -1553.2],
    [-2398, -1558.1],
    [-2399.8, -1564.4],
  ],
];

/** The pools, the tower with four slides, and the six lanes side by side from the other one. */
function waterPark(y: Yard, _: Spot, h: number): void {
  const g = y.solid;
  for (const line of POOLS) {
    const at = h + 0.42;
    const [mx, mz] = [0, 1].map((k) => line.reduce((s, q) => s + q[k]!, 0) / line.length) as [number, number];
    const wider = line.map(([x, z]) => [mx + (x - mx) * 1.06, mz + (z - mz) * 1.06] as const);
    y.round(ring(wider), h - 1, at, 0, 1, BLANK, 3, TILE);
    y.cap(ring(wider), at, TILE);
    y.cap(ring(line), at + 0.03, WATER);
    for (const { a, b, long: l } of walls(ring(wider)))
      y.block(
        (a[0] + b[0]) / 2,
        (a[1] + b[1]) / 2,
        l / 2,
        0.2,
        Math.atan2(b[1] - a[1], b[0] - a[0]),
        h - 1,
        at + 0.3,
        false,
      );
  }
  // Up to the four.
  const deck = h + 9.2;
  const tower: Spot = { x: -2426, z: -1574, angle: 0 };
  within(y, tower, h, (q) => {
    for (const f of [3, 6.1, 9.2]) q.box(-4.6, f - 0.25, -5.4, 4.2, f, 6, TILE, { bottom: true });
    for (const u of [-4.4, -0.2, 4])
      for (const v of [-5.2, 0.3, 5.8]) q.box(u - 0.15, -1, v - 0.15, u + 0.15, 12, v + 0.15, BLUE);
    q.box(-5, 12, -5.8, 4.6, 12.3, 6.4, rgb(0xd8483a), { bottom: true });
    for (let f = 0; f < 3; f++) {
      const [a, b]: [P3, P3] =
        f % 2
          ? [
              [-3.6, f * 3.1, 5],
              [-3.6, f * 3.1 + 3, -4.4],
            ]
          : [
              [-3.6, f * 3.1, -4.4],
              [-3.6, f * 3.1 + 3, 5],
            ];
      for (const u of [-0.7, 0.7]) q.beam([a[0] + u, a[1], a[2]], [b[0] + u, b[1], b[2]], 0.09, DARK);
      for (let i = 0; i < 12; i++) {
        const t = (i + 0.5) / 12;
        q.box(
          -4.3,
          a[1] + 3 * t - 0.05,
          a[2] + (b[2] - a[2]) * t - 0.16,
          -2.9,
          a[1] + 3 * t,
          a[2] + (b[2] - a[2]) * t + 0.16,
          TILE,
          { bottom: true },
        );
      }
    }
    for (const v of [-5.4, 6]) q.box(-4.6, 10.1, v - 0.04, 4.2, 10.2, v + 0.04, DARK, { bottom: true });
  });
  stop(y, tower, -4.6, -5.4, 4.2, 6, h - 1, h + 12);
  const [yellow, red, green] = [rgb(0xf0c132), rgb(0xd8483a), rgb(0x3fa55a)];
  chute(
    y,
    [
      [-2422.7, -1568.3],
      [-2422.7, -1546.8],
    ],
    deck,
    h + 0.8,
    0.65,
    yellow,
  );
  chute(
    y,
    [
      [-2421.7, -1576.3],
      [-2416.6, -1576.3],
      [-2414.8, -1574.6],
      [-2414.8, -1571.5],
      [-2416.3, -1568.5],
      [-2420.4, -1563.4],
      [-2420.1, -1546.8],
    ],
    h + 6.1,
    h + 0.8,
    0.7,
    green,
  );
  chute(
    y,
    [
      [-2427.8, -1568],
      [-2430.2, -1551.7],
      [-2429.6, -1540.1],
    ],
    deck,
    h + 0.7,
    0.8,
    red,
  );
  chute(
    y,
    [
      [-2429.6, -1540.1],
      [-2433.7, -1540.1],
      [-2435.3, -1584.4],
    ],
    h + 0.65,
    h + 0.4,
    0.9,
    BLUE,
    false,
  );
  chute(
    y,
    [
      [-2428.1, -1579.7],
      [-2427.7, -1588.1],
      [-2426.7, -1590.9],
      [-2423.8, -1593.3],
      [-2419.6, -1594.1],
      [-2416, -1593.3],
      [-2412.9, -1591.7],
      [-2416.8, -1590.4],
      [-2419, -1588.7],
      [-2418.9, -1585.4],
      [-2415.3, -1583.2],
      [-2411.3, -1583.8],
      [-2411, -1587.7],
      [-2405.4, -1587.4],
    ],
    h + 6.1,
    h + 0.8,
    0.75,
    BLUE,
  );
  // The six, on a deck of their own.
  const start: Spot = { x: -2445, z: -1528.6, angle: 0.04 };
  within(y, start, h, (q) => {
    q.box(-5, 7.8, -4, 5, 8.1, 3.6, TILE, { bottom: true });
    for (const u of [-4.8, 0, 4.8])
      for (const v of [-3.8, 3.4]) q.box(u - 0.15, -1, v - 0.15, u + 0.15, 9.2, v + 0.15, BLUE);
    for (const v of [-4, 3.6]) q.box(-5, 9, v - 0.04, 5, 9.1, v + 0.04, DARK, { bottom: true });
    for (let i = 0; i < 24; i++)
      q.box(-5.4 - i * 0.3, 7.7 - i * 0.33, -2.6, -5.1 - i * 0.3, 7.8 - i * 0.33, -0.8, TILE, {
        bottom: true,
      });
    for (const v of [-2.6, -0.8]) q.beam([-5, 7.7, v], [-12.3, -0.2, v], 0.08, DARK);
  });
  stop(y, start, -5, -4, 5, 3.6, h - 1, h + 8.1);
  const lanes: readonly (readonly [number, number])[] = [
    [-1530.6, -1526.9],
    [-1529.7, -1526],
    [-1529, -1525.1],
    [-1527.4, -1523.1],
    [-1525.9, -1521.4],
    [-1524.8, -1520.3],
  ];
  lanes.forEach(([a, b], i) =>
    chute(
      y,
      [
        [-2440, a],
        [-2377, b],
      ],
      h + 8,
      h + 0.4,
      0.44,
      [BLUE, yellow, red, green, BLUE, yellow][i]!,
      i === 1 || i === 4,
    ),
  );
  // Sunshades on the lawn.
  for (let i = 0; i < 14; i++) {
    const [x, z] = [-2411 + (i % 7) * 5.2, -1560 + Math.floor(i / 7) * 12 + (i % 2) * 2];
    if (x > -2401 && x < -2376) continue;
    const e = y.lie.height(x, z);
    g.cylinder(x, e - 0.3, z, 0.05, e + 2.3, 0.05, 5, WOOD, { cap: false });
    g.cylinder(x, e + 2, z, 1.6, e + 2.6, 0.05, 9, rgb(0xd9c08a), { cap: false });
  }
}

/** The way in to the clinics: three boards over white posts, with an H on each. */
function clinics(y: Yard, p: Spot, h: number): void {
  const [board, white] = [rgb(0x2f2c55), rgb(0xdfe1e0)];
  within(y, p, h, (g) => {
    for (const u of [-1.8, 2.6]) {
      g.box(u - 0.45, -1, -0.35, u + 0.45, 4.6, 0.35, white);
      g.box(u - 0.4, 2.1, 0.35, u + 0.4, 3.1, 0.4, board, { bottom: true });
    }
    g.box(-5.6, 3.9, -0.16, -2.2, 5, 0.16, board, { bottom: true });
    g.box(-2.2, 4, -0.2, 2.8, 5.5, 0.2, board, { bottom: true });
    g.box(2.8, 3.9, -0.16, 6, 5, 0.16, board, { bottom: true });
    for (const u of [-5.5, 5.9]) g.box(u - 0.09, -1, -0.09, u + 0.09, 3.9, 0.09, DARK);
  });
  const say = (u: number, up: number, out: number, text: string, wide: number, high: number): void => {
    const [x, z] = from(p, u, out);
    signOn(y.solid, { x, y: h + up, z, angle: p.angle, out: 0.04 }, text, wide, high, white);
  };
  for (const u of [-1.8, 2.6]) say(u, 2.25, 0.4, 'H', 0.7, 0.85);
  say(-3.9, 4.45, 0.16, 'ВЛЕЗ', 2.6, 0.45);
  say(-3.9, 4, 0.16, 'HYRJE ENTRANCE', 3, 0.42);
  say(0.3, 4.75, 0.2, 'УНИВЕРЗИТЕТСКИ КЛИНИЧКИ', 4.6, 0.5);
  say(0.3, 4.25, 0.2, 'ЦЕНТАР МАЈКА ТЕРЕЗА', 4.2, 0.5);
  say(4.4, 4.3, 0.16, 'UNIVERSITY CLINICAL', 2.9, 0.4);
  for (const u of [-1.8, 2.6]) stop(y, p, u - 0.45, -0.35, u + 0.45, 0.35, h - 1, h + 4.6);
}

export const OUTINGS: Partial<Record<number, Builder>> = { 104: zoo, 105: museum };

/** What of it stands by itself, for `monuments.ts` to put up. */
export const OUTSIDE = [
  { x: -1358, z: -972.1, angle: -0.3, clear: [-4, -4, 4, 4], build: giraffe },
  { x: -1335, z: -1156, angle: 0.3, clear: [-15, -12, 15, 14], build: elephants },
  { x: -1261.2, z: -990.8, angle: 0, clear: [-11, -11, 11, 11], build: seaLions },
  { x: -1242.8, z: -1092.2, angle: 0, clear: [-9, -9, 9, 9], build: eagles },
  { x: -2400, z: -1556, angle: 0, clear: [-52, -38, 52, 36], build: waterPark },
  { x: -1045.5, z: 853.5, angle: 0.78, clear: [-6, -1.5, 6, 1.5], build: clinics },
] as const;
