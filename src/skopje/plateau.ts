/**
 * The square at the entrance to the city park lies a flight of steps above the street beside it. Only how high it is, for
 * `lie.ts` and for whoever builds there; what stands on it is in `lotos.ts`. It falls away as lawn to the north, evenly
 * to the west and to the boulevard, and beside the steps as a bank of grass.
 */
import { clamp, lerp, smoothstep } from '../core/math';

/** Its corner by the street and the park. `u` runs from the street into the park, and `w` to the right of that. */
const ENTRANCE = { x: -803, z: -629.6, angle: -2.6003 } as const;
const [COS, SIN] = [Math.cos(ENTRANCE.angle), Math.sin(ENTRANCE.angle)];

export const TURN = ENTRANCE.angle;
export const ofPlateau = (u: number, w: number): [number, number] => [
  ENTRANCE.x + u * COS - w * SIN,
  ENTRANCE.z + u * SIN + w * COS,
];
const inPlateau = (x: number, z: number): [number, number] => {
  const [dx, dz] = [x - ENTRANCE.x, z - ENTRANCE.z];
  return [dx * COS + dz * SIN, dz * COS - dx * SIN];
};

/** How far it stands out of the land, and the steps up to it: the middle, half the width, how many and how deep. */
export const RISE = 1.08;
export const FLIGHT = { w: -3.6, half: 2.75, steps: 8, tread: 0.38 } as const;
const RUN = FLIGHT.steps * FLIGHT.tread;
/** Beyond this nothing of it is left. */
const [WEST, EAST, SOUTH, NORTH] = [78, -12, -44, 26];

/** By how much it lifts the land. */
export function raised(x: number, z: number): number {
  const [u, w] = inPlateau(x, z);
  if (u > WEST || u < EAST || w < SOUTH || w > NORTH) return 0;
  const across = smoothstep(SOUTH, -31, w) * (1 - smoothstep(1, NORTH, w)) * (1 - smoothstep(38, WEST, u));
  // The lane where the taxis wait comes down to the street over a longer way, and the park is level with it already.
  const lane = 1 - smoothstep(-33, -27, w);
  const head = lerp(8 * smoothstep(0, 6, w), 16, lane);
  const lawn = smoothstep(head - lerp(5, 22, lane), head, u);
  const off = smoothstep(FLIGHT.half + 0.15, FLIGHT.half + 0.9, Math.abs(w - FLIGHT.w));
  return RISE * across * lerp(clamp(1 + u / RUN, 0, 1), lawn, off);
}

/** Into how many the squares of the land have to be cut there to follow it. */
export function fineness(x: number, z: number): number {
  const [u, w] = inPlateau(x, z);
  if (u > WEST + 4 || u < EAST - 4 || w < SOUTH - 4 || w > NORTH + 4) return 1;
  return u < 6 && Math.abs(w - FLIGHT.w) < 9 ? 8 : 2;
}

/** Whether it comes near a square of the city. */
export function hasPlateau(x0: number, z0: number, size: number): boolean {
  const reach = 100;
  return (
    ENTRANCE.x > x0 - reach &&
    ENTRANCE.x < x0 + size + reach &&
    ENTRANCE.z > z0 - reach &&
    ENTRANCE.z < z0 + size + reach
  );
}
