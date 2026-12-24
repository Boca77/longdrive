/** The ground as both maps show it, before anything is drawn on it. Any thread can work it out. */
import { MAP, MAP_W } from '../world/nature';
import { PAINT_W } from '../world/paint';
import type { River } from '../world/river';
import type { Terrain } from '../world/terrain';

/** Pixels per metre of the painted sheet. */
export const SHEET = PAINT_W / MAP_W;

/** Some rows of it, with the water apart, as the ground is softened first. */
export interface Band {
  first: number;
  ground: Uint8ClampedArray<ArrayBuffer>;
  water: Uint8ClampedArray<ArrayBuffer>;
}

/** `color` holds the ground paint of the same rows. */
export function layBand(terrain: Terrain, river: River, color: Uint8Array, first: number): Band {
  const ground = new Uint8ClampedArray(color.length);
  const water = new Uint8ClampedArray(color.length);
  const step = 1 / SHEET;
  for (let k = 0; k < color.length; k += 4) {
    const i = (k / 4) % PAINT_W;
    const x = (i + 0.5) * step + MAP.x0;
    const z = (first + (k / 4 - i) / PAINT_W + 0.5) * step + MAP.z0;
    const h = terrain.height(x, z);
    if (h < 0 || h < river.over(x, z)) {
      water[k] = h < -3 ? 44 : 78;
      water[k + 1] = h < -3 ? 106 : 158;
      water[k + 2] = h < -3 ? 138 : 160;
      water[k + 3] = 255;
      continue;
    }
    const lit = Math.max(0.55, Math.min(1.35, 1 + (terrain.height(x - 5, z + 5) - h) * -0.045));
    for (let a = 0; a < 3; a++) ground[k + a] = color[k + a]! * lit;
    ground[k + 3] = 255;
  }
  return { first, ground, water };
}
