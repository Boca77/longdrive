/**
 * Which real city this is, and all that is about one city only: the same files that the tools read, one for each in
 * `src/cities`. It is settled as this is loaded, for the whole page starts afresh when somebody chooses another map.
 */
import sanFrancisco from '../cities/san-francisco.json';
import skopje from '../cities/skopje.json';

export type Box = Readonly<Record<'x0' | 'x1' | 'z0' | 'z1', number>>;

interface Known {
  id: string;
  name: string;
  area: Box;
  /** The part of it that has a finer picture from afar, `far.webp`; the rest is in `wide.webp`. */
  town?: Box;
  /** How far apart the mountains round it are measured, and how far off. */
  horizon: { step: number; reach: number };
  /** Metres over the sea from which heights are counted. */
  floor: number;
  /** How high the sea stands, where there is one. */
  water: { sea: number | null };
  /** Its great bridges, see `spans.ts`. */
  spans?: Readonly<
    Record<
      'golden' | 'bay' | 'east' | 'island',
      Readonly<Record<'a' | 'b', readonly number[]>> & { road: readonly (readonly number[])[] }
    >
  >;
}

const CITIES: Readonly<Record<string, Known>> = { skopje, 'san-francisco': sanFrancisco };

/** The page says so before it loads any of this, helpers are called after their city, and tools set a variable. */
function asked(): string {
  const page = globalThis as { city?: string; name?: string };
  const helper = typeof document === 'undefined' ? page.name : '';
  return (import.meta.env.VITE_CITY as string | undefined) || page.city || helper || 'skopje';
}

const id = asked();
if (!CITIES[id]) throw new Error(`There is no city ${id}`);

export const CITY = CITIES[id];
/** Whether what was built by hand for Skopje belongs here. */
export const SKOPJE = CITY.id === 'skopje';
/** Where its files are, seen from the root of the game. */
export const FOLDER = `${CITY.id}/`;
