/** What the high buildings of the city end in, and the green on their roofs and balconies. */
import { lerp, type Rng } from '../../core/math';
import { STOREY, type Tier } from '../../world/city';
import { ellipsoid, lathe, moulding, roundBox, type Spot } from '../curves';
import { type Frame, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';
import { BLOOMS, FRAME, GLASS_LIT, LEAF } from '../town/palette';
import type { FacadeBuilder } from './facade';
import { drawn, lid, loft } from './plan';

export const ROOF = rgb(0xb9a48f);
const COPPER = [0x5fa893, 0x6fb5a0, 0x4f9a8c].map(rgb);
const SLATE = [0x566274, 0x6b5a66, 0xb5573f, 0x4f6a70].map(rgb);
const GOLD = rgb(0xf0b84a);
const POTS = [0xc7683f, 0xe9d8bd, 0x4f8a86].map(rgb);

/** A rounded clump of leaves, light on top. */
export function clump(g: GeoBuilder, c: P3, r: number, tint: Rgb, tall = 0.85): void {
  ellipsoid(
    g,
    c,
    [r, r * tall, r],
    (p) => shade(tint, 0.62 + 0.62 * ((p[1] - c[1]) / (r * tall) + 1) * 0.5),
    6,
    3,
  );
}

/** The low wall round a roof, with a cornice swelling out beneath it. */
export function parapet(g: GeoBuilder, ring: readonly Spot[], trim: Rgb, out: number): void {
  moulding(
    g,
    ring,
    [
      [0, -0.75],
      [out * 0.35, -0.68],
      [out * 0.45, -0.42],
      [out * 0.9, -0.2],
      [out, 0],
      [out * 0.96, 0.18],
      [0.06, 0.28],
      [0.06, 0.86],
      [0.12, 0.9],
      [0.12, 1.02],
      [-0.34, 1.04],
      [-0.34, 0.2],
    ],
    trim,
  );
}

/** Dome of green copper on a drum, with a lantern and a gilded tip. */
export function dome(g: GeoBuilder, x: number, y: number, z: number, r: number, wall: Rgb, rng: Rng): void {
  const copper = rng.pick(COPPER);
  const drum = r * 0.42;
  const up: P3 = [0, 1, 0];
  lathe(
    g,
    [x, y, z],
    up,
    [
      [r * 1.02, 0],
      [r * 1.02, drum * 0.86],
      [r * 1.1, drum * 0.92],
      [r * 1.12, drum],
      [r, drum],
    ],
    20,
    shade(wall, 1.05),
  );
  const top = y + drum;
  const tall = r * rng.range(0.95, 1.2);
  const profile = Array.from({ length: 8 }, (_, i): [number, number] => {
    const t = (i / 7) * (Math.PI / 2) * 0.9;
    return [r * Math.cos(t), tall * Math.sin(t)];
  });
  lathe(g, [x, top, z], up, profile, 20, (p) => shade(copper, 0.78 + (0.4 * (p[1] - top)) / tall));
  // Ribs run down from the lantern.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    for (let k = 0; k < 5; k++) {
      const p = (n: number): P3 => {
        const t = (n / 5) * (Math.PI / 2) * 0.88;
        const q = r * Math.cos(t) * 1.012;
        return [x + Math.cos(a) * q, top + tall * Math.sin(t) * 1.012, z + Math.sin(a) * q];
      };
      g.beam(p(k), p(k + 1), 0.07 + r * 0.008, shade(copper, 1.18));
    }
  }
  const peak = top + tall * Math.sin(0.9 * (Math.PI / 2));
  const s = Math.max(0.5, r * 0.2);
  lathe(
    g,
    [x, peak - 0.1, z],
    up,
    [
      [s, 0],
      [s * 0.9, s * 1.7],
      [s * 1.25, s * 1.8],
      [s * 0.75, s * 2.5],
      [0.1, s * 3.1],
      [0.07, s * 4.6],
    ],
    10,
    (p) => (p[1] > peak + s * 1.75 ? GOLD : shade(wall, 1.08)),
  );
  ellipsoid(g, [x, peak + s * 4.7, z], [s * 0.3, s * 0.3, s * 0.3], GOLD, 8, 5);
}

/** A round turret's hat: a tall bell of slate or copper. */
export function hat(g: GeoBuilder, x: number, y: number, z: number, r: number, rng: Rng): void {
  const c = rng.chance(0.5) ? rng.pick(COPPER) : rng.pick(SLATE);
  const h = r * rng.range(1.5, 2.3);
  lathe(
    g,
    [x, y, z],
    [0, 1, 0],
    [
      [r * 0.9, -0.12],
      [r * 1.18, 0],
      [r * 1.08, h * 0.1],
      [r * 0.84, h * 0.32],
      [r * 0.5, h * 0.62],
      [r * 0.16, h * 0.92],
      [0.06, h * 1.12],
      [0.05, h * 1.4],
    ],
    16,
    (p) => (p[1] > y + h * 1.05 ? GOLD : shade(c, 0.8 + (0.35 * (p[1] - y)) / h)),
  );
  ellipsoid(g, [x, y + h * 1.42, z], [0.16, 0.16, 0.16], GOLD, 7, 4);
}

/** Steep French roof with round-headed dormers. */
export function mansard(
  g: GeoBuilder,
  t: Tier,
  ring: readonly Spot[],
  wall: Rgb,
  sides: readonly { at: Frame; from: number; to: number }[],
  rng: Rng,
): number {
  const slate = rng.pick(SLATE);
  const half = Math.min(t.x1 - t.x0, t.z1 - t.z0) / 2;
  const h = 3.5;
  const inset = (d: number): number => 1 - d / half;
  const y = t.y1 + 0.3;
  const rings = (
    [
      [0.02, 0, 0.15],
      [0.75, 0.8, 0.3],
      [1.2, 2, 0.35],
      [1.5, 3.1, 0.4],
      [1.95, h, 1.1],
    ] as const
  ).map(([d, up, tilt]) => drawn(ring, t, inset(d), y + up, tilt));
  loft(g, rings, (k) => shade(slate, 0.82 + 0.4 * k));
  lid(g, rings.at(-1)!, shade(slate, 1.1));
  moulding(
    g,
    rings.at(-1)!,
    [
      [-0.05, -0.12],
      [0.14, -0.04],
      [0.14, 0.12],
      [-0.1, 0.16],
    ],
    FRAME,
  );
  const home = g.at;
  for (const { at, from, to } of sides) {
    g.at = at;
    const n = Math.max(1, Math.floor((to - from) / 4.4));
    for (let i = 0; i < n; i++) {
      const x = lerp(from, to, (i + 0.5) / n);
      dormer(g, x, y + 0.45, -0.55, wall, slate, rng);
    }
  }
  g.at = home;
  return y + h;
}

function dormer(g: GeoBuilder, x: number, y: number, z: number, wall: Rgb, slate: Rgb, rng: Rng): void {
  const w = 0.72;
  const h = 1.35;
  const body = shade(wall, 1.12);
  const arc = 7;
  const rim = (r: number, i: number): [number, number] => {
    const a = Math.PI - (i / arc) * Math.PI;
    return [x + Math.cos(a) * r, y + h + Math.sin(a) * r];
  };
  const back = z - 1.6;
  for (const s of [-1, 1]) {
    const e = x + s * w;
    if (s > 0) g.quad([e, y, z], [e, y, back], [e, y + h, back], [e, y + h, z], shade(body, 0.85));
    else g.quad([e, y, back], [e, y, z], [e, y + h, z], [e, y + h, back], shade(body, 0.85));
  }
  g.quad([x - w, y, z], [x + w, y, z], [x + w, y + h, z], [x - w, y + h, z], body);
  for (let i = 0; i < arc; i++) {
    const [ax, ay] = rim(w, i);
    const [bx, by] = rim(w, i + 1);
    g.tri([x, y + h, z], [bx, by, z], [ax, ay, z], body);
    const [cx, cy] = rim(w + 0.16, i);
    const [dx, dy] = rim(w + 0.16, i + 1);
    g.quad([cx, cy, z + 0.14], [dx, dy, z + 0.14], [dx, dy, back], [cx, cy, back], shade(slate, 1.15));
    g.quad([ax, ay, z + 0.14], [bx, by, z + 0.14], [dx, dy, z + 0.14], [cx, cy, z + 0.14], FRAME);
  }
  // The window, lit in some rooms at night.
  g.glow = rng.chance(0.45) ? 0.75 : 0;
  const q = 0.46;
  g.quad(
    [x - q, y + 0.2, z + 0.03],
    [x + q, y + 0.2, z + 0.03],
    [x + q, y + h, z + 0.03],
    [x - q, y + h, z + 0.03],
    shade(GLASS_LIT, 0.5),
    GLASS_LIT,
  );
  for (let i = 0; i < arc; i++) {
    const [ax, ay] = rim(q, i);
    const [bx, by] = rim(q, i + 1);
    g.tri([x, y + h, z + 0.03], [bx, by, z + 0.03], [ax, ay, z + 0.03], GLASS_LIT);
  }
  g.glow = 0;
  g.box(x - 0.03, y + 0.2, z, x + 0.03, y + h + q, z + 0.07, FRAME);
}

/** The top of a glass tower drawn in to a smooth crown. Returns where it ends. */
export function glassCrown(
  walls: FacadeBuilder,
  g: GeoBuilder,
  at: Frame,
  t: Tier,
  ring: readonly Spot[],
  floor: number,
  style: number,
  seed: number,
  wall: Rgb,
  rng: Rng,
): number {
  const half = Math.min(t.x1 - t.x0, t.z1 - t.z0) / 2;
  const tall = half * rng.range(0.7, 1.5);
  const n = 7;
  const level = (i: number): { path: Spot[]; f: number; y: number } => {
    const a = (i / n) * (Math.PI / 2) * 0.86;
    const y = t.y1 + tall * Math.sin(a);
    return { path: drawn(ring, t, Math.cos(a), y, a), f: floor + (y - t.y1) / STOREY, y };
  };
  for (let i = 0; i < n; i++) {
    const [a, b] = [level(i), level(i + 1)];
    walls.band(at, a.path, b.path, a.f, b.f, style, seed, wall);
  }
  const end = level(n);
  lid(g, end.path, shade(wall, 0.8));
  moulding(
    g,
    end.path,
    [
      [-0.2, -0.1],
      [0.12, 0],
      [0.12, 0.3],
      [-0.2, 0.36],
    ],
    shade(wall, 1.3),
  );
  return end.y;
}

/** Trees in tubs, beds of shrubs, and a pergola or some parasols to sit under. */
export function garden(g: GeoBuilder, t: Tier, y: number, rng: Rng): void {
  const w = (t.x1 - t.x0) / 2 - 1.5;
  const d = (t.z1 - t.z0) / 2 - 1.5;
  const cx = (t.x0 + t.x1) / 2;
  const cz = (t.z0 + t.z1) / 2;
  if (w < 2 || d < 2) return;
  const round = 0.82;
  const count = Math.min(16, Math.round((w + d) * 0.9));
  for (let i = 0; i < count; i++) {
    // Along the edge, where they show from the street.
    const a = (i / count) * Math.PI * 2 + rng.range(-0.12, 0.12);
    const k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    const x = cx + Math.cos(a) * w * Math.min(k, 1.25) * round;
    const z = cz + Math.sin(a) * d * Math.min(k, 1.25) * round;
    const leaf = shade(LEAF, rng.range(0.8, 1.25));
    if (rng.chance(0.4)) {
      g.cylinder(x, y, z, 0.42, y + 0.6, 0.55, 9, rng.pick(POTS));
      g.cylinder(x, y + 0.5, z, 0.09, y + 2, 0.06, 5, rgb(0x7d5844), { cap: false });
      clump(g, [x, y + 2.5, z], rng.range(0.85, 1.25), leaf);
      clump(g, [x + 0.45, y + 2.1, z + 0.2], 0.6, leaf);
    } else {
      clump(g, [x, y + 0.35, z], rng.range(0.6, 1), leaf, 0.75);
      if (rng.chance(0.4)) clump(g, [x + 0.5, y + 0.5, z - 0.3], 0.35, rng.pick(BLOOMS));
    }
  }
  if (Math.min(w, d) < 4) return;
  if (rng.chance(0.5)) {
    for (let i = 0; i < 3; i++) {
      const x = cx + rng.range(-0.5, 0.5) * w;
      const z = cz + rng.range(-0.5, 0.5) * d;
      const c = rng.pick(BLOOMS);
      g.cylinder(x, y, z, 0.05, y + 2.4, 0.05, 5, FRAME, { cap: false });
      lathe(
        g,
        [x, y + 2.1, z],
        [0, 1, 0],
        [
          [1.5, 0],
          [1.42, 0.1],
          [0.7, 0.42],
          [0.02, 0.62],
        ],
        10,
        c,
      );
      g.cylinder(x, y, z, 0.5, y + 0.72, 0.5, 9, FRAME);
    }
  } else {
    for (const s of [-1, 1])
      for (const e of [-1, 1]) g.cylinder(cx + s * 2.6, y, cz + e * 1.6, 0.12, y + 2.6, 0.12, 7, FRAME);
    for (let i = 0; i < 7; i++) {
      const x = cx - 2.9 + (i * 5.8) / 6;
      roundBox(g, x - 0.08, y + 2.6, cz - 2.1, x + 0.08, y + 2.78, cz + 2.1, 0.05, FRAME);
    }
    for (let i = 0; i < 5; i++) {
      clump(
        g,
        [cx + rng.range(-2.6, 2.6), y + 2.8, cz + rng.range(-1.6, 1.6)],
        rng.range(0.5, 0.85),
        LEAF,
        0.45,
      );
    }
  }
}
