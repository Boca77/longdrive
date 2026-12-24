/** Places worth finding, with a name each. */
import { SUBURBS, CENTRE } from './city';
import { PIERS, onPier } from './docks';
import { LAKE } from './neve';
import type { PlaceKind } from './sites';
import { SUMMIT } from './vale';
import type { World } from './world';

export interface Sight {
  id: string;
  name: string;
  /** Said on arrival. */
  line: string;
  /** Where to look, for those who have not been there. */
  clue: string;
  x: number;
  z: number;
  /** How near one has to come. */
  r: number;
}

type Words = readonly [id: string, name: string, line: string, clue: string];

/** The older a save, the fewer of these it knows; so ids stay as they are, and new ones are added. */
export function findSights(world: World): Sight[] {
  const { sites } = world;
  const out: Sight[] = [];
  const add = ([id, name, line, clue]: Words, x: number, z: number, r: number): void =>
    void out.push({ id, name, line, clue, x, z, r });
  const site = (words: Words, kind: PlaceKind, x: number, z: number, r: number): void => {
    const [p] = sites.of(kind).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    if (p) add(words, p.x, p.z, r);
  };
  const spot = (words: Words, id: Parameters<World['spawn']>[0], r: number): void => {
    const p = world.spawn(id);
    add(words, p.x, p.z, r);
  };
  const [colle, levante, lido] = SUBURBS;

  add(['town', 'Old Town', 'Narrow alleys, washing overhead', 'Where the bell rings'], 0, 0, 190);
  add(
    ['centre', 'City Centre', 'Towers, boulevards and red lights', 'Hard to miss'],
    CENTRE.x,
    CENTRE.z,
    260,
  );
  add(
    ['colle', 'Colle', 'The quiet end of the city', 'Gardens up behind the towers'],
    colle!.x,
    colle!.z,
    130,
  );
  add(
    ['levante', 'Levante', 'First to see the sun', 'A suburb east of the towers'],
    levante!.x,
    levante!.z,
    130,
  );
  add(['lido', 'Lido', 'Sand in every doorway', 'A suburb near the sea'], lido!.x, lido!.z, 120);
  spot(
    ['beach', 'The Beach', 'Parasols, and boats pulled up on the sand', 'Below the coast road'],
    'coast',
    90,
  );
  site(
    ['castle', 'The Castle', 'Nobody home for six hundred years', 'Walls on a hill, east of town'],
    'castle',
    640,
    -195,
    62,
  );
  site(
    ['mill', 'The Old Mill', 'Still turning, still grinding', 'Sails west of town'],
    'windmill',
    -258,
    30,
    48,
  );
  site(
    ['mill-hill', 'Hill Mill', 'There is always wind up here', 'Sails above the hill road'],
    'windmill',
    -528,
    -345,
    48,
  );
  site(
    ['rocco', 'San Rocco', 'A chapel for travellers', 'A small bell on the road to the pass'],
    'chapel',
    -90,
    -422,
    46,
  );
  site(
    ['lucia', 'Santa Lucia', 'A chapel among the olives', 'White walls, far to the east'],
    'chapel',
    742,
    44,
    46,
  );
  site(
    ['tower', 'The Watchtower', 'They used to look out for pirates', 'On the shore south of town'],
    'watchtower',
    42,
    447,
    46,
  );
  site(
    ['lagoon-tower', 'Lagoon Tower', 'Herons, mostly', 'Old stones by the lagoon'],
    'watchtower',
    -1328,
    1113,
    70,
  );
  site(['camp', 'The Campsite', 'Somebody has a kettle on', 'Follow the smoke'], 'camp', 272, 292, 52);
  site(
    ['aqueduct', 'The Aqueduct', 'Two thousand years without a leak', 'Arches in the western hills'],
    'aqueduct',
    -666,
    -240,
    90,
  );
  spot(['pass', 'Mountain Pass', 'The top of the road', 'Keep climbing north'], 'mountain', 80);
  spot(['forest', 'Forest Valley', 'Quiet under the trees', 'A bowl in the mountains'], 'forest', 90);
  add(
    ['belvedere', 'Belvedere', 'You can see everything from here', 'A car park in the sky'],
    SUMMIT.x,
    SUMMIT.z,
    42,
  );
  const trail = (words: Words, id: string, along: number, r: number): void => {
    const road = world.road(id);
    const p = road.at(Math.round(along * (road.n - 1)));
    add(words, p.x, p.z, r);
  };
  trail(['crest', 'The Crest', 'One wheel in each valley', 'Go on past the Belvedere'], 'bosco', 0.75, 55);
  trail(
    ['ridge', 'The Ridge', 'Sea on one side, city on the other', 'A dirt track above the ring road'],
    'dorsale',
    0.5,
    60,
  );
  trail(['pines', 'The Pinewood', 'It smells of resin', 'Dirt tracks north of the city'], 'pineta', 0.5, 70);
  spot(['straight', 'Long Straight', 'Go on, then', 'West of everything, dead level'], 'straight', 90);
  spot(
    ['airfield', 'The Airfield', 'All flights are delayed', 'At the end of the long straight'],
    'airfield',
    170,
  );
  const pier = onPier(PIERS[0], 50, 0);
  add(['pier', 'The Pier', 'It just stops', 'Past the end of the runway'], pier.x, pier.z, 45);
  spot(['island', 'The Island', 'You could have taken the ferry', 'About 175 km/h away'], 'island', 90);
  site(
    ['lighthouse', 'The Lighthouse', 'Last stop before Africa', 'The hill on the island'],
    'lighthouse',
    2061,
    1193,
    45,
  );
  site(
    ['nevola', 'Nevola', 'Snow in August', 'Through a tunnel off the mountain pass'],
    'square',
    LAKE.x,
    LAKE.z,
    60,
  );
  add(['ice', 'The Frozen Lake', 'It holds. Probably', 'Under the highest mountain'], LAKE.x, LAKE.z, 40);
  return out;
}
