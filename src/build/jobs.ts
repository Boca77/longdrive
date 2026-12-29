/**
 * Building the world, cut into jobs that any thread can do.
 *
 * Every thread has its own `Place`, which grows in the same steps everywhere: first the roads, which
 * are quick to work out, then the heights of the land once they are all in, and at last the plans of
 * what stands on it, which only the main thread draws up. A job says what to make out of that; what
 * comes back is bare arrays, which cost nothing to hand over.
 */
import { type Bare } from '../render/bake';
import { layBackdrop } from '../render/backdrop';
import { paint as paintBrush } from '../render/brush';
import { layBuildings } from '../render/buildingMesh';
import { laySuburbs } from '../render/city/homes';
import { layTowers } from '../render/city/towers';
import { layTrees, type Trees } from '../render/foliage';
import { layCountryside } from '../render/props/countryside';
import { layStreets } from '../render/props/street';
import type { Part } from '../render/geo';
import { layRoads } from '../render/roadMesh';
import { type LaidBlock, layLand } from '../render/terrainMesh';
import { type Band, layBand } from '../ui/sheet';
import { GroundPaint, type PaintRows } from '../world/paint';
import { River } from '../world/river';
import { type Scatter, settleFarms } from '../world/scatter';
import { Sites } from '../world/sites';
import { laySnow, type Snowfield } from '../world/snowfield';
import { GRID_W, Terrain } from '../world/terrain';
import { buildWays } from '../world/trails';
import { type Plans, type Settled, settled, World } from '../world/world';

interface Rows {
  from: number;
  to: number;
}

/** What there is to do, what it takes to say which, and what comes of it. */
interface Work {
  heights: [Rows, Float32Array];
  /** With the same rows of the map. */
  paint: [Rows, PaintRows & { band: Band }];
  land: [null, LaidBlock[]];
  trees: [null, Trees];
  roads: [Part, ReturnType<typeof layRoads>];
  buildings: [Part, ReturnType<typeof layBuildings>];
  streets: [Part, ReturnType<typeof layStreets>];
  suburbs: [Part, ReturnType<typeof laySuburbs>];
  towers: [null, ReturnType<typeof layTowers>];
  country: [Part, ReturnType<typeof layCountryside>];
  backdrop: [{ far: boolean }, Bare];
  brush: [null, Uint8Array];
  snow: [null, Snowfield];
}

export type Task = keyof Work;
export type Order<T extends Task> = Work[T][0];
export type Yield<T extends Task> = Work[T][1];

/** Where water runs, landmarks stand and people live. */
interface Land {
  river: River;
  sites: Sites;
  farms: Scatter;
  homes: Settled;
}

/** What a thread knows of the world so far. */
export class Place {
  readonly roads = buildWays();
  readonly terrain = new Terrain(this.roads);
  private ground: Land | null = null;
  world: World | null = null;

  /** Call once the heights are in. */
  settle(heights?: Float32Array): void {
    if (heights) this.terrain.heights.set(heights);
    this.terrain.openTunnels();
  }

  /** Worked out when first asked for, which takes less time than being told. */
  get land(): Land {
    return (this.ground ??= this.survey());
  }

  private survey(): Land {
    const { roads, terrain } = this;
    const sites = new Sites(terrain, roads);
    const farms = settleFarms(terrain, roads, sites);
    return { river: new River(terrain), sites, farms, homes: settled(farms) };
  }

  /** Takes over what another thread has planned. */
  follow(plans: Plans): void {
    const { river, sites } = this.land;
    this.world = World.follow(plans, this.roads, this.terrain, river, sites);
  }
}

const DO: { [T in Task]: (place: Place, order: Order<T>) => Yield<T> } = {
  heights: ({ terrain }, { from, to }) => {
    terrain.buildRows(from, to);
    return terrain.heights.slice(from * GRID_W, to * GRID_W);
  },
  paint: ({ terrain, roads, land }, { from, to }) => {
    const paint = new GroundPaint(terrain, roads, land.sites, land.river, from, to);
    paint.buildRows(from, to);
    return { ...paint.rows, band: layBand(terrain, land.river, paint.color, from) };
  },
  land: ({ terrain }) => layLand(terrain),
  trees: () => layTrees(),
  roads: ({ world }, part) => layRoads(world!, part),
  buildings: ({ land }, part) => layBuildings(land.homes, part),
  streets: ({ world }, part) => layStreets(world!, part),
  suburbs: ({ land }, part) => laySuburbs(land.homes, part),
  towers: ({ land }) => layTowers(land.homes),
  country: ({ world }, part) => layCountryside(world!, part),
  backdrop: (_, { far }) => layBackdrop(far),
  brush: () => paintBrush(),
  snow: ({ world }) => laySnow(world!),
};

export const perform = <T extends Task>(place: Place, task: T, order: Order<T>): Yield<T> =>
  DO[task](place, order);

/** What is said to a helper, and what it says back. */
export type Message =
  | { say: 'heights'; heights: Float32Array }
  | { say: 'plans'; plans: Plans }
  | { say: 'do'; id: number; task: Task; order: Order<Task> };
export type Reply = { id: number; made: Yield<Task> } | { id: number; failed: string };
