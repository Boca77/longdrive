/**
 * The piers and quays on either side of the water between the runway and the island.
 *
 * A pier rises a little on its way out, no more than looks right for one, yet enough to carry a car that
 * leaves its end at full speed over to the quay on the other side. There is one each way.
 */
import { clamp01, lerp, smoothstep } from '../core/math';
import { boxCollider, circleCollider, type Collider } from './colliders';
import { alongStraight, HEADING, onStraight, STRAIGHT } from './plain';
import type { Pose } from './world';

const RUNWAY_END = Math.hypot(STRAIGHT.x1 - STRAIGHT.x0, STRAIGHT.z1 - STRAIGHT.z0);
/** Height of the ends of the roads that lead on to the piers. */
export const ROOT = 6.5;
/** How steep a pier gets, and over how many metres it does. */
const GRADE = 0.055;
const EASE = 60;

export interface Pier {
  /** Metres along the line of the straight where it leaves the road, and how far to the south it lies. */
  root: number;
  lat: number;
  /** Which way it points: 1 out to the island, -1 back. */
  dir: 1 | -1;
  long: number;
  /** Half its width out over the water, and where it leaves the road. */
  half: number;
  mouth: number;
  /** Speed that carries a car over, in metres per second. */
  needs: number;
  /** Where to start again for another go at the leap. */
  run: { s: number; lat: number };
}

export const PIERS: readonly [Pier, Pier] = [
  {
    root: RUNWAY_END,
    lat: 0,
    dir: 1,
    long: 130,
    half: 7,
    mouth: 16.4,
    needs: 48.6,
    run: { s: 3215, lat: 0 },
  },
  {
    root: 4840,
    lat: -60,
    dir: -1,
    long: 140,
    half: 5.6,
    mouth: 6.6,
    needs: 33.4,
    run: { s: 5290, lat: -60 },
  },
];

export interface Quay {
  /** Its landward edge and the one towards the water between, metres along the line of the straight. */
  back: number;
  front: number;
  lat: number;
  half: number;
  /** Heights of those two edges: it slopes gently down to the water. */
  high: number;
  low: number;
}

/** Where the leap from each pier ends. */
export const QUAYS: readonly [Quay, Quay] = [
  { back: 4848, front: 4733, lat: 0, half: 24, high: 6.5, low: 4 },
  { back: 4545, front: 4650, lat: -60, half: 22, high: 5.9, low: 4 },
];

/** Height of a pier `u` metres out from its root. */
export const pierHeight = (u: number): number =>
  ROOT + GRADE * (u < 0 ? 0 : u < EASE ? (u * u) / (2 * EASE) : u - EASE / 2);

/** Half the width of a pier `u` metres out: it narrows from the road to its full length. */
export const pierHalf = (p: Pier, u: number): number => lerp(p.mouth, p.half, smoothstep(0, 42, u));

export const quayLength = (q: Quay): number => Math.abs(q.front - q.back);
/** Height of a quay `u` metres out from its landward edge. */
export const quayHeight = (q: Quay, u: number): number => lerp(q.high, q.low, clamp01(u / quayLength(q)));

/** A place on a pier, `u` metres out from the road and `v` across it, to the south. */
export const onPier = (p: Pier, u: number, v: number): { x: number; z: number } =>
  onStraight(p.root + p.dir * u, p.lat + v);
export const onQuay = (q: Quay, u: number, v: number): { x: number; z: number } =>
  onStraight(q.back + Math.sign(q.front - q.back) * u, q.lat + v);

const near = (x: number, z: number): boolean => x > 1380 && x < 1900 && z > 900 && z < 1240;

/** The pier a place is on or over, and how far out along it. */
export function pierAt(x: number, z: number): { pier: Pier; u: number } | null {
  if (!near(x, z)) return null;
  const { s, n } = alongStraight(x, z);
  for (const pier of PIERS) {
    const u = (s - pier.root) * pier.dir;
    if (u >= 0 && u <= pier.long && Math.abs(-n - pier.lat) <= pierHalf(pier, u)) return { pier, u };
  }
  return null;
}

/** The planks or the stones a wheel at height `y` stands on, or null where there are none under it. */
export function dockUnder(x: number, y: number, z: number): { y: number; wood: boolean } | null {
  if (!near(x, z)) return null;
  const on = pierAt(x, z);
  if (on) {
    const floor = pierHeight(on.u);
    if (y > floor - 0.8) return { y: floor, wood: true };
  }
  const { s, n } = alongStraight(x, z);
  for (const q of QUAYS) {
    const u = (s - q.back) * Math.sign(q.front - q.back);
    if (u < 0 || u > quayLength(q) || Math.abs(-n - q.lat) > q.half) continue;
    const floor = quayHeight(q, u);
    if (y > floor - 0.8) return { y: floor, wood: false };
  }
  return null;
}

/** Signed distance past the edge of the nearest pier or quay, exact only close to it; Infinity well away. */
export function dockDistance(x: number, z: number): number {
  if (!near(x, z)) return Infinity;
  const { s, n } = alongStraight(x, z);
  let best = Infinity;
  for (const p of PIERS) {
    const u = (s - p.root) * p.dir;
    best = Math.min(best, Math.max(-u, u - p.long, Math.abs(-n - p.lat) - pierHalf(p, u)));
  }
  for (const q of QUAYS) {
    const u = (s - q.back) * Math.sign(q.front - q.back);
    best = Math.min(best, Math.max(-u, u - quayLength(q), Math.abs(-n - q.lat) - q.half));
  }
  return best;
}

/** Fits the ground to the docks: level with a quay behind it, and below them everywhere else. */
export function groundAtDocks(x: number, z: number, h: number): number {
  if (!near(x, z)) return h;
  const { s, n } = alongStraight(x, z);
  for (const q of QUAYS) {
    const u = (s - q.back) * Math.sign(q.front - q.back);
    const v = Math.max(0, Math.abs(-n - q.lat) - q.half);
    if (u > quayLength(q) + 6 || u < -40 || v > 40) continue;
    h = lerp(h, q.high - 0.12, smoothstep(30, 5, Math.hypot(Math.min(0, u - 5), v, Math.max(0, u - 5))));
    if (v < 5.7) h = Math.min(h, quayHeight(q, u) - (u > 5 ? 0.35 : 0.12));
  }
  for (const p of PIERS) {
    const u = (s - p.root) * p.dir;
    if (u < 0 || u > p.long + 6 || Math.abs(-n - p.lat) > pierHalf(p, u) + 5.7) continue;
    h = Math.min(h, pierHeight(u - 4) - 0.2);
  }
  return h;
}

/** The corners of every pier and quay, in order round it. */
export const dockOutlines = (): { x: number; z: number }[][] => [
  ...PIERS.map((p) => {
    const us = [0, 14, 28, 42, p.long];
    const edge = (side: number): { x: number; z: number }[] =>
      us.map((u) => onPier(p, u, side * pierHalf(p, u)));
    return [...edge(-1), ...edge(1).reverse()];
  }),
  ...QUAYS.map((q) => {
    const long = quayLength(q);
    return ([[0, -1], [long, -1], [long, 1], [0, 1]] as const).map(([u, side]) => onQuay(q, u, side * q.half)); // prettier-ignore
  }),
];

/** Whether a place has to stay clear of trees and the like, for whoever comes down there. */
export function onLanding(x: number, z: number, pad: number): boolean {
  if (x < 1100 || x > 2100 || z < 900) return false;
  const { s, n } = alongStraight(x, z);
  const off = (lat: number): number => Math.abs(-n - lat);
  return (
    (s > 4690 && s < 5010 && off(0) < 27 + pad) ||
    (s > 4390 && s < 4690 && off(-60) < 25 + pad) ||
    // Beside the piers, and in the way of the run up to them.
    (s > RUNWAY_END - 30 && s < 4700 && off(0) < 18 + pad) ||
    (s > 4690 && s < 4880 && off(-60) < 12 + pad)
  );
}

/** Where the railing along a pier has its posts, from the road to the end. */
export const RAIL_STEP = 6.5;
/** Mooring bollards along the sides of a quay, as metres out from its landward edge. */
export const MOORINGS = [30, 48, 66, 84, 102] as const;

export function dockColliders(): Collider[] {
  const out: Collider[] = [];
  for (const p of PIERS) {
    for (const side of [-1, 1]) {
      const n = Math.round(p.long / RAIL_STEP);
      for (let i = 0; i < n; i++) {
        const [u0, u1] = [(i * p.long) / n, ((i + 1) * p.long) / n];
        const a = onPier(p, u0, side * pierHalf(p, u0));
        const b = onPier(p, u1, side * pierHalf(p, u1));
        const y = pierHeight((u0 + u1) / 2);
        const half = Math.hypot(b.x - a.x, b.z - a.z) / 2 + 0.05;
        const angle = Math.atan2(b.z - a.z, b.x - a.x);
        out.push(boxCollider((a.x + b.x) / 2, (a.z + b.z) / 2, half, 0.14, angle, y - 0.6, y + 1.1, false));
      }
    }
  }
  for (const q of QUAYS) {
    const long = quayLength(q);
    // Walls down to the sea floor, for whoever falls short.
    const front = onQuay(q, long - 1, 0);
    out.push(boxCollider(front.x, front.z, 1, q.half, HEADING, -12, q.low - 0.5));
    for (const side of [-1, 1]) {
      for (let u = 0; u < long - 1; u += 12) {
        const p = onQuay(q, Math.min(u + 6, long - 6), side * (q.half - 1));
        out.push(boxCollider(p.x, p.z, 6, 1, HEADING, -12, quayHeight(q, u + 12) - 0.6));
      }
      for (const u of MOORINGS) {
        const p = onQuay(q, u, side * (q.half - 0.8));
        const y = quayHeight(q, u);
        out.push(circleCollider(p.x, p.z, 0.3, y - 1, y + 0.8));
      }
    }
  }
  return out;
}

/** Back on the road before a pier, far enough from it to get up to speed. */
export function runUp(pier: Pier): Pose {
  return { ...onStraight(pier.run.s, pier.run.lat), y: 20, yaw: HEADING + (pier.dir < 0 ? Math.PI : 0) };
}
