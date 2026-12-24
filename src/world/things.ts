/** What gives way when a car runs into it, for those who have switched that on. */
import type { Collider } from './colliders';

export const THING_KINDS = [
  'tree',
  'lamp',
  'pole',
  'sign',
  'parasol',
  'bale',
  'bench',
  'fence',
  'planter',
  'stall',
  'scooter',
] as const;
export type ThingKind = (typeof THING_KINDS)[number];

export interface Thing {
  kind: ThingKind;
  /** Its place in the list it comes from; for a length of fence see {@link fenceIndex}. */
  index: number;
  /** Metres a second it stands up to. */
  needs: number;
  /** How much of the car's way it takes, in kilograms. */
  mass: number;
}

/** Longest run of fence, in posts. */
const RUN = 1000;
/** The length of fence that ends at a post of a run. */
export const fenceIndex = (run: number, post: number): number => run * RUN + post;
export const fenceAt = (index: number): { run: number; post: number } => ({
  run: Math.floor(index / RUN),
  post: index % RUN,
});

const STAND: Record<Exclude<ThingKind, 'tree'>, readonly [needs: number, mass: number]> = {
  lamp: [8, 70],
  pole: [12, 170],
  sign: [4, 25],
  parasol: [2, 12],
  bale: [4, 160],
  bench: [5, 45],
  fence: [3, 20],
  planter: [4, 70],
  stall: [5, 80],
  scooter: [4, 90],
};

/** Marks a collider as one that can be knocked over. */
export function breakable(c: Collider, kind: Exclude<ThingKind, 'tree'>, index: number): Collider {
  const [needs, mass] = STAND[kind];
  return { ...c, thing: { kind, index, needs, mass } };
}

/** The same for a tree, by how thick its trunk is. */
export function fellable(c: Collider, index: number): Collider {
  return { ...c, thing: { kind: 'tree', index, needs: 4 + 18 * c.hx, mass: 700 * c.hx } };
}
