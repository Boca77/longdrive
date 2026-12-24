/** Builds the world with a crew, in the order that lets the game begin soonest. */
import { supply as supplyBrush } from '../render/brush';
import { supply as supplyClouds } from '../render/clouds';
import type { Part } from '../render/geo';
import type { Band } from '../ui/sheet';
import { GroundPaint, PAINT_H } from '../world/paint';
import { GRID_H, GRID_W } from '../world/terrain';
import { type SpawnId, spawnPose, World } from '../world/world';
import { breathe, type Crew } from './crew';
import { type Order, Place, type Task, type Yield } from './jobs';

/** What stands on the land, on its way: everything in it only needs to be put up. */
export interface Delivery {
  roads: Promise<Yield<'roads'>>[];
  buildings: Promise<Yield<'buildings'>>[];
  streets: Promise<Yield<'streets'>>[];
  suburbs: Promise<Yield<'suburbs'>>[];
  towers: Promise<Yield<'towers'>>[];
  country: Promise<Yield<'country'>>[];
}

export interface Built {
  world: World;
  land: Promise<Yield<'land'>>;
  trees: Promise<Yield<'trees'>>;
  backdrop: Promise<Yield<'backdrop'>[]>;
  /** Once the ground has its colours, and with it the map. */
  painted: Promise<Band[]>;
  /** What stands about the place to start from. */
  near: Delivery;
  about: { x: number; z: number; r: number };
  /** Everything else, which can come while the game is on. */
  far: Delivery;
  /** Lends a hand until something out of the deliveries is there. */
  wait: <T>(goal: Promise<T>, progress?: () => void) => Promise<T>;
}

/** Rows at a time: few enough to go round, and in the paint a multiple of four, see `GroundPaint`. */
const HEIGHT_ROWS = 32;
const PAINT_ROWS = 64;

/** Metres about the start that are built first: past that, haze and houses hide what is missing. */
const FIRST = 700;

/** Cuts a number of rows into stretches. */
const stretches = (rows: number, size: number): { from: number; to: number }[] =>
  Array.from({ length: Math.ceil(rows / size) }, (_, i) => ({
    from: i * size,
    to: Math.min(rows, (i + 1) * size),
  }));

export async function buildWorld(
  crew: Crew,
  from: SpawnId,
  progress: (fraction: number, text: string) => void,
): Promise<Built> {
  const place = new Place();
  const { roads, terrain } = place;
  let asked = 0;
  let made = 0;
  const ask = <T extends Task>(task: T, order: Order<T>): Promise<Yield<T>> => {
    asked++;
    const work = crew.ask(task, order);
    void work.then(() => made++);
    return work;
  };

  // The lie of the land. Everything else needs all of it.
  crew.ahead = 2;
  const heights = stretches(GRID_H, HEIGHT_ROWS).map(async (rows) => {
    terrain.heights.set(await ask('heights', rows), rows.from * GRID_W);
  });
  const looks = [ask('brush', null).then(supplyBrush), ask('clouds', null).then(supplyClouds)];
  await crew.help(place, Promise.all([...heights, ...looks]), () =>
    progress((0.2 * made) / asked, 'Shaping the hills'),
  );
  crew.tell({ say: 'heights', heights: terrain.heights });
  place.settle();

  // The helpers paint it while this thread, which has to know it all in the end, plans the rest.
  crew.ahead = 4;
  const { x, z } = spawnPose(roads, from);
  const parts = (of: number, inside: boolean): Part[] =>
    Array.from({ length: of }, (_, k) => ({ k, of, round: { x, z, r: FIRST, inside } }));
  const share = <T extends 'roads' | 'buildings' | 'streets' | 'suburbs' | 'country'>(
    task: T,
    of: number,
    inside: boolean,
  ): Promise<Yield<T>>[] => parts(of, inside).map((p) => crew.ask(task, p as Order<T>, !inside));

  progress(0.2, 'Sowing the fields');
  const { river, sites, farms } = place.land;
  const paint = new GroundPaint(terrain, roads, sites, river);
  const painted = Promise.all(
    stretches(PAINT_H, PAINT_ROWS).map(async (rows) => {
      const { band, ...colours } = await crew.ask('paint', rows);
      paint.fill(rows.from, colours);
      return band;
    }),
  );
  const land = crew.ask('land', null);
  const trees = crew.ask('trees', null);
  const backdrop = Promise.all([false, true].map((far) => crew.ask('backdrop', { far })));
  // Where people live is known already.
  const lived = {
    towers: [crew.ask('towers', null)],
    buildings: share('buildings', 2, true),
    suburbs: share('suburbs', 1, true),
  };
  const steps = World.populate(roads, terrain, paint, river, sites, farms);
  let step = steps.next();
  while (!step.done) {
    progress(0.35, 'Sowing the fields');
    await breathe();
    step = steps.next();
  }
  const world = (place.world = step.value);
  crew.tell({ say: 'plans', plans: world.plans });

  // Nobody gets to do what can wait while there is something that cannot.
  crew.ahead = 1;

  const near: Delivery = {
    ...lived,
    streets: share('streets', 1, true),
    roads: share('roads', 2, true),
    country: share('country', 1, true),
  };
  const far: Delivery = {
    buildings: share('buildings', 3, false),
    suburbs: share('suburbs', 2, false),
    streets: share('streets', 3, false),
    roads: share('roads', 3, false),
    towers: [],
    country: share('country', 1, false),
  };
  const wait: Built['wait'] = (goal, tell) => crew.help(place, goal, tell);
  return { world, land, trees, backdrop, painted, near, about: { x, z, r: FIRST }, far, wait };
}
