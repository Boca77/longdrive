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

/** The broad headland the airfield stands on: how far it runs along the straight, and out to the north. */
const HEADLAND = { from: 3550, to: 4270, north: 235, round: 130 } as const;

/** Fields sown on the headland, by how far along the straight they lie and how far north of it. */
export const SOWN = [
  { crop: 'poppies', s0: 3440, s1: 3700, n0: 214, n1: 330 },
  { crop: 'lavender', s0: 3712, s1: 3868, n0: 214, n1: 340 },
  { crop: 'sunflowers', s0: 3985, s1: 4120, n0: 74, n1: 205 },
  { crop: 'wheat', s0: 4134, s1: 4330, n0: 74, n1: 205 },
  { crop: 'poppies', s0: 3985, s1: 4180, n0: 219, n1: 340 },
] as const;

/** Metres along the straight, and north of it. */
export const alongStraight = (x: number, z: number): { s: number; n: number } => ({
  s: ((x - STRAIGHT.x0) * DX + (z - STRAIGHT.z0) * DZ) / LENGTH,
  n: ((x - STRAIGHT.x0) * DZ - (z - STRAIGHT.z0) * DX) / LENGTH,
});

/** The sown field a place is in, and how far in from its edge. */
export function sownAt(x: number, z: number): { crop: (typeof SOWN)[number]['crop']; edge: number } | null {
  if (x < 300 || z < PLAIN_NORTH) return null;
  const { s, n } = alongStraight(x, z);
  for (const f of SOWN) {
    const edge = Math.min(s - f.s0, f.s1 - s, n - f.n0, f.n1 - n);
    if (edge > 0) return { crop: f.crop, edge };
  }
  return null;
}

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
  if (x > 200) {
    const { from, to, north, round } = HEADLAND;
    const { s, n } = alongStraight(x, z);
    const dx = Math.max(from - s, 0, s - to);
    const dn = Math.max(-n, 0, n - north);
    d = Math.min(d, Math.hypot(dx, dn) - round);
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
