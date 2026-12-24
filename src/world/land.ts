/** Land use: which crop, meadow, wood or shore covers each patch of countryside. */
import { hash2, noise2, smoothstep } from '../core/math';
import { BEYOND, gorgeX, MAP, mountain, shoreDistance } from './nature';
import { ISLE_FIELDS, isleDistance, onHill } from './isle';
import { plainDistance, sownAt } from './plain';
import { inNeve } from './neve';
import { inVale } from './vale';

export const Land = {
  Wheat: 0,
  Poppies: 1,
  Meadow: 2,
  Lavender: 3,
  Olives: 4,
  Vines: 5,
  Fallow: 6,
  Wood: 7,
  Scrub: 8,
  Shore: 9,
  Mountain: 10,
  Sunflowers: 11,
  Orchard: 12,
  /** The dense woods of the valley in the north-east, and up the mountains round it. */
  Forest: 13,
  /** The dry grass of the long plain in the south. */
  Plain: 14,
  /** The high basin where it is always winter. */
  Snow: 15,
} as const;
export type Land = (typeof Land)[keyof typeof Land];

export interface LandInfo {
  land: Land;
  /** Distance to the field boundary, metres. Large when there is no boundary. */
  edge: number;
  /** Coordinates in the rotated field frame, for planting rows. */
  fu: number;
  fv: number;
  /** Per-field random value. */
  id: number;
}

/** Rotation of the field grid relative to the world. */
export const FIELD_ANGLE = 0.33;
/** Spacing of drilled crop rows, metres. */
export const ROW_SPACING = 2.4;
const C = Math.cos(FIELD_ANGLE);
const S = Math.sin(FIELD_ANGLE);
const FIELD_W = 124;
const FIELD_H = 94;

/** What a field grows, by the upper bound of its random value. */
const FIELDS: readonly (readonly [Land, number])[] = [
  [Land.Wheat, 0.34],
  [Land.Sunflowers, 0.45],
  [Land.Poppies, 0.57],
  [Land.Meadow, 0.68],
  [Land.Lavender, 0.78],
  [Land.Olives, 0.85],
  [Land.Vines, 0.92],
  [Land.Orchard, 0.97],
  [Land.Fallow, 1.01],
];

const SOWN_AS = {
  poppies: Land.Poppies,
  lavender: Land.Lavender,
  sunflowers: Land.Sunflowers,
  wheat: Land.Wheat,
  meadow: Land.Meadow,
  wood: Land.Wood,
} as const;

/** Whether a place is close to the city or its suburbs, where nothing is farmed. */
function urban(x: number, z: number): boolean {
  if (x > -1660) return false;
  const reach = 125 + 45 * noise2(x * 0.008, z * 0.008, 58);
  const box = Math.hypot(Math.max(0, Math.abs(x + 2500) - 340), Math.max(0, Math.abs(z - 60) - 230));
  if (box < reach) return true;
  return [
    [-3185, -292],
    [-2040, -428],
    [-1960, 236],
  ].some(([cx, cz]) => Math.hypot(x - cx!, z - cz!) < reach + 85);
}

/** Finds the field a place is in, how far from its edge, and its random value, which it returns. */
function patch(fu: number, fv: number, out: LandInfo): number {
  const row = Math.floor(fv / FIELD_H);
  const shifted = fu + hash2(row, 7, 56) * FIELD_W;
  const col = Math.floor(shifted / FIELD_W);
  const lu = shifted - col * FIELD_W;
  const lv = fv - row * FIELD_H;
  out.edge = Math.min(lu, FIELD_W - lu, lv, FIELD_H - lv);
  return (out.id = hash2(col, row, 57));
}

export function landAt(x: number, z: number, out: LandInfo): LandInfo {
  const wx = x + 13 * noise2(x * 0.006, z * 0.006, 51);
  const wz = z + 13 * noise2(x * 0.006, z * 0.006, 52);
  const fu = wx * C + wz * S;
  const fv = -wx * S + wz * C;
  out.fu = fu;
  out.fv = fv;
  out.edge = 99;
  out.id = 0;

  if (inVale(x, z) > 0.12 + 0.06 * noise2(x * 0.02, z * 0.02, 60)) {
    out.land = Land.Forest;
    return out;
  }
  if (inNeve(x, z) > 0.62 + 0.08 * noise2(x * 0.02, z * 0.02, 63)) {
    out.land = Land.Snow;
    return out;
  }
  const plain = plainDistance(x, z);
  if (plain < -26 + 8 * noise2(x * 0.03, z * 0.03, 61)) {
    out.land = Land.Plain;
    const sown = plain < -34 ? sownAt(x, z) : null;
    if (sown) {
      out.land = SOWN_AS[sown.crop];
      out.edge = Math.min(sown.edge, -34 - plain);
      out.id = 0.2;
    }
    return out;
  }
  const isle = isleDistance(x, z);
  if (isle < 60) {
    out.land = Land.Shore;
    if (isle > -22 + 6 * noise2(x * 0.03, z * 0.03, 62)) return out;
    out.land = Land.Scrub;
    if (onHill(x, z) > 0.06) return out;
    const r = patch(fu, fv, out);
    out.land = SOWN_AS[ISLE_FIELDS.find(([, upTo]) => r < upTo)![0]];
    out.edge = Math.min(out.edge, -22 - isle);
    return out;
  }
  if (mountain(x, z) > 0.13 + 0.07 * noise2(x * 0.012, z * 0.012, 53)) {
    out.land = Land.Mountain;
    return out;
  }
  if (shoreDistance(x, z) > -40) {
    out.land = Land.Shore;
    return out;
  }
  if (Math.abs(x - gorgeX(z)) < 74 + 14 * noise2(x * 0.02, z * 0.02, 54) && z > -760) {
    out.land = Land.Scrub;
    return out;
  }
  if (urban(x, z)) {
    const grove = noise2(x * 0.011, z * 0.011, 59);
    out.land = grove > 0.42 ? Land.Wood : grove < -0.45 ? Land.Poppies : Land.Meadow;
    return out;
  }
  const wild = noise2(x * 0.0042, z * 0.0042, 55) + smoothstep(-420, -700, z) * 0.95;
  if (wild > 0.42) {
    out.land = wild > 0.52 ? Land.Wood : Land.Scrub;
    return out;
  }

  const r = patch(fu, fv, out);
  out.land = FIELDS.find(([, upTo]) => r < upTo)![0];
  return out;
}

export const inMap = (x: number, z: number): boolean =>
  x > MAP.x0 + 8 && x < MAP.x1 - 8 && z > MAP.z0 + 8 && z < MAP.z1 - 8 && (x < BEYOND.x - 8 || z > BEYOND.z);
