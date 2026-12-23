/** Land use: which crop, meadow, wood or shore covers each patch of countryside. */
import { hash2, noise2, smoothstep } from '../core/math';
import { gorgeX, MAP_HALF, shoreDistance } from './nature';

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
const C = Math.cos(FIELD_ANGLE);
const S = Math.sin(FIELD_ANGLE);
const FIELD_W = 124;
const FIELD_H = 94;

export function landAt(x: number, z: number, out: LandInfo): LandInfo {
  const wx = x + 13 * noise2(x * 0.006, z * 0.006, 51);
  const wz = z + 13 * noise2(x * 0.006, z * 0.006, 52);
  const fu = wx * C + wz * S;
  const fv = -wx * S + wz * C;
  out.fu = fu;
  out.fv = fv;
  out.edge = 99;
  out.id = 0;

  const ring = Math.max(Math.abs(x) * 0.99, -z * 0.97 + 40, Math.hypot(x, Math.min(z, 0)) * 0.9);
  if (ring > 862 + 26 * noise2(x * 0.012, z * 0.012, 53)) {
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
  const wild = noise2(x * 0.0042, z * 0.0042, 55) + smoothstep(-420, -820, z) * 0.95;
  if (wild > 0.42) {
    out.land = wild > 0.52 ? Land.Wood : Land.Scrub;
    return out;
  }

  const row = Math.floor(fv / FIELD_H);
  const shifted = fu + hash2(row, 7, 56) * FIELD_W;
  const col = Math.floor(shifted / FIELD_W);
  const lu = shifted - col * FIELD_W;
  const lv = fv - row * FIELD_H;
  out.edge = Math.min(lu, FIELD_W - lu, lv, FIELD_H - lv);
  const r = (out.id = hash2(col, row, 57));
  out.land =
    r < 0.42
      ? Land.Wheat
      : r < 0.57
        ? Land.Poppies
        : r < 0.68
          ? Land.Meadow
          : r < 0.78
            ? Land.Lavender
            : r < 0.87
              ? Land.Olives
              : r < 0.95
                ? Land.Vines
                : Land.Fallow;
  return out;
}

export const inMap = (x: number, z: number): boolean =>
  Math.abs(x) < MAP_HALF - 8 && Math.abs(z) < MAP_HALF - 8;
