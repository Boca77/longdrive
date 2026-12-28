/**
 * Where people go on a free day: the zoo with its giraffe and the museum of natural history beside it, and the water
 * park by the arena, whose pools and slides lie as they are on the map. How high the slides are is a guess.
 */
import { BLANK } from '../render/city/facade';
import { type GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';
import { perched, seaLion } from './animals';
import { set } from './kit';
import { type Builder, from, round, type Spot, stop, within } from './masonry';
import { walls, type Yard } from './raise';
import { signOn } from './signs';
import type { Rings } from './tile';
import { BEFORE, museum, zooHouse } from './zoofront';

const DARK = rgb(0x3f4348);
const WATER = rgb(0x3fb3cf);
const TILE = rgb(0xe8eef0);
const WOOD = rgb(0x6d4a30);

/** A round pool with a rock in it, and the sea lions on that. */
function seaLions(y: Yard, p: Spot, h: number): void {
  const rim = h + 1;
  y.round(round(p, 0, 0, 9.6, 28), h - 1.5, rim, 0, 1, BLANK, 3, TILE);
  y.cap(round(p, 0, 0, 9.6, 28), rim - 0.3, WATER);
  within(y, p, 0, (g) => {
    g.cylinder(-3, h, -2, 3.2, h + 1.9, 1.7, 9, rgb(0x9d968a));
  });
  y.block(p.x, p.z, 7.6, 7.6, 0, h - 2, rim);
  y.block(p.x, p.z, 7.6, 7.6, Math.PI / 4, h - 2, rim);
}

/** The sea lions themselves: two on the rock, one on the rim, one with its head out of the water. */
function swimmers(g: GeoBuilder, p: Spot, h: number): void {
  for (const [x, up, z, turn] of [
    [-3.4, 1.88, -2, 0.4],
    [-2.4, 1.88, -1.4, 2.2],
    [2.5, 0.35, 4, -0.8],
    [4.6, 0.3, -3.6, 1.9],
  ] as const) {
    set(g, p.x + x, h + up, p.z + z, turn);
    seaLion(g);
  }
  g.reset();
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
  });
  y.block(p.x, p.z, 6.4, 6.4, 0, h - 2, h + 4);
}

/** The eagles on their tree. */
function roost(g: GeoBuilder, p: Spot, h: number): void {
  for (const [x, up, z, turn] of [
    [2.3, 4.85, 0.9, 1.2],
    [0.2, 4.2, 0.2, 2.6],
  ] as const) {
    set(g, p.x + x, h + up, p.z + z, turn);
    perched(g, 'eagle');
  }
  g.reset();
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

export const OUTINGS: Partial<Record<number, Builder>> = { 104: zooHouse, 105: museum };

/** What of it stands by itself, for `monuments.ts` to put up. */
export const OUTSIDE = [
  ...BEFORE,
  { x: -1261.2, z: -990.8, angle: 0, clear: [-11, -11, 11, 11], build: seaLions, detail: swimmers },
  { x: -1242.8, z: -1092.2, angle: 0, clear: [-9, -9, 9, 9], build: eagles, detail: roost },
  { x: -2400, z: -1556, angle: 0, clear: [-52, -38, 52, 36], build: waterPark },
  { x: -1045.5, z: 853.5, angle: 0.78, clear: [-6, -1.5, 6, 1.5], build: clinics },
] as const;
