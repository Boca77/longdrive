/** Which map there is, told by where one starts from. */
export const MAPS = ['riviera', 'skopje'] as const;
export type MapId = (typeof MAPS)[number];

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
] as const;
export const SPAWNS = [...RIVIERA_SPAWNS, ...SKOPJE_SPAWNS] as const;
export type RivieraSpawnId = (typeof RIVIERA_SPAWNS)[number];
export type SkopjeSpawnId = (typeof SKOPJE_SPAWNS)[number];
export type SpawnId = (typeof SPAWNS)[number];

export const MAP_NAMES: Record<MapId, string> = { riviera: 'Riviera', skopje: 'Skopje' };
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
};

export const mapOf = (from: SpawnId): MapId =>
  (SKOPJE_SPAWNS as readonly string[]).includes(from) ? 'skopje' : 'riviera';

/** Where settings are kept. The game's first name; it stays, or everybody would lose theirs. */
export const SETTINGS = 'longdrive:settings:v1';

/** The map that will be driven on, told before anything else has been loaded. */
export function savedMap(): MapId {
  try {
    const { spawn } = JSON.parse(localStorage.getItem(SETTINGS) ?? '{}') as { spawn?: SpawnId };
    return spawn ? mapOf(spawn) : 'riviera';
  } catch {
    return 'riviera';
  }
}
