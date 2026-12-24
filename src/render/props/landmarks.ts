/** The big things worth driving to: windmills, ruins, chapels, a filling station, a campsite. */
import { airfield } from './airfield';
import { harbour } from './harbour';
import { lighthouse } from './seascape';
import { chalet, kirk, market } from './village';
import { workshop } from './workshop';
import { hash2, lerp, noise2, TAU } from '../../core/math';
import {
  AQUEDUCT,
  BELVEDERE,
  CAMP,
  CASTLE,
  CHAPEL,
  railPosts,
  STATION,
  toWorld,
} from '../../world/landmarks';
import type { Place } from '../../world/sites';
import type { World } from '../../world/world';
import { bar, ellipsoid, lathe, lens, roundBox, sheet, steps, torus, unit3 } from '../curves';
import { blend, type ChunkedBuilder, frame, GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';

const UP: P3 = [0, 1, 0];
const WHITE = rgb(0xfdf3e0);
const STONE = rgb(0xd8bd98);
const STONE_DARK = rgb(0xa98b78);
const TILE = rgb(0xd06a48);
const TILE_PALE = rgb(0xe58d62);
const WOOD = rgb(0xa9764e);
const WOOD_DARK = rgb(0x7a5546);
const BLUE = rgb(0x3f7f9e);
const GLASS = rgb(0x4c5f78);
const IRON = rgb(0x5b5460);

/** Weathered masonry, varied from block to block. */
const masonry = (a: number, b: number, seed: number): Rgb => {
  const t = hash2(Math.floor(a), Math.floor(b), seed);
  return shade(
    blend(STONE, STONE_DARK, t * 0.42),
    0.95 + 0.1 * hash2(Math.floor(b), Math.floor(a), seed + 1),
  );
};

/** Large shapes in `solid`, touches only worth drawing from close by in `fine`. */
export function landmarks(world: World, solid: ChunkedBuilder, fine: ChunkedBuilder): void {
  for (const p of world.sites.places) {
    if (!solid.keeps(p.x, p.z)) continue;
    const g = solid.for(p.x, p.z);
    const f = fine.for(p.x, p.z);
    g.at = f.at = frame(p.x, p.y, p.z, p.angle);
    const ground = (x: number, z: number): number => {
      const w = toWorld(p, x, z);
      return world.terrain.height(w.x, w.z) - p.y;
    };
    if (p.kind === 'windmill') windmill(g, f);
    else if (p.kind === 'watchtower') watchtower(g, f);
    else if (p.kind === 'castle') castle(g, ground);
    else if (p.kind === 'chapel') chapel(g, f);
    else if (p.kind === 'aqueduct') aqueduct(g, ground, p);
    else if (p.kind === 'station') station(g, f);
    else if (p.kind === 'garage') workshop(g, f, ground, p.seed);
    else if (p.kind === 'chalet') chalet(g, f, ground, p.seed);
    else if (p.kind === 'kirk') kirk(g, f);
    else if (p.kind === 'square') market(g, f, ground);
    else if (p.kind === 'camp') camp(g, f, ground);
    else if (p.kind === 'belvedere') belvedere(g, f, ground);
    else if (p.kind === 'lighthouse') lighthouse(g);
    g.reset();
    f.reset();
  }
  airfield(world, solid, fine);
  harbour(world, solid, fine);
}

function windmill(g: GeoBuilder, f: GeoBuilder): void {
  lathe(
    g,
    [0, 0, 0],
    UP,
    [
      [3.5, -1.5],
      [3.5, 0.5],
      [3.32, 0.55],
      [3.05, 3.2],
      [2.74, 6],
      [2.5, 8.3],
      [2.72, 8.42],
      [2.72, 8.62],
    ],
    30,
    [BLUE, BLUE, WHITE, WHITE, WHITE, WHITE, WHITE, WHITE],
  );
  // Thatched cap in overlapping skirts.
  for (let i = 0; i < 4; i++) {
    const y = 8.55 + i * 0.72;
    const r = 3.0 - i * 0.74;
    lathe(
      g,
      [0, y, 0],
      UP,
      [
        [r - 0.25, 0],
        [r, 0.02],
        [r - 0.32, 0.38],
        [Math.max(0.05, r - 0.95), 1.02],
      ],
      26,
      shade(rgb(0xb98a54), 0.92 + 0.05 * i),
    );
  }
  bar(
    g,
    [
      [0, 11.3, 0],
      [0, 12.4, 0],
    ],
    0.05,
    IRON,
    6,
  );
  // Windshaft.
  bar(
    g,
    [
      [0, 7.8, 1.8],
      [0, 7.8, 3.6],
    ],
    0.16,
    WOOD_DARK,
    10,
  );
  door(g, f, 0, 0, 3.26, 1.3, 2.3, BLUE);
  for (const [a, y] of [
    [1.2, 2.6],
    [-1.3, 3.4],
    [0.35, 5.5],
    [3.0, 4.6],
  ] as const) {
    const r = 3.02 - (y - 2.6) * 0.115;
    lens(g, [Math.sin(a) * r, y, Math.cos(a) * r], [Math.sin(a), 0.1, Math.cos(a)], 0.36, 0.05, GLASS, 14, 2);
    torus(f, [Math.sin(a) * r, y, Math.cos(a) * r], [Math.sin(a), 0.1, Math.cos(a)], 0.38, 0.06, BLUE, 18, 6);
  }
  for (const x of [-1.35, 1.35]) pot(f, x, 0, 3.55);
}

/** Eight canvas jibs on spokes, turning about +z. Drawn as its own mesh. */
export function sailsGeometry(): GeoBuilder {
  const g = new GeoBuilder();
  const n = 8;
  const reach = 5.4;
  const at = (a: number, r: number, z = 0): P3 => [Math.cos(a) * r, Math.sin(a) * r, z];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    bar(g, [at(a, 0.1), at(a, reach)], (t) => 0.075 - 0.03 * t, WOOD_DARK, 6);
    bar(g, [at(a, reach), at(a + TAU / n, reach)], 0.016, WHITE, 4);
    bar(g, [at(a, reach, 0), [0, 0, 1.5]], 0.012, WHITE, 3);
    const c = i % 4 === 0 ? rgb(0xe8785a) : WHITE;
    const b = a + (TAU / n) * 0.66;
    for (const k of [1, -1]) {
      sheet(
        g,
        6,
        5,
        (r, j) => {
          const q = 0.9 + (r / 5) * (reach - 1.1);
          const v = (j / 4) * (r / 5) ** 0.8;
          const belly = 0.42 * Math.sin((j / 4) * Math.PI * 0.8) * Math.sin((r / 5) * Math.PI * 0.9);
          const p = at(lerp(a, b, v), q, belly + k * 0.008);
          return { p, n: unit3([0.15 * k, 0.1 * k, k]) };
        },
        k > 0 ? c : shade(c, 0.88),
      );
    }
  }
  lathe(
    g,
    [0, 0, -0.25],
    [0, 0, 1],
    [
      [0.36, 0],
      [0.36, 0.42],
      [0.16, 0.6],
      [0.1, 1.7],
      [0, 1.8],
    ],
    14,
    WOOD,
  );
  return g;
}

/** Plank door in a stone surround, facing +z. */
function door(
  g: GeoBuilder,
  f: GeoBuilder,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  color: Rgb,
): void {
  g.box(x - w / 2 - 0.16, y, z - 0.4, x + w / 2 + 0.16, y + h + 0.16, z + 0.04, STONE);
  g.box(x - w / 2, y, z - 0.3, x + w / 2, y + h, z + 0.08, color);
  for (let i = 1; i < 5; i++) {
    const q = x - w / 2 + (w * i) / 5;
    f.box(q - 0.012, y, z + 0.08, q + 0.012, y + h, z + 0.095, shade(color, 0.72));
  }
  ellipsoid(f, [x + w * 0.36, y + h * 0.46, z + 0.12], [0.05, 0.05, 0.05], rgb(0xe3b04b), 8, 5);
  g.box(x - w / 2 - 0.35, y - 0.6, z, x + w / 2 + 0.35, y + 0.09, z + 0.62, STONE);
}

function pot(f: GeoBuilder, x: number, y: number, z: number): void {
  lathe(
    f,
    [x, y, z],
    UP,
    [
      [0.16, -0.1],
      [0.24, 0.38],
      [0.28, 0.4],
      [0.28, 0.48],
      [0.2, 0.46],
    ],
    12,
    TILE,
  );
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const r = 0.2 * Math.sqrt(i / 9);
    ellipsoid(
      f,
      [x + Math.cos(a) * r, y + 0.58 + 0.05 * (i % 3), z + Math.sin(a) * r],
      [0.12, 0.1, 0.12],
      i % 3 ? rgb(0x6f9440) : rgb(0xe8476a),
      7,
      5,
    );
  }
}

/** Squared stone drum with merlons round the top. */
function drum(g: GeoBuilder, x: number, z: number, r: number, y0: number, y1: number, seed: number): void {
  const rows = Math.max(2, Math.round((y1 - y0) / 0.9));
  const sides = Math.round(r * 9);
  for (let i = 0; i < rows; i++) {
    const a = lerp(y0, y1, i / rows);
    const b = lerp(y0, y1, (i + 1) / rows);
    const flare = (y: number): number => r * (1 + 0.1 * Math.max(0, 1 - (y - y0) / 4));
    for (let k = 0; k < sides; k++) {
      const t0 = ((k + (i % 2) * 0.5) / sides) * TAU;
      const t1 = t0 + TAU / sides;
      const at = (t: number, y: number): P3 => [x + Math.cos(t) * flare(y), y, z + Math.sin(t) * flare(y)];
      g.quad(at(t1, a), at(t0, a), at(t0, b), at(t1, b), masonry(k, i, seed));
    }
  }
}

function merlons(g: GeoBuilder, x: number, z: number, r: number, y: number, seed: number, gone = 0.25): void {
  lathe(
    g,
    [x, y, z],
    UP,
    [
      [r, -0.5],
      [r + 0.35, -0.15],
      [r + 0.35, 0.35],
      [r - 0.45, 0.35],
      [r - 0.45, -0.5],
      [0, -0.5],
    ],
    Math.round(r * 8),
    STONE,
  );
  const n = Math.round(r * 2.6);
  const keep = g.at;
  for (let i = 0; i < n; i++) {
    if (hash2(i, 5, seed) < gone) continue;
    const a = (i / n) * TAU;
    const cx = x + Math.cos(a) * (r - 0.05);
    const cz = z + Math.sin(a) * (r - 0.05);
    g.at = {
      x: keep.x + cx * keep.cos - cz * keep.sin,
      y: keep.y + y,
      z: keep.z + cx * keep.sin + cz * keep.cos,
      cos: keep.cos * Math.cos(a) - keep.sin * Math.sin(a),
      sin: keep.sin * Math.cos(a) + keep.cos * Math.sin(a),
    };
    g.box(-0.36, 0.3, -0.62, 0.36, 1.15 + 0.2 * hash2(i, 6, seed), 0.62, masonry(i, 3, seed), { top: STONE });
  }
  g.at = keep;
}

function watchtower(g: GeoBuilder, f: GeoBuilder): void {
  drum(g, 0, 0, 3.1, -1.5, 9.6, 61);
  merlons(g, 0, 0, 3.1, 9.9, 62, 0.1);
  door(g, f, 0, 0.6, 3.28, 1.1, 2, WOOD_DARK);
  for (const a of [0.9, 2.4, 4.2]) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    lens(g, [c * 3.1, 6.2, s * 3.1], [c, 0, s], 0.42, 0.06, rgb(0x4a3f4c), 10, 2);
  }
  // Pennant.
  bar(
    g,
    [
      [0, 9.4, 0],
      [0, 14.6, 0],
    ],
    0.06,
    WOOD_DARK,
    6,
  );
  for (const k of [1, -1]) {
    sheet(
      g,
      2,
      7,
      (i, j) => {
        const t = j / 6;
        return {
          p: [t * 2.1, 14.4 - i * 1.1 * (1 - t * 0.72) - t * 0.35, 0.16 * Math.sin(t * 5) + k * 0.008],
          n: [0, 0, k],
        };
      },
      rgb(0xe4694a),
    );
  }
}

/** Wall between two points in block-sized pieces, its top broken where time has been at it. */
function curtain(
  g: GeoBuilder,
  a: readonly [number, number],
  b: readonly [number, number],
  tall: number,
  half: number,
  ground: (x: number, z: number) => number,
  seed: number,
  gate?: { at: number; width: number },
): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.round(len / 1.15);
  const dx = (b[0] - a[0]) / len;
  const dz = (b[1] - a[1]) / len;
  const nx = -dz * half;
  const nz = dx * half;
  const p = (d: number, side: number, y: number): P3 => [
    a[0] + dx * d + nx * side,
    y,
    a[1] + dz * d + nz * side,
  ];
  let before = -99;
  for (let i = 0; i < n; i++) {
    const d0 = (i / n) * len;
    const d1 = ((i + 1) / n) * len;
    const mid = (d0 + d1) / 2;
    const foot = Math.min(ground(a[0] + dx * mid, a[1] + dz * mid), 0) - 1.2;
    const ruin = Math.max(0, noise2(i * 0.31, seed * 3.7, seed)) * tall * 0.75;
    const whole = ruin < 0.3;
    const top = tall - ruin + (whole && i % 2 ? 0.9 : 0);
    const low = gate && Math.abs(mid - gate.at) < gate.width / 2 ? 3.6 : foot;
    if (low > top) continue;
    const rows = Math.max(1, Math.round((top - low) / 0.95));
    for (let r = 0; r < rows; r++) {
      const y0 = lerp(low, top, r / rows);
      const y1 = lerp(low, top, (r + 1) / rows);
      g.quad(p(d0, 1, y0), p(d1, 1, y0), p(d1, 1, y1), p(d0, 1, y1), masonry(i, r, seed));
      g.quad(p(d1, -1, y0), p(d0, -1, y0), p(d0, -1, y1), p(d1, -1, y1), masonry(i + 40, r, seed));
    }
    g.quad(p(d0, 1, top), p(d1, 1, top), p(d1, -1, top), p(d0, -1, top), STONE);
    // Broken ends and steps.
    if (top > before) g.quad(p(d0, -1, foot), p(d0, 1, foot), p(d0, 1, top), p(d0, -1, top), STONE_DARK);
    else g.quad(p(d0, 1, top), p(d0, -1, top), p(d0, -1, before), p(d0, 1, before), STONE_DARK);
    if (low > foot) g.quad(p(d0, -1, low), p(d1, -1, low), p(d1, 1, low), p(d0, 1, low), STONE_DARK);
    before = top;
  }
  g.quad(p(len, 1, -2), p(len, -1, -2), p(len, -1, before), p(len, 1, before), STONE_DARK);
}

function castle(g: GeoBuilder, ground: (x: number, z: number) => number): void {
  const { corners, walls, towers, towerRadius, keep, gate } = CASTLE;
  corners.forEach(([x, z], i) => {
    const y0 = Math.min(ground(x, z), 0) - 2;
    drum(g, x, z, towerRadius, y0, towers[i]!, 70 + i);
    merlons(g, x, z, towerRadius, towers[i]! + 0.3, 80 + i, 0.35);
    const next = corners[(i + 1) % corners.length]!;
    if (walls[i]) curtain(g, [x, z], next, walls[i]!, 0.6, ground, 90 + i);
  });
  // The fallen front: stumps either side of a gate that still stands.
  const { x, z, width } = gate;
  for (const side of [-1, 1]) {
    const gx = x + side * (width / 2 + 1);
    g.box(gx - 1, -2, z - 1.2, gx + 1, 5.4, z + 1.2, STONE, { base: STONE_DARK });
    g.box(gx - 1.2, 5.4, z - 1.4, gx + 1.2, 5.9, z + 1.4, rgb(0xe8d4b2));
  }
  const arch = steps(0, Math.PI, 14);
  for (let i = 0; i < arch.length - 1; i++) {
    for (const s of [1, -1]) {
      const at = (a: number, r: number): P3 => [
        x + Math.cos(a) * r,
        3.4 + Math.sin(a) * r * 0.85,
        z + s * 1.0,
      ];
      const [a, b] = [arch[i]!, arch[i + 1]!];
      const q: [P3, P3, P3, P3] = [at(a, 2.5), at(a, 3.4), at(b, 3.4), at(b, 2.5)];
      if (s > 0) g.quad(...q, masonry(i, 1, 99));
      else g.quad(q[1], q[0], q[3], q[2], masonry(i, 1, 99));
    }
    const at = (a: number, r: number, k: number): P3 => [
      x + Math.cos(a) * r,
      3.4 + Math.sin(a) * r * 0.85,
      z + k,
    ];
    const [a, b] = [arch[i]!, arch[i + 1]!];
    g.quad(at(a, 3.4, 1), at(a, 3.4, -1), at(b, 3.4, -1), at(b, 3.4, 1), STONE);
    g.quad(at(b, 2.5, 1), at(b, 2.5, -1), at(a, 2.5, -1), at(a, 2.5, 1), STONE_DARK);
  }
  // Keep, open to the sky, with a banner of ivy.
  drum(g, keep.x, keep.z, keep.r - 0.4, -2, keep.height - 1, 101);
  merlons(g, keep.x, keep.z, keep.r - 0.4, keep.height - 0.7, 102, 0.4);
  for (const [a, y] of [
    [1.2, 8],
    [1.9, 12.5],
    [0.4, 13],
    [3.6, 10],
    [4.9, 13.4],
  ] as const) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const r = keep.r - 0.42;
    lens(g, [keep.x + c * r, y, keep.z + s * r], [c, 0, s], 0.6, 0.06, rgb(0x4a3f4c), 12, 2);
  }
  for (let i = 0; i < 60; i++) {
    const a = 0.2 + 1.1 * noise2(i * 0.37, 2, 103) + 0.6;
    const y = hash2(i, 1, 104) ** 1.6 * 12;
    const r = keep.r - 0.35;
    const k = (0.75 - y * 0.03) * (0.7 + 0.6 * hash2(i, 2, 104));
    ellipsoid(
      g,
      [keep.x + Math.cos(a) * r, y, keep.z + Math.sin(a) * r],
      [k, k, k],
      blend(rgb(0x4e7236), rgb(0x9fb44b), hash2(i, 3, 104)),
      7,
      5,
    );
  }
  // Fallen blocks.
  for (let i = 0; i < 26; i++) {
    const bx = lerp(-16, 14, hash2(i, 1, 105));
    const bz = 13 + 6 * (hash2(i, 2, 105) - 0.5);
    if (Math.abs(bx - x) < 5) continue;
    const s = 0.35 + 0.5 * hash2(i, 3, 105);
    const y = ground(bx, bz) - 0.2;
    roundBox(g, bx - s, y, bz - s * 0.7, bx + s, y + s * 1.2, bz + s * 0.7, 0.1, masonry(i, 2, 106));
  }
}

function chapel(g: GeoBuilder, f: GeoBuilder): void {
  const w = CHAPEL.width / 2;
  const d = CHAPEL.depth / 2;
  const eaves = 4.1;
  const ridge = 6.1;
  g.box(-w - 0.12, -1.5, -d - 0.12, w + 0.12, 0.5, d + 0.12, STONE);
  g.box(-w, 0.5, -d, w, eaves, d, WHITE);
  for (const s of [-1, 1]) {
    const z = s * d;
    if (s > 0) g.tri([-w, eaves, z], [w, eaves, z], [0, ridge, z], WHITE);
    else g.tri([w, eaves, z], [-w, eaves, z], [0, ridge, z], WHITE);
  }
  // Barrel-tiled roof.
  for (const s of [-1, 1]) {
    const a: P3 = [s * (w + 0.4), eaves - 0.24, 0];
    const n = 21;
    for (let i = 0; i < n; i++) {
      const z = lerp(-d - 0.25, d + 0.25, (i + 0.5) / n);
      bar(
        g,
        [
          [a[0], a[1], z],
          [0, ridge + 0.14, z],
        ],
        0.27,
        i % 3 === 1 ? TILE_PALE : i % 5 === 2 ? shade(TILE, 0.9) : TILE,
        7,
      );
    }
  }
  bar(
    g,
    [
      [0, ridge + 0.32, -d - 0.3],
      [0, ridge + 0.32, d + 0.3],
    ],
    0.2,
    TILE_PALE,
    8,
  );
  // Rounded apse.
  lathe(
    g,
    [0, 0, -d],
    UP,
    [
      [2.05, -1.5],
      [2.05, 3.1],
      [2.3, 3.15],
      [2.3, 3.3],
      [1.2, 4.1],
      [0, 4.5],
    ],
    22,
    [WHITE, WHITE, TILE, TILE, TILE_PALE, TILE],
  );
  // Bell gable over the front.
  g.box(-1.45, ridge - 1.5, d - 0.36, -0.75, ridge + 2.0, d + 0.22, WHITE);
  g.box(0.75, ridge - 1.5, d - 0.36, 1.45, ridge + 2.0, d + 0.22, WHITE);
  for (const s of [1, -1]) {
    const z = s > 0 ? d + 0.22 : d - 0.36;
    sheet(
      g,
      2,
      13,
      (i, j) => {
        const a = (j / 12) * Math.PI;
        const top = ridge + 3.35 - Math.abs(Math.cos(a)) * 0.85;
        return {
          p: [
            i ? Math.cos(a) * 1.45 : Math.cos(a) * 0.75,
            i ? Math.max(ridge + 2, top) : ridge + 2 + Math.sin(a) * 0.75,
            z,
          ],
          n: [0, 0, s],
        };
      },
      WHITE,
    );
  }
  bar(
    g,
    steps(0, Math.PI, 12).map((a): P3 => [
      Math.cos(a) * 1.55,
      Math.max(ridge + 2.02, ridge + 3.42 - Math.abs(Math.cos(a)) * 0.85),
      d - 0.07,
    ]),
    0.2,
    TILE,
    8,
  );
  lathe(
    g,
    [0, ridge + 1.25, d - 0.07],
    UP,
    [
      [0.5, 0],
      [0.42, 0.1],
      [0.3, 0.5],
      [0.2, 0.72],
      [0, 0.8],
    ],
    16,
    rgb(0xc08a3e),
  );
  bar(
    g,
    [
      [-0.8, ridge + 2.1, d - 0.07],
      [0.8, ridge + 2.1, d - 0.07],
    ],
    0.06,
    WOOD_DARK,
    6,
  );
  for (const [a, b] of [
    [
      [0, ridge + 3.4, d - 0.07],
      [0, ridge + 4.5, d - 0.07],
    ],
    [
      [-0.32, ridge + 4.1, d - 0.07],
      [0.32, ridge + 4.1, d - 0.07],
    ],
  ] as [P3, P3][]) {
    bar(g, [a, b], 0.05, IRON, 6);
  }
  door(g, f, 0, 0.1, d, 1.5, 2.5, BLUE);
  lens(g, [0, 4.1, d + 0.02], [0, 0, 1], 0.55, 0.05, GLASS, 18, 2);
  torus(g, [0, 4.1, d + 0.03], [0, 0, 1], 0.58, 0.09, STONE, 22, 6);
  for (const s of [-1, 1]) {
    for (const z of [-2.6, 0.4, 3]) {
      g.box(s * w - 0.05, 1.7, z - 0.36, s * w + 0.05, 3.1, z + 0.36, STONE);
      g.box(s * w - 0.08, 1.8, z - 0.26, s * w + 0.08, 3, z + 0.26, GLASS);
    }
    pot(f, s * 1.5, 0.1, d + 0.5);
    // Benches along the front.
    f.box(s * 2.5 - 0.6, 0.35, d + 0.2, s * 2.5 + 0.6, 0.47, d + 0.6, WOOD);
    f.box(s * 2.5 - 0.5, -0.3, d + 0.28, s * 2.5 - 0.36, 0.35, d + 0.52, STONE);
    f.box(s * 2.5 + 0.36, -0.3, d + 0.28, s * 2.5 + 0.5, 0.35, d + 0.52, STONE);
  }
}

function aqueduct(g: GeoBuilder, ground: (x: number, z: number) => number, p: Place): void {
  const { pitch, pier, deep, arches, rise, broken } = AQUEDUCT;
  const r = pitch / 2 - pier;
  const spring = rise - r;
  const crown = rise + 1.1;
  const gone = (i: number): boolean => (broken as readonly number[]).includes(i);
  for (let i = -arches; i <= arches + 1; i++) {
    const x = (i - 0.5) * pitch;
    const foot = Math.min(ground(x - pier, 0), ground(x + pier, 0)) - 2;
    const rows = Math.max(3, Math.round((spring - foot) / 1.05));
    for (let k = 0; k < rows; k++) {
      const y0 = lerp(foot, spring, k / rows);
      const y1 = lerp(foot, spring, (k + 1) / rows);
      const e = k % 2 ? 0.05 : 0;
      g.box(x - pier - e, y0, -deep - e, x + pier + e, y1, deep + e, masonry(i * 7, k, 110));
    }
    g.box(x - pier - 0.28, spring - 0.42, -deep - 0.28, x + pier + 0.28, spring, deep + 0.28, STONE);
    // Stump above the springing, whole where an arch meets it.
    const left = i > -arches && !gone(i - 1);
    const right = i <= arches && !gone(i);
    const top =
      left && right ? crown : left || right ? crown - 0.6 : spring + 0.5 + 1.4 * hash2(i, 3, p.seed);
    g.box(x - pier, spring, -deep, x + pier, top, deep, masonry(i, 4, 111), { top: STONE });
    if (i === arches + 1 || gone(i)) continue;
    const cx = x + pitch / 2;
    const cuts = steps(0, Math.PI, 16);
    for (let k = 0; k < cuts.length - 1; k++) {
      const a = cuts[k]!;
      const b = cuts[k + 1]!;
      const at = (t: number, q: number, z: number): P3 => [cx - Math.cos(t) * q, spring + Math.sin(t) * q, z];
      const up = (t: number, z: number): P3 => [cx - Math.cos(t) * r, crown, z];
      const c = masonry(k + i * 20, 1, 112);
      const wedge = shade(c, k % 2 ? 0.92 : 1.08);
      g.quad(at(a, r, deep), at(b, r, deep), up(b, deep), up(a, deep), c);
      g.quad(at(b, r, -deep), at(a, r, -deep), up(a, -deep), up(b, -deep), c);
      g.quad(at(a, r, -deep), at(b, r, -deep), at(b, r, deep), at(a, r, deep), shade(STONE_DARK, 0.95));
      // Voussoirs stand a little proud.
      const z = deep + 0.09;
      g.quad(at(a, r, z), at(b, r, z), at(b, r + 0.85, z), at(a, r + 0.85, z), wedge);
      g.quad(at(b, r, -z), at(a, r, -z), at(a, r + 0.85, -z), at(b, r + 0.85, -z), wedge);
    }
  }
  // Water channel along the top.
  for (let i = -arches; i <= arches; i++) {
    if (gone(i)) continue;
    const x0 = (i - 0.5) * pitch + (gone(i - 1) ? -pier : 0);
    const x1 = (i + 0.5) * pitch + (gone(i + 1) || i === arches ? pier : 0);
    const n = 6;
    for (let k = 0; k < n; k++) {
      const a = lerp(x0, x1, k / n);
      const b = lerp(x0, x1, (k + 1) / n);
      const chip = hash2(i * 9 + k, 2, 113) < 0.2 ? 0.5 : 0;
      g.box(a, crown - 0.02, -deep - 0.2, b, crown + 0.35, deep + 0.2, masonry(k + i * 9, 2, 114), {
        bottom: true,
      });
      for (const s of [-1, 1]) {
        g.box(
          a,
          crown + 0.35,
          s * deep - 0.3,
          b,
          crown + 1.25 - chip,
          s * deep + 0.3,
          masonry(k, i + s, 115),
        );
      }
    }
    if (hash2(i, 8, 116) < 0.6) {
      for (let k = 0; k < 7; k++) {
        const x = lerp(x0, x1, hash2(i, k, 117));
        ellipsoid(
          g,
          [x, crown + 1.1 - 0.35 * k * 0.4, (hash2(k, i, 118) < 0.5 ? -1 : 1) * (deep + 0.25)],
          [0.5, 0.35, 0.3],
          blend(rgb(0x5a7d3a), rgb(0xa9bd50), hash2(k, i, 119)),
          7,
          5,
        );
      }
    }
  }
}

function station(g: GeoBuilder, f: GeoBuilder): void {
  const { kiosk, canopy, pumps } = STATION;
  const cream = rgb(0xfbeed2);
  const red = rgb(0xdb5238);
  const teal = rgb(0x3b8a86);
  // Forecourt.
  roundBox(g, -9.5, -0.9, -4.4, 9.5, 0.06, 6.4, 0.5, rgb(0xd2bfa4), 2);
  const x0 = kiosk.x - kiosk.width / 2;
  const x1 = kiosk.x + kiosk.width / 2;
  const z0 = kiosk.z - kiosk.depth / 2;
  const z1 = kiosk.z + kiosk.depth / 2;
  roundBox(g, x0, -1, z0, x1, 3.4, z1, 0.8, (v) => (v[1] < 0.7 ? teal : cream), 4);
  roundBox(g, x0 - 0.35, 3.3, z0 - 0.35, x1 + 0.35, 3.75, z1 + 0.35, 0.2, red, 3);
  // Shop windows and a door.
  for (const [a, b] of [
    [-4.6, -1.2],
    [1.6, 4.7],
  ] as const) {
    roundBox(g, a - 0.12, 0.88, z1 - 0.2, b + 0.12, 2.92, z1 + 0.06, 0.1, WHITE, 2);
    roundBox(g, a, 1, z1 - 0.2, b, 2.8, z1 + 0.1, 0.08, GLASS, 2);
    f.box((a + b) / 2 - 0.03, 1, z1, (a + b) / 2 + 0.03, 2.8, z1 + 0.13, WHITE);
  }
  roundBox(g, -0.75, 0, z1 - 0.2, 1.05, 2.75, z1 + 0.08, 0.1, WHITE, 2);
  roundBox(g, -0.62, 0.1, z1 - 0.2, 0.92, 2.62, z1 + 0.12, 0.06, rgb(0x6f93a3), 2);
  // Canopy with rounded ends on two slim posts.
  const cx = canopy.width / 2;
  const cz = canopy.depth / 2;
  const y = canopy.height;
  roundBox(
    g,
    -cx,
    y,
    canopy.z - cz,
    cx,
    y + 0.62,
    canopy.z + cz,
    0.31,
    (v) => (v[1] > y + 0.42 || v[1] < y + 0.16 ? cream : red),
    5,
  );
  for (const s of [-1, 1]) {
    bar(
      g,
      [
        [s * (cx - 1), -0.2, canopy.z],
        [s * (cx - 1), y + 0.1, canopy.z],
      ],
      0.13,
      cream,
      12,
    );
    for (const u of [-2, 2]) {
      lens(f, [s * 3, y - 0.01, canopy.z + u], [0, -1, 0], 0.34, 0.06, rgb(0xfff2c8), 16, 2);
    }
  }
  // Round-shouldered pumps on an island.
  roundBox(g, -4, 0, canopy.z - 0.6, 4, 0.2, canopy.z + 0.6, 0.18, rgb(0xeee0c6), 3);
  for (const [i, x] of pumps.entries()) {
    const c = i ? teal : red;
    roundBox(g, x - 0.42, 0.18, canopy.z - 0.28, x + 0.42, 1.72, canopy.z + 0.28, 0.2, c, 4);
    lens(g, [x, 1.98, canopy.z], [0, 0, 1], 0.32, 0.12, cream, 18, 3);
    lens(g, [x, 1.98, canopy.z], [0, 0, -1], 0.32, 0.12, cream, 18, 3);
    for (const s of [-1, 1]) {
      roundBox(
        f,
        x - 0.3,
        1.0,
        canopy.z + s * 0.27 - 0.03,
        x + 0.3,
        1.5,
        canopy.z + s * 0.27 + 0.03,
        0.05,
        WHITE,
      );
      f.box(x - 0.2, 1.18, canopy.z + s * 0.3 - 0.008, x + 0.2, 1.3, canopy.z + s * 0.3 + 0.008, IRON);
    }
    bar(
      f,
      steps(0, 1, 12).map((t): P3 => [
        x + 0.46 + 0.22 * Math.sin(t * Math.PI),
        1.45 - 1.1 * Math.sin(t * Math.PI) + 0.1 * t,
        canopy.z + 0.12 * Math.sin(t * 6),
      ]),
      0.028,
      IRON,
      6,
    );
  }
  // Tall roadside disc.
  bar(
    g,
    [
      [8.2, -0.5, 6.8],
      [8.2, 6.2, 6.8],
    ],
    0.11,
    cream,
    10,
  );
  for (const s of [-1, 1]) {
    lens(g, [8.2, 7, 6.8 + s * 0.12], [0, 0, s], 1.25, 0.1, red, 30, 3);
    lens(g, [8.2, 7, 6.8 + s * 0.2], [0, 0, s], 0.92, 0.08, cream, 30, 3);
    lens(g, [8.2, 7, 6.8 + s * 0.27], [0, 0, s], 0.42, 0.06, teal, 24, 3);
  }
  // Tyres, oil drums, a drinks cooler, flowers.
  for (let i = 0; i < 4; i++) torus(f, [-6.6, 0.18 + i * 0.22, -4.8], UP, 0.29, 0.12, rgb(0x413b46), 18, 8);
  for (const [x, c] of [
    [6.4, BLUE],
    [7.1, red],
  ] as const) {
    lathe(
      f,
      [x, 0, -5.4],
      UP,
      [
        [0.3, 0],
        [0.3, 0.3],
        [0.32, 0.32],
        [0.3, 0.34],
        [0.3, 0.64],
        [0.32, 0.66],
        [0.3, 0.68],
        [0.3, 0.94],
        [0.26, 0.92],
        [0, 0.92],
      ],
      16,
      c,
    );
  }
  roundBox(f, 1.7, 0, z1 + 0.15, 2.9, 0.95, z1 + 0.75, 0.12, red, 3);
  for (const x of [-5.2, 5.4]) pot(f, x, 0.06, z1 + 0.5);
}

function camp(g: GeoBuilder, f: GeoBuilder, ground: (x: number, z: number) => number): void {
  const keep = g.at;
  const place = (x: number, z: number, angle: number): void => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    g.at = f.at = {
      x: keep.x + x * keep.cos - z * keep.sin,
      y: keep.y + ground(x, z),
      z: keep.z + x * keep.sin + z * keep.cos,
      cos: keep.cos * c - keep.sin * s,
      sin: keep.sin * c + keep.cos * s,
    };
  };
  // Two-tone camper with a pop-up roof.
  place(CAMP.van.x, CAMP.van.z, CAMP.van.angle);
  const cream = rgb(0xfbf0da);
  const body = rgb(0x5fa8a0);
  roundBox(g, -2.1, 0.34, -0.86, 2.1, 1.12, 0.86, 0.26, body, 4);
  roundBox(g, -2.0, 0.9, -0.8, 1.9, 1.94, 0.8, 0.36, cream, 5);
  roundBox(g, -1.2, 1.98, -0.62, 0.9, 2.42, 0.62, 0.1, rgb(0xe8785a), 2);
  for (const s of [-1, 1]) {
    for (const [a, b] of [
      [-1.62, -0.7],
      [-0.56, 0.36],
      [0.5, 1.3],
    ] as const) {
      roundBox(g, a, 1.2, s * 0.78 - 0.04, b, 1.7, s * 0.78 + 0.04, 0.04, GLASS, 2);
    }
    for (const x of [-1.35, 1.35]) {
      lathe(
        g,
        [x, 0.34, s * 0.72],
        [0, 0, s],
        [
          [0.34, 0],
          [0.35, 0.1],
          [0.3, 0.2],
          [0.18, 0.2],
          [0.16, 0.24],
          [0, 0.25],
        ],
        18,
        [IRON, IRON, IRON, cream, cream, cream],
      );
    }
    lens(g, [2.08, 0.86, s * 0.56], [1, 0, 0], 0.16, 0.05, rgb(0xfff2c8), 14, 3);
  }
  roundBox(g, 1.72, 1.2, -0.66, 1.93, 1.72, 0.66, 0.08, GLASS, 2);
  // Striped awning off its side.
  for (let i = 0; i < 8; i++) {
    const a = -1.6 + i * 0.4;
    for (const k of [1, -1]) {
      sheet(
        g,
        2,
        2,
        (r, j) => ({ p: [a + j * 0.4, 1.9 - r * 0.28 + k * 0.01, 0.8 + r * 1.9], n: [0, k, 0.15 * k] }),
        i % 2 ? cream : rgb(0xe8785a),
      );
    }
  }
  for (const x of [-1.55, 1.55]) {
    bar(
      g,
      [
        [x, 0, 2.65],
        [x, 1.64, 2.68],
      ],
      0.03,
      WOOD,
      5,
    );
  }
  const colors = [0xe88a4a, 0x4e8f9a, 0xe6c04e].map(rgb);
  for (const t of CAMP.tents) {
    place(t.x, t.z, t.angle);
    const c = colors[t.color]!;
    // Ridge tent with sagging sides and an open flap.
    for (const s of [-1, 1]) {
      for (const k of [1, -1]) {
        sheet(
          g,
          6,
          7,
          (i, j) => {
            const v = i / 5;
            const x = lerp(-1.5, 1.5, j / 6);
            const sag = 0.12 * Math.sin(v * Math.PI) + 0.08 * Math.sin((j / 6) * Math.PI) * (1 - v);
            return {
              p: [x, 1.45 * (1 - v) - sag * 0.5, s * (1.25 * v - sag * 0.7) + k * s * 0.01],
              n: unit3([0, 0.65 * k, s * k * 0.75]),
            };
          },
          (v) => shade(c, k < 0 ? 0.7 : v[1] < 0.2 ? 0.85 : 1),
        );
      }
    }
    g.tri([-1.45, 0, 1.2], [-1.45, 0, -1.2], [-1.45, 1.38, 0], shade(c, 0.9));
    g.tri([-1.45, 0, -1.2], [-1.45, 0, 1.2], [-1.45, 1.38, 0], shade(c, 0.7));
    g.tri([1.4, 0, -1.2], [1.4, 0, -0.15], [1.4, 1.38, 0], shade(c, 0.8));
    g.tri([1.4, 0, -0.15], [1.4, 0, -1.2], [1.4, 1.38, 0], shade(c, 0.95));
    bar(
      g,
      [
        [-1.7, 1.45, 0],
        [1.7, 1.45, 0],
      ],
      0.03,
      WOOD,
      5,
    );
    for (const x of [-2.4, 2.4]) {
      bar(
        f,
        [
          [Math.sign(x) * 1.6, 1.45, 0],
          [x, 0, 0],
        ],
        0.01,
        WHITE,
        3,
      );
    }
  }
  place(CAMP.fire.x, CAMP.fire.z, 0);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * TAU;
    ellipsoid(
      g,
      [Math.cos(a) * 0.55, 0.06, Math.sin(a) * 0.55],
      [0.17, 0.14, 0.14],
      shade(STONE_DARK, 0.9),
      7,
      5,
    );
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    bar(
      g,
      [
        [Math.cos(a) * 0.42, 0.04, Math.sin(a) * 0.42],
        [Math.cos(a) * 0.03, 0.42, Math.sin(a) * 0.03],
      ],
      0.05,
      WOOD_DARK,
      6,
    );
  }
  for (const [r, h, c] of [
    [0.24, 0.75, 0xf08a2c],
    [0.13, 0.55, 0xffd76a],
  ] as const) {
    lathe(
      g,
      [0, 0.1, 0],
      UP,
      [
        [r * 0.5, 0],
        [r, h * 0.3],
        [r * 0.55, h * 0.65],
        [0, h],
      ],
      9,
      rgb(c),
    );
  }
  // Log seats and lanterns on a line between poles.
  for (let i = 0; i < 4; i++) {
    const a = i * 1.35 + 0.5;
    const c = Math.cos(a) * 1.9;
    const s = Math.sin(a) * 1.9;
    bar(
      g,
      [
        [c - Math.sin(a) * 0.6, 0.2, s + Math.cos(a) * 0.6],
        [c + Math.sin(a) * 0.6, 0.2, s - Math.cos(a) * 0.6],
      ],
      0.2,
      WOOD_DARK,
      9,
    );
  }
  for (const x of [-4, 4]) {
    bar(
      g,
      [
        [x, -0.3, -2.4],
        [x, 2.7, -2.4],
      ],
      0.05,
      WOOD,
      6,
    );
  }
  const line = (t: number): P3 => [lerp(-4, 4, t), 2.65 - 0.6 * 4 * t * (1 - t), -2.4];
  bar(f, steps(0, 1, 14).map(line), 0.012, IRON, 4);
  for (let i = 1; i < 12; i++) {
    const [x, y, z] = line(i / 12);
    ellipsoid(f, [x, y - 0.12, z], [0.09, 0.11, 0.09], rgb([0xffd97a, 0xff9d6e, 0x9fd3c0][i % 3]!), 9, 6);
  }
  g.at = f.at = keep;
}

/** The car park at the top of the mountain: a stone hut, a timber railing, and all that air beyond it. */
function belvedere(g: GeoBuilder, f: GeoBuilder, ground: (x: number, z: number) => number): void {
  const keep = g.at;
  const place = (x: number, z: number, angle = 0, up = ground(x, z)): void => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    g.at = f.at = {
      x: keep.x + x * keep.cos - z * keep.sin,
      y: keep.y + up,
      z: keep.z + x * keep.sin + z * keep.cos,
      cos: keep.cos * c - keep.sin * s,
      sin: keep.sin * c + keep.cos * s,
    };
  };
  const { hut, bays, stop, scope, board, cross } = BELVEDERE;

  // Railing: round posts with two rails, following the ground.
  const posts = railPosts();
  const top = (i: number, y: number): P3 => {
    const p = posts[i]!;
    return [p.x, ground(p.x, p.z) + y, p.z];
  };
  posts.forEach((_, i) => {
    bar(g, [top(i, -0.6), top(i, 1.16)], 0.1, WOOD_DARK, 8);
    ellipsoid(f, top(i, 1.17), [0.115, 0.06, 0.115], WOOD, 8, 4);
    if (!i) return;
    for (const y of [0.52, 0.98]) bar(g, [top(i - 1, y), top(i, y)], 0.065, y > 0.6 ? WOOD : WOOD_DARK, 7);
  });

  // A log to stop the wheels at every bay, and a line of stones between one and the next.
  for (const x of bays) {
    const y = ground(x, stop + 2.5) + 0.17;
    bar(
      g,
      [
        [x - 1.2, y, stop + 2.5],
        [x + 1.2, y, stop + 2.5],
      ],
      0.19,
      WOOD,
      10,
    );
    for (const s of [-1, 1]) lens(g, [x + s * 1.2, y, stop + 2.5], [s, 0, 0], 0.19, 0.01, TILE_PALE, 10, 1);
  }
  for (const x of [...bays.map((b) => b - 1.6), bays.at(-1)! + 1.6]) {
    for (let k = 0; k < 6; k++) {
      const z = stop + 1.6 - k * 0.92;
      ellipsoid(f, [x, ground(x, z) + 0.03, z], [0.13, 0.1, 0.17], shade(WHITE, 0.86 + 0.1 * (k % 2)), 7, 4);
    }
  }

  // The hut: rubble walls, a deep shingled roof with stones on it, shutters and geraniums.
  place(hut.x, hut.z, hut.angle);
  const [w, d] = [hut.width / 2, hut.depth / 2];
  const block = (a: number, b: number, seed: number): Rgb => masonry(a * 1.7, b * 2.6, seed);
  for (const side of [
    { at: (u: number, y: number): P3 => [u * w, y, d], n: [0, 0, 1] as P3, span: w },
    { at: (u: number, y: number): P3 => [-u * w, y, -d], n: [0, 0, -1] as P3, span: w },
    { at: (u: number, y: number): P3 => [w, y, -u * d], n: [1, 0, 0] as P3, span: d },
    { at: (u: number, y: number): P3 => [-w, y, u * d], n: [-1, 0, 0] as P3, span: d },
  ]) {
    const cols = Math.round(side.span * 3.4);
    for (let j = 0; j < 9; j++) {
      const y0 = j === 0 ? -1.4 : (j - 1) * 0.35;
      const y1 = j * 0.35;
      for (let i = 0; i < cols; i++) {
        const lay = (k: number): number => Math.max(-1, Math.min(1, ((k + (j % 2) * 0.5) / cols) * 2 - 1));
        const [a, b] = [lay(i), i === cols - 1 ? 1 : lay(i + 1)];
        const from = i === 0 ? -1 : a;
        g.quad(
          side.at(from, y0),
          side.at(b, y0),
          side.at(b, y1),
          side.at(from, y1),
          block(i + side.n[0] * 40, j + side.n[2] * 40, 515),
        );
      }
    }
  }
  const eaves = 2.72;
  const ridge = 4.7;
  for (const s of [-1, 1]) {
    // Gable ends, boarded.
    g.tri([s * w, eaves, s * d], [s * w, eaves, -s * d], [s * w, ridge - 0.1, 0], WOOD, WOOD_DARK);
    // Shingles in overlapping courses.
    const rows = 9;
    for (let r = 0; r < rows; r++) {
      const v0 = r / rows;
      const v1 = (r + 1.12) / rows;
      const at = (x: number, v: number, lift: number): P3 => [
        x,
        lerp(ridge, eaves - 0.45, v) + lift,
        s * lerp(0, d + 0.62, v),
      ];
      const count = 15;
      for (let i = 0; i < count; i++) {
        const x0 = lerp(-w - 0.55, w + 0.55, i / count);
        const x1 = lerp(-w - 0.55, w + 0.55, (i + 1) / count);
        const c = shade(blend(WOOD_DARK, STONE_DARK, hash2(i, r, 77) * 0.8), 0.82 + 0.3 * hash2(r, i, 78));
        const [a, b, e, k] = [at(x0, v1, 0.07), at(x1, v1, 0.07), at(x1, v0, 0.0), at(x0, v0, 0.0)];
        if (s > 0) g.quad(a, b, e, k, c);
        else g.quad(b, a, k, e, c);
      }
    }
    // The underside, seen from close to.
    const low = (x: number, v: number): P3 => [
      x,
      lerp(ridge, eaves - 0.45, v) - 0.06,
      s * lerp(0, d + 0.62, v),
    ];
    const [a, b] = [low(-w - 0.55, 1), low(w + 0.55, 1)];
    const [e, k] = [low(w + 0.55, 0), low(-w - 0.55, 0)];
    if (s > 0) g.quad(b, a, k, e, WOOD_DARK);
    else g.quad(a, b, e, k, WOOD_DARK);
    for (let i = 0; i < 4; i++) {
      const x = -2.9 + i * 1.9 + s * 0.3;
      ellipsoid(
        f,
        [x, lerp(ridge, eaves - 0.45, 0.6) + 0.16, s * (d + 0.62) * 0.6],
        [0.22, 0.13, 0.18],
        STONE,
        8,
        5,
      );
    }
  }
  roundBox(g, -w - 0.6, ridge - 0.08, -0.16, w + 0.6, ridge + 0.1, 0.16, 0.07, WOOD_DARK, 2);
  // Chimney.
  roundBox(g, 1.7, 3.4, -1.5, 2.5, 5.5, -0.8, 0.06, STONE_DARK, 2);
  roundBox(g, 1.58, 5.45, -1.62, 2.62, 5.62, -0.68, 0.05, STONE, 2);
  // Door and windows look out over the lot.
  roundBox(g, -0.62, -0.1, d - 0.03, 0.62, 2.12, d + 0.09, 0.03, WOOD_DARK, 2);
  for (let i = 0; i < 4; i++)
    roundBox(f, -0.5 + i * 0.26, 0.02, d + 0.07, -0.27 + i * 0.26, 2.0, d + 0.13, 0.02, BLUE, 1);
  ellipsoid(f, [0.36, 1.05, d + 0.17], [0.04, 0.04, 0.04], IRON, 7, 5);
  for (const x of [-2.35, 2.35]) {
    roundBox(g, x - 0.52, 0.92, d - 0.03, x + 0.52, 2.02, d + 0.06, 0.03, WHITE, 2);
    for (const [px, py] of [
      [-0.23, 0.26],
      [0.23, 0.26],
      [-0.23, -0.26],
      [0.23, -0.26],
    ] as const)
      roundBox(
        f,
        x + px - 0.2,
        1.47 + py - 0.22,
        d + 0.04,
        x + px + 0.2,
        1.47 + py + 0.22,
        d + 0.08,
        0.02,
        GLASS,
        1,
      );
    for (const s of [-1, 1])
      roundBox(g, x + s * 0.78 - 0.24, 0.9, d + 0.01, x + s * 0.78 + 0.24, 2.04, d + 0.09, 0.02, BLUE, 1);
    roundBox(f, x - 0.55, 0.68, d + 0.05, x + 0.55, 0.88, d + 0.32, 0.04, WOOD, 2);
    for (let i = 0; i < 8; i++) {
      const c = i % 3 === 2 ? rgb(0xf6a5a0) : rgb(0xd8402b);
      ellipsoid(f, [x - 0.48 + i * 0.137, 0.97 + 0.05 * (i % 2), d + 0.2], [0.085, 0.09, 0.09], c, 6, 4);
    }
  }
  // Firewood under the eaves at one end.
  for (let r = 0; r < 4; r++)
    for (let i = 0; i < 11 - r; i++)
      lathe(
        f,
        [w + 0.05, 0.12 + r * 0.21, -1.25 + (i + r * 0.5) * 0.23],
        [1, 0, 0],
        [
          [0.11, 0],
          [0.11, 0.42],
          [0, 0.43],
        ],
        7,
        [WOOD_DARK, TILE_PALE, WHITE],
      );

  // A coin telescope on its stand.
  place(scope.x, scope.z);
  lathe(
    g,
    [0, 0, 0],
    UP,
    [
      [0.24, -0.2],
      [0.24, 0.06],
      [0.09, 0.12],
      [0.075, 1.12],
      [0.12, 1.16],
      [0.12, 1.24],
      [0, 1.26],
    ],
    14,
    BLUE,
  );
  const aim = unit3([0.12, -0.08, 1]);
  lathe(
    g,
    [-aim[0] * 0.42, 1.42 - aim[1] * 0.42, -aim[2] * 0.42],
    aim,
    [
      [0, 0],
      [0.07, 0.0],
      [0.08, 0.12],
      [0.13, 0.2],
      [0.15, 0.78],
      [0.17, 0.8],
      [0.17, 0.88],
      [0.12, 0.86],
      [0, 0.84],
    ],
    16,
    [IRON, IRON, IRON, WHITE, WHITE, IRON, IRON, GLASS, GLASS],
  );

  // A panorama board on two legs, with the skyline drawn on it.
  place(board.x, board.z, board.angle + Math.PI);
  for (const x of [-0.8, 0.8])
    bar(
      g,
      [
        [x, -0.5, 0],
        [x, 1.95, 0],
      ],
      0.065,
      WOOD_DARK,
      8,
    );
  roundBox(g, -0.98, 0.86, -0.05, 0.98, 1.8, 0.05, 0.03, WOOD, 2);
  f.quad(
    [-0.86, 0.94, 0.056],
    [0.86, 0.94, 0.056],
    [0.86, 1.72, 0.056],
    [-0.86, 1.72, 0.056],
    rgb(0xbfe0e2),
    rgb(0xfff0cf),
  );
  for (const [y, k, c] of [
    [1.36, 5.1, 0x9db4c4],
    [1.24, 3.7, 0x7f9f8a],
    [1.1, 2.3, 0x93a548],
  ] as const) {
    const line = (i: number): number => y + 0.13 * noise2(i * 0.31 * k, k, 45);
    for (let i = 0; i < 12; i++) {
      const [x0, x1] = [-0.86 + i * (1.72 / 12), -0.86 + (i + 1) * (1.72 / 12)];
      const z = 0.06 + (5.2 - k) * 0.003;
      f.quad([x0, 0.94, z], [x1, 0.94, z], [x1, line(i + 1), z], [x0, line(i), z], rgb(c));
    }
  }
  sheet(
    g,
    2,
    2,
    (r, j) => ({ p: [lerp(-1.15, 1.15, j), 2.02 - r * 0.16, r * 0.5 - 0.1], n: [0, 1, 0.3] }),
    WOOD_DARK,
  );
  sheet(
    g,
    2,
    2,
    (r, j) => ({ p: [lerp(1.15, -1.15, j), 2.0 - r * 0.16, r * 0.5 - 0.1], n: [0, -1, 0] }),
    WOOD_DARK,
  );

  // The summit cross in its cairn.
  place(cross.x, cross.z, -0.6);
  for (let i = 0; i < 26; i++) {
    const layer = i < 13 ? 0 : i < 21 ? 1 : 2;
    const a = i * 2.4;
    const r = 0.92 - layer * 0.3;
    const k = 0.8 + 0.4 * hash2(i, 3, 91);
    ellipsoid(
      g,
      [Math.cos(a) * r, 0.12 + layer * 0.3, Math.sin(a) * r],
      [0.36 * k, 0.22 * k, 0.3 * k],
      masonry(i, layer, 92),
      8,
      5,
    );
  }
  roundBox(g, -0.12, 0, -0.12, 0.12, 4.7, 0.12, 0.03, WOOD, 2);
  roundBox(g, -1.05, 3.4, -0.1, 1.05, 3.64, 0.1, 0.03, WOOD, 2);
  for (const x of [-0.13, 0.13]) ellipsoid(f, [x * 0.5, 3.52, 0.12], [0.03, 0.03, 0.02], IRON, 6, 4);
  g.at = f.at = keep;
}
