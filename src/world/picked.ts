/** The cities that were picked on the map, see `tools/picker`: each has a file of its own, and that is all there is to list. */
import type { Sight } from './sights';

/** A place to start from, as `look.py` has found it. */
export interface Start {
  id: string;
  name: string;
  x: number;
  z: number;
  yaw: number;
}

export interface Picked {
  id: string;
  name: string;
  picked: true;
  /** Not before all of it has been built. */
  ready: boolean;
  middle: { lat: number; lon: number };
  area: Readonly<Record<'x0' | 'x1' | 'z0' | 'z1', number>>;
  horizon: { step: number; reach: number };
  floor: number;
  water: { sea: number | null };
  labels: readonly { text: string; x: number; z: number; big: boolean }[];
  starts: readonly Start[];
  sights: readonly Omit<Sight, 'r'>[];
}

const files = import.meta.glob<Picked>('../cities/picked/*.json', { eager: true, import: 'default' });

/** All there are, the unfinished ones as well: the tools need those. */
export const EVERY: readonly Picked[] = Object.values(files);
export const PICKED: readonly Picked[] = EVERY.filter((c) => c.ready).sort((a, b) =>
  a.name.localeCompare(b.name),
);
