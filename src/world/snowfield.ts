/**
 * How the snow of Nevola lies: a map of the basin that says for every metre how far it is to the edge of the
 * nearest road, by which it is ploughed into banks, and how deep it may be. What it looks like is up to
 * `render/snow.ts`; the ground the wheels stand on is the same without it.
 */
import { clamp01, smoothstep } from '../core/math';
import { MAP } from './nature';
import { coldAt, NEVE_BOX, shoreOf } from './neve';
import { GRID_STEP } from './terrain';
import type { World } from './world';

/** The part of the map that has it, a metre to a dot. Its corner lies on the grid of the terrain. */
export const SNOWFIELD = {
  x0: NEVE_BOX.x0,
  z0: MAP.z0,
  w: NEVE_BOX.x1 - NEVE_BOX.x0,
  h: 720,
} as const;

/** The same on the grid of the terrain, corners included. */
export const LIE_W = SNOWFIELD.w / GRID_STEP + 1;
export const LIE_H = SNOWFIELD.h / GRID_STEP + 1;

/** Metres past the edge of a road up to which that is told; further off it makes no difference. */
export const FAR = 24;

export interface Snowfield {
  /** Two numbers a dot: metres to the edge of the road, less than nothing on it; and how deep it may lie, 0..1. */
  map: Float32Array;
  /** Height of the ground, and how it leans to the east and to the south. A fourth number is left over. */
  lie: Float32Array;
}

export function laySnow({ terrain, roads, sites, scatter }: World): Snowfield {
  const { x0, z0, w, h } = SNOWFIELD;
  const map = new Float32Array(w * h * 2);
  for (let j = 0; j < h; j++) {
    const z = z0 + j + 0.5;
    for (let i = 0; i < w; i++) {
      const x = x0 + i + 0.5;
      const k = (j * w + i) * 2;
      map[k] = FAR;
      const cold = coldAt(x, z, terrain.height(x, z));
      if (cold <= 0) continue;
      let edge = FAR;
      if (roads.close(x, z)) {
        for (const { road, t, dist } of roads.around(x, z, FAR)) {
          if (!road.isTunnel(Math.round(t))) edge = Math.min(edge, dist - road.half);
        }
      }
      map[k] = edge;
      // None on the ice, on what is trodden or built on, or where it would slide off.
      map[k + 1] =
        smoothstep(0.2, 0.7, cold) *
        smoothstep(1, 7, shoreOf(x, z)) *
        smoothstep(-0.8, 2.6, sites.placeDistance(x, z)) *
        (1 - smoothstep(0.1, 0.5, sites.worn(x, z))) *
        smoothstep(1.15, 0.7, terrain.slope(x, z));
    }
  }
  const field = { map };
  // Somebody has dug out the benches and the cars.
  for (const b of scatter.benches) clearSnow(field, b.x, b.z, 2.2, 0);
  for (const c of scatter.cars) clearSnow(field, c.x, c.z, 3.4, 0);

  const lie = new Float32Array(LIE_W * LIE_H * 4);
  for (let j = 0; j < LIE_H; j++) {
    for (let i = 0; i < LIE_W; i++) {
      const [x, z] = [x0 + i * GRID_STEP, z0 + j * GRID_STEP];
      const s = GRID_STEP;
      lie.set(
        [
          terrain.height(x, z),
          (terrain.height(x + s, z) - terrain.height(x - s, z)) / (2 * s),
          (terrain.height(x, z + s) - terrain.height(x, z - s)) / (2 * s),
          0,
        ],
        (j * LIE_W + i) * 4,
      );
    }
  }
  return { map, lie };
}

/**
 * Leaves no more than `left` of the snow within `r` metres of a place, easing off over the last of them.
 * Returns the rows in which anything has changed, or null.
 */
export function clearSnow(
  { map }: Pick<Snowfield, 'map'>,
  x: number,
  z: number,
  r: number,
  left: number,
): [number, number] | null {
  const { x0, z0, w, h } = SNOWFIELD;
  const [cx, cz] = [x - x0 - 0.5, z - z0 - 0.5];
  let rows: [number, number] | null = null;
  for (let j = Math.max(0, Math.ceil(cz - r)); j <= Math.min(h - 1, Math.floor(cz + r)); j++) {
    for (let i = Math.max(0, Math.ceil(cx - r)); i <= Math.min(w - 1, Math.floor(cx + r)); i++) {
      const k = (j * w + i) * 2 + 1;
      const t = clamp01((r - Math.hypot(i - cx, j - cz)) / Math.max(0.6, r * 0.4));
      const most = 1 - t * (1 - left);
      if (map[k]! <= most + 0.01) continue;
      map[k] = most;
      rows = rows ? [rows[0], j] : [j, j];
    }
  }
  return rows;
}
