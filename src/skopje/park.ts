/**
 * The city park: the stage called the shell, the labyrinth of hedges, beds of flowers, busts and statues, the merry-go-
 * round by the pond, the pavilion there, dinosaurs, and shelters of wood. The square at the entrance is in `lotos.ts`. Where they are comes from OpenStreetMap and from photographs that
 * know where they were taken, and what they look like from those photographs. The dinosaurs are free of any likeness.
 */
import { hash2 } from '../core/math';
import { BLANK } from '../render/city/facade';
import { bar, ellipsoid } from '../render/curves';
import { type GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';
import { beast } from './animals';
import { BRONZE, figure } from './figures';
import { clump, curb, fenced, hedge, type Rails, rod, set } from './kit';
import type { Lie } from './lie';
import { LOTOS, PANEL } from './lotos';
import { type Builder, onWalls, type Spot, stop, within } from './masonry';
import type { Monument } from './monuments';
import { shelf, type Yard } from './raise';
import { long, signOn } from './signs';

type P2 = readonly [number, number];

const CONCRETE = rgb(0xb4afa5);
const ROUGH = rgb(0x9c968a);
const PALE = rgb(0xd6d0c4);
const GRANITE = rgb(0x4c4b4d);
const PINKISH = rgb(0xb09a8c);
const CREAM = rgb(0xe3dac2);
const REDWOOD = rgb(0x8a4a2c);
const ROOF = rgb(0x8f8a80);
const WICKER = rgb(0x6b4a30);
const GRAVEL = rgb(0xe9e5da);
const YEW = rgb(0x3f6b35);
const RIM = rgb(0xa59b89);
const DARK = rgb(0x2f3033);
const PETALS = [0xc62f3b, 0xe25a86, 0xf0e6ea, 0xd23b4a, 0xe9b43c, 0x8c4a9c].map(rgb);

/** Paint that somebody has sprayed on a wall: patches of colour, and nothing one could read. */
function sprayed(
  g: GeoBuilder,
  u0: number,
  u1: number,
  y0: number,
  y1: number,
  v: number,
  seed: number,
): void {
  const tones = [0x6f9fb8, 0xb8655a, 0xcfb060, 0x6f9a7c, 0x8f7a9f, 0x55555a].map(rgb);
  const n = Math.round((u1 - u0) * 3.4);
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [hash2(i * 5, seed, 1), (i + hash2(i * 3, seed, 2)) / n, hash2(i * 7, seed, 3)];
    const [w, h] = [0.22 + a * 0.4, 0.14 + c * 0.3];
    const [u, y] = [u0 + w + b * (u1 - u0 - 2 * w), y0 + h + a * (y1 - y0 - 2 * h)];
    const t = tones[Math.floor(c * 6)]!;
    g.quad(
      [u - w, y - h, v],
      [u + w * 0.8, y - h * 0.7, v],
      [u + w, y + h, v],
      [u - w * 0.7, y + h * 0.8, v],
      t,
    );
  }
}

/** The shell: a stage with a wall at the back, and over it a roof of concrete that opens like a fan. */
function shell(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    g.box(-6.4, -0.6, -3.2, 6.4, 1, 3.4, shade(CONCRETE, 0.72), { top: CONCRETE });
    for (let i = 0; i < 3; i++)
      g.box(-6.9 - 0 * i, -0.6, 3.4, 6.9, 0.75 - i * 0.25, 3.8 + i * 0.4, shade(CONCRETE, 0.8));
    // The wall bends a little.
    const n = 10;
    const wall = (i: number, up: number, out = 0): P3 => {
      const t = i / n - 0.5;
      return [t * 9.4, up, -2.9 + 1.8 * t * t * 2 + out];
    };
    for (let i = 0; i < n; i++) {
      g.quad(wall(i, 1), wall(i + 1, 1), wall(i + 1, 4.4), wall(i, 4.4), rgb(0xe6e2d8));
      g.quad(wall(i + 1, -0.5, -0.3), wall(i, -0.5, -0.3), wall(i, 4.4, -0.3), wall(i + 1, 4.4, -0.3), ROUGH);
    }
    for (const e of [-1, 1]) g.box(e * 4.9 - 0.2, 0, -2.4, e * 4.9 + 0.2, 4.6, -1.2, ROUGH);
    sprayed(g, -4, 4, 1.1, 3.6, -2.72, 5);
    // The roof: narrow and low behind, wide and arched in front.
    const roof = (i: number, k: number, up = 0): P3 => {
      const [t, s] = [(i / n) * 2 - 1, k / 4];
      return [
        t * (5 + 1.9 * s),
        4.3 + 1.1 * s + (1 - t * t) * (0.25 + 0.55 * s) + up,
        -3.3 + 6.4 * s + (1 - t * t) * 0.7 * s,
      ];
    };
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 4; k++) {
        g.quad(
          roof(i, k + 1, 0.35),
          roof(i + 1, k + 1, 0.35),
          roof(i + 1, k, 0.35),
          roof(i, k, 0.35),
          CONCRETE,
        );
        g.quad(roof(i, k), roof(i + 1, k), roof(i + 1, k + 1), roof(i, k + 1), shade(CREAM, 0.75));
      }
      g.quad(roof(i, 4, -0.35), roof(i + 1, 4, -0.35), roof(i + 1, 4, 0.4), roof(i, 4, 0.4), CREAM);
    }
    for (let k = 0; k < 4; k++) {
      g.quad(roof(n, k + 1), roof(n, k), roof(n, k, 0.35), roof(n, k + 1, 0.35), CREAM);
      g.quad(roof(0, k), roof(0, k + 1), roof(0, k + 1, 0.35), roof(0, k, 0.35), CREAM);
    }
    sprayed(g, -2.6, 2.6, 5.75, 6.25, 3.86, 9);
  });
  stop(y, p, -6.4, -3.2, 6.4, 3.4, h - 1, h + 5);
}

/** Somebody's head and shoulders in bronze, on a slender stone. Looks along x. */
const bust =
  (stone: Rgb = PALE): Monument['build'] =>
  (y, p, h) => {
    within(y, p, h, (g) => {
      g.box(-0.5, -0.4, -0.5, 0.5, 0.35, 0.5, shade(stone, 0.92));
      g.box(-0.27, 0.35, -0.3, 0.27, 2.05, 0.3, stone);
      g.cylinder(0, 2.05, 0, 0.13, 2.2, 0.1, 8, BRONZE);
      ellipsoid(g, [0, 2.42, 0], [0.2, 0.27, 0.33], BRONZE, 10, 6);
      g.cylinder(0.02, 2.6, 0, 0.1, 2.82, 0.085, 8, BRONZE);
      ellipsoid(g, [0.04, 2.93, 0], [0.135, 0.18, 0.12], BRONZE, 10, 7);
      ellipsoid(g, [-0.01, 3.03, 0], [0.135, 0.11, 0.128], shade(BRONZE, 0.7), 9, 5);
      ellipsoid(g, [0.18, 2.91, 0], [0.04, 0.05, 0.025], BRONZE, 6, 4);
    });
    stop(y, p, -0.5, -0.5, 0.5, 0.5, h - 1, h + 3);
  };

/** Goce Delčev, twice as large as he was, on a block of granite on a step. */
function goce(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    g.box(-3.6, -0.6, -3.6, 3.6, 0.75, 3.6, shade(GRANITE, 1.3), { top: rgb(0x8b8781) });
    g.box(-3.7, 0.68, -3.7, 3.7, 0.78, 3.7, GRANITE);
    g.box(-1.15, 0.75, -1.15, 1.15, 3.35, 1.15, PINKISH);
    g.box(1.15, 1.9, -0.45, 1.18, 2.35, 0.45, DARK);
    figure(g, 0, 3.35, 0, 4.2, 0, shade(BRONZE, 0.62), { robe: true, arm: 'point' });
    // The coat over his shoulder, down to the ground.
    bar(
      g,
      [
        [-0.35, 6.7, 0.45],
        [-0.62, 5.4, 0.55],
        [-0.55, 4.2, 0.5],
        [-0.5, 3.4, 0.4],
      ],
      (t) => 0.3 + 0.22 * t,
      shade(BRONZE, 0.55),
      7,
    );
  });
  stop(y, p, -3.6, -3.6, 3.6, 3.6, h - 1, h + 3);
}

/** What was put up a year after the earthquake: tall stones close together, each broken off in another way. */
function quake(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    const stone = (u0: number, u1: number, v: number, high: number, tip: number, c: Rgb): void => {
      const s = (u0 + u1) / 2;
      const foot: P3[] = [
        [u0, 0, -v],
        [u1, 0, -v],
        [u1, 0, v],
        [u0, 0, v],
      ].map(([a, b, d]) => [s + (a! - s) * 0.82, b! - 0.4, d! * 0.85] as P3);
      const top: P3[] = [
        [u0, high, -v],
        [u1, high, -v],
        [u1, high, v],
        [u0, high, v],
      ];
      const end: P3[] = [
        [u0, tip, -v],
        [s, tip, -v],
        [s, tip, v],
        [u0, tip, v],
      ];
      for (const [a, b] of [
        [foot, top],
        [top, end],
      ] as const)
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) % 4;
          g.quad(a[j]!, a[i]!, b[i]!, b[j]!, shade(c, 0.88 + 0.08 * i));
        }
      g.quad(end[3]!, end[2]!, end[1]!, end[0]!, c);
    };
    stone(-0.75, -0.12, 0.42, 2.3, 3.1, ROUGH);
    stone(0.1, 0.72, 0.42, 2.5, 3.5, shade(ROUGH, 1.12));
    g.box(-0.85, 2, -0.36, 0.2, 2.18, 0.36, shade(ROUGH, 0.8), { bottom: true });
    g.box(-1, 1.45, -0.3, -0.4, 2, 0.5, ROUGH, { bottom: true });
    g.box(1.6, -0.2, 0.9, 2.3, 0.35, 1.4, GRANITE);
  });
  stop(y, p, -0.9, -0.5, 0.8, 0.5, h - 1, h + 3);
}

/** Two people hewn out of one rough stone, close together. */
function couple(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    const c = (q: P3): Rgb =>
      shade(ROUGH, 0.72 + 0.4 * hash2(Math.round(q[0] * 5 + q[1] * 3), Math.round(q[2] * 5), 4));
    g.box(-0.75, -0.4, -0.8, 0.75, 0.45, 0.8, shade(ROUGH, 0.9));
    ellipsoid(g, [0, 1.05, 0], [0.5, 0.75, 0.55], c, 9, 6);
    ellipsoid(g, [0, 1.9, 0.02], [0.52, 0.62, 0.78], c, 9, 6);
    ellipsoid(g, [0.02, 2.25, 0.3], [0.4, 0.42, 0.44], c, 9, 6);
    ellipsoid(g, [0.02, 2.05, -0.38], [0.36, 0.42, 0.38], c, 9, 6);
    ellipsoid(g, [0.06, 2.88, 0.3], [0.2, 0.28, 0.18], c, 9, 6);
    ellipsoid(g, [0.06, 2.62, -0.34], [0.18, 0.25, 0.17], c, 9, 6);
    bar(
      g,
      [
        [0.35, 2.25, 0.6],
        [0.6, 1.8, 0.25],
        [0.5, 1.75, -0.35],
      ],
      0.13,
      c,
      6,
    );
  });
  stop(y, p, -0.75, -0.8, 0.75, 0.8, h - 1, h + 2.8);
}

const pieces = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const TAU = Math.PI * 2;

/** Flowers in a basket as wide as a room, with a handle over it, on white stones. */
function basket(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    g.cylinder(0, -0.3, 0, 3.4, 0.08, 3.3, 24, GRAVEL);
    g.cylinder(0, 0, 0, 1.75, 1.15, 1.95, 24, WICKER, { cap: false });
    for (const k of pieces(6))
      for (const i of pieces(24)) {
        const at = (j: number): P3 => {
          const r = 1.79 + k * 0.035 + (j % 2 ? 0.05 : -0.02);
          return [Math.cos((j / 24) * TAU) * r, 0.12 + k * 0.19, Math.sin((j / 24) * TAU) * r];
        };
        g.beam(at(i), at(i + 1), 0.05, shade(WICKER, 0.8 + 0.4 * hash2(i, k, 3)));
      }
    for (const i of pieces(70)) {
      const [a, r] = [i * 2.4, 1.9 * Math.sqrt(i / 70)];
      clump(
        g,
        Math.cos(a) * r,
        1.28 + 0.22 * (1 - r / 2),
        Math.sin(a) * r,
        0.24,
        i % 4 ? PETALS[(i * 7) % 4]! : YEW,
        0.8,
      );
    }
    for (const i of pieces(12))
      clump(
        g,
        Math.cos(i * 0.55) * 1.98,
        0.85 - (i % 3) * 0.2,
        Math.sin(i * 0.55) * 1.98,
        0.17,
        rgb(0x5b8a3c),
        1.3,
      );
    const handle = pieces(13).map((i): P3 => [
      Math.cos((i / 12) * Math.PI) * 1.85,
      1.1 + Math.sin((i / 12) * Math.PI) * 1.75,
      0,
    ]);
    bar(g, handle, 0.055, WICKER, 6);
  });
  stop(y, p, -1.8, -1.8, 1.8, 1.8, h - 1, h + 1.3);
}

/** A round bed: a rim, flowers in rings, and what is clipped to a cone in the middle. */
function bed(g: GeoBuilder, lie: Lie, x: number, z: number, r: number, tall: number): void {
  const circle = (q: number, n = 20): P2[] =>
    pieces(n + 1).map((i) => [x + Math.cos((i / n) * TAU) * q, z + Math.sin((i / n) * TAU) * q]);
  hedge(g, lie, circle(r), 0.42, 0.5, 0.08);
  g.reset();
  const h = lie.height(x, z);
  for (const [k, q] of [0.78, 0.56, 0.34].entries())
    for (const i of pieces(Math.round(q * r * 9))) {
      const a = (i / Math.round(q * r * 9)) * TAU;
      const [u, v] = [x + Math.cos(a) * q * r, z + Math.sin(a) * q * r];
      clump(g, u, lie.height(u, v) + 0.12, v, 0.26, PETALS[(k * 2 + (i % 2)) % 6]!, 0.7);
    }
  if (tall) g.cylinder(x, h, z, 0.55, h + tall, 0.05, 9, YEW);
  g.reset();
}

/** The high bed within a wall of stones, with two thujas. */
function rockery(y: Yard, p: Spot, h: number): void {
  const n = 20;
  const ring: P2[] = pieces(n + 1).map((i) => [
    p.x + Math.cos((i / n) * TAU) * 3.6,
    p.z + Math.sin((i / n) * TAU) * 3.6,
  ]);
  curb(y.solid, y.lie, ring, 0.55, 0.4, RIM);
  within(y, p, h, (g) => {
    g.cylinder(0, -0.2, 0, 3.5, 0.5, 3.3, n, rgb(0x5e7a3b));
    for (const [u, v, t] of [
      [-0.8, 0.4, 5.6],
      [1.1, -0.5, 4.9],
    ] as const) {
      g.cylinder(u, 0.4, v, 0.62, t * 0.55, 0.6, 9, YEW, { cap: false });
      g.cylinder(u, t * 0.55, v, 0.6, t, 0.06, 9, shade(YEW, 1.1));
    }
    for (const i of pieces(16)) {
      const [a, q] = [i * 2.4, 1.2 + 1.7 * hash2(i, 3, 8)];
      clump(
        g,
        Math.cos(a) * q,
        0.7,
        Math.sin(a) * q,
        0.45,
        i % 5 === 0 ? rgb(0xa8323a) : i % 3 ? rgb(0x4f7a3a) : rgb(0x8aa04a),
      );
    }
  });
  stop(y, p, -3, -3, 3, 3, h - 1, h + 1);
}

/** The labyrinth: hedges in rings one within the other, with gaps that never lie in line. */
const MAZE: Spot = { x: -1027.5, z: -901.5, angle: -0.93 };
function maze(g: GeoBuilder, p: Spot, _h: number, lie: Lie): void {
  const at = (q: number, a: number): P2 => {
    // As round at its ends as it is wide, and straight between them.
    const [w, l] = [10.5 * q, 10];
    const [u, v] = [
      Math.cos(a) * w + (Math.cos(a) > 0 ? l : -l) * Math.min(1, Math.abs(Math.cos(a)) * 3),
      Math.sin(a) * w,
    ];
    const [c, s] = [Math.cos(p.angle), Math.sin(p.angle)];
    return [p.x + u * c - v * s, p.z + u * s + v * c];
  };
  for (const [k, q] of [1, 0.8, 0.6, 0.4, 0.2].entries()) {
    const gaps = pieces(k ? 2 : 1).map((i) => k * 2.1 + i * 3.4 + Math.PI / 2);
    const n = Math.round(14 + 40 * q);
    let run: P2[] = [];
    for (const i of pieces(n + 1)) {
      const a = (i / n) * TAU;
      const open = gaps.some((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 1.1 / (12 * q));
      if (!open) run.push(at(q, a));
      if ((open || i === n) && run.length > 1) hedge(g, lie, run, 0.85, 0.62, 0.08);
      if (open) run = [];
    }
    // Walls across, so that one has to turn back.
    if (k < 4)
      for (const i of pieces(3)) {
        const a = k * 1.3 + i * 2.2;
        hedge(g, lie, [at(q, a), at(q - 0.2, a)], 0.85, 0.6, 0.08);
      }
  }
  g.reset();
}

/** The merry-go-round by the pond: a striped roof, mirrors in the middle, and horses on poles. */
function carousel(y: Yard, p: Spot, h: number): void {
  const [red, gold] = [rgb(0xb8342f), rgb(0xd9ae4a)];
  within(y, p, h, (g) => {
    g.cylinder(0, -0.6, 0, 5, 0.35, 5, 24, red, { capColor: WOODEN });
    g.cylinder(0, 0.35, 0, 1.1, 4.2, 1.1, 12, CREAM);
    for (const i of pieces(12)) {
      const at = (r: number, t: number, j = i): P3 => [
        Math.cos((j / 12) * TAU) * r,
        t,
        Math.sin((j / 12) * TAU) * r,
      ];
      const c = i % 2 ? red : CREAM;
      g.tri(at(5.4, 4.1, i + 1), at(5.4, 4.1), [0, 6, 0], c);
      g.tri(at(5.4, 4.1), at(5.4, 4.1, i + 1), [0, 4.3, 0], shade(CREAM, 0.7));
      g.quad(at(5.4, 3.55, i + 1), at(5.4, 3.55), at(5.4, 4.2), at(5.4, 4.2, i + 1), i % 2 ? CREAM : red);
      g.quad(
        at(1.12, 1, i + 1),
        at(1.12, 1),
        at(1.12, 3.4),
        at(1.12, 3.4, i + 1),
        i % 2 ? gold : rgb(0x9fb6c2),
      );
      const q = at(i % 2 ? 4.1 : 2.8, 0);
      rod(g, [q[0], 0.35, q[2]], [q[0], 4.2, q[2]], 0.035, gold);
      g.beam(at(5.3, 0.35), at(5.3, 4), 0.05, gold);
    }
    g.cylinder(0, 6, 0, 0.12, 6.8, 0.02, 6, gold);
  });
  stop(y, p, -4.4, -4.4, 4.4, 4.4, h - 1, h + 4);
}
const WOODEN = rgb(0x9a7550);

function horses(g: GeoBuilder, p: Spot, h: number): void {
  for (const i of pieces(12)) {
    const [a, r] = [(i / 12) * TAU, i % 2 ? 4.1 : 2.8];
    set(g, p.x + Math.cos(a) * r, h + 0.75 + 0.3 * Math.sin(i * 2), p.z + Math.sin(a) * r, a + Math.PI / 2);
    beast(g, i % 3 ? 'pony' : 'horse', {
      size: 0.72,
      coat: [CREAM, rgb(0x5a3a28), rgb(0xd8d4cc), rgb(0x2e2a28)][i % 4]!,
    });
  }
  g.reset();
}

/** A shelter with six sides, a table and a bench in it. */
function gazebo(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    const at = (r: number, t: number, j: number): P3 => [
      Math.cos((j / 6) * TAU) * r,
      t,
      Math.sin((j / 6) * TAU) * r,
    ];
    g.cylinder(0, -0.4, 0, 2.7, 0.14, 2.7, 6, CONCRETE);
    for (const i of pieces(6)) {
      g.beam(at(2.4, 0, i), at(2.4, 2.4, i), 0.08, REDWOOD);
      g.tri(at(3, 2.25, i + 1), at(3, 2.25, i), [0, 3.7, 0], ROOF);
      g.tri(at(3, 2.25, i), at(3, 2.25, i + 1), [0, 3.6, 0], shade(REDWOOD, 0.8));
      if (!i) continue;
      g.beam(at(2.4, 0.9, i), at(2.4, 0.9, i + 1), 0.045, REDWOOD);
      g.beam(at(2.1, 0.45, i), at(2.1, 0.45, i + 1), 0.09, WOODEN);
    }
    g.cylinder(0, 0, 0, 0.1, 0.72, 0.1, 6, REDWOOD);
    g.cylinder(0, 0.72, 0, 0.7, 0.8, 0.7, 8, WOODEN);
  });
  stop(y, p, -2.2, -2.2, 2.2, 2.2, h - 1, h + 2.4);
}

/** Two roofs of red timber side by side, with tables under them. */
function pavilion(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    for (const s of [-3.2, 3.2]) {
      g.box(s - 3, -0.4, -2.3, s + 3, 0.08, 2.3, CONCRETE);
      for (const u of [-2.6, 2.6])
        for (const v of [-1.9, 1.9]) {
          g.beam([s + u, 0, v], [s + u, 2.3, v], 0.1, REDWOOD);
          g.beam([s + u, 1.7, v], [s + u * 0.75, 2.3, v], 0.06, REDWOOD);
          if (v > 0) g.beam([s + u, 2.35, -2.2], [s + u, 2.35, 2.2], 0.09, REDWOOD);
        }
      for (const v of [-1.9, 1.9]) g.beam([s - 2.9, 2.35, v], [s + 2.9, 2.35, v], 0.09, REDWOOD);
      const [e, r]: [number, number] = [2.4, 3.3];
      for (const q of [0, -0.1]) {
        const c = q ? shade(REDWOOD, 0.8) : ROOF;
        const f = (a: P3, b: P3, d: P3, k: P3): void => (q ? g.quad(d, k, b, a, c) : g.quad(a, b, k, d, c));
        f([s - 3.2, e + q, 2.7], [s + 3.2, e + q, 2.7], [s - 3.2, r + q, 0], [s + 3.2, r + q, 0]);
        f([s + 3.2, e + q, -2.7], [s - 3.2, e + q, -2.7], [s + 3.2, r + q, 0], [s - 3.2, r + q, 0]);
      }
      g.box(s - 1.2, 0.7, -0.4, s + 1.2, 0.78, 0.4, WOODEN, { bottom: true });
      for (const v of [-0.85, 0.85])
        g.box(s - 1.2, 0.4, v - 0.15, s + 1.2, 0.47, v + 0.15, WOODEN, { bottom: true });
      for (const u of [-0.9, 0.9]) g.box(s + u - 0.06, 0, -0.85, s + u + 0.06, 0.7, 0.85, REDWOOD);
    }
  });
  stop(y, p, -5.8, -2, 5.8, 2, h - 1, h + 2.4);
}

/** A column of grey granite and the capital of another one, from long before there was a park. */
function relics(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    g.box(-0.45, -0.3, -0.45, 0.45, 0.25, 0.45, ROUGH);
    g.cylinder(0, 0.25, 0, 0.28, 3.9, 0.24, 12, shade(ROUGH, 1.12));
    g.cylinder(0, 3.9, 0, 0.3, 4.1, 0.3, 12, ROUGH);
    g.box(-3.9, -0.3, 1.2, -2.9, 0.65, 2.2, ROUGH);
    g.cylinder(-3.4, 0.65, 1.7, 0.32, 1.1, 0.5, 4, PALE, { cap: false });
    g.box(-3.85, 1.1, 1.25, -2.95, 1.3, 2.15, PALE);
  });
  for (const [u, v] of [
    [0, 0],
    [-3.4, 1.7],
  ] as const)
    stop(y, p, u - 0.5, v - 0.5, u + 0.5, v + 0.5, h - 1, h + 1.4);
}

/** Venus, white, among the trees. */
function venus(y: Yard, p: Spot, h: number): void {
  const white = rgb(0xe8edf0);
  within(y, p, h, (g) => {
    g.box(-0.42, -0.3, -0.42, 0.42, 0.7, 0.42, PALE);
    const limb = (points: readonly P3[], r: (t: number) => number): void => bar(g, points, r, white, 8);
    for (const s of [-1, 1])
      limb(
        [
          [0.02, 0.7, s * 0.09],
          [s > 0 ? 0.08 : 0, 1.15, s * 0.09],
          [0, 1.6, s * 0.09],
        ],
        (t) => 0.06 + 0.05 * t,
      );
    ellipsoid(g, [0, 1.64, 0], [0.15, 0.17, 0.2], white, 9, 6);
    ellipsoid(g, [0, 1.85, 0], [0.11, 0.2, 0.14], white, 9, 6);
    ellipsoid(g, [0.01, 2.06, 0], [0.13, 0.17, 0.19], white, 9, 6);
    limb(
      [
        [0, 2.15, 0.2],
        [0.05, 1.88, 0.25],
        [0.18, 2.0, 0],
      ],
      () => 0.045,
    );
    limb(
      [
        [0, 2.15, -0.2],
        [0.04, 1.85, -0.26],
        [0.17, 1.62, -0.03],
      ],
      () => 0.045,
    );
    g.cylinder(0, 2.2, 0, 0.06, 2.34, 0.05, 7, white);
    ellipsoid(g, [0.02, 2.43, 0], [0.1, 0.13, 0.09], white, 9, 6);
    ellipsoid(g, [-0.05, 2.48, 0], [0.1, 0.1, 0.1], white, 8, 5);
  });
  stop(y, p, -0.42, -0.42, 0.42, 0.42, h - 1, h + 2);
}

/** A woman of stone with a basket of grapes on her shoulder, a little larger than life. Looks along x. */
function vintage(y: Yard, p: Spot, h: number): void {
  const stone = (q: P3): Rgb =>
    shade(ROUGH, 0.78 + 0.22 * hash2(Math.round(q[0] * 9 + q[1] * 5), Math.round(q[2] * 9), 4));
  within(y, p, h, (g) => {
    g.box(-0.85, -0.3, -0.85, 0.85, 0.16, 0.85, shade(PALE, 0.82));
    g.box(-0.6, 0.16, -0.6, 0.6, 0.5, 0.6, shade(PALE, 0.88));
    // The long skirt, gathered at one hip, and the trunk that leans away from the load.
    bar(
      g,
      [
        [0.02, 0.5, 0],
        [0.04, 1, 0.04],
        [0, 1.5, 0.08],
        [-0.02, 1.85, 0.04],
        [0, 2.2, 0],
        [0, 2.42, -0.02],
      ],
      (t) => [0.42, 0.39, 0.37, 0.25, 0.29, 0.17][Math.round(t * 5)]!,
      stone,
      11,
    );
    ellipsoid(g, [0.1, 1.42, 0.2], [0.2, 0.42, 0.18], stone, 8, 6);
    ellipsoid(g, [0.12, 2.1, 0], [0.18, 0.17, 0.27], stone, 9, 6);
    ellipsoid(g, [0.06, 2.62, 0.02], [0.15, 0.19, 0.14], stone, 9, 7);
    ellipsoid(g, [-0.02, 2.7, 0.02], [0.19, 0.17, 0.19], stone, 9, 6);
    // One arm over her head, the other below the basket.
    const limb = (points: readonly P3[]): void => bar(g, points, 0.085, stone, 7);
    limb([
      [0, 2.26, 0.26],
      [-0.02, 2.62, 0.4],
      [0, 2.94, 0.14],
      [0, 2.86, -0.24],
    ]);
    limb([
      [0, 2.2, -0.26],
      [0.24, 1.84, -0.4],
      [0.08, 2.18, -0.5],
    ]);
    g.cylinder(0.02, 2.14, -0.48, 0.2, 2.7, 0.37, 11, shade(ROUGH, 0.86));
    for (const i of pieces(17)) {
      const [a, q] = [i * 2.4, 0.33 * Math.sqrt(i / 17)];
      ellipsoid(g, [0.04 + Math.cos(a) * q, 2.74, -0.48 + Math.sin(a) * q], [0.09, 0.09, 0.09], stone, 6, 4);
    }
    for (const e of [-0.12, 0.14]) ellipsoid(g, [0.36, 0.55, e], [0.14, 0.06, 0.07], stone, 6, 4);
  });
  stop(y, p, -0.85, -0.85, 0.85, 0.85, h - 1, h + 2.8);
}

/** A slender pillar, white and a little crooked, and on it somebody of stone: one stands, one crouches. */
const pillar =
  (crouched: boolean): Monument['build'] =>
  (y, p, h) => {
    const white = rgb(0xe6e2d8);
    within(y, p, h, (g) => {
      g.box(-0.5, -0.3, -0.5, 0.5, 0.22, 0.5, shade(PALE, 0.9));
      g.cylinder(0, 0.22, 0, 0.36, 3.6, 0.3, 9, white, { capColor: white });
      const limb = (points: readonly P3[], r: number): void => bar(g, points, r, white, 7);
      if (crouched) {
        for (const s of [-1, 1]) {
          limb(
            [
              [0.18, 3.62, s * 0.12],
              [0.27, 4.08, s * 0.14],
              [-0.12, 3.86, s * 0.12],
            ],
            0.075,
          );
          limb(
            [
              [-0.02, 4.3, s * 0.17],
              [0.22, 4.12, s * 0.18],
              [0.24, 4.34, s * 0.05],
            ],
            0.05,
          );
        }
        limb(
          [
            [-0.14, 3.86, 0],
            [-0.17, 4.12, 0],
            [0.02, 4.36, 0],
          ],
          0.14,
        );
        ellipsoid(g, [0.18, 4.44, 0], [0.13, 0.13, 0.11], white, 8, 6);
      } else {
        for (const s of [-1, 1]) {
          limb(
            [
              [0, 3.6, s * 0.08],
              [0.05, 4.05, s * 0.08],
              [0, 4.45, s * 0.08],
            ],
            0.07,
          );
          limb(
            [
              [0, 5, s * 0.17],
              [-0.05, 4.75, s * 0.24],
              [0.03, 4.5, s * 0.19],
            ],
            0.045,
          );
        }
        ellipsoid(g, [0, 4.74, 0], [0.13, 0.36, 0.17], white, 9, 6);
        ellipsoid(g, [0.02, 5.22, 0], [0.1, 0.13, 0.1], white, 8, 6);
      }
    });
    stop(y, p, -0.5, -0.5, 0.5, 0.5, h - 1, h + 4);
  };

/** The bear cub of concrete that children climb on, made at the school of art in 1959. */
function cub(y: Yard, p: Spot, h: number): void {
  const c = (q: P3): Rgb =>
    shade(CONCRETE, 0.8 + 0.16 * hash2(Math.round(q[0] * 8), Math.round(q[1] * 8), 6));
  within(y, p, h, (g) => {
    g.cylinder(0, -0.3, 0, 0.95, 0.18, 0.9, 14, shade(CONCRETE, 0.8));
    ellipsoid(g, [-0.08, 0.72, 0], [0.46, 0.6, 0.44], c, 11, 8);
    ellipsoid(g, [0.1, 1.42, 0], [0.31, 0.3, 0.32], c, 11, 8);
    ellipsoid(g, [0.38, 1.35, 0], [0.16, 0.12, 0.13], c, 8, 6);
    for (const s of [-1, 1]) {
      ellipsoid(g, [0.02, 1.7, s * 0.23], [0.06, 0.11, 0.11], c, 7, 5);
      ellipsoid(g, [0.4, 0.32, s * 0.32], [0.36, 0.17, 0.17], c, 8, 6);
      ellipsoid(g, [0.3, 0.92, s * 0.36], [0.25, 0.13, 0.12], c, 8, 6);
    }
  });
  stop(y, p, -0.7, -0.6, 0.7, 0.6, h - 1, h + 1.6);
}

/** What is left of the restaurant by the pond: a round pavilion, white, with tall panes between its posts. */
export const EZERCE = [-789.3, -883] as const;
function ezerce(y: Yard, p: Spot, h: number): void {
  const [white, glass, n] = [rgb(0xe9e5da), rgb(0x55686c), 18];
  within(y, p, h, (g) => {
    const at = (i: number, r: number, t: number): P3 => [
      Math.cos((i / n) * TAU) * r,
      t,
      Math.sin((i / n) * TAU) * r,
    ];
    g.cylinder(0, -1.6, 0, 4.9, 0.3, 4.9, 30, shade(PALE, 0.85), { capColor: PALE });
    g.cylinder(0, 0.3, 0, 4.1, 0.95, 4.1, 30, white, { cap: false });
    g.cylinder(0, 0.95, 0, 4, 2.9, 4, 30, glass, { cap: false });
    for (const i of pieces(n)) {
      g.beam(at(i, 4.08, 0.9), at(i, 4.08, 3), 0.11, white);
      g.beam(at(i + 0.5, 4.02, 0.95), at(i + 0.5, 4.02, 2.95), 0.035, white);
      g.beam(at(i, 4.04, 2.3), at(i + 1, 4.04, 2.3), 0.035, white);
    }
    // A flat roof that stands out, and a smaller drum over it.
    g.cylinder(0, 2.9, 0, 4.9, 3.25, 4.95, 30, white, { capColor: ROOF });
    for (const i of pieces(30)) {
      const e = (r: number, j: number): P3 => [
        Math.cos((j / 30) * TAU) * r,
        2.9,
        Math.sin((j / 30) * TAU) * r,
      ];
      g.quad(e(4, i), e(4.9, i), e(4.9, i + 1), e(4, i + 1), shade(white, 0.7));
    }
    g.cylinder(0, 3.25, 0, 2.3, 4, 2.3, 24, white, { capColor: ROOF });
    // The low wing behind it.
    g.box(2.8, -1, -3, 9.4, 3, 3, shade(white, 0.95), { top: ROOF });
    for (const s of [-1, 1])
      for (const i of pieces(3))
        g.box(4.4 + i * 1.7, 0.9, s * 3 - 0.03, 5.5 + i * 1.7, 2.4, s * 3 + 0.03, glass);
  });
  y.block(p.x, p.z, 3.7, 3.7, p.angle, h - 1, h + 3.6);
  stop(y, p, 2.8, -3, 9.4, 3, h - 1, h + 3);
}

/** The round end of the pond: a rim of stone, flowers in two colours along it, and clipped bushes behind those. */
const SHORE: readonly P2[] = [
  [-782, -872.8],
  [-774.2, -872.8],
  [-766.4, -872],
  [-760.2, -870.4],
  [-752.2, -866.8],
  [-745.4, -862.4],
  [-739, -856.6],
  [-733, -846.7],
  [-729.4, -837],
  [-728.1, -826.8],
];
function shore(g: GeoBuilder, _p: Spot, _h: number, lie: Lie): void {
  const middle: P2 = [-770, -845];
  const out = (d: number): P2[] =>
    SHORE.map(([x, z]) => {
      const l = Math.hypot(x - middle[0], z - middle[1]);
      return [x + ((x - middle[0]) / l) * d, z + ((z - middle[1]) / l) * d];
    });
  curb(g, lie, out(0.5), 0.16, 0.6, PALE);
  for (const [d, step, k] of [
    [1.25, 0.42, 0],
    [1.75, 0.42, 1],
    [2.25, 0.46, 2],
    [3.3, 3.2, 3],
  ] as const) {
    const line = out(d);
    for (let i = 1, n = 0; i < line.length; i++) {
      const [a, b] = [line[i - 1]!, line[i]!];
      const m = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
      for (const j of pieces(m)) {
        const [x, z] = [a[0] + ((b[0] - a[0]) * j) / m, a[1] + ((b[1] - a[1]) * j) / m];
        const h = lie.height(x, z);
        if (k === 3) clump(g, x, h + 0.42, z, 0.55, j % 2 ? YEW : rgb(0x5f7d38), 0.95);
        else clump(g, x, h + 0.14, z, 0.26, k === 1 ? PETALS[4]! : k ? PETALS[5]! : PETALS[n++ % 2]!, 0.7);
      }
    }
  }
  g.reset();
}

// ------------------------------------------------------------------------------------------------ dinosaurs

/** A beast of long ago along a line from its nose to the end of its tail. */
function saurian(
  g: GeoBuilder,
  path: readonly P3[],
  r: readonly number[],
  c: Rgb,
  legs: readonly (readonly [P3, P3, number])[],
): void {
  const n = r.length - 1;
  const hide = (q: P3): Rgb =>
    shade(c, 0.78 + 0.1 * Math.min(4, Math.max(0, q[1])) + (Math.sin(q[0] * 5) > 0.55 ? -0.14 : 0));
  bar(g, path, (t) => r[Math.round(t * n)]!, hide, 9);
  for (const [a, b, w] of legs) {
    const knee: P3 = [(a[0] + b[0]) / 2 + 0.18, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    bar(g, [a, knee, b], (t) => w * (1.25 - 0.5 * t), hide, 7);
    ellipsoid(g, [b[0] + w * 0.5, b[1], b[2]], [w * 1.25, w * 0.5, w], shade(c, 0.7), 7, 4);
  }
}

function longneck(g: GeoBuilder): void {
  const c = rgb(0x6f8a62);
  const legs = [-1.5, 1.4].flatMap((u) =>
    [-0.7, 0.7].map((v): [P3, P3, number] => [[u, 2.4, v], [u, 0.1, v], 0.34]),
  );
  saurian(
    g,
    [
      [5.2, 7, 0],
      [4.7, 7.1, 0],
      [4.2, 6.2, 0],
      [3.4, 4.6, 0],
      [2.3, 3.3, 0],
      [0.6, 3, 0],
      [-1.4, 2.8, 0],
      [-3.2, 2.1, 0],
      [-5.2, 1, 0],
      [-7.2, 0.5, 0.4],
    ],
    [0.16, 0.27, 0.24, 0.32, 0.62, 1.1, 1.05, 0.52, 0.24, 0.05],
    c,
    legs,
  );
}

function hunter(g: GeoBuilder): void {
  const c = rgb(0x8a6a3e);
  saurian(
    g,
    [
      [1.6, 4, 0],
      [0.9, 3.8, 0],
      [0.2, 2.8, 0],
      [-0.6, 2.4, 0],
      [-1.8, 2.2, 0],
      [-3.2, 1.9, 0],
      [-4.8, 1.7, 0.3],
    ],
    [0.42, 0.5, 0.52, 0.78, 0.55, 0.28, 0.05],
    c,
    [
      [[-0.6, 2.2, 0.5], [-0.35, 0.1, 0.5], 0.27],
      [[-0.6, 2.2, -0.5], [-0.35, 0.1, -0.5], 0.27],
    ],
  );
  // Jaws with teeth, eyes, and arms that are too short.
  g.box(1.3, 4, -0.34, 2.6, 4.38, 0.34, c, { bottom: true });
  g.beam([1.3, 3.72, 0], [2.4, 3.45, 0], 0.2, shade(c, 0.8));
  for (const i of pieces(6))
    for (const s of [-0.28, 0.28])
      g.cylinder(1.5 + i * 0.19, 3.84, s, 0.01, 4.02, 0.05, 4, CREAM, { cap: false });
  for (const s of [-1, 1]) {
    ellipsoid(g, [1.45, 4.42, s * 0.3], [0.11, 0.11, 0.08], rgb(0xe2c23a), 7, 5);
    bar(
      g,
      [
        [0.4, 2.9, s * 0.45],
        [0.85, 2.6, s * 0.5],
        [1.05, 2.8, s * 0.42],
      ],
      0.08,
      c,
      5,
    );
  }
}

function horned(g: GeoBuilder): void {
  const c = rgb(0x7f7a6c);
  const legs = [-1, 0.9].flatMap((u) =>
    [-0.5, 0.5].map((v): [P3, P3, number] => [[u, 1.3, v], [u, 0.1, v], 0.24]),
  );
  saurian(
    g,
    [
      [2.5, 1.2, 0],
      [1.9, 1.5, 0],
      [1.1, 1.6, 0],
      [0, 1.7, 0],
      [-1.2, 1.5, 0],
      [-2.2, 1, 0],
      [-3.2, 0.5, 0],
    ],
    [0.2, 0.42, 0.55, 0.85, 0.75, 0.3, 0.05],
    c,
    legs,
  );
  ellipsoid(g, [1.25, 2.15, 0], [0.16, 0.85, 1], shade(rgb(0xa8663f), 1), 12, 7);
  for (const s of [-0.3, 0.3])
    bar(
      g,
      [
        [1.7, 1.85, s],
        [2.3, 2.3, s],
        [2.9, 2.45, s],
      ],
      (t) => 0.09 * (1.1 - t),
      CREAM,
      6,
    );
  bar(
    g,
    [
      [2.35, 1.45, 0],
      [2.6, 1.8, 0],
    ],
    (t) => 0.09 * (1.1 - t),
    CREAM,
    6,
  );
}

const DINO: readonly P2[] = [
  [-1133, -965],
  [-1168.5, -939],
  [-1174, -936],
  [-1181.5, -898],
  [-1172, -888],
  [-1119, -955.5],
];
const PALING: Rails = {
  every: 2.6,
  high: 1.5,
  half: 0.06,
  post: rgb(0x6b4a2e),
  rails: [
    [1.3, 0.045],
    [0.45, 0.045],
  ],
  rail: rgb(0x6b4a2e),
  boards: [1.4, 0.12, 0.1],
  board: WOODEN,
};
function dinosaurs(g: GeoBuilder, _p: Spot, _h: number, lie: Lie): void {
  fenced(g, lie, DINO, PALING);
  fenced(g, lie, [DINO[5]!, DINO[0]!], PALING);
  for (const [x, z, turn, draw] of [
    [-1158, -921, 0.6, longneck],
    [-1168, -905, -1.9, hunter],
    [-1142, -943, 2.6, horned],
    [-1131, -955, 1.8, hunter],
    [-1172, -924, 0.4, horned],
  ] as const) {
    set(g, x, lie.height(x, z), z, turn);
    draw(g);
  }
  g.reset();
}
/** The gate to them, where the tickets are. */
function gate(y: Yard, p: Spot, h: number): void {
  const word = 'ДИНО ПАРК';
  within(y, p, h, (g) => {
    for (const s of [-1, 1]) {
      g.box(s * 2.6 - 0.35, -0.5, -0.35, s * 2.6 + 0.35, 3.6, 0.35, rgb(0x7d766a));
      clump(g, s * 2.6, 3.8, 0, 0.55, rgb(0x8a8375), 0.7);
    }
    g.box(-2.9, 3.4, -0.2, 2.9, 4.5, 0.2, rgb(0x6b4a2e), { bottom: true });
  });
  for (const s of [-1, 1]) stop(y, p, s * 2.6 - 0.35, -0.35, s * 2.6 + 0.35, 0.35, h - 1, h + 3.6);
  signOn(
    y.solid,
    { x: p.x, y: h + 3.65, z: p.z, angle: p.angle, out: 0.22 },
    word,
    Math.min(5, long(word, 0.13)),
    0.6,
    rgb(0xe9d27a),
  );
}

// ------------------------------------------------------------------------------------------------ for children

/** Swings, a tower with a slide, a dome to climb on, a seesaw, and half tyres painted yellow about it all. */
function playground(g: GeoBuilder, p: Spot, _h: number, lie: Lie): void {
  const [red, blue, yellow] = [rgb(0xc8382f), rgb(0x2f73b8), rgb(0xe6bb2e)];
  const [c, s] = [Math.cos(p.angle), Math.sin(p.angle)];
  const put = (u: number, v: number): void => {
    const [x, z] = [p.x + u * c - v * s, p.z + u * s + v * c];
    set(g, x, lie.height(x, z), z, p.angle);
  };
  put(-6, -3);
  for (const u of [-2.4, 2.4]) for (const v of [-1.1, 1.1]) g.beam([u, -0.2, v], [u, 2.3, 0], 0.05, red);
  g.beam([-2.6, 2.3, 0], [2.6, 2.3, 0], 0.055, blue);
  for (const u of [-1.5, -0.8, 0.8, 1.5]) rod(g, [u, 2.3, 0], [u, 0.5, 0.25 * Math.sign(u)], 0.014, DARK);
  for (const u of [-1.15, 1.15])
    g.box(u - 0.38, 0.46, 0.25 * Math.sign(u) - 0.14, u + 0.38, 0.52, 0.25 * Math.sign(u) + 0.14, DARK, {
      bottom: true,
    });
  put(4, -2);
  for (const u of [-0.8, 0.8]) for (const v of [-0.8, 0.8]) g.beam([u, -0.2, v], [u, 2.9, v], 0.06, yellow);
  g.box(-0.85, 1.45, -0.85, 0.85, 1.55, 0.85, WOODEN, { bottom: true });
  for (const e of [1, -1]) {
    g.quad([e * -1.1, 2.8, 1.1 * e], [e * 1.1, 2.8, 1.1 * e], [e * 1.1, 3.6, 0], [e * -1.1, 3.6, 0], red);
    g.quad(
      [e * 1.1, 2.8, 1.1 * e],
      [e * -1.1, 2.8, 1.1 * e],
      [e * -1.1, 3.55, 0],
      [e * 1.1, 3.55, 0],
      shade(red, 0.7),
    );
    g.beam([0.85, 1.6, e * 0.32], [3.4, 0.45, e * 0.32], 0.05, blue);
    g.beam([-0.8, 0.1, e * 0.3], [-0.8, 1.5, e * 0.3], 0.04, blue);
  }
  g.quad([0.85, 1.5, 0.3], [3.4, 0.32, 0.3], [3.4, 0.32, -0.3], [0.85, 1.5, -0.3], yellow);
  g.quad([0.85, 1.46, -0.3], [3.4, 0.28, -0.3], [3.4, 0.28, 0.3], [0.85, 1.46, 0.3], yellow);
  for (const i of pieces(5)) g.beam([-0.8, 0.25 + i * 0.27, -0.3], [-0.8, 0.25 + i * 0.27, 0.3], 0.025, blue);
  put(-1, 5);
  for (const k of pieces(3))
    for (const i of pieces(8)) {
      const at = (j: number, q: number): P3 => {
        const [a, b] = [(j / 8) * TAU, (q / 3) * (Math.PI / 2)];
        return [Math.cos(a) * Math.cos(b) * 1.8, Math.sin(b) * 1.7, Math.sin(a) * Math.cos(b) * 1.8];
      };
      rod(g, at(i, k), at(i, k + 1), 0.03, blue);
      rod(g, at(i, k), at(i + 1, k), 0.03, red);
    }
  put(6, 4.5);
  g.beam([0, 0, 0], [0, 0.55, 0], 0.09, blue);
  g.beam([-1.7, 0.8, 0], [1.7, 0.35, 0], 0.07, yellow);
  for (const e of [-1, 1])
    rod(g, [e * 1.35, 0.55 - e * 0.18, -0.2], [e * 1.35, 0.95 - e * 0.18, 0.2], 0.025, red);
  for (const i of pieces(14)) {
    put(-10 + i * 1.5, 8.5);
    g.cylinder(0, -0.1, 0, 0.36, 0.22, 0.34, 10, yellow, { capColor: rgb(0x5b4a35) });
  }
  g.reset();
}

/** Things to train on: bars, a bench, a walker, in green and yellow. */
function gym(g: GeoBuilder, p: Spot, _h: number, lie: Lie): void {
  const [green, yellow] = [rgb(0x3c8a4a), rgb(0xe3bd35)];
  const [c, s] = [Math.cos(p.angle), Math.sin(p.angle)];
  for (const i of pieces(5)) {
    const [u, v] = [(i - 2) * 3.4, (i % 2) * 3 - 1.5];
    const [x, z] = [p.x + u * c - v * s, p.z + u * s + v * c];
    set(g, x, lie.height(x, z), z, p.angle + i);
    if (i % 2) {
      for (const e of [-1, 1]) g.beam([e, -0.2, 0], [e, 2.3, 0], 0.05, green);
      g.beam([-1, 2.25, 0], [1, 2.25, 0], 0.035, yellow);
      g.beam([-1, 1.2, 0], [1, 1.2, 0], 0.035, yellow);
    } else {
      g.cylinder(0, -0.2, 0, 0.08, 1.5, 0.08, 8, green);
      g.beam([-0.6, 1.4, 0], [0.6, 1.4, 0], 0.035, yellow);
      for (const e of [-1, 1]) {
        g.beam([e * 0.5, 1.4, 0], [e * 0.35, 0.3, 0.3 * e], 0.035, yellow);
        g.box(e * 0.35 - 0.1, 0.25, 0.3 * e - 0.2, e * 0.35 + 0.1, 0.3, 0.3 * e + 0.2, DARK, {
          bottom: true,
        });
      }
    }
  }
  g.reset();
}

/** Boards of stone to play chess on, with a seat on either side. */
function chess(g: GeoBuilder, p: Spot, _h: number, lie: Lie): void {
  for (const i of pieces(4)) {
    const [u, v] = [(i % 2) * 5 - 2.5, i > 1 ? 2 : -2];
    const [c, s] = [Math.cos(p.angle), Math.sin(p.angle)];
    const [x, z] = [p.x + u * c - v * s, p.z + u * s + v * c];
    set(g, x, lie.height(x, z), z, p.angle);
    g.box(-0.15, -0.2, -0.15, 0.15, 0.72, 0.15, CONCRETE);
    g.box(-0.45, 0.72, -0.45, 0.45, 0.8, 0.45, PALE, { bottom: true });
    for (const a of pieces(8))
      for (const b of pieces(8))
        if ((a + b) % 2)
          g.box(-0.4 + a * 0.1, 0.8, -0.4 + b * 0.1, -0.3 + a * 0.1, 0.803, -0.3 + b * 0.1, DARK);
    for (const e of [-1, 1]) g.box(e * 0.95 - 0.25, -0.2, -0.45, e * 0.95 + 0.25, 0.45, 0.45, CONCRETE);
  }
  g.reset();
}

// ------------------------------------------------------------------------------------------------ houses

/** The Kermes: what is left of it is walls without a roof, and paint on them. */
const ruin: Builder = (y, p) => {
  const g = y.solid;
  y.stop(p, p.high + 2.5);
  onWalls(y, p.rings, 3, (q, l, k) => {
    const n = Math.max(2, Math.round(l / 2.6));
    for (let i = 0; i < n; i++) {
      const high = 0.8 + 2.7 * hash2(i, k + 3, 17) * (hash2(i, k, 5) > 0.2 ? 1 : 0.2);
      const [u0, u1] = [-l / 2 + (i * l) / n, -l / 2 + ((i + 1) * l) / n];
      q.box(u0, p.low - 1, -0.35, u1, p.high + high, 0, shade(CONCRETE, 0.85 + 0.2 * hash2(i, k, 9)));
      if (high > 1.6) sprayed(q, u0, u1, p.high + 0.2, p.high + high - 0.1, 0.03, i + k * 9);
    }
  });
  g.reset();
};

/** The other stage, which is called the fan: ribs of concrete spread from the back, and a roof on them. */
const fan: Builder = (y, p) => {
  const h = p.high;
  const o: Spot = { x: p.x, z: p.z, angle: p.angle };
  y.round(p.rings, p.low - 1, h + 0.9, 0, 1, BLANK, 3, shade(CONCRETE, 0.8));
  y.cap(p.rings, h + 0.9, CONCRETE);
  within(y, o, h, (g) => {
    const [l, w] = [p.long, p.wide];
    const at = (i: number, r: number, up: number): P3 => {
      const a = ((i / 8 - 0.5) * Math.PI * 0.8) as number;
      return [-l + Math.cos(a) * r * (l * 2 + 1), up, Math.sin(a) * r * (w + 1.2)];
    };
    for (let i = 0; i < 8; i++) {
      const [a, b, c, d] = [at(i, 0.12, 4), at(i + 1, 0.12, 4), at(i + 1, 1, 5.6), at(i, 1, 5.6)];
      const m = (q: P3, e: number): P3 => [q[0], q[1] + e, q[2]];
      g.quad(m(d, 0.2), m(c, 0.2), m(b, 0.2), m(a, 0.2), i % 2 ? CREAM : shade(CREAM, 0.9));
      g.quad(a, b, c, d, shade(CREAM, 0.7));
      g.quad(m(c, 0.25), m(d, 0.25), m(d, -0.2), m(c, -0.2), CREAM);
      g.quad(m(d, 0.25), m(c, 0.25), m(c, -0.2), m(d, -0.2), CREAM);
      if (i % 2 === 0) g.beam(at(i, 0.7, 0.8), at(i, 0.7, 5), 0.14, CONCRETE);
    }
    g.beam(at(8, 0.7, 0.8), at(8, 0.7, 5), 0.14, CONCRETE);
    shelf(g, -1, 0.9, 1, 1, -w, CONCRETE);
  });
  y.stop(p, h + 0.9);
};

export const HALLS: Partial<Record<number, Builder>> = { 114: ruin, 115: fan };

// ------------------------------------------------------------------------------------------------ where it all is

const about = (r: number): Monument['clear'] => [-r, -r, r, r];
const NOTHING = (): void => {};
const only = (x: number, z: number, detail: NonNullable<Monument['detail']>, angle = 0, r = 0): Monument => ({
  x,
  z,
  angle,
  build: NOTHING,
  detail,
  ...(r ? { clear: about(r) } : {}),
});

export const PARK: readonly Monument[] = [
  ...LOTOS,
  PANEL,
  // The column and the capital stand far behind her in the picture.
  { x: -884, z: -842, angle: -1.5, clear: about(3), build: vintage },
  // Where the restaurant called Kermes was, and the bear on the way from there to the pond.
  { x: -927.7, z: -818.3, angle: 2.2, clear: about(1.5), build: pillar(false) },
  { x: -921.2, z: -813.6, angle: 2.2, clear: about(1.5), build: pillar(true) },
  { x: -906, z: -826, angle: 0.6, clear: about(1.5), build: cub },
  { x: -787.6, z: -885.4, angle: -0.9, clear: [-14, -14, 14, 14], build: ezerce },
  only(-752, -866, shore),
  { x: -898, z: -914.6, angle: 0.52, clear: [-8, -5, 8, 6], build: shell },
  { x: -978.4, z: -861.8, angle: 1, clear: about(1.5), build: bust() },
  { x: -921, z: -879, angle: 2.2, clear: about(1.5), build: bust() },
  { x: -1218, z: -804, angle: 0.95, clear: about(1.5), build: bust(ROUGH) },
  { x: -811, z: -697, angle: 2.16, clear: about(6), build: goce },
  { x: -914.4, z: -677.4, angle: 0.4, clear: about(3), build: quake },
  { x: -1066, z: -1203, angle: 0.9, clear: about(2), build: couple },
  { x: -1094, z: -1230, angle: 0.3, clear: about(4.5), build: basket },
  { x: -967.5, z: -846.5, angle: 0.4, clear: about(5), build: rockery },
  { x: MAZE.x, z: MAZE.z, angle: MAZE.angle, clear: [-21, -11, 21, 11], build: NOTHING, detail: maze },
  { x: -811.4, z: -917.6, angle: 0, clear: about(6), build: carousel, detail: horses },
  { x: -957, z: -872, angle: 0.3, clear: about(3.5), build: gazebo },
  { x: -974, z: -980, angle: 0.7, clear: about(3.5), build: gazebo },
  { x: -1124, z: -1339, angle: 0.2, clear: about(4), build: gazebo },
  { x: -1172, z: -1234, angle: 0.12, clear: [-7, -4, 7, 4], build: pavilion },
  { x: -880.5, z: -799, angle: 0.75, clear: about(3), build: relics },
  { x: -985, z: -832, angle: 1.2, clear: about(1.5), build: venus },
  { x: -1150, z: -927, angle: 0, build: NOTHING, detail: dinosaurs },
  { x: -1176.6, z: -933, angle: 1.72, clear: about(2), build: gate },
  only(-985, -821.6, (g, p, _h, lie) => bed(g, lie, p.x, p.z, 4.6, 0), 0, 6),
  only(-1001.4, -798, (g, p, _h, lie) => bed(g, lie, p.x, p.z, 3.2, 2.4), 0, 4),
  only(-1001.6, -832.6, (g, p, _h, lie) => bed(g, lie, p.x, p.z, 2.4, 1.8), 0, 3),
  only(-1085, -903, playground, 0.7, 11),
  only(-1237, -1279, playground, 0.2, 11),
  only(-1592, -1503, gym, 0.9, 7),
  only(-1131, -1620, gym, 0.8, 7),
  only(-1477, -1455, chess, 0.7, 5),
];
