/** What can be done to a car, and what has to be done for it first. */
import type { CarId, CarSpec } from '../vehicle/specs';
import { type Custom, custom, type Part, PARTS, type Tune, tuned } from '../vehicle/tuning';

/** What somebody has to show for themselves so far. */
export interface Deeds {
  /** Places found. */
  places: number;
  /** Kilometres driven. */
  driven: number;
  /** Races finished, and races won. */
  finished: number;
  won: number;
  /** Points for stunts, and the metres of the longest jump and slide. */
  points: number;
  jump: number;
  slide: number;
  near: number;
}

/** How much of what it takes. */
export type Need = readonly [keyof Deeds, number];

const paint = <I extends string>(id: I, name: string, hex: number, need: Need | null = null, metal = 0) => ({
  id,
  name,
  hex,
  need,
  /** 0 for plain paint up to 1 for bare metal. */
  metal,
});

export const PAINTS = [
  paint('poppy', 'Poppy red', 0xd8402b),
  paint('lagoon', 'Lagoon', 0x1f8a8c),
  paint('mustard', 'Mustard', 0xe8a317),
  paint('plum', 'Plum', 0x8c2f5e),
  paint('midnight', 'Midnight', 0x2e4a78),
  paint('flamingo', 'Flamingo', 0xf08a94, ['places', 4]),
  paint('gelato', 'Gelato', 0xf3e3c3, ['driven', 25]),
  paint('olive', 'Olive grove', 0x7a8a3a, ['places', 12]),
  paint('sky', 'Open sky', 0x6fb7d9, ['finished', 1]),
  paint('tangerine', 'Tangerine', 0xf2762e, ['slide', 40]),
  paint('liquorice', 'Liquorice', 0x2b2730, ['points', 3000]),
  paint('silver', 'Silver', 0xd5d8dc, ['won', 10], 0.9),
  paint('gold', 'Gold', 0xffc440, ['places', 28], 0.72),
] as const;
export type PaintId = (typeof PAINTS)[number]['id'];

/** Those that anybody may have. Other people's cars are painted in these. */
export const PLAIN = PAINTS.filter((p) => !p.need);

export const STICKERS = [
  { id: 'none', name: 'None', need: null },
  { id: 'checks', name: 'Chequers', need: ['won', 1] },
  { id: 'flowers', name: 'Flowers', need: ['places', 8] },
  { id: 'flames', name: 'Flames', need: ['jump', 40] },
  { id: 'waves', name: 'Waves', need: ['driven', 100] },
  { id: 'bolt', name: 'Lightning', need: ['near', 10] },
  { id: 'stars', name: 'Stars', need: ['points', 10_000] },
] as const satisfies readonly { id: string; name: string; need: Need | null }[];
export type StickerId = (typeof STICKERS)[number]['id'];

export const HORNS = [
  { id: 'plain', name: 'Standard', need: null },
  { id: 'bell', name: 'Bicycle bell', need: ['driven', 10] },
  { id: 'duck', name: 'Duck', need: ['places', 6] },
  { id: 'ahooga', name: 'Ahooga', need: ['places', 16] },
  { id: 'tune', name: 'La Cucaracha', need: ['won', 3] },
  { id: 'ship', name: 'Ship', need: ['jump', 90] },
] as const satisfies readonly { id: string; name: string; need: Need | null }[];
export type HornId = (typeof HORNS)[number]['id'];

/** Parts for tuning: what they are called on the shelf, and what the special ones take. */
const NAMES: Record<Part, Record<string, string>> = {
  engine: { standard: 'Standard', street: 'Street', sport: 'Sport', race: 'Race' },
  gearing: { short: 'Short', standard: 'Standard', long: 'Long' },
  brakes: { standard: 'Standard', sport: 'Sport', race: 'Race' },
  tyres: { standard: 'Standard', sport: 'Sport', slick: 'Slicks', offroad: 'Off-road' },
  ride: { low: 'Low', standard: 'Standard', high: 'High' },
};
const TAKES: Record<string, Need> = {
  'engine sport': ['finished', 3],
  'engine race': ['won', 4],
  'brakes race': ['driven', 50],
  'tyres slick': ['slide', 60],
};
const ABOUT: Record<string, string> = {
  engine: 'More power, for getting away and for top speed',
  'gearing short': 'Pulls harder, but runs out of breath sooner',
  'gearing long': 'More top speed, for the long straight',
  brakes: 'Stops in less road',
  'tyres sport': 'More grip on the road',
  'tyres slick': 'The most grip on the road, and none to speak of off it',
  'tyres offroad': 'For dirt and grass, at a small cost on the road',
  'ride low': 'Sits closer to the road and corners flatter',
  'ride high': 'Clears rough ground',
};
export const PART_NAMES: Record<Part, string> = {
  engine: 'Engine',
  gearing: 'Gears',
  brakes: 'Brakes',
  tyres: 'Tyres',
  ride: 'Ride height',
};
export const TUNING = (Object.keys(PARTS) as Part[]).map((part) => ({
  part,
  items: PARTS[part].map((id) => ({
    id: id as string,
    label: NAMES[part][id]!,
    // On its own: "Race engine", and "Slicks".
    name: id === 'slick' ? 'Slicks' : `${NAMES[part][id]!} ${PART_NAMES[part].toLowerCase()}`,
    about: id === 'standard' ? 'As it left the factory' : (ABOUT[`${part} ${id}`] ?? ABOUT[part]!),
    need: TAKES[`${part} ${id}`] ?? null,
  })),
}));

/** What the workshop has made of a car. */
export interface Works {
  tuning: Record<CarId, Tune>;
  custom: Partial<Record<CarId, Custom>>;
}
/** Whether a car runs on made-up numbers. */
export const madeUp = (w: Works, id: CarId): boolean => Object.keys(w.custom[id] ?? {}).length > 0;
export const specOf = (w: Works, id: CarId): CarSpec => custom(tuned(id, w.tuning[id]), w.custom[id] ?? {});

export interface Item {
  id: string;
  name: string;
  need: Need | null;
}

export const has = (item: Item, deeds: Deeds): boolean => !item.need || deeds[item.need[0]] >= item.need[1];

/** What it takes, in words; `span` writes out a short distance. */
export function wants([what, n]: Need, span: (metres: number) => string): string {
  switch (what) {
    case 'places':
      return n === 28 ? 'Find all the places' : `Find ${n} places`;
    case 'driven':
      return `Drive ${n} km`;
    case 'finished':
      return n === 1 ? 'Finish a race' : `Finish ${n} races`;
    case 'won':
      return n === 1 ? 'Win a race' : n === 10 ? 'Win all ten races' : `Win ${n} different races`;
    case 'points':
      return `Earn ${n.toLocaleString('en')} stunt points`;
    case 'jump':
      return `Jump ${span(n)}`;
    case 'slide':
      return `Slide ${span(n)} on the handbrake`;
    case 'near':
      return `Have ${n} near misses`;
  }
}

const PRIZED: readonly Item[] = [...PAINTS, ...STICKERS, ...HORNS, ...TUNING.flatMap((t) => t.items)].filter(
  (i) => i.need,
);

/** Names of all that has been earned. */
export function earned(deeds: Deeds): Set<string> {
  return new Set(PRIZED.filter((i) => has(i, deeds)).map((i) => i.name));
}

/** How much there is to earn. */
export const PRIZES = PRIZED.length;
