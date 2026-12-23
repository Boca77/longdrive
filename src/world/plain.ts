/**
 * The plain in the south: a long, low spit of golden grass between a lagoon and the open sea, joined
 * to the mainland west of the city.
 *
 * It is there for the sake of the road along its middle, which runs for miles without a bend.
 */
import { clamp, clamp01, lerp, noise2, smoothstep } from '../core/math';

/** The line of the straight, and of the runway it ends on: from the bend in the west to the far end. */
export const STRAIGHT = { x0: -3045, z0: 961, x1: 1480, z1: 1089 } as const;

const DX = STRAIGHT.x1 - STRAIGHT.x0;
const DZ = STRAIGHT.z1 - STRAIGHT.z0;
const LENGTH = Math.hypot(DX, DZ);
/** Direction of the straight. */
export const HEADING = Math.atan2(DZ, DX);
/** Metres along the straight where the runway begins. */
export const RUNWAY_FROM = 3190;

/** A point `s` metres along the straight and `lat` to the right of it, which is to the south. */
export const onStraight = (s: number, lat = 0): { x: number; z: number } => ({
  x: STRAIGHT.x0 + (DX * s - DZ * lat) / LENGTH,
  z: STRAIGHT.z0 + (DZ * s + DX * lat) / LENGTH,
});

/** Nothing of the plain lies north of here. */
export const PLAIN_NORTH = 440;
/** How high it lies, just above the lowest a road is ever built. */
const LEVEL = 5.7;

/** The neck of land the road comes down, from the coast road to the bend. */
const NECK = [
  { x: -3215, z: 400 },
  { x: -3262, z: 640 },
  { x: -3230, z: 860 },
  { x: -3090, z: 950 },
] as const;

function offLine(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

/** Signed distance past the edge of the plain: negative on it, positive out on the water. */
export function plainDistance(x: number, z: number): number {
  if (z < PLAIN_NORTH) return Infinity;
  const wave =
    26 * noise2(x * 0.0019, z * 0.0019, 130) +
    32 * noise2(x * 0.0046, z * 0.0046, 131) +
    10 * noise2(x * 0.019, z * 0.019, 132);
  // Broader where the airfield is.
  const wide = 150 + 45 * smoothstep(-80, 260, x) * smoothstep(0, -60, z - STRAIGHT.z1);
  let d = offLine(x, z, STRAIGHT.x0, STRAIGHT.z0, STRAIGHT.x1 - 90, STRAIGHT.z1) - wide;
  if (x < -2700) {
    for (let i = 1; i < NECK.length; i++) {
      const [a, b] = [NECK[i - 1]!, NECK[i]!];
      d = Math.min(d, offLine(x, z, a.x, a.z, b.x, b.z) - 105);
    }
  }
  return d + wave;
}

/** Height of the plain and of the sea floor round it, given how far past its edge a place is. */
export function plainHeight(x: number, z: number, d: number): number {
  if (d > 90) return -11;
  // How far south of the straight.
  const south = z - lerp(STRAIGHT.z0, STRAIGHT.z1, (x - STRAIGHT.x0) / DX);
  let h = LEVEL + 0.5 * noise2(x * 0.012, z * 0.012, 133);
  // Low dunes along the open sea, with gaps to look out through.
  const dune = smoothstep(62, 96, south) * smoothstep(-14, -44, d);
  h += dune * 3.4 * clamp(0.25 + 1.3 * noise2(x * 0.017, z * 0.03, 134), 0, 1);
  return lerp(h, -11, smoothstep(-34, 80, d));
}
