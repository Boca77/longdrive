/** The city across the ridge: its centre, its suburbs and everything built in them, as pure data. */
import { clamp, hash2, lerp, noise2, Rng, smoothstep } from '../core/math';
import { type Block, blocksOf, CURB, District, type PlanPoint, type Rect, type Street } from './district';
import { cityHeight } from './nature';
import { type Building, OLD_TOWN, ROOFS, SHUTTERS, WALLS } from './town';

// --- Street plans ------------------------------------------------------------------------------

const boulevard = (axis: Street['axis']): Street => ({
  axis,
  at: 0,
  half: 7,
  walk: 4.2,
  way: 0,
  main: true,
  parking: true,
});
const street = (axis: Street['axis'], at: number): Street => ({
  axis,
  at,
  half: 5,
  walk: 3.1,
  way: 0,
  parking: true,
});
const lane = (axis: Street['axis'], at: number): Street => ({ axis, at, half: 3.9, walk: 2, way: 0 });

const within = (streets: readonly Street[]): Rect => {
  const edge = (axis: Street['axis'], side: 1 | -1): number => {
    const all = streets.filter((s) => s.axis === axis).map((s) => side * s.at + s.half + s.walk + 0.5);
    return side * Math.max(...all);
  };
  return { u0: edge('u', -1), u1: edge('u', 1), v0: edge('v', -1), v1: edge('v', 1) };
};

const CENTRE_STREETS: readonly Street[] = [
  boulevard('u'),
  boulevard('v'),
  ...[-330, -252, -166, -84, 82, 168, 246, 330].map((at) => street('u', at)),
  ...[-218, -144, -74, 72, 146, 218].map((at) => street('v', at)),
];

/** Blocks left open, by column and row. */
const OPEN: Record<string, 'park' | 'plaza'> = {
  '4,2': 'plaza',
  '2,4': 'park',
  '1,4': 'park',
  '6,1': 'park',
};

export const CENTRE = new District({
  id: 'centre',
  x: -2500,
  z: 60,
  bounds: within(CENTRE_STREETS),
  streets: CENTRE_STREETS,
  blocks: blocksOf(CENTRE_STREETS, ({ col, row }) => ({ kind: OPEN[`${col},${row}`] ?? 'built' })),
  height: cityHeight,
  cell: 8,
});

/** The monument in the middle of the open square of the centre. */
export const OBELISK = { u: 41, v: -37.4 } as const;

const suburb = (
  id: string,
  x: number,
  z: number,
  us: readonly number[],
  vs: readonly number[],
  warp: { k: number; a: number },
  green: string,
): District => {
  const streets = [...us.map((at) => lane('u', at)), ...vs.map((at) => lane('v', at))];
  return new District({
    id,
    x,
    z,
    warp,
    bounds: within(streets),
    streets,
    blocks: blocksOf(streets, ({ col, row }) => ({ kind: `${col},${row}` === green ? 'park' : 'homes' })),
    height: cityHeight,
    cell: 6,
  });
};

export const SUBURBS: readonly District[] = [
  suburb('colle', -3185, -292, [-86, 0, 86], [-142, -84, -26, 32, 90, 142], { k: 0.011, a: 9 }, '1,2'),
  suburb('levante', -2040, -428, [-144, -48, 48, 144], [-88, -29, 29, 88], { k: 0.012, a: 9 }, '1,1'),
  suburb('lido', -1960, 236, [-120, -40, 40, 120], [-86, -28, 28, 86], { k: 0.014, a: 7 }, '1,1'),
];

export const DISTRICTS: readonly District[] = [OLD_TOWN, CENTRE, ...SUBURBS];

/** The district whose paved ground a point is on, if any. */
export function districtAt(x: number, z: number, scratch: PlanPoint): District | null {
  for (const d of DISTRICTS) if (d.around(x, z) && d.distance(x, z, scratch) <= 0) return d;
  return null;
}

/**
 * Signed distance (metres, approximately) outside the nearest paved district; negative inside.
 * Anything well away counts as 200.
 */
export function townDistance(x: number, z: number, scratch: PlanPoint): number {
  let best = 200;
  for (const d of DISTRICTS) {
    if (d.around(x, z, d === OLD_TOWN ? 120 : 60)) best = Math.min(best, d.distance(x, z, scratch));
  }
  return best;
}

/** Whether any paved district may be within `pad` metres; much quicker to ask. */
export const townNear = (x: number, z: number, pad: number): boolean =>
  DISTRICTS.some((d) => d.around(x, z, pad));

// --- The centre ----------------------------------------------------------------------------------

/** One box of a high building, around the middle of it, in metres. */
export interface Tier {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Heights above the pavement. */
  y0: number;
  y1: number;
}

/** 0 curtain wall, 1 pale stone with setbacks, 2 brick, 3 long bands of window, 4 fins. */
export type TowerStyle = 0 | 1 | 2 | 3 | 4;

export interface Tower {
  x: number;
  z: number;
  angle: number;
  base: number;
  style: TowerStyle;
  wall: number;
  trim: number;
  tiers: Tier[];
  /** Height of the shops at its foot. */
  foot: number;
  top: number;
  /** Which sides look on to a street: +z, -z, +x, -x. */
  fronts: readonly [boolean, boolean, boolean, boolean];
  seed: number;
}

export const STOREY = 3.5;
const FOOT = 4.6;

const TOWER_WALLS: Record<TowerStyle, readonly number[]> = {
  0: [0x3f8fa8, 0x4f9a96, 0x7a8fc0, 0x2f7f9f, 0xc08a5a],
  1: [0xf2dfc0, 0xeec48e, 0xf4e8d4, 0xe8b598],
  2: [0xc9694a, 0xb0564a, 0xd9905a, 0xa85a5c],
  3: [0xf7ecd8, 0xf2c48c, 0xeea592, 0xb9d8cc, 0xf3d9a0],
  4: [0xf0dcc0, 0xdcc8b4, 0x93b4b2, 0xe8b284],
};

/** How high the city builds, 0 at the edge to 1 round the crossing of the boulevards. */
const rise = (u: number, v: number): number =>
  smoothstep(1.12, 0.1, Math.hypot(u / 330, v / 230)) * (0.82 + 0.36 * noise2(u * 0.011, v * 0.011, 611));

function tower(rect: Rect, block: Block, rng: Rng, share: number): Tower {
  const u = (rect.u0 + rect.u1) / 2;
  const v = (rect.v0 + rect.v1) / 2;
  const spot = CENTRE.spot(u, v);
  const w = (rect.u1 - rect.u0) / 2;
  const d = (rect.v1 - rect.v0) / 2;
  const high = rise(u, v);
  const floors = Math.max(3, Math.round(lerp(3.5, 36, high ** 1.5) * rng.range(0.7, 1.15) * share));
  const style: TowerStyle =
    floors > 17
      ? rng.pick([0, 0, 1, 3, 4] as const)
      : floors > 8
        ? rng.pick([1, 2, 3, 3, 4, 0] as const)
        : rng.pick([1, 2, 2, 3] as const);
  const tiers: Tier[] = [];
  const add = (iw: number, id: number, y0: number, y1: number, ox = 0, oz = 0): void => {
    tiers.push({ x0: -iw + ox, x1: iw + ox, z0: -id + oz, z1: id + oz, y0, y1 });
  };
  const y = (floor: number): number => FOOT + floor * STOREY;
  const total = y(floors - 1);
  if (floors > 13 && Math.min(w, d) > 12) {
    // A podium that fills the plot, and the tower standing back from its edge.
    const podium = y(rng.int(2, 4));
    add(w, d, 0, podium);
    const iw = Math.min(w - 3, rng.range(12, 16));
    const id = Math.min(d - 3, rng.range(12, 16));
    if (style === 1) {
      const a = lerp(podium, total, 0.55);
      const b = lerp(podium, total, 0.84);
      const snap = (h: number): number => y(Math.round((h - FOOT) / STOREY));
      add(iw, id, podium, snap(a));
      add(iw * 0.8, id * 0.8, snap(a), snap(b));
      add(iw * 0.55, id * 0.55, snap(b), total);
    } else if (rng.chance(0.4)) {
      // Two slabs side by side, one stopping short.
      const cut = y(Math.round((floors - 1) * rng.range(0.68, 0.86)));
      add(iw * 0.52, id, podium, total, -iw * 0.48);
      add(iw * 0.48, id * 0.86, podium, cut, iw * 0.52);
    } else add(iw, id, podium, total);
  } else {
    add(w, d, 0, total);
    if (floors > 5 && rng.chance(0.4)) add(w * 0.72, d * 0.72, total, total + STOREY * rng.int(1, 2));
  }
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.2;
  const wall = rng.pick(TOWER_WALLS[style]);
  return {
    x: spot.x,
    z: spot.z,
    angle: spot.angle,
    base: spot.y + CURB,
    style,
    wall,
    trim: style === 0 ? 0xd8d4cc : rng.pick([0xf8efe0, 0xd9c3a3, 0xe9d8bd]),
    tiers,
    foot: FOOT,
    top: Math.max(...tiers.map((t) => t.y1)),
    fronts: [
      near(rect.v1, block.v1),
      near(rect.v0, block.v0),
      near(rect.u1, block.u1),
      near(rect.u0, block.u0),
    ],
    seed: rng.int(1, 1e9),
  };
}

export function generateTowers(): Tower[] {
  const out: Tower[] = [];
  for (const block of CENTRE.blocks) {
    if (block.kind !== 'built') continue;
    const rng = new Rng(8100 + block.col * 53 + block.row * 17);
    const { u0, u1, v0, v1 } = block;
    const high = rise((u0 + u1) / 2, (v0 + v1) / 2);
    // Passages between the buildings, too narrow to drive.
    const gap = 1.7;
    const cu = lerp(u0, u1, rng.range(0.42, 0.58));
    const cv = lerp(v0, v1, rng.range(0.44, 0.56));
    const plots: Rect[] =
      high > 0.62 && rng.chance(0.5)
        ? [{ u0, u1, v0, v1 }]
        : high > 0.3 && rng.chance(0.6)
          ? [
              { u0, u1: cu - gap, v0, v1 },
              { u0: cu + gap, u1, v0, v1 },
            ]
          : [
              { u0, u1: cu - gap, v0, v1: cv - gap },
              { u0: cu + gap, u1, v0, v1: cv - gap },
              { u0, u1: cu - gap, v0: cv + gap, v1 },
              { u0: cu + gap, u1, v0: cv + gap, v1 },
            ];
    const tallest = rng.int(0, plots.length - 1);
    plots.forEach((p, i) => out.push(tower(p, block, rng, i === tallest ? 1 : 0.68)));
  }
  return out;
}

// --- The suburbs -----------------------------------------------------------------------------------

/** Something laid out in a garden: a box in its own frame, seen from above. */
export interface Yard {
  kind: 'drive' | 'hedge' | 'pool' | 'path';
  x: number;
  z: number;
  y: number;
  angle: number;
  /** Half extents. */
  hx: number;
  hz: number;
  seed: number;
}

export interface Homes {
  houses: Building[];
  yards: Yard[];
  trees: { x: number; y: number; z: number; seed: number }[];
  /** Cars standing on the drives. */
  cars: { x: number; y: number; z: number; yaw: number; seed: number }[];
}

export function generateHomes(): Homes {
  const out: Homes = { houses: [], yards: [], trees: [], cars: [] };
  SUBURBS.forEach((d, index) => {
    for (const block of d.blocks) {
      const rng = new Rng(9300 + index * 1009 + block.col * 41 + block.row * 13);
      if (block.kind === 'park') {
        for (let i = 0; i < 16; i++) {
          const p = d.spot(rng.range(block.u0 + 4, block.u1 - 4), rng.range(block.v0 + 4, block.v1 - 4));
          out.trees.push({ ...p, y: p.y + CURB, seed: rng.int(1, 1e9) });
        }
        continue;
      }
      const length = block.u1 - block.u0;
      const count = Math.max(1, Math.round(length / 18.5));
      const lot = length / count;
      const middle = (block.v0 + block.v1) / 2;
      const deep = middle - block.v0;
      for (const side of [-1, 1] as const) {
        const edge = side < 0 ? block.v0 : block.v1;
        for (let i = 0; i < count; i++) plot(out, d, rng, block.u0 + (i + 0.5) * lot, edge, side, lot, deep);
      }
      // A hedge between the gardens that back on to each other.
      hedge(out, d, block.u0 + 0.6, middle, block.u1 - 0.6, middle);
    }
  });
  return out;
}

function put(
  out: Homes,
  d: District,
  kind: Yard['kind'],
  u: number,
  v: number,
  hu: number,
  hv: number,
): void {
  const s = d.spot(u, v);
  const { scale } = d.frame(u, v);
  const seed = Math.floor(hash2(Math.round(u * 3), Math.round(v * 3), 613) * 1e9);
  out.yards.push({
    kind,
    x: s.x,
    z: s.z,
    y: s.y + CURB,
    angle: s.angle,
    hx: hu * scale,
    hz: hv * scale,
    seed,
  });
}

/** In pieces short enough to follow the bend of the street. */
function hedge(out: Homes, d: District, u0: number, v0: number, u1: number, v1: number): void {
  const n = Math.max(1, Math.round(Math.hypot(u1 - u0, v1 - v0) / 7));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const hu = Math.abs(u1 - u0) / n / 2 + 0.06;
    const hv = Math.abs(v1 - v0) / n / 2 + 0.06;
    put(out, d, 'hedge', lerp(u0, u1, t), lerp(v0, v1, t), Math.max(hu, 0.38), Math.max(hv, 0.38));
  }
}

/** One home: `side` is which edge of the block its front garden runs down to. */
function plot(
  out: Homes,
  d: District,
  rng: Rng,
  u: number,
  edge: number,
  side: 1 | -1,
  lot: number,
  deep: number,
): void {
  const inward = -side;
  const at = (back: number): number => edge + inward * back;
  const { scale } = d.frame(u, at(10));
  const width = Math.min(lot - 6.6, rng.range(9.5, 12));
  const depth = rng.range(7, 8.4);
  const back = rng.range(5.8, 7);
  const lean = rng.chance(0.5) ? 1 : -1;
  // The garage stands to one side of the house, at the end of the drive.
  const mid = u - lean * (lot / 2 - width / 2 - 1.1);
  const drive = u + lean * (lot / 2 - 2.7);
  const floors = rng.chance(0.6) ? 2 : 1;
  const wall = rng.pick(WALLS);
  const roofTint = rng.pick(ROOFS);
  const common = { shutter: rng.pick(SHUTTERS), roofTint, wall, shop: false };
  const house = (uu: number, vv: number, w: number, dd: number, n: number, height: number): void => {
    const s = d.spot(uu, vv);
    out.houses.push({
      ...common,
      x: s.x,
      z: s.z,
      angle: s.angle + (side > 0 ? 0 : Math.PI),
      width: w * scale,
      depth: dd * scale,
      height,
      floors: n,
      base: s.y + CURB,
      roof: rng.chance(0.55) ? 'hip' : 'gable',
      open: { left: true, right: true, back: true },
      seed: rng.int(1, 1e9),
    });
  };
  house(mid, at(back + depth / 2), width, depth, floors, floors * 3.05 + 0.5);
  if (rng.chance(0.35)) house(drive, at(back + 2 + 2.9), 4.2, 5.4, 1, 3.3);
  put(out, d, 'drive', drive, at(back / 2 + 0.9), 1.45, back / 2 + 1);
  put(out, d, 'path', mid, at(back / 2), 0.55, back / 2);
  if (rng.chance(0.42)) {
    const s = d.spot(drive, at(back / 2 + 1.6));
    const yaw = s.angle + (Math.PI / 2) * (rng.chance(0.5) ? 1 : -1);
    out.cars.push({ x: s.x, y: s.y + CURB + 0.03, z: s.z, yaw, seed: rng.int(1, 1e9) });
  }
  // Hedges down the side of the plot and along the pavement, with gaps for the drive and the path.
  hedge(out, d, u + lot / 2, at(1), u + lot / 2, at(deep - 0.8));
  const a = Math.min(mid - lean * (width / 2), mid - lean * 1.3);
  const b = Math.max(mid - lean * (width / 2), mid - lean * 1.3);
  if (b - a > 2 && rng.chance(0.75)) hedge(out, d, a, at(0.9), b, at(0.9));
  const garden = deep - back - depth;
  if (garden > 7 && rng.chance(0.4)) put(out, d, 'pool', mid, at(back + depth + garden * 0.5), 3.4, 1.7);
  else {
    const s = d.spot(mid + rng.range(-3, 3), at(back + depth + clamp(garden * 0.55, 2.5, 6)));
    out.trees.push({ ...s, y: s.y + CURB, seed: rng.int(1, 1e9) });
  }
  if (rng.chance(0.6)) {
    const s = d.spot(mid - lean * 2.9, at(3.2));
    out.trees.push({ ...s, y: s.y + CURB, seed: rng.int(1, 1e9) });
  }
}
