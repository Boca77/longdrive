import { clamp, smoothstep } from '../core/math';
import { CENTRE, DISTRICTS, districtAt, generateTowers, OBELISK, type Tower } from './city';
import { boxCollider, circleCollider, type Collider, ColliderGrid, type Mover } from './colliders';
import { breakable, fellable, fenceIndex } from './things';
import { type District, type Street, surfaceLift } from './district';
import { dress, type Dressing } from './dressing';
import { SIGNAL_POSTS } from './signals';
import { inMap, Land, landAt, type LandInfo } from './land';
import { landmarkColliders } from './landmarks';
import { BEYOND, MAP } from './nature';
import { ICE, LAKE, shoreOf } from './neve';
import { GroundPaint, PAINT_H } from './paint';
import { River } from './river';
import { GORE, GORE_END, type Road, type RoadHit, type RoadNetwork } from './roads';
import { CHURCH, FOUNTAIN, generateScatter, type Scatter, settleFarms } from './scatter';
import { Sites } from './sites';
import type { SpawnId } from './which';
import { Works } from './works';
import { Surface } from './surfaces';
import { GRID_H, Terrain } from './terrain';
import { dockColliders, dockUnder } from './docks';
import { airfieldToWorld } from './airfield';
import { HEADING, onStraight } from './plain';
import { buildWays } from './trails';
import {
  type Building,
  generateBuildings,
  OLD_TOWN,
  type PlanPoint,
  planFrame,
  planToWorld,
  townHeight,
} from './town';

export interface GroundSample {
  y: number;
  surface: Surface;
  /** Whether it is something the player has built. */
  built?: boolean;
}

/** Everything the car simulation needs to know about the world. */
export interface DrivingWorld {
  ground(x: number, y: number, z: number, out: GroundSample): GroundSample;
  colliders: ColliderGrid;
  /** Things that move about and can be bumped into. */
  movers: readonly Mover[];
  /** Told of what the car has just knocked over. Without it, nothing gives way. */
  smash?: ((c: Collider, vx: number, vz: number) => void) | null;
}

export interface Pose {
  x: number;
  z: number;
  /** Just above the surface meant, where there may be others over it. */
  y?: number;
  yaw: number;
}

/** Somewhere on a road, and what the road is called if it has a name. */
export interface RoadPlace {
  pose: Pose;
  name: string;
}

/** Whoever points at a spot further than this from any road does not mean a road. */
export const FAR_OFF = 450;

/** A continuous run of guard rail on one side of a road, in sample indices. */
export interface Rail {
  road: Road;
  side: 1 | -1;
  from: number;
  to: number;
  bridge: boolean;
}

/** Where the parapets of two roads that part begin: a rounded wall from one to the other. */
export interface Nose {
  /** Along the foot of the wall. */
  points: { x: number; y: number; z: number }[];
}

export type { SpawnId };

/** How high above the lower ground a bridge deck starts to count as "above you". */
const DECK_CLEARANCE = 2.2;
/** The most that a wheel climbs from one road straight onto another. */
const STEP = 0.6;
/** How far a bridge deck runs on past the edge of the road, to carry the parapet. */
export const DECK_LEDGE = 0.95;
/** Clear height in the middle of a tunnel. */
export const TUNNEL_HEIGHT = 7.4;

/** Height of a tunnel's arched lining over the road at a lateral offset. */
export const tunnelRise = (road: Road, lat: number): number => {
  const w = road.half + 1.4;
  return 2.4 + (TUNNEL_HEIGHT - 2.4) * Math.sqrt(Math.max(0, 1 - (lat / w) ** 2));
};

const CROPS: readonly Land[] = [Land.Wheat, Land.Lavender, Land.Fallow, Land.Sunflowers];

/** Middle of the right-hand lane. */
export const laneOf = (road: Road): number =>
  road.kind === 'motorway'
    ? 6.65
    : road.kind === 'highway'
      ? 3.4
      : road.kind === 'ramp' || road.kind === 'trail'
        ? 0
        : road.half * 0.48;

/** A stretch of road, in samples. */
export interface Span {
  road: Road;
  from: number;
  to: number;
}

/** On the closest street of a district, facing whichever way the car was already going. */
function onStreet(d: District, { u, v }: PlanPoint, yaw: number): Pose {
  const { u0, u1, v0, v1 } = d.bounds;
  // The lanes of the old town are too narrow, so everyone starts again from its avenue.
  const choice = d === OLD_TOWN ? d.streets.filter((s) => s.main) : d.streets;
  const off = (s: Street): number => Math.abs((s.axis === 'u' ? u : v) - s.at) - s.half;
  const street = choice.reduce((a, b) => (off(b) < off(a) ? b : a));
  const along = street.axis === 'u' ? clamp(v, v0 + 20, v1 - 20) : clamp(u, u0 + 20, u1 - 20);
  const middle = d.on(street, along, 0);
  const heading = d.frame(middle.u, middle.v).angle + (street.axis === 'u' ? Math.PI / 2 : 0);
  const ahead = Math.cos(yaw - heading) >= 0 ? 1 : -1;
  const right = (street.axis === 'v' ? ahead : -ahead) * (street.main ? 3.2 : street.half > 4.5 ? 1.55 : 1.9);
  const p = d.on(street, along, right);
  return { ...d.toWorld(p.u, p.v), yaw: heading + (ahead > 0 ? 0 : Math.PI) };
}

function roadNamed({ roads }: RoadNetwork, id: string): Road {
  const road = roads.find((r) => r.id === id);
  if (!road) throw new Error(`Unknown road ${id}`);
  return road;
}

function poseOn(road: Road, t: number, ahead: 1 | -1): Pose {
  const lane = laneOf(road);
  const p = road.offset(clamp(t, 2, road.n - 3), ahead * lane);
  return { x: p.x, y: p.y + 1, z: p.z, yaw: Math.atan2(p.tz * ahead, p.tx * ahead) };
}

/** Where to start from, which can be told as soon as the roads are known. */
export function spawnPose(roads: RoadNetwork, id: SpawnId): Pose {
  if (id === 'city') {
    const s = CENTRE.spot(-60, 3.4);
    return { x: s.x, z: s.z, yaw: s.angle };
  }
  if (id === 'town') {
    const p = planToWorld(-66, 3.6);
    return { ...p, yaw: planFrame(-66, 3.6).angle };
  }
  if (id === 'coast') {
    const road = roadNamed(roads, 'highway');
    const near = roads.nearest(300, 416, (r) => r === road)!;
    return poseOn(road, near.t, 1);
  }
  if (id === 'motorway' || id === 'mountain') {
    const road = roadNamed(roads, id === 'motorway' ? 'motorway' : 'pass');
    const [x, z] = id === 'motorway' ? [388, 196] : [-90, -1112];
    return poseOn(road, roads.nearest(x, z, (r) => r === road)!.t, 1);
  }
  if (id === 'forest') {
    // In among the trees, with the climb to the belvedere ahead.
    const road = roadNamed(roads, 'bosco');
    return poseOn(road, roads.nearest(880, -884, (r) => r === road)!.t, 1);
  }
  if (id === 'straight') {
    // Just past the bend, with nothing ahead but road.
    const p = onStraight(70);
    const road = roadNamed(roads, 'rettilineo');
    return poseOn(road, roads.nearest(p.x, p.z, (r) => r === road)!.t, 1);
  }
  if (id === 'airfield') {
    // On the apron, before the row of big aircraft.
    return { ...airfieldToWorld(-176, 32), yaw: HEADING };
  }
  if (id === 'island') {
    // Just off the quay, where the leap from the mainland ends.
    return poseOn(roadNamed(roads, 'isola'), 6, 1);
  }
  if (id === 'snow') {
    // Out of the tunnel, with the village and the lake ahead.
    const road = roadNamed(roads, 'neve');
    return poseOn(road, roads.nearest(LAKE.x + 96, -1050, (r) => r === road)!.t, 1);
  }
  const road = roadNamed(roads, 'cypress');
  return poseOn(road, 12, -1);
}

/** Where everybody lives, which is known long before the rest of the world is. */
export interface Settled {
  buildings: readonly Building[];
  towers: readonly Tower[];
  scatter: Pick<Scatter, 'farms' | 'homes'>;
}

/** What there is of it once the farms have found their places. */
export const settled = (farms: Scatter): Settled => ({
  buildings: generateBuildings(),
  towers: generateTowers(),
  scatter: farms,
});

/** Everything planned for the world that takes a while to work out, with each road by its number. */
export interface Plans {
  scatter: Scatter;
  dressing: Omit<Dressing, 'walls' | 'gantries'> & {
    walls: Numbered<Dressing['walls']>;
    gantries: Numbered<Dressing['gantries']>;
  };
  rails: Numbered<Rail[]>;
  medians: Numbered<Span[]>;
  noses: Nose[];
}
type Numbered<T extends { road: Road }[]> = (Omit<T[number], 'road'> & { road: number })[];

export class World implements DrivingWorld {
  readonly roads: RoadNetwork;
  readonly terrain: Terrain;
  readonly paint: GroundPaint;
  readonly buildings: Building[];
  readonly towers: readonly Tower[];
  readonly scatter: Scatter;
  readonly rails: Rail[];
  readonly noses: Nose[];
  readonly dressing: Dressing;
  smash: DrivingWorld['smash'] = null;
  readonly colliders: ColliderGrid;
  /** What the player has built. */
  readonly works: Works;
  movers: readonly Mover[] = [];
  /** Where a tunnel is walled, and where a barrier divides the carriageways. */
  readonly medians: Span[];
  private readonly plan: PlanPoint = { u: 0, v: 0 };
  private readonly foot: GroundSample = { y: 0, surface: Surface.Asphalt };
  private readonly land: LandInfo = { land: Land.Meadow, edge: 0, fu: 0, fv: 0, id: 0 };

  /** How far it goes. */
  get area(): { x0: number; x1: number; z0: number; z1: number } {
    return MAP;
  }

  protected constructor(
    roads: RoadNetwork,
    terrain: Terrain,
    paint: GroundPaint,
    readonly river: River,
    readonly sites: Sites,
    scatter: Scatter,
    plans?: Pick<World, 'rails' | 'medians' | 'noses' | 'dressing'> &
      Partial<Pick<World, 'buildings' | 'towers' | 'colliders'>>,
  ) {
    this.colliders = plans?.colliders ?? new ColliderGrid();
    this.works = new Works(this.colliders, (x, z, y) => this.footAt(x, z, y));
    this.scatter = scatter;
    this.roads = roads;
    this.terrain = terrain;
    this.paint = paint;
    this.buildings = plans?.buildings ?? generateBuildings();
    this.towers = plans?.towers ?? generateTowers();
    if (plans) {
      this.medians = plans.medians;
      this.rails = plans.rails;
      this.noses = plans.noses;
      this.dressing = plans.dressing;
      return;
    }
    this.medians = this.planMedians();
    this.rails = this.planRails();
    this.noses = this.planNoses();
    this.dressing = dress(terrain, roads, this.scatter, sites);
    this.placeColliders();
  }

  /** Generates the world in slices, yielding progress in [0, 1] between them. */
  static *generate(): Generator<number, World> {
    const roads = buildWays();
    yield 0.05;
    const terrain = new Terrain(roads);
    for (let row = 0; row < GRID_H; row += 32) {
      terrain.buildRows(row, row + 32);
      yield 0.05 + 0.3 * (row / GRID_H);
    }
    terrain.openTunnels();
    const river = new River(terrain);
    const sites = new Sites(terrain, roads);
    const farms = settleFarms(terrain, roads, sites);
    const paint = new GroundPaint(terrain, roads, sites, river);
    for (let row = 0; row < PAINT_H; row += 64) {
      paint.buildRows(row, row + 64);
      yield 0.35 + 0.5 * (row / PAINT_H);
    }
    return yield* World.populate(roads, terrain, paint, river, sites, farms);
  }

  /** Puts everything on finished land. The paint may still be wet. */
  static *populate(
    roads: RoadNetwork,
    terrain: Terrain,
    paint: GroundPaint,
    river: River,
    sites: Sites,
    farms: Scatter,
  ): Generator<number, World> {
    const scatter = generateScatter(farms, terrain, roads, sites, river);
    yield 0.9;
    return new World(roads, terrain, paint, river, sites, scatter);
  }

  /** What another thread needs to know to build this world without planning it all over again. */
  get plans(): Plans {
    const number = new Map(this.roads.roads.map((r, i) => [r, i]));
    const numbered = <T extends { road: Road }>(list: readonly T[]): (Omit<T, 'road'> & { road: number })[] =>
      list.map((o) => ({ ...o, road: number.get(o.road)! }));
    const { scatter, dressing, rails, medians, noses } = this;
    return {
      // Trees and pots are planted by the main thread.
      scatter: { ...scatter, trees: [], props: [] },
      dressing: { ...dressing, walls: numbered(dressing.walls), gantries: numbered(dressing.gantries) },
      rails: numbered(rails),
      medians: numbered(medians),
      noses,
    };
  }

  /**
   * The world as another thread has planned it, for building it but not for driving in: there are no
   * trees, the ground has no colour and nothing is solid.
   */
  static follow(plans: Plans, roads: RoadNetwork, terrain: Terrain, river: River, sites: Sites): World {
    const named = <T extends { road: number }>(list: readonly T[]): (Omit<T, 'road'> & { road: Road })[] =>
      list.map((o) => ({ ...o, road: roads.roads[o.road]! }));
    const { scatter, dressing, rails, medians, noses } = plans;
    return new World(
      roads,
      terrain,
      new GroundPaint(terrain, roads, sites, river, 0, 0),
      river,
      sites,
      scatter,
      {
        dressing: { ...dressing, walls: named(dressing.walls), gantries: named(dressing.gantries) },
        rails: named(rails),
        medians: named(medians),
        noses,
      },
    );
  }

  /** Generates the whole world synchronously (tests, tools). */
  static create(): World {
    const steps = World.generate();
    for (;;) {
      const next = steps.next();
      if (next.done) return next.value;
    }
  }

  ground(x: number, y: number, z: number, out: GroundSample): GroundSample {
    this.bare(x, y, z, out);
    out.built = false;
    const on = this.works.over(x, y, z);
    if (on && on.y > out.y) {
      out.y = on.y;
      out.surface = Surface.Asphalt;
      out.built = true;
    }
    return out;
  }

  /** What there is to build on: the highest ground or water at or under `y`. */
  footAt(x: number, z: number, y = 1e4): number {
    return Math.max(0.1, this.bare(x, y, z, this.foot).y, this.river.over(x, z));
  }

  /** As it is without anything the player has built. */
  bare(x: number, y: number, z: number, out: GroundSample): GroundSample {
    for (const d of DISTRICTS) {
      if (!d.around(x, z)) continue;
      const { u, v } = d.toPlan(x, z, this.plan);
      const s = d.classify(u, v);
      if (s === null) continue;
      out.surface = s;
      out.y = d.height(x, z) + surfaceLift(s);
      return out;
    }
    const dock = dockUnder(x, y, z);
    if (dock) {
      out.y = dock.y;
      out.surface = dock.wood ? Surface.Asphalt : Surface.Pavement;
      return out;
    }
    const low = this.terrain.height(x, z);
    const { paving } = this.terrain;
    const paved = paving.distance(x, z);
    const hold = paved < 0 ? paving.hold(x, y, z) : null;
    if (hold !== null) {
      out.y = hold;
      out.surface = Surface.Pavement;
      return out;
    }
    const hit = this.roadUnder(x, y, z, low);
    if (paved < 1 && !(hit && hit.dist - hit.road.half < 0.25)) {
      out.y = Math.max(low, paving.level(x, z) - 0.3 * smoothstep(0.1, 1, paved));
      out.surface = paved < 0.1 ? Surface.Asphalt : Surface.Dirt;
      return out;
    }
    if (hit) {
      const edge = hit.dist - hit.road.half;
      const tunnel = hit.road.isRoofed(hit.t);
      if (edge < 0.25 || tunnel || hit.road.isDeck(hit.t)) {
        out.y = hit.y;
        out.surface = hit.road.kind === 'trail' ? Surface.Dirt : Surface.Asphalt;
        return out;
      }
      // Dirt shoulder easing down to the verge.
      out.y = Math.max(low, hit.y - 0.3 * smoothstep(0.25, 1.5, edge));
      out.surface = Surface.Dirt;
      return out;
    }
    out.y = low;
    if (low < ICE && shoreOf(x, z) < 8) {
      out.y = ICE;
      out.surface = Surface.Ice;
    } else if (low < -0.15 || low < this.river.over(x, z) - 0.15) {
      out.surface = Surface.Water;
    } else if (low < 2) {
      out.surface = Surface.Sand;
    } else {
      const { land, edge } = landAt(x, z, this.land);
      const crop = CROPS.includes(land);
      out.surface = land === Land.Snow ? Surface.Snow : crop && edge > 3 ? Surface.Field : Surface.Grass;
      if (this.paint.worn(x, z) > 0.45) out.surface = Surface.Dirt;
    }
    return out;
  }

  /** The road surface a wheel at height `y` would land on, among roads that may pass over or under. */
  private roadUnder(x: number, y: number, z: number, low: number): RoadHit | null {
    let best: RoadHit | null = null;
    let bestEdge = 0;
    const hits = this.roads.levels(x, z);
    for (const h of hits) {
      const edge = h.dist - h.road.half;
      if (h.road.isTunnel(h.t)) {
        // Inside, nothing above matters; up on the hill, the tunnel does not.
        if (edge < 4 && y < h.y + TUNNEL_HEIGHT) return h;
        continue;
      }
      if (edge < 1.5 && h.road.isRoofed(h.t) && y < h.y + 4) return h;
      if (edge >= 1.5) continue;
      // Down below a deck.
      if (h.y - low >= DECK_CLEARANCE && y <= h.y - DECK_CLEARANCE) continue;
      // Wheels reach in under the parapet, and must find the deck there.
      if (edge >= DECK_LEDGE && h.road.isDeck(h.t)) continue;
      const step = best ? h.y - best.y : 0;
      // Of two that are no more than a step apart, the one that is closer; or else the upper one, unless
      // the wheel is still down on the lower.
      const upper = Math.abs(step) >= DECK_CLEARANCE || y > Math.max(h.y, best?.y ?? 0) - STEP / 2;
      if (!best || (Math.abs(step) < STEP ? edge < bestEdge : upper === step > 0)) {
        best = h;
        bestEdge = edge;
      }
    }
    return best ?? this.between(hits, x, y, z);
  }

  /** The paved wedge between two decks that part. */
  private between(hits: readonly RoadHit[], x: number, y: number, z: number): RoadHit | null {
    for (const a of hits) {
      const ea = a.dist - a.road.half;
      if (ea < 0 || ea > GORE_END || y <= a.y - DECK_CLEARANCE || !a.road.isDeck(a.t)) continue;
      for (const b of hits) {
        const eb = b.dist - b.road.half;
        if (b.road === a.road || eb < ea || ea + eb > GORE_END || Math.abs(a.y - b.y) > 0.6) continue;
        const [p, q] = [a.road.at(a.t), b.road.at(b.t)];
        // Between them, not off to one side of both.
        if ((p.x - x) * (q.x - x) + (p.z - z) * (q.z - z) < 0) return a;
      }
    }
    return null;
  }

  /** Height of whatever is overhead in a tunnel, or Infinity in the open. */
  ceiling(x: number, y: number, z: number): number {
    for (const h of this.roads.around(x, z)) {
      if (h.dist < h.road.half + 2 && h.road.isTunnel(h.t) && y < h.y + TUNNEL_HEIGHT + 2) {
        return h.y + tunnelRise(h.road, h.lat);
      }
    }
    return this.terrain.paving.roof(x, y, z);
  }

  spawn(id: SpawnId): Pose {
    return spawnPose(this.roads, id);
  }

  road(id: string): Road {
    return roadNamed(this.roads, id);
  }

  /** A pose in the right-hand lane, driving with (+1) or against (-1) the sample order. */
  poseOn(road: Road, t: number, ahead: 1 | -1): Pose {
    return poseOn(road, t, ahead);
  }

  /** Nearest sensible place to put a stuck or lost car. */
  recover(x: number, z: number, yaw: number, y?: number): Pose {
    const district = districtAt(x, z, this.plan);
    if (district) return onStreet(district, this.plan, yaw);
    // Widen the search until some road turns up.
    let best: RoadHit | null = null;
    let cost = Infinity;
    for (const h of this.roads.around(x, z)) {
      // Prefer the level the car was on to whatever passes over or under it.
      const c = Math.max(0, h.dist - h.road.half) + (y === undefined ? 0 : Math.abs(h.y - y) * 1.5);
      if (c <= cost) {
        cost = c;
        best = h;
      }
    }
    if (!best) {
      let bestDist = Infinity;
      for (const road of this.roads.roads) {
        for (let i = 0; i < road.n; i += 4) {
          const d = Math.hypot(road.x[i]! - x, road.z[i]! - z);
          if (d < bestDist) {
            bestDist = d;
            best = { road, t: i, lat: 0, dist: d, y: road.y[i]! };
          }
        }
      }
    }
    const { road, t } = best!;
    const p = road.at(t);
    const ahead = p.tx * Math.cos(yaw) + p.tz * Math.sin(yaw) >= 0 ? 1 : -1;
    return this.poseOn(road, clamp(t, 6, road.n - 7), ahead);
  }

  /**
   * The place on a road that somebody means who points at the map, for a waypoint. `slack` is how many
   * metres off their finger may be. Null if there is no road anywhere near.
   */
  onRoad(x: number, z: number, yaw: number, slack = 0): RoadPlace | null {
    const pose = this.recover(x, z, yaw);
    return Math.hypot(pose.x - x, pose.z - z) > FAR_OFF + slack ? null : { pose, name: '' };
  }

  private planMedians(): Span[] {
    return this.roads.roads
      .filter((r) => r.kind === 'motorway')
      .map((road) => {
        // Open at each end as far as the turn into the junction.
        const bend = (i: number): boolean => Math.abs(road.curvature[i]!) > 1 / 210;
        let from = 16;
        let to = road.n - 17;
        for (let i = 16; i < 90; i++) if (bend(i)) from = i + 4;
        for (let i = to; i > road.n - 90; i--) if (bend(i)) to = i - 4;
        return { road, from, to };
      });
  }

  /** Whether a position has left the playable area. */
  outOfBounds(x: number, y: number, z: number): boolean {
    if (x > BEYOND.x - 24 && z < BEYOND.z) return true;
    return x < MAP.x0 + 24 || x > MAP.x1 - 24 || Math.abs(z) > MAP.z1 - 24 || y < -1.3;
  }

  /** Whether whatever has left the playable area went into the water. */
  drowned(at: { x: number; y: number; z: number }): boolean {
    return at.y < 1;
  }

  /** Whether there is dry land to put a car on. */
  dry(x: number, z: number, y: number): boolean {
    return inMap(x, z) && y >= 0.4 && y >= this.river.over(x, z);
  }

  private near(road: Road, p: { x: number; y: number; z: number }, gap: number): boolean {
    const other = this.roads.beside(road, p.x, p.y, p.z);
    return other !== null && other.dist < other.road.half + gap;
  }

  /**
   * Whether a deck has neither kerb nor parapet on one side at a sample: because another road leaves it or
   * joins it there, or because the parapet of a higher one right beside it does for both.
   */
  opens(road: Road, t: number, side: 1 | -1): boolean {
    if (this.roads.gore(road, t, side)) return true;
    const p = road.offset(t, side * road.half);
    const other = this.roads.beside(road, p.x, p.y, p.z);
    if (other && other.y - p.y > 0.6 && other.dist < other.road.half + 2 * DECK_LEDGE) return true;
    // Never on another road, however narrow and wherever it lies.
    const q = road.offset(t, side * (road.half + 0.72));
    return this.roads
      .levels(q.x, q.z)
      .some((h) => h.road !== road && Math.abs(h.y - q.y) < 1.2 && h.dist < h.road.half + 0.3);
  }

  private planRails(): Rail[] {
    const rails: Rail[] = [];
    for (const road of this.roads.roads) {
      if (road.kind === 'trail') continue;
      for (const side of [1, -1] as const) {
        let from = -1;
        let bridge = false;
        const wants = (i: number): boolean => {
          const deckNear = road.isBridge(i - 1) || road.isBridge(i) || road.isBridge(i + 1);
          if (!deckNear && (i < 8 || i > road.n - 9)) return false;
          const p = road.offset(i, side * (road.half + 0.7));
          // Leave gaps where another road joins.
          if (deckNear ? this.opens(road, i, side) : this.near(road, p, 5)) return false;
          if (road.isTunnel(i) || this.sites.trackDistance(p.x, p.z) < 2.5) return false;
          if (deckNear) return true;
          if (road.id === 'cypress' || road.id === 'lago') return false;
          // Outside of a real bend, or a steep drop just past the verge.
          if (road.curvature[i]! * side < -0.0042) return true;
          const q = road.offset(i, side * (road.half + 11));
          return road.offset(i, 0).y - this.terrain.height(q.x, q.z) > 2.6;
        };
        for (let i = 0; i < road.n; i++) {
          const on = wants(i);
          const deck = road.isBridge(i);
          if (on && from < 0) {
            from = i;
            bridge = deck;
          } else if (from >= 0 && (!on || deck !== bridge)) {
            // Unless it runs on as another kind, stop short of whatever ended it.
            const to = on ? i : i - 1;
            if (to - from > 5 || (bridge && to > from)) rails.push({ road, side, from, to, bridge });
            from = on ? i : -1;
            bridge = deck;
          }
        }
      }
    }
    return rails;
  }

  /** Closes the end of one parapet to the start of another where a slip road leaves a deck or joins it. */
  private planNoses(): Nose[] {
    const noses: Nose[] = [];
    const ends = this.rails
      .filter((r) => r.bridge)
      .flatMap((r) =>
        [r.from, r.to].map((t, k) => {
          const p = r.road.offset(t, r.side * (r.road.half + 0.72));
          const out = k ? 1 : -1;
          return { road: r.road, x: p.x, y: p.y, z: p.z, ox: p.tx * out, oz: p.tz * out, used: false };
        }),
      );
    for (const a of ends) {
      if (a.used) continue;
      let best: (typeof ends)[number] | null = null;
      let least = GORE + 4;
      for (const b of ends) {
        if (b.road === a.road || b.used || Math.abs(a.y - b.y) > 0.8) continue;
        // Both have to look the same way.
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d >= least || d < 0.3 || a.ox * b.ox + a.oz * b.oz < 0.8) continue;
        // And nothing may be driven in between.
        const mid = this.roads.nearest((a.x + b.x) / 2, (a.z + b.z) / 2);
        if (mid && mid.dist < mid.road.half + 0.1) continue;
        least = d;
        best = b;
      }
      if (!best) continue;
      a.used = best.used = true;
      const b = best;
      const points = Array.from({ length: 9 }, (_, i) => {
        const t = i / 8;
        const bulge = Math.sin(t * Math.PI) * Math.min(1.1, least * 0.45);
        return {
          x: a.x + (b.x - a.x) * t + a.ox * bulge,
          y: a.y + (b.y - a.y) * t,
          z: a.z + (b.z - a.z) * t + a.oz * bulge,
        };
      });
      noses.push({ points });
    }
    return noses;
  }

  private placeColliders(): void {
    const grid = this.colliders;
    for (const { points } of this.noses) {
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1]!, points[i]!];
        const half = Math.hypot(b.x - a.x, b.z - a.z) / 2;
        const angle = Math.atan2(b.z - a.z, b.x - a.x);
        const [x, z] = [(a.x + b.x) / 2, (a.z + b.z) / 2];
        grid.add(boxCollider(x, z, half + 0.05, 0.14, angle, a.y - 0.6, a.y + 1.1, false));
      }
    }
    for (const b of [...this.buildings, ...this.scatter.farms, ...this.scatter.homes.houses]) {
      grid.add(boxCollider(b.x, b.z, b.width / 2, b.depth / 2, b.angle, b.base - 3, b.base + b.height + 1.5));
    }

    for (const t of this.towers) {
      // The lowest box is the widest, and the only one a car can meet.
      const foot = t.tiers[0]!;
      const { x1: hx, z1: hz } = foot;
      grid.add(boxCollider(t.x, t.z, hx, hz, t.angle, t.base - 3, t.base + t.top));
    }
    for (const y of this.scatter.homes.yards) {
      if (y.kind === 'hedge') grid.add(boxCollider(y.x, y.z, y.hx, y.hz, y.angle, y.y - 1, y.y + 1.2, false));
      if (y.kind === 'pool') grid.add(boxCollider(y.x, y.z, y.hx, y.hz, y.angle, y.y - 1, y.y + 0.5, false));
    }
    for (const p of SIGNAL_POSTS) grid.add(circleCollider(p.x, p.z, 0.14, p.y - 1, p.y + 5));
    const o = CENTRE.spot(OBELISK.u, OBELISK.v);
    grid.add(boxCollider(o.x, o.z, 2.6, 2.6, o.angle, o.y - 1, o.y + 18));

    const c = planToWorld(CHURCH.u, CHURCH.v);
    const cy = townHeight(c.x, c.z);
    const church = planFrame(CHURCH.u, CHURCH.v);
    grid.add(boxCollider(c.x, c.z, CHURCH.width / 2, CHURCH.depth / 2, church.angle, cy - 1, cy + 15));
    const f = planToWorld(FOUNTAIN.u, FOUNTAIN.v);
    grid.add(circleCollider(f.x, f.z, 3.7, cy - 2, cy + 3));

    const s = this.scatter;
    for (const [i, t] of s.trees.entries()) {
      if (t.kind === 'bush' || t.kind === 'vine' || t.kind === 'oleander') continue;
      const r = t.kind === 'cypress' ? 0.42 : t.kind === 'oak' ? 0.55 : t.kind === 'citrus' ? 0.2 : 0.32;
      grid.add(fellable(circleCollider(t.x, t.z, r * t.scale, t.y - 1, t.y + 5), i));
    }
    for (const [i, l] of s.lamps.entries()) {
      grid.add(breakable(circleCollider(l.x, l.z, 0.13, l.y - 1, l.y + 5), 'lamp', i));
    }
    for (const [i, p] of s.poles.entries()) {
      grid.add(breakable(circleCollider(p.x, p.z, 0.17, p.y - 1, p.y + 8), 'pole', i));
    }
    for (const [i, p] of s.parasols.entries()) {
      grid.add(breakable(circleCollider(p.x, p.z, 0.08, p.y - 1, p.y + 2), 'parasol', i));
    }
    for (const [i, g] of s.signs.entries()) {
      grid.add(breakable(circleCollider(g.x, g.z, 0.1, g.y - 1, g.y + 3), 'sign', i));
    }
    for (const [i, b] of s.bales.entries()) {
      grid.add(breakable(circleCollider(b.x, b.z, 0.85, b.y - 1, b.y + 1.6), 'bale', i));
    }
    for (const [i, b] of s.benches.entries()) {
      grid.add(breakable(boxCollider(b.x, b.z, 0.95, 0.32, b.angle, b.y - 1, b.y + 1, false), 'bench', i));
    }
    for (const p of s.cars) {
      grid.add(boxCollider(p.x, p.z, 2.05, 0.84, p.yaw, p.y - 1, p.y + 1.4, false));
    }
    for (const r of this.rails) {
      for (let i = r.from; i < r.to; i++) {
        const lat = r.side * (r.road.half + 0.72);
        const a = r.road.offset(i, lat);
        const b = r.road.offset(i + 1, lat);
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        const y = (a.y + b.y) / 2;
        grid.add(
          boxCollider(
            (a.x + b.x) / 2,
            (a.z + b.z) / 2,
            len / 2 + 0.06,
            0.12,
            Math.atan2(b.z - a.z, b.x - a.x),
            y - 0.6,
            y + 1.1,
            false,
          ),
        );
      }
    }
    const d = this.dressing;
    for (const b of d.beach) {
      if (b.kind === 'hut') grid.add(boxCollider(b.x, b.z, 1.1, 1.1, b.angle, b.y - 1, b.y + 2.6));
      else if (b.kind === 'boat') grid.add(boxCollider(b.x, b.z, 2, 0.7, b.angle, b.y - 1, b.y + 0.9, false));
      else if (b.kind === 'jetty') grid.add(boxCollider(b.x, b.z + 13, 1.2, 13, 0, b.y - 4, b.y + 1, false));
      else if (b.kind === 'parasol') grid.add(circleCollider(b.x, b.z, 0.07, b.y - 1, b.y + 2));
    }
    for (const l of d.litter) {
      if (l.kind === 1) grid.add(circleCollider(l.x, l.z, 0.38 * l.k, l.y - 1, l.y + 0.6));
    }
    for (const g of d.gantries) {
      const p = g.road.offset(g.t, g.ahead * (g.road.half + 1.6));
      grid.add(circleCollider(p.x, p.z, 0.3, p.y - 1, p.y + 7));
    }
    for (const [r, run] of d.fences.entries()) {
      for (let i = 1; i < run.length; i++) {
        const a = run[i - 1]!;
        const b = run[i]!;
        const angle = Math.atan2(b.z - a.z, b.x - a.x);
        const half = Math.hypot(b.x - a.x, b.z - a.z) / 2;
        const y = (a.y + b.y) / 2;
        const [x, z] = [(a.x + b.x) / 2, (a.z + b.z) / 2];
        const rail = boxCollider(x, z, half, 0.1, angle, y - 1, y + 1, false);
        grid.add(breakable(rail, 'fence', fenceIndex(r, i)));
      }
    }
    for (const [i, p] of d.scooters.entries()) {
      grid.add(breakable(boxCollider(p.x, p.z, 0.8, 0.2, p.yaw, p.y - 1, p.y + 1, false), 'scooter', i));
    }
    for (const [i, p] of d.planters.entries()) {
      grid.add(breakable(circleCollider(p.x, p.z, 0.44, p.y - 1, p.y + 1.4), 'planter', i));
    }
    for (const [i, p] of d.stalls.entries()) {
      grid.add(breakable(boxCollider(p.x, p.z, 1.35, 0.7, p.angle, p.y - 1, p.y + 2, false), 'stall', i));
    }
    for (const b of d.boulders) {
      if (b.r > 0.45) grid.add(circleCollider(b.x, b.z, b.r * 0.85, b.y - 1, b.y + b.r));
    }
    for (const w of d.walls) {
      for (let i = w.from; i < w.to; i++) {
        const a = w.road.offset(i, w.lat);
        const b = w.road.offset(i + 1, w.lat);
        const y = this.terrain.height((a.x + b.x) / 2, (a.z + b.z) / 2);
        const half = Math.hypot(b.x - a.x, b.z - a.z) / 2 + 0.06;
        const angle = Math.atan2(b.z - a.z, b.x - a.x);
        grid.add(boxCollider((a.x + b.x) / 2, (a.z + b.z) / 2, half, 0.24, angle, y - 1, y + 0.9, false));
      }
    }
    for (const m of this.medians) {
      for (let i = m.from; i < m.to; i++) this.addStrip(m.road, i, 0, 0.24, 1.0, false);
    }
    // Tunnel walls, thick enough that nothing slips through at speed.
    for (const road of this.roads.roads) {
      for (let i = 0; i < road.n - 1; i++) {
        if (!road.isTunnel(i) && !road.isTunnel(i + 1)) continue;
        for (const side of [-1, 1]) this.addStrip(road, i, side * (road.half + 2.3), 1.5, 8, true);
      }
    }
    for (const c of landmarkColliders(this.sites, this.terrain)) grid.add(c);
    for (const c of dockColliders()) grid.add(c);
    // Bridge piers.
    for (const p of this.bridgePiers()) {
      grid.add(boxCollider(p.x, p.z, 0.9, p.half * 0.72, p.angle, p.bottom, p.top - 0.5));
    }
  }

  /** One segment of something solid running along a road. */
  private addStrip(road: Road, i: number, lat: number, half: number, tall: number, solid: boolean): void {
    const a = road.offset(i, lat);
    const b = road.offset(i + 1, lat);
    const y = (a.y + b.y) / 2;
    this.colliders.add(
      boxCollider(
        (a.x + b.x) / 2,
        (a.z + b.z) / 2,
        Math.hypot(b.x - a.x, b.z - a.z) / 2 + 0.06,
        half,
        Math.atan2(b.z - a.z, b.x - a.x),
        y - 1,
        y + tall,
        solid,
      ),
    );
  }

  /** Whether columns under a deck at sample `t` would stand clear of every other road. */
  private pierFits(road: Road, t: number): boolean {
    for (const lat of [-0.62, 0, 0.62]) {
      const p = road.offset(t, lat * road.half);
      for (const h of this.roads.around(p.x, p.z)) {
        if (h.road !== road && h.y < p.y + 1.5 && h.dist < h.road.half + 2.4) return false;
      }
    }
    return true;
  }

  bridgePiers(): { x: number; z: number; angle: number; half: number; bottom: number; top: number }[] {
    const out = [];
    for (const road of this.roads.roads) {
      for (let i = 0; i < road.n;) {
        if (!road.isBridge(i)) {
          i++;
          continue;
        }
        let j = i;
        while (j < road.n && road.isBridge(j)) j++;
        const spans = Math.max(1, Math.round((j - i) / (road.half > 9 ? 8 : 6)));
        for (let k = 0; k <= spans; k++) {
          let t = i + ((j - i) * k) / spans;
          for (let d = 0; d < 7 && !this.pierFits(road, t); d++) {
            t = clamp(i + ((j - i) * k) / spans + (d % 2 ? -1 : 1) * Math.ceil((d + 1) / 2), i, j);
          }
          if (!this.pierFits(road, t)) continue;
          const p = road.at(t);
          const bottom = this.terrain.height(p.x, p.z) - 2;
          if (p.y - bottom < 3.4) continue;
          const angle = Math.atan2(p.tz, p.tx);
          out.push({ x: p.x, z: p.z, angle, half: road.half, bottom, top: p.y - 0.9 });
        }
        i = j;
      }
    }
    return out;
  }
}
