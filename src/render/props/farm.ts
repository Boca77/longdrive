/** Livestock, machinery and the odds and ends of the fields. */
import { TAU } from '../../core/math';
import { hiveSpots, stackSpots } from '../../world/landmarks';
import type { Spot } from '../../world/dressing';
import type { World } from '../../world/world';
import { bar, ellipsoid, lathe, lens, roundBox, sheet, steps, torus, unit3 } from '../curves';
import { type ChunkedBuilder, frame, GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';

const UP: P3 = [0, 1, 0];
const WOOD = rgb(0xa9764e);
const WOOD_GREY = rgb(0xa8927e);
const STRAW = rgb(0xe3b457);
const DARK = rgb(0x46404a);

export function farmyard(world: World, solid: ChunkedBuilder, fine: ChunkedBuilder): void {
  for (const p of world.sites.places) {
    if (!solid.keeps(p.x, p.z)) continue;
    const g = solid.for(p.x, p.z);
    const f = fine.for(p.x, p.z);
    g.at = f.at = frame(p.x, p.y, p.z, p.angle);
    if (p.kind === 'tractor') tractor(g, f);
    else if (p.kind === 'hives') {
      for (const h of hiveSpots()) hive(g, h.x, h.z, h.color);
    } else if (p.kind === 'scarecrow') scarecrow(g);
    else if (p.kind === 'haystacks') {
      const c = Math.cos(p.angle);
      const s = Math.sin(p.angle);
      for (const h of stackSpots(p)) {
        const y = world.terrain.height(p.x + h.x * c - h.z * s, p.z + h.x * s + h.z * c) - p.y;
        haystack(g, h.x, y, h.z, h.k);
      }
    }
    g.reset();
    f.reset();
  }
  fences(world.dressing.fences, solid);
}

/** Posts and the rails between them, each to be taken away by itself. */
export function fences(runs: readonly (readonly Spot[])[], solid: ChunkedBuilder): void {
  for (const [r, run] of runs.entries()) {
    for (const [i, a] of run.entries()) {
      const g = solid.for(a.x, a.z);
      g.mark(`post:${r}:${i}`);
      bar(
        g,
        [
          [a.x, a.y - 0.4, a.z],
          [a.x, a.y + 1.18, a.z],
        ],
        0.07,
        WOOD_GREY,
        6,
      );
      const b = run[i + 1];
      if (!b) continue;
      g.mark(`rail:${r}:${i}`);
      for (const h of [0.5, 0.98]) {
        bar(
          g,
          [
            [a.x, a.y + h, a.z],
            [b.x, b.y + h + 0.03 * Math.sin(i * 3 + h * 9), b.z],
          ],
          0.042,
          shade(WOOD_GREY, 1.08),
          5,
        );
      }
    }
  }
}

function wheel(g: GeoBuilder, x: number, z: number, r: number, w: number, hub: Rgb): void {
  const s = Math.sign(z);
  lathe(
    g,
    [x, r - 0.04, z - (s * w) / 2],
    [0, 0, s],
    [
      [r * 0.6, 0],
      [r * 0.94, 0],
      [r, w * 0.2],
      [r, w * 0.8],
      [r * 0.94, w],
      [r * 0.62, w],
      [r * 0.58, w * 0.8],
      [r * 0.22, w * 0.72],
      [r * 0.2, w * 0.95],
      [0, w],
    ],
    26,
    [DARK, DARK, DARK, DARK, DARK, hub, hub, hub, hub, hub],
  );
}

function tractor(g: GeoBuilder, f: GeoBuilder): void {
  const red = rgb(0xd9492f);
  const cream = rgb(0xfbeed2);
  roundBox(g, -0.1, 0.72, -0.34, 1.62, 1.42, 0.34, 0.2, red, 4);
  roundBox(g, 1.52, 0.76, -0.3, 1.7, 1.36, 0.3, 0.08, cream, 3);
  roundBox(g, -1.05, 0.62, -0.42, 0.1, 1.0, 0.42, 0.12, shade(red, 0.85), 3);
  for (const s of [-1, 1]) {
    wheel(g, -0.75, s * 0.82, 0.78, 0.36, cream);
    wheel(g, 1.25, s * 0.66, 0.42, 0.24, cream);
    // Mudguards.
    sheet(
      g,
      10,
      2,
      (i, j) => {
        const a = 0.15 + (i / 9) * 2.5;
        return {
          p: [-0.75 + Math.cos(a) * 0.9, 0.74 + Math.sin(a) * 0.9, s * (0.62 + j * 0.42)],
          n: [Math.cos(a), Math.sin(a), 0],
        };
      },
      red,
    );
    lens(g, [1.7, 1.18, s * 0.2], [1, 0, 0], 0.1, 0.04, rgb(0xfff2c8), 12, 3);
    for (let i = 0; i < 4; i++)
      f.box(0.4 + i * 0.24, 1.0, s * 0.345 - 0.01, 0.52 + i * 0.24, 1.24, s * 0.345 + 0.01, DARK);
  }
  roundBox(g, -1.05, 1.0, -0.26, -0.5, 1.14, 0.26, 0.06, DARK, 2);
  roundBox(g, -1.14, 1.05, -0.26, -1.0, 1.5, 0.26, 0.06, DARK, 2);
  torus(f, [-0.12, 1.52, 0], unit3([-0.6, 1, 0]), 0.22, 0.022, DARK, 18, 6);
  bar(
    g,
    [
      [0.95, 1.4, 0.18],
      [0.95, 2.1, 0.18],
      [0.86, 2.2, 0.18],
    ],
    0.045,
    DARK,
    8,
  );
  // Trailer of hay.
  roundBox(g, -5.6, 0.72, -0.92, -2.5, 0.9, 0.92, 0.05, WOOD, 1);
  for (const s of [-1, 1]) {
    for (const y of [1.08, 1.34]) g.box(-5.55, y, s * 0.9 - 0.03, -2.55, y + 0.17, s * 0.9 + 0.03, WOOD);
    wheel(g, -4.4, s * 1.04, 0.42, 0.2, cream);
  }
  bar(
    g,
    [
      [-2.5, 0.8, 0],
      [-1.1, 0.62, 0],
    ],
    0.05,
    DARK,
    6,
  );
  for (let i = 0; i < 7; i++) {
    ellipsoid(
      g,
      [-5.1 + (i % 4) * 0.72, 1.2 + (i > 3 ? 0.42 : 0), i > 3 ? 0 : (i % 2) * 0.5 - 0.25],
      [0.62, 0.48, 0.72],
      shade(STRAW, 0.94 + 0.04 * (i % 4)),
      12,
      8,
    );
  }
}

function hive(g: GeoBuilder, x: number, z: number, i: number): void {
  const c = rgb([0x6fa3a8, 0xf0c063, 0xfdf5e6, 0xe4694a, 0x9fb35a][i % 5]!);
  for (const s of [-0.2, 0.2]) g.box(x + s - 0.04, -0.3, z - 0.22, x + s + 0.04, 0.24, z + 0.22, WOOD);
  g.box(x - 0.3, 0.24, z - 0.27, x + 0.3, 0.56, z + 0.27, c, { bottom: true });
  g.box(x - 0.29, 0.57, z - 0.26, x + 0.29, 0.86, z + 0.26, shade(c, 0.94));
  roundBox(g, x - 0.35, 0.86, z - 0.32, x + 0.35, 0.97, z + 0.32, 0.04, rgb(0xd9d3c8), 2);
  g.box(x - 0.18, 0.27, z + 0.27, x + 0.18, 0.31, z + 0.28, DARK);
}

function scarecrow(g: GeoBuilder): void {
  bar(
    g,
    [
      [0, -0.4, 0],
      [0, 1.75, 0],
    ],
    0.045,
    WOOD,
    6,
  );
  bar(
    g,
    [
      [-0.85, 1.38, 0],
      [0.85, 1.3, 0],
    ],
    0.035,
    WOOD,
    6,
  );
  const shirt = rgb(0xc9503a);
  lathe(
    g,
    [0, 0.72, 0],
    UP,
    [
      [0.34, 0],
      [0.27, 0.35],
      [0.28, 0.6],
      [0.12, 0.76],
    ],
    12,
    shirt,
  );
  for (const s of [-1, 1]) {
    bar(
      g,
      [
        [s * 0.18, 1.38, 0],
        [s * 0.7, 1.34, 0],
      ],
      (t) => 0.1 + 0.03 * t,
      shirt,
      9,
    );
    for (let i = 0; i < 5; i++) {
      bar(
        g,
        [
          [s * 0.7, 1.33, 0],
          [s * 0.92, 1.22 + i * 0.05, (i - 2) * 0.05],
        ],
        0.012,
        STRAW,
        3,
      );
    }
  }
  ellipsoid(g, [0, 1.72, 0], [0.17, 0.2, 0.17], rgb(0xe9cf9b), 14, 9);
  lathe(
    g,
    [0, 1.84, 0],
    UP,
    [
      [0.42, 0],
      [0.18, 0.07],
      [0.16, 0.28],
      [0, 0.33],
    ],
    18,
    rgb(0xc99a4b),
  );
  for (const s of [-0.06, 0.06]) ellipsoid(g, [s, 1.74, 0.155], [0.022, 0.03, 0.02], DARK, 6, 4);
}

function haystack(g: GeoBuilder, x: number, y: number, z: number, k: number): void {
  lathe(
    g,
    [x, y - 0.2, z],
    UP,
    [
      [1.25 * k, 0],
      [1.42 * k, 0.7 * k],
      [1.2 * k, 1.5 * k],
      [0.7 * k, 2.15 * k],
      [0.16 * k, 2.6 * k],
      [0, 2.65 * k],
    ],
    18,
    (v) => shade(STRAW, 0.86 + 0.14 * Math.sin(v[0] * 9 + v[1] * 3) ** 2),
  );
  bar(
    g,
    [
      [x, y + 2.3 * k, z],
      [x + 0.03, y + 3 * k, z],
    ],
    0.04,
    WOOD,
    5,
  );
}

const leg = (g: GeoBuilder, x: number, z: number, top: number, r: number, c: Rgb, hoof: Rgb): void => {
  bar(
    g,
    [
      [x, top, z],
      [x + 0.02, top * 0.45, z],
      [x, 0.03, z],
    ],
    (t) => r * (1.2 - 0.45 * t),
    (p) => (p[1] < 0.07 ? hoof : c),
    7,
  );
};

/** A sheep, nose along +x: a lumpy fleece on thin dark legs. */
export function sheepGeometry(): GeoBuilder {
  const g = new GeoBuilder();
  const wool = rgb(0xfdf3e2);
  const face = rgb(0x5a4a4e);
  for (let i = 0; i < 16; i++) {
    const y = 1 - (2 * (i + 0.5)) / 16;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.39996;
    ellipsoid(
      g,
      [Math.cos(a) * r * 0.36, 0.62 + y * 0.2, Math.sin(a) * r * 0.2],
      [0.2, 0.17, 0.17],
      shade(wool, 0.93 + 0.07 * y),
      8,
      6,
    );
  }
  for (const x of [-0.24, 0.26]) for (const z of [-0.13, 0.13]) leg(g, x, z, 0.5, 0.034, face, DARK);
  ellipsoid(g, [0.56, 0.72, 0], [0.16, 0.1, 0.085], face, 10, 7);
  ellipsoid(g, [0.46, 0.8, 0], [0.11, 0.09, 0.11], wool, 9, 6);
  for (const s of [-1, 1]) ellipsoid(g, [0.47, 0.77, s * 0.13], [0.035, 0.025, 0.075], face, 7, 4);
  return g;
}

/** A cow standing with her nose along +x. `tint` picks the breed. */
export function cowGeometry(tint: number): GeoBuilder {
  const g = new GeoBuilder();
  const coat = [0xf6e7d0, 0xb96a45, 0x5d4a4e][tint]!;
  const patch = [0x5a4448, 0x9e5638, 0xf3e4d2][tint]!;
  const c = rgb(coat);
  const d = rgb(patch);
  const spots = (p: P3): Rgb =>
    Math.sin(p[0] * 5.3 + tint) + Math.sin(p[1] * 6 + p[2] * 4.4) > 0.75 ? d : c;
  const body = (x: number): [number, number, number] => {
    // Half-height, half-width and centre height along the back.
    const t = (x + 0.85) / 1.7;
    const w = Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.8)) ** 0.42;
    return [0.4 * w, 0.31 * w, 1.0 + 0.03 * Math.cos(t * 6)];
  };
  sheet(
    g,
    18,
    17,
    (i, j) => {
      const x = -0.87 + (i / 17) * 1.74;
      const a = (j / 16) * TAU;
      const end = i === 0 || i === 17 ? 0.02 : 1;
      const [h, w, y] = body(x);
      return {
        p: [x, y + Math.sin(a) * h * end, Math.cos(a) * w * end],
        n: unit3([i < 3 ? -0.8 : i > 14 ? 0.7 : 0, Math.sin(a), Math.cos(a)]),
      };
    },
    spots,
  );
  for (const x of [-0.6, 0.6]) for (const z of [-0.2, 0.2]) leg(g, x, z, 0.85, 0.075, c, DARK);
  bar(
    g,
    [
      [0.68, 1.12, 0],
      [0.95, 1.22, 0],
      [1.08, 1.24, 0],
    ],
    (t) => 0.23 - 0.07 * t,
    c,
    12,
  );
  bar(
    g,
    [
      [1.05, 1.27, 0],
      [1.38, 1.04, 0],
    ],
    (t) => 0.155 - 0.04 * t,
    (p) => (p[0] > 1.36 ? rgb(0xe7a593) : c),
    12,
  );
  for (const s of [-1, 1]) {
    ellipsoid(g, [1.05, 1.32, s * 0.2], [0.05, 0.05, 0.12], d, 8, 5);
    bar(
      g,
      [
        [1.08, 1.38, s * 0.09],
        [1.1, 1.5, s * 0.18],
        [1.13, 1.58, s * 0.17],
      ],
      (t) => 0.03 - 0.02 * t,
      rgb(0xf3e4c8),
      6,
    );
    ellipsoid(g, [1.17, 1.27, s * 0.115], [0.025, 0.025, 0.02], DARK, 6, 4);
  }
  ellipsoid(g, [-0.42, 0.62, 0], [0.17, 0.12, 0.13], rgb(0xf0b6a4), 10, 6);
  bar(
    g,
    [...steps(0, 1, 5).map((t): P3 => [-0.85 - 0.08 * Math.sin(t * 2), 1.2 - t * 0.72, 0.02 * t])],
    (t) => 0.024 + (t > 0.85 ? 0.03 : 0),
    c,
    6,
  );
  // Collar and bell.
  torus(g, [0.88, 1.17, 0], unit3([1, 0.35, 0]), 0.205, 0.018, rgb(0xb2472f), 16, 5);
  lathe(
    g,
    [0.93, 0.86, 0],
    UP,
    [
      [0.06, 0],
      [0.045, 0.08],
      [0, 0.11],
    ],
    10,
    rgb(0xd9a441),
  );
  return g;
}
