/**
 * The stairs from Macedonia Square down to the Vardar, on both sides of the Stone Bridge: a few steps to a terrace of
 * brick, and a few more to a white one as low as the walk along the water. Only how high it is, for `lie.ts` and for
 * whoever builds there; what it looks like is in `square.ts`.
 */
import { SKOPJE } from './where';
import { clamp, lerp } from '../core/math';

/** The middle of the square. Its length, `a`, runs from the bridge to the warrior, and `v` to the right of that. */
export const SQUARE = { x: -110.5, z: 95.8, angle: 2.3993 } as const;
const [COS, SIN] = [Math.cos(SQUARE.angle), Math.sin(SQUARE.angle)];

export const inSquare = (x: number, z: number): [number, number] => {
  const [dx, dz] = [x - SQUARE.x, z - SQUARE.z];
  return [dx * COS + dz * SIN, dz * COS - dx * SIN];
};
export const ofSquare = (a: number, v: number): [number, number] => [
  SQUARE.x + a * COS - v * SIN,
  SQUARE.z + a * SIN + v * COS,
];

/** Heights of the square, the terrace of brick, and the lower one. */
export const HEAD = 45.65;
export const BRICK = 44.75;
export const foot = (v: number): number => 43.755 + 0.0019 * v;
/** Where the first and the second flight begin, how long each is, and where the quay takes over. */
export const FIRST = -45;
export const SECOND = -59.5;
export const RUN = 2.4;
export const SHORE = -84;
/** The bridge between the two halves. */
export const GAP = [-4.3, 1.9] as const;
const DECK = { from: -73.1, high: 46.32 };

/** One end of the flights: its half width at the head, how fast that grows, and its half width by the quay. */
interface End {
  head: number;
  grow: number;
  wide: number;
}
const RIGHT: End = { head: 33, grow: 1.04, wide: 48.6 };
const LEFT: End = { head: 37.5, grow: 0.653, wide: 47.3 };
/** The second flight is this much narrower. */
const IN = 7.5;

type Spot = readonly [number, number];

/** The edge of the first flight, moved in by `t`, from the bridge out and round to the quay. */
export function first(side: 1 | -1, t: number): Spot[] {
  const { head, grow, wide } = side > 0 ? RIGHT : LEFT;
  const k = Math.hypot(1, grow);
  const inner = side > 0 ? GAP[1] - 0.1 : -GAP[0] - 0.1;
  const u = (wide - t - head + t * k) / grow;
  return (
    [
      [FIRST - t, inner],
      [FIRST - t, head + grow * t - t * k],
      [FIRST - u, wide - t],
      [SHORE, wide - t],
    ] as const
  ).map(([a, v]) => [a, v * side]);
}

/** The edge of the second. */
export function second(side: 1 | -1, t: number): Spot[] {
  const wide = (side > 0 ? RIGHT : LEFT).wide - IN;
  const inner = side > 0 ? GAP[1] - 0.1 : -GAP[0] - 0.1;
  return (
    [
      [SECOND - t, inner],
      [SECOND - t, wide - t],
      [SHORE, wide - t],
    ] as const
  ).map(([a, v]) => [a, v * side]);
}

/** How high it is there, if it is on the stairs, below them, or on the end of the bridge between them. */
export function terrace(x: number, z: number): number | null {
  if (!SKOPJE) return null;
  const dx = x - SQUARE.x;
  const a = dx * COS + (z - SQUARE.z) * SIN;
  if (a > FIRST || a < SHORE) return null;
  const v = (z - SQUARE.z) * COS - dx * SIN;
  if (v > RIGHT.wide || v < -LEFT.wide) return null;
  if (v > GAP[0] - 0.05 && v < GAP[1] + 0.05)
    return a > DECK.from ? lerp(HEAD, DECK.high, (FIRST - a) / (FIRST - DECK.from)) : foot(v);
  const { head, grow, wide } = v > 0 ? RIGHT : LEFT;
  const w = Math.abs(v);
  const t = Math.min(FIRST - a, wide - w, (head + grow * (FIRST - a) - w) / Math.hypot(1, grow));
  if (t < 0) return null;
  const s = Math.min(SECOND - a, wide - IN - w);
  return HEAD - (HEAD - BRICK) * clamp(t / RUN, 0, 1) - (BRICK - foot(v)) * clamp(s / RUN, 0, 1);
}

/** Whether the bare land is better left out there, as all of it is built over. */
export function builtOver(p: readonly number[]): boolean {
  for (let i = 0; i < p.length; i += 2) {
    const [a, v] = inSquare(p[i]!, p[i + 1]!);
    if (a > FIRST - 0.5 || a < SHORE - 4 || v > RIGHT.wide || v < -LEFT.wide) continue;
    const { head, grow } = v > 0 ? RIGHT : LEFT;
    if (Math.abs(v) < head + grow * (FIRST - a)) return true;
  }
  return false;
}
