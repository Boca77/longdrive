import { clamp, smoothstep } from '../core/math';
import { boxCollider, circleCollider, ColliderGrid, type Mover } from './colliders';
import { dress, type Dressing } from './dressing';
import { Land, landAt, type LandInfo } from './land';
import { landmarkColliders } from './landmarks';
import { MAP_HALF } from './nature';
import { GroundPaint, PAINT_SIZE } from './paint';
import { River } from './river';
import { buildRoads, type Road, type RoadHit, type RoadNetwork } from './roads';
import { CHURCH, FOUNTAIN, generateScatter, type Scatter } from './scatter';
import { Sites } from './sites';
import { Surface } from './surfaces';
import { GRID_SIZE, Terrain } from './terrain';
import {
  type Building,
  classifyPlan,
  generateBuildings,
  type PlanPoint,
  planFrame,
  planToWorld,
  surfaceLift,
  TOWN,
  townHeight,
  worldToPlan,
} from './town';

export interface GroundSample {
  y: number;
  surface: Surface;
}

/** Everything the car simulation needs to know about the world. */
export interface DrivingWorld {
  ground(x: number, y: number, z: number, out: GroundSample): GroundSample;
  colliders: ColliderGrid;
  /** Things that move about and can be bumped into. */
  movers: readonly Mover[];
}

export interface Pose {
  x: number;
  z: number;
  /** Just above the surface meant, where there may be others over it. */
  y?: number;
  yaw: number;
}

/** A continuous run of guard rail on one side of a road, in sample indices. */
export interface Rail {
  road: Road;
  side: 1 | -1;
  from: number;
  to: number;
  bridge: boolean;
}

export type SpawnId = 'town' | 'coast' | 'fields' | 'motorway' | 'mountain';

/** How high above the lower ground a bridge deck starts to count as "above you". */
const DECK_CLEARANCE = 2.2;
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
      : road.kind === 'ramp'
        ? 0
        : road.half * 0.48;

/** A stretch of road, in samples. */
export interface Span {
  road: Road;
  from: number;
  to: number;
}

export class World implements DrivingWorld {
  readonly roads: RoadNetwork;
  readonly terrain: Terrain;
  readonly paint: GroundPaint;
  readonly buildings: Building[];
  readonly scatter: Scatter;
  readonly rails: Rail[];
  readonly dressing: Dressing;
  readonly colliders = new ColliderGrid();
  movers: readonly Mover[] = [];
  /** Where a tunnel is walled, and where a barrier divides the carriageways. */
  readonly medians: Span[];
  private readonly plan: PlanPoint = { u: 0, v: 0 };
  private readonly land: LandInfo = { land: Land.Meadow, edge: 0, fu: 0, fv: 0, id: 0 };

  private constructor(
    roads: RoadNetwork,
    terrain: Terrain,
    paint: GroundPaint,
    readonly river: River,
    readonly sites: Sites,
    scatter: Scatter,
  ) {
    this.scatter = scatter;
    this.roads = roads;
    this.terrain = terrain;
    this.paint = paint;
    this.buildings = generateBuildings();
    this.medians = this.planMedians();
    this.rails = this.planRails();
    this.dressing = dress(terrain, roads, this.scatter, sites);
    this.placeColliders();
  }

  /** Generates the world in slices, yielding progress in [0, 1] between them. */
  static *generate(): Generator<number, World> {
    const roads = buildRoads();
    yield 0.05;
    const terrain = new Terrain(roads);
    for (let row = 0; row < GRID_SIZE; row += 32) {
      terrain.buildRows(row, row + 32);
      yield 0.05 + 0.3 * (row / GRID_SIZE);
    }
    terrain.openTunnels();
    const river = new River(terrain);
    const sites = new Sites(terrain, roads);
    const scatter = generateScatter(terrain, roads, sites, river);
    yield 0.36;
    const paint = new GroundPaint(terrain, roads, sites, river);
    for (let row = 0; row < PAINT_SIZE; row += 64) {
      paint.buildRows(row, row + 64);
      yield 0.35 + 0.5 * (row / PAINT_SIZE);
    }
    return new World(roads, terrain, paint, river, sites, scatter);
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
    if (Math.abs(x) < 330 && Math.abs(z) < 330) {
      worldToPlan(x, z, this.plan);
      const s = classifyPlan(this.plan.u, this.plan.v);
      if (s !== null) {
        out.surface = s;
        out.y = townHeight(x, z) + surfaceLift(s);
        return out;
      }
    }
    const low = this.terrain.height(x, z);
    const hit = this.roadUnder(x, y, z, low);
    if (hit) {
      const edge = hit.dist - hit.road.half;
      const tunnel = hit.road.isTunnel(hit.t);
      if (edge < 0.25 || tunnel) {
        out.y = hit.y;
        out.surface = Surface.Asphalt;
        return out;
      }
      // Dirt shoulder easing down to the verge.
      if (!hit.road.isBridge(hit.t)) {
        out.y = Math.max(low, hit.y - 0.3 * smoothstep(0.25, 1.5, edge));
        out.surface = Surface.Dirt;
        return out;
      }
    }
    out.y = low;
    if (low < -0.15 || low < this.river.over(x, z) - 0.15) {
      out.surface = Surface.Water;
    } else if (low < 2) {
      out.surface = Surface.Sand;
    } else {
      const { land, edge } = landAt(x, z, this.land);
      const crop = CROPS.includes(land);
      out.surface = crop && edge > 3 ? Surface.Field : Surface.Grass;
      if (this.paint.worn(x, z) > 0.45) out.surface = Surface.Dirt;
    }
    return out;
  }

  /** The road surface a wheel at height `y` would land on, among roads that may pass over or under. */
  private roadUnder(x: number, y: number, z: number, low: number): RoadHit | null {
    let best: RoadHit | null = null;
    let bestEdge = 0;
    for (const h of this.roads.around(x, z)) {
      const edge = h.dist - h.road.half;
      if (h.road.isTunnel(h.t)) {
        // Inside, nothing above matters; up on the hill, the tunnel does not.
        if (edge < 4 && y < h.y + TUNNEL_HEIGHT) return h;
        continue;
      }
      if (edge >= 1.5) continue;
      // Down below a deck.
      if (h.y - low >= DECK_CLEARANCE && y <= h.y - DECK_CLEARANCE) continue;
      if (edge >= 0.25 && h.road.isBridge(h.t)) continue;
      const level = best !== null && Math.abs(h.y - best.y) < DECK_CLEARANCE;
      if (!best || (level ? edge < bestEdge : h.y > best.y)) {
        best = h;
        bestEdge = edge;
      }
    }
    return best;
  }

  /** Height of whatever is overhead in a tunnel, or Infinity in the open. */
  ceiling(x: number, y: number, z: number): number {
    for (const h of this.roads.around(x, z)) {
      if (h.dist < h.road.half + 2 && h.road.isTunnel(h.t) && y < h.y + TUNNEL_HEIGHT + 2) {
        return h.y + tunnelRise(h.road, h.lat);
      }
    }
    return Infinity;
  }

  spawn(id: SpawnId): Pose {
    if (id === 'town') {
      const p = planToWorld(-66, 3.6);
      return { ...p, yaw: planFrame(-66, 3.6).angle };
    }
    if (id === 'coast') {
      const road = this.road('highway');
      const near = this.roads.nearest(300, 416, (r) => r === road)!;
      return this.poseOn(road, near.t, 1);
    }
    if (id === 'motorway' || id === 'mountain') {
      const road = this.road(id === 'motorway' ? 'motorway' : 'pass');
      const [x, z] = id === 'motorway' ? [388, 196] : [-90, -1112];
      return this.poseOn(road, this.roads.nearest(x, z, (r) => r === road)!.t, 1);
    }
    const road = this.road('cypress');
    return this.poseOn(road, 12, -1);
  }

  road(id: string): Road {
    const road = this.roads.roads.find((r) => r.id === id);
    if (!road) throw new Error(`Unknown road ${id}`);
    return road;
  }

  /** A pose in the right-hand lane, driving with (+1) or against (-1) the sample order. */
  poseOn(road: Road, t: number, ahead: 1 | -1): Pose {
    const lane = laneOf(road);
    const p = road.offset(clamp(t, 2, road.n - 3), ahead * lane);
    return { x: p.x, y: p.y + 1, z: p.z, yaw: Math.atan2(p.tz * ahead, p.tx * ahead) };
  }

  /** Nearest sensible place to put a stuck or lost car. */
  recover(x: number, z: number, yaw: number, y?: number): Pose {
    worldToPlan(clamp(x, -330, 330), clamp(z, -330, 330), this.plan);
    const { u, v } = this.plan;
    const inTown =
      Math.abs(x) < 330 && Math.abs(z) < 330 && u > TOWN.u0 && u < TOWN.u1 && v > TOWN.v0 && v < TOWN.v1;
    if (inTown) {
      // Snap to the avenue, facing whichever way the car was already going.
      const cu = clamp(u, TOWN.u0 + 20, TOWN.u1 - 20);
      const frame = planFrame(cu, 0);
      const east = Math.cos(yaw - frame.angle) >= 0;
      return {
        ...planToWorld(cu, east ? 3.2 : -3.2),
        yaw: frame.angle + (east ? 0 : Math.PI),
      };
    }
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
    return Math.abs(x) > MAP_HALF - 24 || Math.abs(z) > MAP_HALF - 24 || y < -1.3;
  }

  private planRails(): Rail[] {
    const rails: Rail[] = [];
    for (const road of this.roads.roads) {
      for (const side of [1, -1] as const) {
        let from = -1;
        let bridge = false;
        const wants = (i: number): boolean => {
          if (i < 8 || i > road.n - 9) return false;
          const p = road.offset(i, side * (road.half + 0.7));
          // Leave gaps where another road joins.
          const other = this.roads.beside(road, p.x, p.y, p.z);
          const deckNear = road.isBridge(i - 1) || road.isBridge(i + 1);
          if (other && other.dist < other.road.half + (deckNear ? 1.4 : 5)) return false;
          if (road.isTunnel(i) || this.sites.trackDistance(p.x, p.z) < 2.5) return false;
          if (road.isBridge(i - 1) || road.isBridge(i) || road.isBridge(i + 1)) return true;
          if (road.id === 'cypress') return false;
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

  private placeColliders(): void {
    const grid = this.colliders;
    for (const b of [...this.buildings, ...this.scatter.farms]) {
      grid.add(boxCollider(b.x, b.z, b.width / 2, b.depth / 2, b.angle, b.base - 3, b.base + b.height + 1.5));
    }

    const c = planToWorld(CHURCH.u, CHURCH.v);
    const cy = townHeight(c.x, c.z);
    const church = planFrame(CHURCH.u, CHURCH.v);
    grid.add(boxCollider(c.x, c.z, CHURCH.width / 2, CHURCH.depth / 2, church.angle, cy - 1, cy + 15));
    const f = planToWorld(FOUNTAIN.u, FOUNTAIN.v);
    grid.add(circleCollider(f.x, f.z, 3.7, cy - 2, cy + 3));

    const s = this.scatter;
    for (const t of s.trees) {
      if (t.kind === 'bush' || t.kind === 'vine' || t.kind === 'oleander') continue;
      const r = t.kind === 'cypress' ? 0.42 : t.kind === 'oak' ? 0.55 : t.kind === 'citrus' ? 0.2 : 0.32;
      grid.add(circleCollider(t.x, t.z, r * t.scale, t.y - 1, t.y + 5));
    }
    for (const l of s.lamps) grid.add(circleCollider(l.x, l.z, 0.13, l.y - 1, l.y + 5));
    for (const p of s.poles) grid.add(circleCollider(p.x, p.z, 0.17, p.y - 1, p.y + 8));
    for (const p of s.parasols) grid.add(circleCollider(p.x, p.z, 0.08, p.y - 1, p.y + 2));
    for (const g of s.signs) grid.add(circleCollider(g.x, g.z, 0.1, g.y - 1, g.y + 3));
    for (const b of s.bales) grid.add(circleCollider(b.x, b.z, 0.85, b.y - 1, b.y + 1.6));
    for (const b of s.benches) {
      grid.add(boxCollider(b.x, b.z, 0.95, 0.32, b.angle, b.y - 1, b.y + 1, false));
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
    for (const run of d.fences) {
      for (let i = 1; i < run.length; i++) {
        const a = run[i - 1]!;
        const b = run[i]!;
        const angle = Math.atan2(b.z - a.z, b.x - a.x);
        const half = Math.hypot(b.x - a.x, b.z - a.z) / 2;
        const y = (a.y + b.y) / 2;
        grid.add(boxCollider((a.x + b.x) / 2, (a.z + b.z) / 2, half, 0.1, angle, y - 1, y + 1, false));
      }
    }
    for (const p of d.scooters) {
      grid.add(boxCollider(p.x, p.z, 0.8, 0.2, p.yaw, p.y - 1, p.y + 1, false));
    }
    for (const p of d.planters) grid.add(circleCollider(p.x, p.z, 0.44, p.y - 1, p.y + 1.4));
    for (const p of d.stalls) grid.add(boxCollider(p.x, p.z, 1.35, 0.7, p.angle, p.y - 1, p.y + 2, false));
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
