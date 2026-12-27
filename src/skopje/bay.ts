/** Where one starts from in San Francisco, and what is worth finding there. */
import type { Sight } from '../world/sights';
import type { SanFranciscoSpawnId } from '../world/which';
import type { From } from './places';

export const BAY_FROM: Record<SanFranciscoSpawnId, From> = {
  union: { x: 0, z: 70, yaw: 0 },
  lombard: { x: -1120, z: -1570, yaw: 0 },
  telegraph: { x: 60, z: -1570, yaw: 0 },
  embarcadero: { x: 1165, z: -840, yaw: Math.PI / 2 },
  wharf: { x: -500, z: -2190, yaw: 0 },
  nob: { x: -430, z: -430, yaw: 0 },
  columbus: { x: 60, z: -1090, yaw: -2.3 },
  civic: { x: -1036, z: 1040, yaw: 0 },
  ballpark: { x: 1560, z: 960, yaw: 0 },
};

/** As with those of the other maps, ids stay as they are. */
export const BAY_SIGHTS: readonly Sight[] = (
  [
    [
      'sf-union',
      'Union Square',
      'A column for a victory at sea, and shops all round',
      'In the very middle of the map',
      0,
      0,
      75,
    ],
    [
      'sf-lombard',
      'Lombard Street',
      'Eight bends down a single block',
      'On Russian Hill, between Hyde and Leavenworth',
      -984,
      -1570,
      70,
    ],
    [
      'sf-coit',
      'Coit Tower',
      'Left to the city by a friend of its firemen',
      'On top of Telegraph Hill',
      150,
      -1603,
      80,
    ],
    [
      'sf-pyramid',
      'Transamerica Pyramid',
      'The tallest in town, until 2018',
      'Where Columbus Avenue begins',
      415,
      -803,
      70,
    ],
    [
      'sf-salesforce',
      'Salesforce Tower',
      '326 metres, higher than anything else here',
      'South of Market Street',
      934,
      -203,
      75,
    ],
    [
      'sf-ferry',
      'Ferry Building',
      'Its clock looks all the way up Market Street',
      'On the Embarcadero',
      1216,
      -837,
      90,
    ],
    [
      'sf-pier',
      'Pier 39',
      'The sea lions came in 1989, and stayed',
      'On the northern waterfront',
      -201,
      -2304,
      130,
    ],
    [
      'sf-ghirardelli',
      'Ghirardelli Square',
      'Once a chocolate factory',
      'West of Fisherman’s Wharf',
      -1362,
      -1992,
      90,
    ],
    [
      'sf-grace',
      'Grace Cathedral',
      'With the doors of paradise, after those in Florence',
      'On top of Nob Hill',
      -482,
      -437,
      75,
    ],
    ['sf-dragon', 'Dragon Gate', 'The way into Chinatown', 'On Grant Avenue, at Bush Street', 169, -303, 45],
    [
      'sf-hall',
      'City Hall',
      'Its dome is higher than that of the Capitol',
      'West end of Civic Center',
      -1036,
      964,
      110,
    ],
    [
      'sf-ballpark',
      'The Ballpark',
      'Some home runs end in the bay',
      'South along the Embarcadero',
      1603,
      1041,
      150,
    ],
  ] as const
).map(([id, name, line, clue, x, z, r]) => ({ id, name, line, clue, x, z, r }));
