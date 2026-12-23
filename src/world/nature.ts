/** Untouched landscape: the height the land would have if nobody had built on it. */
import { fbm, lerp, noise2, smoothstep } from '../core/math';

/** Half the side of the square playable map, in metres. */
export const MAP_HALF = 1024;
export const SEA_LEVEL = 0;

/** Centre line of the river gorge that the highway and hill road bridge over. */
export const gorgeX = (z: number): number => 596 + 34 * Math.sin(z * 0.0072 + 0.6);

/** Signed distance past the shoreline (positive is out to sea). */
export const shoreDistance = (x: number, z: number): number =>
  z - (492 + 30 * noise2(x * 0.0045, 3.7, 11) + 9 * noise2(x * 0.021, 8.1, 12));

export function naturalHeight(x: number, z: number): number {
  let h = 17 + 8.5 * fbm(x * 0.0031, z * 0.0031, 3, 21) + 1.1 * noise2(x * 0.017, z * 0.017, 25);

  // Land climbs gently to the north into wooded hills.
  const north = smoothstep(-230, -900, z);
  h += north * (20 + 22 * noise2(x * 0.0052, z * 0.0052, 31));

  // A ring of mountains closes the map on every side but the sea.
  const edge = Math.max(Math.abs(x) * 0.99, -z * 0.97 + 40, Math.hypot(x, Math.min(z, 0)) * 0.9);
  const ring = smoothstep(846, 1040, edge);
  if (ring > 0) h += ring * (92 + 66 * fbm(x * 0.0065, z * 0.0065, 3, 41));

  // River gorge.
  const g = (x - gorgeX(z)) / 40;
  if (Math.abs(g) < 3.2) {
    const depth = 21 * smoothstep(-760, -480, z);
    h -= depth * Math.exp(-g * g * g * g * 1.2 - g * g * 0.35);
  }

  // Sea to the south.
  const shore = shoreDistance(x, z);
  if (shore > -70) h = lerp(h, -11, smoothstep(-52, 62, shore));
  return h;
}
