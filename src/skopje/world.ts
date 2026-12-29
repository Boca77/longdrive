/** Skopje as wheels, feet and cameras know it: only as much of it as has been loaded round about. */
import { CITY, SKOPJE } from './where';
import { clamp } from '../core/math';
import { boxCollider, circleCollider, type Collider, ColliderGrid } from '../world/colliders';
import type { Dressing } from '../world/dressing';
import type { GroundPaint } from '../world/paint';
import type { River } from '../world/river';
import { RoadNetwork } from '../world/roads';
import type { Scatter } from '../world/scatter';
import type { Sites } from '../world/sites';
import type { SignalPost } from '../world/signals';
import { Surface } from '../world/surfaces';
import type { Terrain } from '../world/terrain';
import { breakable, fellable } from '../world/things';
import type { SpawnId } from '../world/which';
import { FAR_OFF, type GroundSample, type Pose, type RoadPlace, World } from '../world/world';
import { Decks, layOf } from './deck';
import { latin } from './latin';
import { AREA, type Edge, Lay, LIFT, type Lie, TILE, TILES_X, TILES_Z, Way } from './lie';
import { GROWN, PAVED } from './look';
import type { Batch, ModelKind } from './plant';
import { isLamp } from './models';
import { isCar } from './parked';
import { BAY_FROM } from './bay';
import { FROM } from './places';
import { workshops } from './shops';
import { LAID, Land, LAND_ROW } from './tile';

/** What a car rolls on, by what lies there. */
const PAVING: readonly Surface[] = [
  Surface.Grass,
  Surface.Asphalt,
  Surface.Pavement,
  Surface.Plaza,
  Surface.Asphalt,
  Surface.Dirt,
  Surface.Grass,
  Surface.Dirt,
  Surface.Dirt,
  Surface.Water,
];
/** And what the land is like where nothing does. */
const GROUND: Partial<Record<number, Surface>> = {
  [Land.Field]: Surface.Field,
  [Land.Bare]: Surface.Dirt,
  [Land.Concrete]: Surface.Pavement,
  [Land.Court]: Surface.Pavement,
  [Land.Sand]: Surface.Sand,
};

/** Numbers of the squares, west to east and then north to south. */
export const squareAt = (x: number, z: number): number =>
  clamp(Math.floor((z - AREA.z0) / TILE), 0, TILES_Z - 1) * TILES_X +
  clamp(Math.floor((x - AREA.x0) / TILE), 0, TILES_X - 1);

/** Solid things that come and go with the squares they stand in. */
export class CityColliders extends ColliderGrid {
  private readonly parts = new Map<
    string,
    { grid: ColliderGrid; x0: number; x1: number; z0: number; z1: number }
  >();

  put(name: string, all: readonly Collider[]): void {
    const grid = new ColliderGrid();
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const c of all) {
      grid.add(c);
      const r = Math.hypot(c.hx, c.hz);
      x0 = Math.min(x0, c.x - r);
      x1 = Math.max(x1, c.x + r);
      z0 = Math.min(z0, c.z - r);
      z1 = Math.max(z1, c.z + r);
    }
    this.parts.set(name, { grid, x0, x1, z0, z1 });
  }

  drop(name: string): void {
    this.parts.delete(name);
  }

  override query(x: number, z: number, r: number, visit: (c: Collider) => void): void {
    super.query(x, z, r, visit);
    for (const p of this.parts.values()) {
      if (x + r > p.x0 && x - r < p.x1 && z + r > p.z0 && z - r < p.z1) p.grid.query(x, z, r, visit);
    }
  }
}

/** A thing in a square that can be knocked over. */
export interface Loose {
  square: number;
  kind: ModelKind;
  i: number;
}

/** Something that stands somewhere, and which way it is turned. */
export interface Standing {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** What is known of the ground of a square close by. */
interface Floor {
  laid: Uint8Array;
  land: Uint8Array;
}

const HASH = 64;
const key = (x: number, z: number): number =>
  (Math.floor(x / HASH) + 512) * 1024 + Math.floor(z / HASH) + 512;

/** A place on a street. */
export interface OnStreet {
  edge: Edge;
  /** The point it lies after, and how far on to the next. */
  i: number;
  t: number;
  dist: number;
}

const homes = { houses: [], yards: [] } as unknown as Scatter['homes'];
const nothing = (): Scatter => ({
  trees: [],
  props: [],
  lamps: [],
  cars: [],
  poles: [],
  laundry: [],
  bales: [],
  parasols: [],
  benches: [],
  signs: [],
  farms: [],
  homes,
});

export class SkopjeWorld extends World {
  readonly decks: Decks;
  private readonly floors = new Map<number, Floor>();
  /** By their numbers in `scatter`. */
  private readonly loose = new Map<number, Loose>();
  /** Their numbers, by square. */
  private readonly own = new Map<number, number[]>();
  private readonly streets = new Map<number, [Edge, number][]>();
  /** Bus shelters, by the squares they stand in. */
  readonly stops = new Map<number, Standing[]>();
  private readonly city: CityColliders;
  private count = 0;

  constructor(readonly lie: Lie) {
    const city = new CityColliders();
    // Paint, water and land are asked for by name in a few places. All else is overridden below.
    const paint = {
      colorAt: (x: number, z: number) => this.colorAt(x, z),
      sample: (x: number, z: number) => this.growth(x, z),
      worn: () => 0,
    } as unknown as GroundPaint;
    const river = { over: (x: number, z: number) => this.waterAt(x, z) } as unknown as River;
    const terrain = {
      height: (x: number, z: number) => lie.height(x, z),
      slope: (x: number, z: number) => Math.hypot(...lie.slope(x, z)),
      paving: { slabs: [], distance: () => Infinity, roof: () => Infinity },
    } as unknown as Terrain;
    const sites = {
      places: [],
      workshops: workshops(lie),
      tracks: [],
      of: () => [],
      taken: () => false,
    } as unknown as Sites;
    const dressing: Dressing = {
      arches: [],
      bunting: [],
      scooters: [],
      planters: [],
      stalls: [],
      manholes: [],
      pigeons: [],
      boulders: [],
      walls: [],
      balloons: [],
      masts: [],
      gantries: [],
      litter: [],
      fences: [],
      beach: [],
    };
    super(new RoadNetwork([]), terrain, paint, river, sites, nothing(), {
      medians: [],
      rails: [],
      noses: [],
      dressing,
      buildings: [],
      towers: [],
      colliders: city,
    });
    this.city = city;
    this.decks = new Decks(lie);
    for (const e of lie.edges) {
      if (e.way > Way.Service) continue;
      for (let i = 0; i + 3 < e.line.length; i += 2) {
        const [ax, az, bx, bz] = [e.line[i]!, e.line[i + 1]!, e.line[i + 2]!, e.line[i + 3]!];
        const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (HASH / 2)) + 1;
        const seen = new Set<number>();
        for (let k = 0; k <= n; k++) seen.add(key(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n));
        for (const k of seen) {
          const list = this.streets.get(k);
          if (list) list.push([e, i / 2]);
          else this.streets.set(k, [[e, i / 2]]);
        }
      }
    }
  }

  override get area(): typeof AREA {
    return AREA;
  }

  // --- Squares coming and going --------------------------------------------------------------

  /** Lays the ground of a square. */
  lay(square: number, floor: Floor, hard: Float32Array): void {
    this.floors.set(square, floor);
    this.city.put(`skin ${square}`, blocks(hard));
  }

  lift(square: number): void {
    this.floors.delete(square);
    this.city.drop(`skin ${square}`);
  }

  /** Whether the ground of a square and all that stands there is known. */
  settled(square: number): boolean {
    return this.floors.has(square) && this.stops.has(square);
  }

  /** Makes everything in a square solid. */
  settle(square: number, hard: Float32Array, plants: readonly Batch[]): void {
    this.city.put(`body ${square}`, [...blocks(hard), ...this.solids(square, plants)]);
  }

  /** What of all that stands about in a square one can run into. */
  solids(square: number, plants: readonly Batch[]): Collider[] {
    const all: Collider[] = [];
    const stops: Standing[] = [];
    this.stops.set(square, stops);
    const own: number[] = [];
    this.own.set(square, own);
    const { trees, lamps, benches } = this.scatter;
    for (const b of plants) {
      const m = b.matrices;
      for (let i = 0; i * 16 < m.length; i++) {
        const o = i * 16;
        const [x, y, z] = [m[o + 12]!, m[o + 13]!, m[o + 14]!];
        const yaw = -Math.atan2(-m[o + 2]!, m[o]!);
        const place = (): number => {
          this.loose.set(this.count, { square, kind: b.kind as ModelKind, i });
          own.push(this.count);
          return this.count++;
        };
        if (b.kind === 'pole') {
          // Of concrete: it stays where it is.
          all.push(circleCollider(x, z, 0.17, y - 1, y + 8));
        } else if (b.kind === 'container') all.push(boxCollider(x, z, 0.68, 0.5, yaw, y - 1, y + 1.3, false));
        else if (isLamp(b.kind)) {
          const id = place();
          lamps[id] = { x, y, z } as Scatter['lamps'][number];
          all.push(breakable(circleCollider(x, z, 0.13, y - 1, y + 5), 'lamp', id));
        } else if (b.kind === 'bench') {
          const id = place();
          benches[id] = { x, y, z, angle: yaw } as Scatter['benches'][number];
          all.push(breakable(boxCollider(x, z, 0.95, 0.32, yaw, y - 1, y + 1, false), 'bench', id));
        } else if (isCar(b.kind)) all.push(boxCollider(x, z, 2.05, 0.84, yaw, y - 1, y + 1.4, false));
        else if (b.kind === 'stop') {
          const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
          all.push(boxCollider(x - s * 0.59, z + c * 0.59, 2, 0.1, yaw, y - 1, y + 2.5, false));
          stops.push({ x, y, z, yaw });
        } else if (b.kind === 'tap') all.push(circleCollider(x, z, 0.28, y - 1, y + 1.1));
        else if (b.kind === 'bollard') all.push(circleCollider(x, z, 0.1, y - 1, y + 0.85));
        else if (b.kind === 'bin') all.push(circleCollider(x, z, 0.27, y - 1, y + 0.9));
        else if (b.kind !== 'bush' && b.kind !== 'vine' && b.kind !== 'oleander') {
          const scale = Math.hypot(m[o]!, m[o + 2]!);
          const r = b.kind === 'cypress' ? 0.42 : b.kind === 'oak' ? 0.55 : 0.32;
          const id = place();
          trees[id] = { x, y, z, scale } as Scatter['trees'][number];
          all.push(fellable(circleCollider(x, z, r * scale, y - 1, y + 5), id));
        }
      }
    }
    return all;
  }

  unsettle(square: number): void {
    this.city.drop(`body ${square}`);
    this.stops.delete(square);
    const { trees, lamps, benches } = this.scatter;
    for (const id of this.own.get(square) ?? []) {
      this.loose.delete(id);
      for (const list of [trees, lamps, benches]) delete list[id];
    }
    this.own.delete(square);
  }

  /** Puts up the traffic lights, which stay where they are. */
  post(all: readonly SignalPost[]): void {
    for (const p of all) this.city.add(circleCollider(p.x, p.z, 0.14, p.y - 1, p.y + 5));
  }

  /** What stands behind a number in `scatter`. */
  looseAt(id: number): Loose | undefined {
    return this.loose.get(id);
  }

  // --- The ground ----------------------------------------------------------------------------

  /** What lies at a place, and what the land there is like. */
  private at(x: number, z: number): { lay: number; land: number } | null {
    const floor = this.floors.get(squareAt(x, z));
    if (!floor || !this.lie.inside(x, z)) return null;
    const u = (x - AREA.x0) % TILE;
    const v = (z - AREA.z0) % TILE;
    return {
      lay: floor.laid[Math.floor(v * 2) * LAID + Math.floor(u * 2)]!,
      land: floor.land[Math.floor(v / 4) * LAND_ROW + Math.floor(u / 4)]!,
    };
  }

  /** What lies on `n` by `n` dots of half a metre from there on; false if some of it is not known yet. */
  laidOver(x0: number, z0: number, n: number, out: Uint8Array): boolean {
    let whole = true;
    out.fill(Lay.None);
    for (let j = 0; j < n; j++) {
      const z = z0 + (j + 0.5) / 2;
      for (let i = 0; i < n;) {
        const x = x0 + (i + 0.5) / 2;
        const u = Math.floor((x - AREA.x0) * 2);
        // As far as the square goes.
        const m = Math.min(n - i, LAID - (((u % LAID) + LAID) % LAID));
        const floor = this.lie.inside(x, z) && this.floors.get(squareAt(x, z));
        if (floor) {
          const from = (Math.floor((z - AREA.z0) * 2) % LAID) * LAID + (u % LAID);
          out.set(floor.laid.subarray(from, from + m), j * n + i);
        } else if (this.lie.inside(x, z)) whole = false;
        i += m;
      }
    }
    return whole;
  }

  /** The highest deck a place lies under, or that lies on the ground there, and how high the ground is. */
  deckOver(x: number, z: number): { y: number; h: number } | null {
    // How high the land is takes longer to find out, and most places have no deck at all.
    if (!this.decks.over(x, 1e4, z)) return null;
    const h = this.lie.height(x, z);
    const deck = this.decks.over(x, h + 14, z);
    return deck && { y: deck.y, h };
  }

  layAt(x: number, z: number): number {
    return this.at(x, z)?.lay ?? Lay.None;
  }

  landAt(x: number, z: number): number {
    return this.at(x, z)?.land ?? Land.Meadow;
  }

  private waterAt(x: number, z: number): number {
    return this.layAt(x, z) === Lay.Water ? this.lie.level(x, z) : -Infinity;
  }

  private colorAt(x: number, z: number): { r: number; g: number; b: number } {
    const on = this.at(x, z);
    const c = !on ? GROWN[0]![0] : on.lay ? PAVED[on.lay]! : (GROWN[on.land] ?? GROWN[0]!)[0];
    return { r: c >> 16, g: (c >> 8) & 255, b: c & 255 };
  }

  /** How much there is that tyres can tear up and wind can stir. */
  private growth(x: number, z: number): { tall: number; tuft: number; flower: number } {
    const on = this.at(x, z);
    const wild = !!on && !on.lay;
    const tall = !wild
      ? 0
      : on.land === Land.Field
        ? 0.8
        : on.land === Land.Meadow
          ? 0.5
          : on.land === Land.Scrub
            ? 0.4
            : 0;
    return { tall, tuft: wild ? 0.4 : 0, flower: 0 };
  }

  override bare(x: number, y: number, z: number, out: GroundSample): GroundSample {
    const low = this.lie.height(x, z);
    const deck = this.decks.over(x, y, z, 0.25);
    // Just past its ends the ground counts, if that is not far below.
    if (deck && deck.y > low - 0.4 && !(deck.beyond && low > deck.y - 0.4)) {
      out.y = deck.y;
      out.surface = PAVING[layOf(deck.run)]!;
      return out;
    }
    const on = this.at(x, z);
    out.y = low + (on ? LIFT[on.lay]! : 0);
    out.surface = !on ? Surface.Grass : on.lay ? PAVING[on.lay]! : (GROUND[on.land] ?? Surface.Grass);
    return out;
  }

  override ceiling(x: number, y: number, z: number): number {
    return this.decks.under(x, y + 0.5, z);
  }

  override outOfBounds(x: number, y: number, z: number): boolean {
    return !this.lie.inside(x, z, 40) || y < this.waterAt(x, z) - 0.9;
  }

  override drowned(at: { x: number; y: number; z: number }): boolean {
    return at.y < this.waterAt(at.x, at.z) - 0.2;
  }

  override dry(x: number, z: number, y: number): boolean {
    return this.lie.inside(x, z, 60) && y >= this.waterAt(x, z);
  }

  // --- Streets -------------------------------------------------------------------------------

  /** The nearest street to a place, among those that count. */
  street(x: number, z: number, counts: (e: Edge) => boolean = () => true, reach = 1200): OnStreet | null {
    let best: OnStreet | null = null;
    for (let ring = 0; ring * HASH < reach; ring++) {
      if (best && best.dist < (ring - 1) * HASH) break;
      for (let i = -ring; i <= ring; i++) {
        for (let j = -ring; j <= ring; j += Math.abs(i) === ring ? 1 : Math.max(1, 2 * ring)) {
          for (const [edge, k] of this.streets.get(key(x + i * HASH, z + j * HASH)) ?? []) {
            if (!counts(edge)) continue;
            const l = edge.line;
            const [ax, az] = [l[k * 2]!, l[k * 2 + 1]!];
            const [dx, dz] = [l[k * 2 + 2]! - ax, l[k * 2 + 3]! - az];
            const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
            const dist = Math.hypot(x - ax - dx * t, z - az - dz * t);
            if (!best || dist < best.dist) best = { edge, i: k, t, dist };
          }
        }
      }
    }
    return best;
  }

  /** Every street that comes within about so many metres of a place. */
  streetsAbout(x: number, z: number, reach: number): Set<Edge> {
    const out = new Set<Edge>();
    const n = Math.ceil(reach / HASH);
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++)
        for (const [edge] of this.streets.get(key(x + i * HASH, z + j * HASH)) ?? []) out.add(edge);
    return out;
  }

  /** Height of a street at a place, `t` of the way from one of its points to the next. */
  streetHeight(e: Edge, i: number, t: number, x: number, z: number): number {
    const [a, b] = [e.deck?.[i] ?? NaN, e.deck?.[i + 1] ?? NaN];
    const deck = a + (b - a) * t;
    return Number.isNaN(deck) ? this.lie.height(x, z) + LIFT[Lay.Road] : deck;
  }

  /** In the lane that goes the way one is facing, or the only way there is. */
  private onto(s: OnStreet, yaw: number): Pose {
    const { edge, i, t } = s;
    const l = edge.line;
    const [ax, az] = [l[i * 2]!, l[i * 2 + 1]!];
    const [dx, dz] = [l[i * 2 + 2]! - ax, l[i * 2 + 3]! - az];
    const long = Math.hypot(dx, dz) || 1;
    const ahead = edge.oneway || dx * Math.cos(yaw) + dz * Math.sin(yaw) >= 0 ? 1 : -1;
    const [tx, tz] = [(dx / long) * ahead, (dz / long) * ahead];
    const lanes = Math.max(1, edge.lanes[0] + edge.lanes[1]);
    // The lane next to the kerb where there are several, but not where cars are parked.
    const right = edge.oneway ? (lanes > 1 ? edge.width / 4 : 0) : edge.width / 4;
    const x = ax + dx * t - tz * right;
    const z = az + dz * t + tx * right;
    return { x, y: this.streetHeight(edge, i, t, x, z) + 1, z, yaw: Math.atan2(tz, tx) };
  }

  override spawn(id: SpawnId): Pose {
    if (CITY.picked) {
      const { starts } = CITY.picked;
      const s = starts.find((o) => o.id === id) ?? starts[0]!;
      return this.recover(s.x, s.z, s.yaw);
    }
    const from = SKOPJE
      ? (FROM[id as keyof typeof FROM] ?? FROM.square)
      : (BAY_FROM[id as keyof typeof BAY_FROM] ?? BAY_FROM.union);
    if (from.free) return { x: from.x, z: from.z, y: this.lie.height(from.x, from.z) + 1.2, yaw: from.yaw };
    return this.recover(from.x, from.z, from.yaw);
  }

  override onRoad(x: number, z: number, yaw: number, slack = 0): RoadPlace | null {
    if (!this.lie.inside(x, z, 60)) return null;
    const drives = (e: Edge): boolean => e.way <= Way.Service;
    // A finger is wider than a lane, so what lies under it is more likely the larger street.
    const main = slack ? this.street(x, z, (e) => e.way <= Way.Tertiary, slack + HASH) : null;
    const any = this.street(x, z, drives, FAR_OFF + slack);
    const s = main && main.dist <= slack ? main : any;
    if (!s || s.dist > FAR_OFF + slack) return null;
    const pose = this.onto(s, yaw);
    // Nobody wants to look at the end of a blind alley.
    const blind = !s.edge.oneway && this.stuck(s.edge, pose);
    return { pose: blind ? this.onto(s, pose.yaw + Math.PI) : pose, name: latin(s.edge.name) };
  }

  /** Whether a street ends a little way ahead, with nothing going on from there. */
  private stuck(e: Edge, at: Pose): boolean {
    if (!this.arms.size)
      for (const f of this.lie.edges)
        if (f.way <= Way.Service) for (const n of [f.a, f.b]) this.arms.set(n, (this.arms.get(n) ?? 0) + 1);
    const l = e.line;
    const m = l.length;
    const ends = [
      [e.a, l[0]!, l[1]!, l[2]!, l[3]!],
      [e.b, l[m - 2]!, l[m - 1]!, l[m - 4]!, l[m - 3]!],
    ] as const;
    return ends.some(
      ([n, x, z, px, pz]) =>
        this.arms.get(n) === 1 &&
        Math.hypot(x - at.x, z - at.z) < 35 &&
        (x - px) * Math.cos(at.yaw) + (z - pz) * Math.sin(at.yaw) > 0,
    );
  }

  /** How many streets meet at each place where some do. */
  private readonly arms = new Map<number, number>();

  override recover(x: number, z: number, yaw: number, y?: number): Pose {
    const { x0, x1, z0, z1 } = AREA;
    const [px, pz] = [clamp(x, x0 + 150, x1 - 150), clamp(z, z0 + 150, z1 - 150)];
    const wide = (e: Edge): boolean => e.way <= Way.Living && e.width >= 4 && !e.unpaved;
    const main = this.street(px, pz, wide, 500) ?? this.street(px, pz) ?? this.street(0, 300)!;
    const pose = this.onto(main, yaw);
    // On the same level if it can be, where one street crosses another.
    if (y !== undefined && Math.abs(pose.y! - 1 - y) > 3) {
      const level = this.street(px, pz, (e) => wide(e) && e !== main.edge, 500);
      if (level && level.dist < main.dist + 40) {
        const other = this.onto(level, yaw);
        if (Math.abs(other.y! - 1 - y) < Math.abs(pose.y! - 1 - y)) return other;
      }
    }
    return pose;
  }
}

/** See `Yard.hard`. */
function blocks(hard: Float32Array): Collider[] {
  const out: Collider[] = [];
  for (let i = 0; i + 7 < hard.length; i += 8) {
    const [x, z, hx, hz, angle, y0, y1, solid] = hard.subarray(i, i + 8) as unknown as number[];
    out.push(boxCollider(x!, z!, hx!, hz!, angle!, y0!, y1!, solid === 1));
  }
  return out;
}
