/** Nevola up in the snow: timbered houses under deep roofs, the church, and the market round the big tree. */
import { hash2, lerp, TAU } from '../../core/math';
import { chaletPlan, KIRK, SQUARE } from '../../world/landmarks';
import { bar, ellipsoid, lathe, lens, roundBox } from '../curves';
import { blend, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';

const UP: P3 = [0, 1, 0];
const SNOW = rgb(0xf6f7fb);
const PLASTER = [0xfbf1df, 0xf4e2c6, 0xf3d9c4, 0xe6e4da].map(rgb);
const TIMBER = [0x9a6038, 0x7d4a30, 0xb07842, 0x6a4334].map(rgb);
const SHUTTER = [0xb9483c, 0x3f7a5c, 0x2f6f86, 0xd9a13c].map(rgb);
const STONE = rgb(0xa59a94);
const GLASS = rgb(0x53607a);
const IRON = rgb(0x4e4753);
const FIR = rgb(0x2f5a44);
const GOLD = rgb(0xf6c04c);
const RED = rgb(0xd0402f);
const PAPER = rgb(0xfdf3e0);

type Ground = (x: number, z: number) => number;

/** One side of a pitched roof: a plank from the ridge down to the eaves, `s` on the right or left. */
function pitch(
  g: GeoBuilder,
  s: number,
  [x, eaves, ridge]: readonly [number, number, number],
  [z0, z1]: readonly [number, number],
  thick: number,
  color: Rgb,
  under: Rgb = color,
): void {
  const at = (u: number, up: number, z: number): P3 => [s * u, up, z];
  // Seen from either side, whichever way round it is laid.
  const face = (a: P3, b: P3, c: P3, d: P3, tint: Rgb): void =>
    s > 0 ? g.quad(a, b, c, d, tint) : g.quad(d, c, b, a, tint);
  face(at(x, eaves + thick, z1), at(x, eaves + thick, z0), at(0, ridge + thick, z0), at(0, ridge + thick, z1), color); // prettier-ignore
  face(at(0, ridge, z1), at(0, ridge, z0), at(x, eaves, z0), at(x, eaves, z1), under);
  face(at(x, eaves, z1), at(x, eaves, z0), at(x, eaves + thick, z0), at(x, eaves + thick, z1), color);
  face(at(0, ridge, z1), at(x, eaves, z1), at(x, eaves + thick, z1), at(0, ridge + thick, z1), color);
  face(at(x, eaves, z0), at(0, ridge, z0), at(0, ridge + thick, z0), at(x, eaves + thick, z0), color);
}

/** A roof with its beams, and the winter's snow on top of it, rounded over at the edges. */
function roof(
  g: GeoBuilder,
  half: number,
  eaves: number,
  ridge: number,
  z0: number,
  z1: number,
  wood: Rgb,
  deep: number,
): void {
  for (const s of [-1, 1]) {
    pitch(g, s, [half, eaves, ridge], [z0, z1], 0.2, wood, shade(wood, 0.75));
    pitch(g, s, [half - 0.1, eaves + 0.23, ridge + 0.18], [z0 + 0.1, z1 - 0.1], deep, SNOW);
    // The lip that hangs over the eaves.
    bar(g, [[s * (half - 0.12), eaves + 0.2 + deep / 2, z0 + 0.12], [s * (half - 0.12), eaves + 0.2 + deep / 2, z1 - 0.12]], deep * 0.56, SNOW, 8); // prettier-ignore
  }
  bar(g, [[0, ridge + deep * 0.75, z0 + 0.14], [0, ridge + deep * 0.75, z1 - 0.14]], deep * 0.62, SNOW, 8); // prettier-ignore
}

/** A window with light behind it, a frame, and shutters where there is room for them. */
function pane(
  g: GeoBuilder,
  f: GeoBuilder,
  x: number,
  y: number,
  z: number,
  [w, h]: readonly [number, number],
  lit: number,
  shutter: Rgb | null,
): void {
  const s = Math.sign(z);
  const flat = (a: GeoBuilder, x0: number, y0: number, x1: number, y1: number, out: number, c: Rgb): void =>
    a.box(x0, y0, Math.min(z, z + s * out), x1, y1, Math.max(z, z + s * out), c);
  flat(g, x - w / 2 - 0.09, y - 0.1, x + w / 2 + 0.09, y + h + 0.09, 0.05, PAPER);
  g.glow = lit;
  flat(g, x - w / 2, y, x + w / 2, y + h, 0.08, lit ? blend(GLASS, GOLD, 0.35) : GLASS);
  g.glow = 0;
  flat(f, x - 0.03, y, x + 0.03, y + h, 0.11, PAPER);
  flat(f, x - w / 2, y + h * 0.55, x + w / 2, y + h * 0.55 + 0.05, 0.11, PAPER);
  flat(f, x - w / 2 - 0.12, y - 0.16, x + w / 2 + 0.12, y - 0.06, 0.2, SNOW);
  if (!shutter) return;
  for (const k of [-1, 1]) {
    const c = x + k * (w / 2 + 0.33);
    flat(g, c - 0.22, y - 0.03, c + 0.22, y + h + 0.03, 0.08, shutter);
  }
}

/** A house with its gable to the road. */
export function chalet(g: GeoBuilder, f: GeoBuilder, ground: Ground, seed: number): void {
  const { width, depth, floors } = chaletPlan(seed);
  const h = (k: number): number => hash2(seed, k, 611);
  const plaster = PLASTER[Math.floor(h(1) * 4)]!;
  const wood = TIMBER[Math.floor(h(2) * 4)]!;
  const shutter = SHUTTER[Math.floor(h(3) * 4)]!;
  const [w, d] = [width / 2, depth / 2];
  const low = 2.8;
  const eaves = low + (floors - 1) * 2.6 + 0.3;
  const ridge = eaves + (w + 1.1) * 0.52;
  const inner = ridge - 1.1 * 0.52 * 0.2;
  roundBox(g, -w, -1.8, -d, w, low, d, 0.12, (v: P3) => (v[1] < 0.55 ? STONE : plaster), 5);
  g.box(-w - 0.1, low, -d - 0.1, w + 0.1, eaves + 0.42, d + 0.1, wood);
  // The gables, up to the boards of the roof.
  const [gw, gy] = [w + 0.1, eaves + 0.42];
  g.tri([-gw, gy, d + 0.1], [gw, gy, d + 0.1], [0, inner, d + 0.1], wood);
  g.tri([gw, gy, -d - 0.1], [-gw, gy, -d - 0.1], [0, inner, -d - 0.1], wood);
  roof(g, w + 1.1, eaves, ridge, -d - 0.8, d + 1.7, shade(wood, 0.8), 0.34 + 0.12 * h(4));
  // Boards, for the light to catch on.
  for (let y = low + 0.35; y < eaves + 0.3; y += 0.38)
    for (const s of [-1, 1]) {
      f.box(
        -w - 0.13,
        y,
        s * (d + 0.115) - 0.02,
        w + 0.13,
        y + 0.05,
        s * (d + 0.115) + 0.02,
        shade(wood, 0.72),
      );
      f.box(
        s * (w + 0.115) - 0.02,
        y,
        -d - 0.1,
        s * (w + 0.115) + 0.02,
        y + 0.05,
        d + 0.1,
        shade(wood, 0.72),
      );
    }

  const lit = (k: number): number => (h(20 + k) < 0.68 ? 0.85 : 0);
  // The door to one side, with a lamp over it and a step cleared of snow.
  const side = h(5) < 0.5 ? -1 : 1;
  const door = side * (w * 0.42);
  g.box(door - 0.68, -0.6, d, door + 0.68, 0.12, d + 1, STONE);
  roundBox(g, door - 0.58, 0.1, d - 0.1, door + 0.58, 2.3, d + 0.09, 0.05, PAPER, 2);
  roundBox(g, door - 0.47, 0.12, d - 0.1, door + 0.47, 2.2, d + 0.13, 0.05, shutter, 2);
  g.glow = 1;
  ellipsoid(g, [door + side * 0.85, 2.05, d + 0.2], [0.1, 0.15, 0.1], GOLD, 8, 5);
  g.glow = 0;
  if (h(6) < 0.6) wreath(f, [door, 1.55, d + 0.16]);
  for (const x of [-side * w * 0.12, -side * w * 0.62]) pane(g, f, x, 0.95, d, [0.95, 1.15], lit(0), shutter);
  for (const x of [-w * 0.5, w * 0.5]) pane(g, f, x, 0.95, -d, [0.95, 1.15], lit(1), shutter);

  // A balcony right across each upper floor, with a carved rail.
  for (let i = 1; i < floors; i++) {
    const y = low + (i - 1) * 2.6 + 0.12;
    g.box(-w - 0.1, y - 0.14, d, w + 0.1, y, d + 1.25, shade(wood, 0.85), { bottom: true });
    g.box(-w - 0.1, y + 0.92, d + 1.12, w + 0.1, y + 1.03, d + 1.25, shade(wood, 1.15), { bottom: true });
    f.box(-w - 0.1, y + 1.03, d + 1.1, w + 0.1, y + 1.12, d + 1.27, SNOW);
    const n = Math.round(width / 0.42);
    for (let k = 0; k <= n; k++) {
      const x = lerp(-w, w, k / n);
      g.box(x - 0.13, y, d + 1.15, x + 0.13, y + 0.92, d + 1.21, shade(wood, k % 2 ? 1 : 1.12));
    }
    for (const x of [-w * 0.6, 0, w * 0.6]) pane(g, f, x, y + 0.55, d + 0.1, [0.9, 1.35], lit(2 + i), null);
    for (const x of [-w * 0.45, w * 0.45]) pane(g, f, x, y + 0.6, -d - 0.1, [0.9, 1.2], lit(5 + i), null);
  }
  // Up under the gable.
  if (ridge - eaves > 2.6) pane(g, f, 0, eaves + 0.55, d + 0.1, [0.8, 0.95], lit(9), null);

  // Chimney, with a cap of snow.
  const { chimney } = chaletPlan(seed);
  roundBox(
    g,
    chimney.x - 0.4,
    eaves,
    chimney.z - 0.4,
    chimney.x + 0.4,
    chimney.y,
    chimney.z + 0.4,
    0.06,
    STONE,
    3,
  );
  ellipsoid(g, [chimney.x, chimney.y, chimney.z], [0.46, 0.2, 0.46], SNOW, 10, 5);

  // Firewood under the eaves, a drift against the wall, and somebody's sledge or skis.
  const pile = side * (w + 0.45);
  for (let r = 0; r < 4; r++)
    for (let k = 0; k < 9; k++) {
      const z = -d * 0.7 + k * 0.32 + (r % 2) * 0.16;
      bar(f, [[pile - 0.32, 0.14 + r * 0.27, z], [pile + 0.32, 0.14 + r * 0.27, z]], 0.14, shade(TIMBER[(k + r) % 4]!, 1.15), 7); // prettier-ignore
    }
  ellipsoid(g, [-side * (w + 0.1), ground(-side * w, 0) - 0.1, 0], [1.2, 0.75, d * 0.95], SNOW, 14, 7);
  if (h(7) < 0.5)
    for (const k of [0, 0.22]) {
      const x = -side * (w - 0.35) + k;
      bar(f, [[x, 0, d + 0.45], [x + 0.05, 1.75, d + 0.14], [x + 0.05, 1.95, d + 0.2]], 0.045, shutter, 5); // prettier-ignore
    }
  // A string of lights along the edge of the roof.
  if (h(8) < 0.62)
    for (const s of [-1, 1]) {
      const n = 13;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        bulb(f, [s * (w + 1.1) * t, lerp(ridge, eaves, t) - 0.12, d + 1.72], i + (s > 0 ? 1 : 0));
      }
    }
}

const BULBS = [GOLD, rgb(0xffe9b0), RED, rgb(0x66b8c9)];
function bulb(f: GeoBuilder, at: P3, i: number): void {
  f.glow = 1;
  ellipsoid(f, at, [0.075, 0.095, 0.075], BULBS[i % 4]!, 6, 4);
  f.glow = 0;
}

function wreath(f: GeoBuilder, [x, y, z]: P3): void {
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    ellipsoid(
      f,
      [x + Math.cos(a) * 0.22, y + Math.sin(a) * 0.22, z],
      [0.09, 0.09, 0.06],
      i % 4 ? FIR : RED,
      6,
      4,
    );
  }
}

/** The church on the far side of the lake: white, with a pointed spire. */
export function kirk(g: GeoBuilder, f: GeoBuilder): void {
  const { width, depth, tower } = KIRK;
  const [w, d] = [width / 2, depth / 2];
  const wall = PLASTER[0]!;
  const eaves = 5.2;
  const ridge = 9.6;
  const base = (v: P3): Rgb => (v[1] < 0.8 ? STONE : wall);
  roundBox(g, -w, -2.2, -d, w, eaves, d, 0.12, base, 6);
  g.tri([-w, eaves, d], [w, eaves, d], [0, ridge - 0.3, d], wall);
  g.tri([w, eaves, -d], [-w, eaves, -d], [0, ridge - 0.3, -d], wall);
  roof(g, w + 0.6, eaves - 0.3, ridge, -d - 0.4, d + 0.4, shade(STONE, 0.7), 0.32);
  // Tall windows down both sides.
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const z = lerp(-d + 1.8, d - 1.8, i / 3);
      g.box(s > 0 ? w : -w - 0.06, 1.7, z - 0.55, s > 0 ? w + 0.06 : -w, 4.3, z + 0.55, STONE);
      g.glow = 0.9;
      g.box(
        s > 0 ? w : -w - 0.1,
        1.85,
        z - 0.4,
        s > 0 ? w + 0.1 : -w,
        4.15,
        z + 0.4,
        blend(GLASS, GOLD, 0.45),
      );
      g.glow = 0;
    }

  // The tower stands before the gable, and the way in is through it.
  const { half, height } = tower;
  const [z0, z1] = [d - 0.4, d - 0.4 + half * 2];
  const middle = (z0 + z1) / 2;
  roundBox(g, -half, -2.2, z0, half, height, z1, 0.1, base, 8);
  for (const y of [5.6, 10.4])
    roundBox(g, -half - 0.14, y, z0 - 0.14, half + 0.14, y + 0.28, z1 + 0.14, 0.06, STONE, 2);
  roundBox(g, -0.95, -0.2, z1 - 0.2, 0.95, 2.7, z1 + 0.06, 0.3, STONE, 3);
  roundBox(g, -0.75, -0.1, z1 - 0.2, 0.75, 2.5, z1 + 0.12, 0.25, TIMBER[1]!, 3);
  wreath(f, [0, 1.7, z1 + 0.16]);
  g.box(-1.6, -1.6, z1, 1.6, 0.02, z1 + 1.4, STONE);
  // Clock faces, and the bell chamber above them.
  const faces: readonly [P3, P3][] = [
    [[0, 0, half], [0, 0, 1]],
    [[0, 0, -half], [0, 0, -1]],
    [[half, 0, 0], [1, 0, 0]],
    [[-half, 0, 0], [-1, 0, 0]],
  ]; // prettier-ignore
  for (const [at, out] of faces) {
    const on = (y: number, k: number): P3 => [at[0] + out[0] * k, y, middle + at[2] + out[2] * k];
    lens(g, on(8.4, 0.02), out, 0.95, 0.05, IRON, 24, 2);
    lens(g, on(8.4, 0.07), out, 0.82, 0.04, PAPER, 24, 2);
    const across: P3 = [Math.abs(out[2]), 0, Math.abs(out[0])];
    const hand = (dx: number, dy: number, r: number): void => {
      const c = on(8.4, 0.14);
      bar(f, [c, [c[0] + across[0] * dx, c[1] + dy, c[2] + across[2] * dx]], r, IRON, 5);
    };
    hand(0.1, 0.62, 0.035);
    hand(0.36, -0.12, 0.05);
    g.glow = 0.35;
    for (const k of [-0.62, 0.62]) {
      const c = on(11.2, 0.02);
      lens(g, [c[0] + across[0] * k, 12, c[2] + across[2] * k], out, 0.46, 0.04, GLASS, 16, 2);
    }
    g.glow = 0;
  }
  // The spire: eight-sided, steep, and white down one side of every edge.
  const sides = 8;
  const top = height + 11.5;
  const ring = (y: number, r: number, k: number): P3 => {
    const a = ((k + 0.5) / sides) * TAU;
    return [Math.cos(a) * r, y, middle + Math.sin(a) * r];
  };
  const steps = [
    [height - 0.05, half * 1.42],
    [height + 1.5, half * 0.98],
    [top, 0.05],
  ] as const;
  const SLATE = rgb(0x5d6f7f);
  for (let i = 0; i < 2; i++)
    for (let k = 0; k < sides; k++) {
      const [[ya, ra], [yb, rb]] = [steps[i]!, steps[i + 1]!];
      g.quad(ring(ya, ra, k + 1), ring(ya, ra, k), ring(yb, rb, k), ring(yb, rb, k + 1), k % 2 ? SLATE : shade(SLATE, 0.9), k % 2 ? SLATE : SNOW); // prettier-ignore
    }
  ellipsoid(g, [0, top + 0.1, middle], [0.24, 0.24, 0.24], GOLD, 10, 6);
  bar(g, [[0, top, middle], [0, top + 1.7, middle]], 0.05, GOLD, 6); // prettier-ignore
  bar(g, [[-0.42, top + 1.15, middle], [0.42, top + 1.15, middle]], 0.05, GOLD, 6); // prettier-ignore
}

/** The square by the lake: a tree hung with lights, and stalls round about it. */
export function market(g: GeoBuilder, f: GeoBuilder, ground: Ground): void {
  const foot = ground(0, 0);
  bar(g, [[0, foot - 0.4, 0], [0, foot + 2, 0]], 0.3, TIMBER[1]!, 10); // prettier-ignore
  const tiers = 6;
  const tall = SQUARE.tree;
  const radius = (t: number): number => lerp(3.4, 0.35, t);
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const y = foot + 1.3 + t * (tall - 1.6);
    const r = radius(t);
    const up = (tall / tiers) * 1.65;
    lathe(g, [0, y, 0], UP, [[r * 0.25, 0.25], [r, 0], [r * 0.97, 0.18], [r * 0.55, up * 0.45], [0.04, up]], 22, [shade(FIR, 0.6), FIR, shade(FIR, 1.2), FIR, shade(FIR, 0.9)]); // prettier-ignore
    // Snow on the boughs, and lights and glass balls all the way round.
    const n = Math.max(5, Math.round(r * 5));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + i * 0.7;
      const at = (q: number, dy: number): P3 => [Math.cos(a) * r * q, y + dy, Math.sin(a) * r * q];
      bulb(f, at(1.01, 0.06), k + i);
      if (k % 2) ellipsoid(f, at(0.86, 0.2), [0.17, 0.17, 0.17], k % 4 > 1 ? RED : GOLD, 8, 6);
      ellipsoid(g, at(0.72, up * 0.3), [0.5, 0.14, 0.5], SNOW, 8, 4);
    }
  }
  // The star on top.
  const crown = foot + tall + 0.95;
  g.glow = 1;
  for (let k = 0; k < 5; k++) {
    const a = Math.PI / 2 + (k / 5) * TAU;
    bar(g, [[0, crown, 0], [Math.cos(a) * 0.75, crown + Math.sin(a) * 0.75, 0]], (t: number) => 0.2 * (1 - t) + 0.02, GOLD, 6); // prettier-ignore
  }
  g.glow = 0;
  // Presents. Nobody knows who they are for.
  for (let i = 0; i < 9; i++) {
    const a = i * 0.72;
    const [x, z] = [Math.cos(a) * (2 + (i % 3) * 0.35), Math.sin(a) * (2 + (i % 3) * 0.35)];
    const y = ground(x, z);
    const s = 0.24 + (i % 4) * 0.06;
    const c = SHUTTER[i % 4]!;
    f.box(x - s, y - 0.1, z - s, x + s, y + s * 1.6, z + s, c);
    f.box(x - 0.05, y - 0.1, z - s - 0.01, x + 0.05, y + s * 1.6 + 0.02, z + s + 0.01, PAPER);
  }

  for (const [i, s] of SQUARE.stalls.entries()) stall(g, f, s, ground(s.x, s.z), i);
  // Posts at the corners, with lights strung from each to the next and to the tree.
  const posts = SQUARE.posts.map(([x, z]): P3 => [x, ground(x, z), z]);
  posts.forEach((p, i) => {
    bar(g, [[p[0], p[1] - 0.5, p[2]], [p[0], p[1] + 4.2, p[2]]], 0.08, TIMBER[1]!, 7); // prettier-ignore
    const next = posts[(i + 1) % posts.length]!;
    for (const [to, y] of [
      [next, next[1] + 4.1],
      [[0, 0, 0] as P3, foot + 6.2],
    ] as const) {
      const n = Math.round(Math.hypot(to[0] - p[0], to[2] - p[2]) / 0.95);
      const on = (k: number): P3 => {
        const t = k / n;
        return [
          lerp(p[0], to[0], t),
          lerp(p[1] + 4.1, y, t) - Math.sin(t * Math.PI) * 0.85,
          lerp(p[2], to[2], t),
        ];
      };
      bar(
        f,
        Array.from({ length: n + 1 }, (_, k) => on(k)),
        0.015,
        IRON,
        3,
      );
      for (let k = 1; k < n; k++) {
        const [x, h, z] = on(k);
        bulb(f, [x, h - 0.08, z], k);
      }
    }
  });
}

/** A wooden hut with its shutter up and something hot on the counter. `angle` as for places. */
function stall(
  g: GeoBuilder,
  f: GeoBuilder,
  { x, z, angle }: { x: number; z: number; angle: number },
  y: number,
  i: number,
): void {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const at = (u: number, v: number, w: number): P3 => [x + u * c - w * s, y + v, z + u * s + w * c];
  const slab = (b: GeoBuilder, u0: number, v0: number, w0: number, u1: number, v1: number, w1: number, t: Rgb): void => {
    b.quad(at(u0, v0, w1), at(u1, v0, w1), at(u1, v1, w1), at(u0, v1, w1), t);
    b.quad(at(u1, v0, w0), at(u0, v0, w0), at(u0, v1, w0), at(u1, v1, w0), t);
    b.quad(at(u1, v0, w1), at(u1, v0, w0), at(u1, v1, w0), at(u1, v1, w1), t);
    b.quad(at(u0, v0, w0), at(u0, v0, w1), at(u0, v1, w1), at(u0, v1, w0), t);
    b.quad(at(u0, v1, w1), at(u1, v1, w1), at(u1, v1, w0), at(u0, v1, w0), t);
    b.quad(at(u0, v0, w0), at(u1, v0, w0), at(u1, v0, w1), at(u0, v0, w1), shade(t, 0.7));
  }; // prettier-ignore
  const wood = TIMBER[i % 4]!;
  slab(g, -1.5, -0.5, -1, 1.5, 1.05, 1, wood);
  slab(g, -1.5, 1.05, -1, 1.5, 2.3, -0.85, wood);
  for (const k of [-1, 1]) slab(g, k * 1.45 - 0.07, 1.05, -1, k * 1.45 + 0.07, 2.3, 1, shade(wood, 0.85));
  slab(g, -1.62, 1.02, 0.85, 1.62, 1.12, 1.3, shade(wood, 1.2));
  g.glow = 0.7;
  slab(g, -1.38, 1.1, -0.86, 1.38, 2.25, -0.8, blend(wood, GOLD, 0.6));
  g.glow = 0;
  // Two pitches under snow, and a striped valance along the front.
  const [e, r] = [2.25, 3.05];
  for (const k of [-1, 1]) {
    const edge = (u: number, v: number): readonly [P3, P3] => [at(k * u, v, 1.35), at(k * u, v, -1.2)];
    const [a, b] = edge(1.85, e + 0.24);
    const [p, q] = edge(0, r + 0.3);
    const [lo, lob] = edge(1.85, e);
    const [ro, rob] = edge(0, r);
    const quad = (m: P3, n: P3, o: P3, t: P3, tint: Rgb): void =>
      k > 0 ? g.quad(m, n, o, t, tint) : g.quad(t, o, n, m, tint);
    quad(a, b, q, p, SNOW);
    quad(lo, lob, b, a, SNOW);
    quad(ro, rob, lob, lo, shade(wood, 0.7));
    quad(ro, lo, a, p, SNOW);
    quad(lob, rob, q, b, SNOW);
  }
  for (let k = 0; k < 8; k++) {
    const u = -1.6 + k * 0.4;
    slab(f, u, 1.95, 1.3, u + 0.4, 2.28, 1.34, k % 2 ? PAPER : SHUTTER[i % 4]!);
  }
  for (let k = 0; k < 6; k++) {
    const [px, py, pz] = at(-1.2 + k * 0.48, 1.22, 1.08);
    ellipsoid(f, [px, py, pz], [0.13, 0.11, 0.13], [RED, GOLD, TIMBER[2]!][(k + i) % 3]!, 7, 5);
  }
}
