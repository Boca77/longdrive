/** The old town: its street plan and its houses, as pure data. */
import { clamp, hash2, lerp, noise2, Rng, smoothstep } from '../core/math';
import { type Alley, type Block, blocksOf, CURB, District, type Rect, type Street } from './district';
import type { Surface } from './surfaces';

export { CURB, surfaceLift } from './district';
export type { Alley, Block, Corner, PlanPoint, Rect, Street, Vec2 } from './district';

/** Outer rectangle of the paved town in plan space. */
export const TOWN = { u0: -206, u1: 206, v0: -171, v1: 166 } as const;

export const AVENUE: Street = { axis: 'v', at: 0, half: 7, walk: 3.4, way: 0, main: true, parking: true };

const side = (axis: Street['axis'], at: number, way: 1 | -1): Street => ({
  axis,
  at,
  half: 3.6,
  walk: 1.9,
  way,
  parking: true,
});

/** The outer ring goes round clockwise. */
export const STREETS: readonly Street[] = [
  side('v', -165, 1),
  side('v', -88, -1),
  AVENUE,
  side('v', 84, 1),
  side('v', 160, -1),
  side('u', -200, -1),
  side('u', -122, 1),
  side('u', -42, -1),
  side('u', 40, -1),
  side('u', 118, 1),
  side('u', 200, 1),
];

/** Which way a facade looks, in plan space. */
export type Facing = '+v' | '-v' | '+u' | '-u';

export type RoofKind = 'gable' | 'hip' | 'terrace';

export interface Building {
  /** World-space centre. */
  x: number;
  z: number;
  /** World rotation of local +x (along the facade); local +z points out of the facade. */
  angle: number;
  width: number;
  depth: number;
  height: number;
  floors: number;
  base: number;
  roof: RoofKind;
  wall: number;
  shutter: number;
  roofTint: number;
  shop: boolean;
  /** Which sides are visible: left (-x), right (+x), back (-z). The front always is. */
  open: { left: boolean; right: boolean; back: boolean };
  seed: number;
}

/** Ground elevation inside the town: a gentle, very smooth rolling surface. */
export function townHeight(x: number, z: number): number {
  return 17 + 4.6 * Math.sin(x * 0.0078 + 0.7) + 3.4 * Math.sin(z * 0.0095 - 0.4) + 0.006 * (x - z);
}

const ALLEY_HALF = 2.35;

function makeAlleys(block: Rect, rng: Rng, reach: { u: number; v0: number; v1: number }): Alley[] {
  const { u0, u1, v0, v1 } = block;
  const cu = lerp(u0, u1, rng.range(0.42, 0.58));
  const cv = lerp(v0, v1, rng.range(0.42, 0.58));
  // Alleys run through the pavements so their mouths meet the road without a kerb.
  const alongV = (u: number, a: number, b: number): Alley => ({
    axis: 'u',
    u0: u - ALLEY_HALF,
    u1: u + ALLEY_HALF,
    v0: a,
    v1: b,
  });
  const alongU = (v: number, a: number, b: number): Alley => ({
    axis: 'v',
    u0: a,
    u1: b,
    v0: v - ALLEY_HALF,
    v1: v + ALLEY_HALF,
  });
  const U0 = u0 - reach.u;
  const U1 = u1 + reach.u;
  const V0 = v0 - reach.v0;
  const V1 = v1 + reach.v1;
  switch (rng.int(0, 3)) {
    case 0:
      return [alongV(cu, V0, V1), alongU(cv, U0, U1)];
    case 1:
      return [alongV(cu, V0, V1), alongU(cv, cu, U1)];
    case 2:
      return [alongU(cv, U0, U1), alongV(cu, V0, cv)];
    default:
      return [alongU(cv, U0, U1), alongV(cu, cv, V1)];
  }
}

export const BLOCKS: readonly Block[] = blocksOf(STREETS, (rect, { u, n, s }) => {
  const { col, row } = rect;
  if (col === 2 && row === 2) return { kind: 'plaza' };
  if (col === 0 && row === 3) return { kind: 'park' };
  const rng = new Rng(7001 + col * 97 + row * 13);
  return { kind: 'built', alleys: makeAlleys(rect, rng, { u: u.walk, v0: n.walk, v1: s.walk }) };
});

export const OLD_TOWN = new District({
  id: 'town',
  x: 0,
  z: 0,
  warp: { k: 0.009, a: 15 },
  bounds: TOWN,
  streets: STREETS,
  blocks: BLOCKS,
  height: townHeight,
});

export const planToWorld = OLD_TOWN.toWorld.bind(OLD_TOWN);
export const planFrame = OLD_TOWN.frame.bind(OLD_TOWN);
export const worldToPlan = OLD_TOWN.toPlan.bind(OLD_TOWN);
export const cornerAt = OLD_TOWN.cornerAt.bind(OLD_TOWN);
/** Surface at a plan point, or `null` outside the paved town. */
export const classifyPlan = OLD_TOWN.classify.bind(OLD_TOWN) as (u: number, v: number) => Surface | null;

// --- Buildings ---------------------------------------------------------------------------------

export const WALLS = [
  0xf4e3c1, 0xecc27f, 0xf0b892, 0xe09c86, 0xf8efe0, 0xf3d98f, 0xe8cdb0, 0xc6d3cf, 0xf6dcc4,
] as const;
export const SHUTTERS = [0x3d7f7c, 0x47698f, 0x5e7f4f, 0x7d4a37, 0x8f3f3c, 0x2f5d62] as const;
export const ROOFS = [0xc85f38, 0xd37345, 0xb9532f, 0xcc6a48, 0xdc8250] as const;

const FLOOR_H = 3.05;

/** Splits a length into plots between roughly `lo` and `hi`. */
function splitLength(length: number, lo: number, hi: number, rng: Rng): number[] {
  if (length < lo) return length > 4 ? [length] : [];
  const count = Math.max(1, Math.round(length / rng.range(lo, hi)));
  const weights = Array.from({ length: count }, () => rng.range(0.8, 1.25));
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => (w / total) * length);
}

const FACING_ANGLE: Record<Facing, number> = {
  '+v': 0,
  '-v': Math.PI,
  '+u': -Math.PI / 2,
  '-u': Math.PI / 2,
};

interface RowOptions {
  openStart: boolean;
  openEnd: boolean;
  backOpen: boolean;
  tall: number;
  shops: number;
}

function addRow(out: Building[], r: Rect, facing: Facing, rng: Rng, o: RowOptions): void {
  const alongU = facing === '+v' || facing === '-v';
  const length = alongU ? r.u1 - r.u0 : r.v1 - r.v0;
  const depth = alongU ? r.v1 - r.v0 : r.u1 - r.u0;
  const plots = splitLength(length, 7.5, 12.5, rng);
  let cursor = alongU ? r.u0 : r.v0;
  // Whether local +x runs towards increasing u/v for this facing.
  const forward = facing === '+v' || facing === '-u';
  plots.forEach((w, i) => {
    const mid = cursor + w / 2;
    cursor += w;
    const u = alongU ? mid : (r.u0 + r.u1) / 2;
    const v = alongU ? (r.v0 + r.v1) / 2 : mid;
    const p = planToWorld(u, v);
    const f = planFrame(u, v);
    const first = i === 0;
    const last = i === plots.length - 1;
    const start = first && o.openStart;
    const end = last && o.openEnd;
    const floors = clamp(Math.round(o.tall + rng.range(-1.1, 1.1)), 2, 5);
    const corner = start || end;
    const roofRoll = rng.next();
    out.push({
      x: p.x,
      z: p.z,
      angle: f.angle + FACING_ANGLE[facing],
      width: w * f.scale * 1.004,
      depth: depth * f.scale * 1.004,
      height: floors * FLOOR_H + 0.55,
      floors,
      base: townHeight(p.x, p.z) + CURB,
      roof: roofRoll < 0.2 ? 'terrace' : corner && roofRoll < 0.55 ? 'hip' : 'gable',
      wall: rng.pick(WALLS),
      shutter: rng.pick(SHUTTERS),
      roofTint: rng.pick(ROOFS),
      shop: rng.chance(o.shops),
      open: {
        left: forward ? start : end,
        right: forward ? end : start,
        back: o.backOpen,
      },
      seed: rng.int(1, 1e9),
    });
  });
}

/** Fills one alley-bounded parcel with a ring of row houses around a courtyard. */
function fillParcel(out: Building[], r: Rect, rng: Rng, avenueSide: '+v' | '-v' | null): void {
  const w = r.u1 - r.u0;
  const h = r.v1 - r.v0;
  if (w < 6 || h < 6) return;
  const tallAt = (side: '+v' | '-v'): number => (side === avenueSide ? 4 : 2.9);
  const shopsAt = (side: '+v' | '-v'): number => (side === avenueSide ? 0.85 : 0.3);

  if (h < 24) {
    // Shallow parcel: two rows back to back.
    const mid = (r.v0 + r.v1) / 2;
    const base = { openStart: true, openEnd: true, backOpen: false };
    addRow(out, { ...r, v1: mid }, '-v', rng, { ...base, tall: tallAt('-v'), shops: shopsAt('-v') });
    addRow(out, { ...r, v0: mid }, '+v', rng, { ...base, tall: tallAt('+v'), shops: shopsAt('+v') });
    return;
  }
  const d = clamp(h * 0.33, 8.5, 11);
  const base = { openStart: true, openEnd: true, backOpen: true };
  addRow(out, { ...r, v1: r.v0 + d }, '-v', rng, { ...base, tall: tallAt('-v'), shops: shopsAt('-v') });
  addRow(out, { ...r, v0: r.v1 - d }, '+v', rng, { ...base, tall: tallAt('+v'), shops: shopsAt('+v') });
  const sides = { openStart: false, openEnd: false, tall: 2.6, shops: 0.12 };
  const sd = Math.min(9.5, w * 0.36);
  const inner = { v0: r.v0 + d, v1: r.v1 - d };
  if (inner.v1 - inner.v0 < 5) return;
  if (w < 20) {
    const mid = (r.u0 + r.u1) / 2;
    addRow(out, { ...inner, u0: r.u0, u1: mid }, '-u', rng, { ...sides, backOpen: false });
    addRow(out, { ...inner, u0: mid, u1: r.u1 }, '+u', rng, { ...sides, backOpen: false });
  } else {
    addRow(out, { ...inner, u0: r.u0, u1: r.u0 + sd }, '-u', rng, { ...sides, backOpen: true });
    addRow(out, { ...inner, u0: r.u1 - sd, u1: r.u1 }, '+u', rng, { ...sides, backOpen: true });
  }
}

/** Splits a block along its alleys into rectangular parcels. */
export function parcelsOf(block: Block): Rect[] {
  let parcels: Rect[] = [{ u0: block.u0, u1: block.u1, v0: block.v0, v1: block.v1 }];
  for (const a of block.alleys) {
    parcels = parcels.flatMap((p) => {
      if (a.u1 <= p.u0 || a.u0 >= p.u1 || a.v1 <= p.v0 || a.v0 >= p.v1) return [p];
      return a.axis === 'u'
        ? [
            { ...p, u1: a.u0 },
            { ...p, u0: a.u1 },
          ]
        : [
            { ...p, v1: a.v0 },
            { ...p, v0: a.v1 },
          ];
    });
  }
  return parcels.filter((p) => p.u1 - p.u0 > 5 && p.v1 - p.v0 > 5);
}

export function generateBuildings(): Building[] {
  const out: Building[] = [];
  for (const block of BLOCKS) {
    if (block.kind !== 'built') continue;
    const rng = new Rng(5000 + block.col * 31 + block.row * 7);
    for (const p of parcelsOf(block)) {
      const south = block.row === 1 && Math.abs(p.v1 - block.v1) < 0.1;
      const north = block.row === 2 && Math.abs(p.v0 - block.v0) < 0.1;
      fillParcel(out, p, rng, south ? '+v' : north ? '-v' : null);
    }
  }
  return out;
}

/** Subtle hand-laid colour variation for paving, in [-1, 1]. */
export const pavingTint = (u: number, v: number): number =>
  noise2(u * 0.09, v * 0.09, 3) * 0.6 + (hash2(Math.floor(u), Math.floor(v), 9) - 0.5) * 0.5;

export const townBlend = (dist: number): number => smoothstep(1.5, 46, dist);
