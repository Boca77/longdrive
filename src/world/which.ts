/** Which map there is, told by where one starts from. */
import { latin } from '../skopje/latin';
import { SETTINGS } from './kept';
import { PICKED } from './picked';

const MADE = ['riviera', 'skopje', 'san-francisco'] as const;
/** Those above, or any that was picked on the map. */
export type MapId = (typeof MADE)[number] | (string & {});
export const MAPS: readonly MapId[] = [...MADE, ...PICKED.map((c) => c.id)];

export const RIVIERA_SPAWNS = [
  'city',
  'town',
  'coast',
  'fields',
  'mountain',
  'forest',
  'straight',
  'airfield',
  'island',
  'snow',
  'motorway',
] as const;
export const SKOPJE_SPAWNS = [
  'square',
  'bridge',
  'bazaar',
  'fortress',
  'park',
  'station',
  'boulevard',
  'aerodrom',
  'vodno',
  'cair',
  'karpos',
  'gjorce',
  'kisela',
  'gazibaba',
  'butel',
  'suto',
  'saraj',
  'airport',
] as const;
export const SAN_FRANCISCO_SPAWNS = [
  'union',
  'lombard',
  'telegraph',
  'embarcadero',
  'wharf',
  'nob',
  'columbus',
  'civic',
  'ballpark',
  'goldengate',
  'palace',
  'haight',
  'gatepark',
  'beach',
  'twinpeaks',
  'castro',
  'mission',
] as const;

export type RivieraSpawnId = (typeof RIVIERA_SPAWNS)[number];
export type SkopjeSpawnId = (typeof SKOPJE_SPAWNS)[number];
export type SanFranciscoSpawnId = (typeof SAN_FRANCISCO_SPAWNS)[number];
export type SpawnId = RivieraSpawnId | SkopjeSpawnId | SanFranciscoSpawnId | (string & {});
export const SPAWNS: readonly SpawnId[] = [
  ...RIVIERA_SPAWNS,
  ...SKOPJE_SPAWNS,
  ...SAN_FRANCISCO_SPAWNS,
  ...PICKED.flatMap((c) => c.starts.map((s) => s.id)),
];

export const MAP_NAMES: Record<MapId, string> = {
  riviera: 'Riviera',
  skopje: 'Skopje',
  'san-francisco': 'San Francisco',
  ...Object.fromEntries(PICKED.map((c) => [c.id, c.name])),
};
export const SPAWN_NAMES: Record<SpawnId, string> = {
  city: 'City',
  town: 'Old town',
  coast: 'Coast road',
  fields: 'Fields',
  mountain: 'Mountain pass',
  forest: 'Forest valley',
  straight: 'Long straight',
  airfield: 'Airfield',
  island: 'Island',
  snow: 'Snowy village',
  motorway: 'Motorway',
  square: 'Macedonia Square',
  bridge: 'Stone Bridge',
  bazaar: 'Old Bazaar',
  fortress: 'Kale fortress',
  park: 'City Park',
  station: 'Railway station',
  boulevard: 'Ilinden boulevard',
  aerodrom: 'Aerodrom',
  vodno: 'Mount Vodno',
  cair: 'Čair',
  karpos: 'Karpoš',
  gjorce: 'Gjorče Petrov',
  kisela: 'Kisela Voda',
  gazibaba: 'Gazi Baba',
  butel: 'Butel',
  suto: 'Šuto Orizari',
  saraj: 'Saraj',
  airport: 'The airport',
  union: 'Union Square',
  lombard: 'Lombard Street',
  telegraph: 'Telegraph Hill',
  embarcadero: 'The Embarcadero',
  wharf: "Fisherman's Wharf",
  nob: 'Nob Hill',
  columbus: 'North Beach',
  civic: 'Civic Center',
  ballpark: 'The ballpark',
  goldengate: 'Golden Gate Bridge',
  palace: 'Palace of Fine Arts',
  haight: 'Haight-Ashbury',
  gatepark: 'Golden Gate Park',
  beach: 'Ocean Beach',
  twinpeaks: 'Twin Peaks',
  castro: 'The Castro',
  mission: 'The Mission',
  ...Object.fromEntries(PICKED.flatMap((c) => c.starts.map((s) => [s.id, latin(s.name)]))),
};

/** Where one starts on each map, the first of them unless somebody chooses another. */
export const SPAWNS_OF: Readonly<Record<MapId, readonly SpawnId[]>> = {
  riviera: RIVIERA_SPAWNS,
  skopje: SKOPJE_SPAWNS,
  'san-francisco': SAN_FRANCISCO_SPAWNS,
  ...Object.fromEntries(PICKED.map((c) => [c.id, c.starts.map((s) => s.id)])),
};

export const mapOf = (from: SpawnId): MapId => MAPS.find((m) => SPAWNS_OF[m]!.includes(from)) ?? 'riviera';

export { SETTINGS };

/** The map that will be driven on, told before anything else has been loaded. */
export function savedMap(): MapId {
  try {
    const { spawn } = JSON.parse(localStorage.getItem(SETTINGS) ?? '{}') as { spawn?: SpawnId };
    return spawn ? mapOf(spawn) : 'riviera';
  } catch {
    return 'riviera';
  }
}
