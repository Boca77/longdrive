/**
 * The island off the end of the runway: fields and pines round one steep hill, close enough to leap to.
 *
 * Places on it are given as for the plain: metres along the line of the straight, and to the south of it.
 */
import { lerp, noise2, smoothstep } from '../core/math';
import { alongStraight } from './plain';

/** Its middle, and how far it reaches from there. */
export const ISLE = { s: 5170, lat: -25, long: 385, wide: 245 } as const;
/** The hill with the lighthouse on it. */
export const HILL = { s: 5098, lat: 80, r: 78, top: 11, high: 27 } as const;
/** Lowland, as high as the plain over the water. */
const LEVEL = 5.7;

/** Signed distance past the shore of the island: negative on it, positive out on the water. */
export function isleDistance(x: number, z: number): number {
  // Nothing else is anywhere near.
  if (x < 1500 || z < 640) return Infinity;
  const { s, n } = alongStraight(x, z);
  const ds = s - ISLE.s;
  const dl = -n - ISLE.lat;
  const far = Math.hypot(ds, dl);
  if (far > 700) return far;
  // Fuller than an ellipse, with coves and points along it.
  const r = Math.max(0.02, (Math.abs(ds / ISLE.long) ** 2.5 + Math.abs(dl / ISLE.wide) ** 2.5) ** (1 / 2.5));
  return far * (1 - 1 / r) + 16 * noise2(x * 0.0085, z * 0.0085, 140) + 6 * noise2(x * 0.03, z * 0.03, 141);
}

/** How far up the hill a place is, 0..1. */
export function onHill(x: number, z: number): number {
  const { s, n } = alongStraight(x, z);
  const d = Math.hypot(s - HILL.s, -n - HILL.lat);
  return smoothstep(HILL.r + 5 * noise2(x * 0.03, z * 0.03, 142), HILL.top, d);
}

/** Height of the island and of the sea floor round it, given how far past its shore a place is. */
export function isleHeight(x: number, z: number, d: number): number {
  if (d > 70) return -11;
  const h = LEVEL + 0.7 * noise2(x * 0.011, z * 0.011, 143) + HILL.high * onHill(x, z);
  return lerp(h, -11, smoothstep(-30, 64, d));
}

/** What grows in the fields of the island, by the upper bound of a random value. */
export const ISLE_FIELDS = [
  ['lavender', 0.27],
  ['poppies', 0.46],
  ['sunflowers', 0.6],
  ['wheat', 0.72],
  ['meadow', 0.88],
  ['wood', 1.01],
] as const;
