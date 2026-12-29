/** Placement of everything that stands on the ground: trees, lamps, props, parked cars. */
import { AIRFIELD, airfieldToWorld, CAR_PARK } from './airfield';
import { generateHomes, type Homes, townDistance } from './city';
import { furnishCity, signCity } from './streetscape';
import { hash2, lerp, noise2, Rng, smoothstep, TAU } from '../core/math';
import { FIELD_ANGLE, inMap, Land, landAt, type LandInfo } from './land';
import { BELVEDERE, SQUARE, toWorld } from './landmarks';
import { onPier, onQuay, pierHalf, pierHeight, PIERS, quayHeight, QUAYS } from './docks';
import { MAP, offshore } from './nature';
import { LAKE, NEVE_BOX, shoreOf } from './neve';
import { HEADING, onStraight, RUNWAY_FROM } from './plain';
import { SUMMIT, VALE_BOX } from './vale';
import type { River } from './river';
import { CITY_ROADS, type Road, SAMPLE_STEP, type RoadNetwork } from './roads';
import type { Sites } from './sites';
import type { Terrain } from './terrain';
import { Surface } from './surfaces';
import {
  BLOCKS,
  type Building,
  classifyPlan,
  CURB,
  type PlanPoint,
  planFrame,
  planToWorld,
  ROOFS,
  SHUTTERS,
  type Street,
  STREETS,
  TOWN,
  townHeight,
  WALLS,
} from './town';

export const TREE_KINDS = [
  'round',
  'cypress',
  'pine',
  'olive',
  'bush',
  'vine',
  'oak',
  'poplar',
  'fir',
  'citrus',
  'almond',
  'palm',
  'oleander',
  'spruce',
] as const;
export type TreeKind = (typeof TREE_KINDS)[number];

export interface Tree {
  kind: TreeKind;
  x: number;
  y: number;
  z: number;
  scale: number;
  rot: number;
  /** Random value for colour variation, 0..1. */
  tint: number;
}

export const PROP_KINDS = ['crate', 'bin', 'cone', 'table', 'chair', 'pot', 'bollard', 'barrel'] as const;
export type PropKind = (typeof PROP_KINDS)[number];

export interface PropSpot {
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  rot: number;
  tint: number;
}

export interface Lamp {
  x: number;
  y: number;
  z: number;
  /** Direction the arm reaches, world angle. */
  angle: number;
  /** A tall steel lamp of the city, rather than an iron one. */
  tall?: boolean;
}

/** Height of the light of a tall lamp, and how far out from its column it hangs. */
export const TALL_LAMP = { height: 7.85, reach: 2 } as const;

export interface ParkedCar {
  x: number;
  y: number;
  z: number;
  /** Heading, same convention as the player car. */
  yaw: number;
  pitch: number;
  color: number;
}

export interface Pole {
  x: number;
  y: number;
  z: number;
  angle: number;
  /** Whether a wire runs to the next pole in the list. */
  linked: boolean;
}

export interface Laundry {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  y: number;
  seed: number;
}

export interface Bale {
  x: number;
  y: number;
  z: number;
  rot: number;
}

export interface Parasol {
  x: number;
  y: number;
  z: number;
  tint: number;
}

export interface Bench {
  x: number;
  y: number;
  z: number;
  angle: number;
}

export interface RoadSign {
  x: number;
  y: number;
  z: number;
  /** Direction the sign faces. */
  angle: number;
  text: string;
  arrow: 'left' | 'right' | 'up';
  color: 'blue' | 'white' | 'green';
}

export interface Scatter {
  trees: Tree[];
  props: PropSpot[];
  lamps: Lamp[];
  cars: ParkedCar[];
  poles: Pole[];
  laundry: Laundry[];
  bales: Bale[];
  parasols: Parasol[];
  benches: Bench[];
  signs: RoadSign[];
  farms: Building[];
  homes: Homes;
}

export const PARKED_COLORS = [
  0xdedfdd, 0x8f9498, 0x17181a, 0x8a1712, 0x1f3354, 0x3b4146, 0xb6babd, 0x51606b,
] as const;

export const FOUNTAIN = { u: -1, v: 38 } as const;
export const CHURCH = { u: -1, v: 68, width: 17, depth: 19 } as const;

const onTown = (u: number, v: number): { x: number; y: number; z: number; angle: number } => {
  const p = planToWorld(u, v);
  return { ...p, y: townHeight(p.x, p.z), angle: planFrame(u, v).angle };
};

/**
 * The farms with the trees about them. Each has a track laid to it, which has to be there before the
 * ground is painted.
 */
export function settleFarms(terrain: Terrain, roads: RoadNetwork, sites: Sites): Scatter {
  const s: Scatter = {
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
    homes: generateHomes(),
  };
  placeFarms(s, terrain, roads, sites);
  return s;
}

/** Adds everything else to what {@link settleFarms} began. */
export function generateScatter(
  s: Scatter,
  terrain: Terrain,
  roads: RoadNetwork,
  sites: Sites,
  river: River,
): Scatter {
  placeCountryTrees(s, terrain, roads, sites, river);
  placeRoadside(s, terrain, roads, sites);
  placeTown(s);
  furnishCity(s, terrain, roads);
  placeSigns(s, roads);
  furnishBelvedere(s, terrain, sites);
  furnishAirfield(s, terrain);
  furnishDocks(s);
  furnishNevola(s, terrain, roads, sites);
  s.trees = s.trees.filter((t) => s.signs.every((g) => Math.hypot(g.x - t.x, g.z - t.z) > 3));
  return s;
}

function clearOf(farms: readonly Building[], x: number, z: number, pad: number): boolean {
  return farms.every((f) => Math.hypot(f.x - x, f.z - z) > Math.max(f.width, f.depth) * 0.6 + pad);
}

function placeFarms(s: Scatter, terrain: Terrain, roads: RoadNetwork, sites: Sites): void {
  const open = roads.roads.filter((r) => (r.kind === 'highway' || r.kind === 'country') && !r.quiet);
  const old = open.filter(
    (r) => !CITY_ROADS.has(r.id) && !r.gates.some((g) => g && g.district.id !== 'town'),
  );
  farmsAlong(old, 34, new Rng(4242), s, terrain, roads, sites);
  farmsAlong(
    open.filter((r) => r.id === 'riviera' || r.id === 'levante'),
    s.farms.length + 14,
    new Rng(4343),
    s,
    terrain,
    roads,
    sites,
  );
  isleFarms(s, terrain, roads, sites);
}

/** Farmhouses on the island, once all the others have their places. */
function isleFarms(s: Scatter, terrain: Terrain, roads: RoadNetwork, sites: Sites): void {
  const isle = roads.roads.filter((r) => r.id === 'isola' || r.id === 'cala');
  farmsAlong(isle, s.farms.length + 9, new Rng(4444), s, terrain, roads, sites);
}

function farmsAlong(
  along: readonly Road[],
  most: number,
  rng: Rng,
  s: Scatter,
  terrain: Terrain,
  roads: RoadNetwork,
  sites: Sites,
): void {
  const plan: PlanPoint = { u: 0, v: 0 };
  const info: LandInfo = { land: Land.Meadow, edge: 0, fu: 0, fv: 0, id: 0 };
  for (let attempt = 0; attempt < 1600 && s.farms.length < most; attempt++) {
    const road = rng.pick(along);
    const t = rng.range(20, road.n - 20);
    const side = rng.chance(0.5) ? 1 : -1;
    const lat = side * (road.half + rng.range(20, 62));
    const p = road.offset(t, lat);
    if (townDistance(p.x, p.z, plan) < 34 || !inMap(p.x, p.z)) continue;
    const near = roads.nearest(p.x, p.z);
    if (near && near.dist < near.road.half + 17) continue;
    if (road.isBridge(t) || terrain.slope(p.x, p.z) > 0.13) continue;
    const { land } = landAt(p.x, p.z, info);
    if (land === Land.Mountain || offshore(p.x, p.z) > -24 || sites.taken(p.x, p.z, 14)) continue;
    if (!s.farms.every((f) => Math.hypot(f.x - p.x, f.z - p.z) > 88)) continue;
    // Facade towards the road.
    const angle = Math.atan2(p.tz, p.tx) + (side > 0 ? Math.PI : 0);
    const base = terrain.height(p.x, p.z) + 0.1;
    const common = { shop: false, base, open: { left: true, right: true, back: true } };
    const width = rng.range(11, 16);
    s.farms.push({
      ...common,
      x: p.x,
      z: p.z,
      angle,
      width,
      depth: rng.range(8, 10),
      height: 2 * 3.05 + 0.5,
      floors: 2,
      roof: rng.chance(0.5) ? 'hip' : 'gable',
      wall: rng.pick(WALLS),
      shutter: rng.pick(SHUTTERS),
      roofTint: rng.pick(ROOFS),
      seed: rng.int(1, 1e9),
    });
    sites.lead(p.x, p.z, 7);
    // Attached barn, stepped down.
    if (rng.chance(0.65)) {
      const w = rng.range(6, 9);
      const off = width / 2 + w / 2 - 0.15;
      s.farms.push({
        ...common,
        x: p.x + Math.cos(angle) * off,
        z: p.z + Math.sin(angle) * off,
        angle,
        width: w,
        depth: 6.6,
        height: 3.7,
        floors: 1,
        roof: 'gable',
        wall: rng.pick(WALLS),
        shutter: rng.pick(SHUTTERS),
        roofTint: rng.pick(ROOFS),
        seed: rng.int(1, 1e9),
      });
    }
    for (let i = 0; i < 3; i++) {
      const a = angle + Math.PI + rng.range(-0.9, 0.9);
      const d = rng.range(12, 17);
      const x = p.x - Math.sin(a) * -d;
      const z = p.z + Math.cos(a) * -d;
      const hit = roads.open(x, z);
      if ((hit && hit.dist < hit.road.half + 6) || sites.taken(x, z, 2)) continue;
      s.trees.push({
        kind: rng.chance(0.6) ? 'cypress' : 'round',
        x,
        y: terrain.height(x, z),
        z,
        scale: rng.range(0.85, 1.2),
        rot: rng.range(0, TAU),
        tint: rng.next(),
      });
    }
  }
}

/** Whether anywhere is within a few hundred metres of a road, on a coarse grid. */
function withinSight(roads: RoadNetwork, reach: number): (x: number, z: number) => boolean {
  const cell = 64;
  const near = new Set<number>();
  const key = (i: number, j: number): number => (i + 512) * 1024 + j + 512;
  const span = Math.ceil(reach / cell);
  for (const road of roads.roads) {
    for (let i = 0; i < road.n; i += 12) {
      const ci = Math.floor(road.x[i]! / cell);
      const cj = Math.floor(road.z[i]! / cell);
      for (let a = -span; a <= span; a++) {
        for (let b = -span; b <= span; b++) if (a * a + b * b <= span * span) near.add(key(ci + a, cj + b));
      }
    }
  }
  return (x, z) => near.has(key(Math.floor(x / cell), Math.floor(z / cell)));
}

function placeCountryTrees(
  s: Scatter,
  terrain: Terrain,
  roads: RoadNetwork,
  sites: Sites,
  river: River,
): void {
  const seen = withinSight(roads, 330);
  const plan: PlanPoint = { u: 0, v: 0 };
  const info: LandInfo = { land: Land.Meadow, edge: 0, fu: 0, fv: 0, id: 0 };
  const cos = Math.cos(FIELD_ANGLE);
  const sin = Math.sin(FIELD_ANGLE);

  const put = (kind: TreeKind, x: number, z: number, scale: number, rot: number, tint: number) => {
    if (!inMap(x, z)) return;
    const road = roads.open(x, z);
    const low = kind === 'vine' || kind === 'bush' || kind === 'oleander';
    // The woods close in on a trail.
    const pad = road?.road.kind === 'trail' ? (low ? 1.3 : 2.3) : low ? 4 : kind === 'oak' ? 7 : 5.5;
    // Room to run wide on the straight, and nothing at all beside the runway.
    const swift = road?.road.kind === 'straight' ? 3 : road?.road.kind === 'runway' ? 14 : 0;
    if (road && road.dist < road.road.half + pad + swift) return;
    if (road && road.dist < road.road.half + pad) return;
    if (sites.taken(x, z, kind === 'vine' || kind === 'bush' ? 0.8 : 1.6)) return;
    // Aircraft need a clear way out.
    if (terrain.paving.distance(x, z) < (low ? 7 : 17)) return;
    if (townDistance(x, z, plan) < 6) return;
    if (!clearOf(s.farms, x, z, kind === 'round' || kind === 'pine' ? 4 : 2)) return;
    const y = terrain.height(x, z);
    if (y < 2.4 || y < river.over(x, z) + 0.5) return;
    s.trees.push({ kind, x, y, z, scale, rot, tint });
  };

  /** The forest valley: trees crown to crown, giving way to a few firs along the tops. */
  function plantForest(): void {
    const gap = 6.2;
    const { x0, x1, z0, z1 } = VALE_BOX;
    for (let gx = Math.ceil(x0 / gap); gx <= x1 / gap; gx++) {
      for (let gz = Math.ceil(z0 / gap); gz <= z1 / gap; gz++) {
        const h = (k: number): number => hash2(gx, gz, 740 + k);
        const x = (gx + h(0) * 0.8) * gap;
        const z = (gz + h(1) * 0.8) * gap;
        if (!inMap(x, z) || landAt(x, z, info).land !== Land.Forest) continue;
        const up = terrain.height(x, z) + 14 * noise2(x * 0.016, z * 0.016, 79);
        const thick = lerp(0.97, 0.1, smoothstep(142, 204, up)) * smoothstep(1.35, 0.95, terrain.slope(x, z));
        if (h(2) > thick) continue;
        // Nothing stands in the way of the view.
        const from = { x: x - SUMMIT.x, z: z - SUMMIT.z };
        if (from.x < 20 && from.z > -34 && Math.hypot(from.x, from.z) < 105) continue;
        // Broadleaves on the floor of the valley, firs all the way up its sides.
        const fir = smoothstep(72, 122, up + 24 * noise2(x * 0.011, z * 0.011, 80));
        const pick = h(3);
        const kind: TreeKind =
          h(7) < 0.3 + 0.62 * fir
            ? pick < 0.86
              ? 'fir'
              : 'pine'
            : pick < 0.42
              ? 'round'
              : pick < 0.68
                ? 'oak'
                : pick < 0.84
                  ? 'pine'
                  : 'bush';
        put(kind, x, z, (0.85 + h(4) * 0.6) * lerp(1.12, 0.8, smoothstep(140, 200, up)), h(5) * TAU, h(6));
      }
    }
  }

  /** Spruces in the snow: thick on the slopes, in clumps on the floor, none out on the ice. */
  function plantSnow(): void {
    const gap = 7;
    const { x0, x1, z0, z1 } = NEVE_BOX;
    for (let gx = Math.ceil(x0 / gap); gx <= x1 / gap; gx++) {
      for (let gz = Math.ceil(z0 / gap); gz <= z1 / gap; gz++) {
        const h = (k: number): number => hash2(gx, gz, 780 + k);
        const x = (gx + h(0) * 0.8) * gap;
        const z = (gz + h(1) * 0.8) * gap;
        if (!inMap(x, z) || landAt(x, z, info).land !== Land.Snow || shoreOf(x, z) < 7) continue;
        const up = terrain.height(x, z) + 12 * noise2(x * 0.016, z * 0.016, 83);
        const slope = terrain.slope(x, z);
        const clump = smoothstep(0.05, 0.5, noise2(x * 0.017, z * 0.017, 84));
        const thick = lerp(0.08 + 0.6 * clump, 0.78, smoothstep(163, 180, up)) * smoothstep(262, 205, up);
        if (h(2) > thick * smoothstep(1.15, 0.75, slope)) continue;
        // The view across the lake to the church stays open.
        if (Math.abs(x - LAKE.x) < 26 && z < LAKE.z && up < 172) continue;
        put('spruce', x, z, 0.7 + h(4) ** 1.4 * 0.75, h(5) * TAU, h(6));
      }
    }
  }

  /** Rows of umbrella pines here and there along the straight, standing well back from it. */
  function plantStraight(): void {
    for (let s = 60; s < RUNWAY_FROM - 160; s += 21) {
      if (noise2(s * 0.0034, 4.2, 81) < 0.06) continue;
      for (const side of [-1, 1]) {
        const h = (k: number): number => hash2(Math.round(s), side, 760 + k);
        if (h(0) < 0.12) continue;
        const p = onStraight(s + (h(1) - 0.5) * 5, side * (17.5 + h(2) * 2.5));
        put('pine', p.x, p.z, 1.15 + h(3) * 0.35, h(4) * TAU, h(5));
      }
    }
  }

  // Jittered scatter for wild land, hedgerows and lone trees.
  const step = 9;
  for (let gx = Math.ceil(MAP.x0 / step); gx <= Math.floor(MAP.x1 / step); gx++) {
    for (let gz = Math.ceil(MAP.z0 / step); gz <= Math.floor(MAP.z1 / step); gz++) {
      const h = (k: number): number => hash2(gx, gz, 700 + k);
      const x = (gx + h(0) * 0.9) * step;
      const z = (gz + h(1) * 0.9) * step;
      if (z > 600 && offshore(x, z) > 0) continue;
      const { land, edge } = landAt(x, z, info);
      const roll = h(2);
      const pick = h(3);
      const size = 0.75 + h(4) * 0.55;
      const rot = h(5) * TAU;
      const tint = h(6);
      const grove = noise2(x * 0.02, z * 0.02, 71);
      switch (land) {
        case Land.Wood:
          if (roll < 0.6 + grove * 0.3)
            put(
              pick < 0.42 ? 'round' : pick < 0.6 ? 'oak' : pick < 0.78 ? 'pine' : pick < 0.9 ? 'fir' : 'bush',
              x,
              z,
              size,
              rot,
              tint,
            );
          break;
        case Land.Forest:
        case Land.Snow:
          break;
        case Land.Mountain:
          {
            const h0 = terrain.height(x, z);
            // Broadleaves on the lower slopes, firs above, nothing on the tops or the cliffs.
            const thick =
              (0.34 + smoothstep(-0.2, 0.5, grove) * 0.42) *
              smoothstep(196, 140, h0) *
              smoothstep(1.15, 0.7, terrain.slope(x, z)) *
              (seen(x, z) ? 1 : 0.4);
            if (roll > thick) break;
            const high = h0 + h(7) * 40 > 74;
            put(
              high
                ? pick < 0.86
                  ? 'fir'
                  : 'bush'
                : pick < 0.36
                  ? 'round'
                  : pick < 0.56
                    ? 'fir'
                    : pick < 0.72
                      ? 'pine'
                      : pick < 0.86
                        ? 'oak'
                        : 'bush',
              x,
              z,
              size * (high ? 1.1 : 1),
              rot,
              tint,
            );
          }
          break;
        case Land.Scrub:
          if (river.over(x, z) > -Infinity && roll < 0.55) {
            put(pick < 0.4 ? 'poplar' : pick < 0.75 ? 'bush' : 'round', x, z, size, rot, tint);
          } else if (roll < 0.22 + grove * 0.16) {
            put(
              pick < 0.5 ? 'bush' : pick < 0.68 ? 'oleander' : pick < 0.88 ? 'round' : 'pine',
              x,
              z,
              size,
              rot,
              tint,
            );
          }
          break;
        case Land.Plain:
          // Umbrella pines in loose groves, with thickets between them and wide open grass around.
          if (roll < 0.012 + smoothstep(0.18, 0.62, grove) * 0.34)
            put(
              pick < 0.52 ? 'pine' : pick < 0.8 ? 'bush' : pick < 0.93 ? 'oleander' : 'oak',
              x,
              z,
              size * (pick < 0.52 ? 1.15 : 1),
              rot,
              tint,
            );
          break;
        case Land.Shore:
          if (roll < 0.07 + smoothstep(0.1, 0.6, grove) * 0.2)
            put(pick < 0.7 ? 'pine' : 'bush', x, z, size * 1.05, rot, tint);
          break;
        case Land.Meadow:
          if (roll < 0.03) put('oak', x, z, size * 1.15, rot, tint);
          else if (edge < 5 && roll < 0.55) put(pick < 0.7 ? 'bush' : 'poplar', x, z, size, rot, tint);
          break;
        default:
          if (edge < 5 && roll < 0.55)
            put(
              pick < 0.5
                ? 'bush'
                : pick < 0.68
                  ? 'round'
                  : pick < 0.78
                    ? 'oak'
                    : pick < 0.88
                      ? 'poplar'
                      : pick < 0.95
                        ? 'cypress'
                        : 'oleander',
              x,
              z,
              size,
              rot,
              tint,
            );
      }
      if (land === Land.Wheat && edge > 14 && roll > 0.978) {
        const road = roads.open(x, z);
        if (
          (!road || road.dist > road.road.half + 7) &&
          townDistance(x, z, plan) > 12 &&
          !sites.taken(x, z, 2)
        ) {
          s.bales.push({ x, y: terrain.height(x, z), z, rot });
        }
      }
    }
  }

  plantForest();
  plantSnow();
  plantStraight();

  // Planted rows, aligned with the field grid.
  const plant = (want: Land, kind: TreeKind | null, du: number, dv: number, margin: number): void => {
    const span = 1300;
    for (let a = -span; a <= span; a += du) {
      for (let b = -span; b <= span; b += dv) {
        const x = a * cos - b * sin;
        const z = a * sin + b * cos;
        if (Math.abs(x) > 1180 || z > 480 || z < -760) continue;
        const { land, edge } = landAt(x, z, info);
        if (land !== want || edge < margin) continue;
        const h = hash2(Math.round(a * 4), Math.round(b * 4), 72);
        const jitter = kind === 'olive' ? 0.9 : 0.12;
        put(
          kind ?? ((info.id * 1000) % 2 < 1 ? 'citrus' : 'almond'),
          x + (h - 0.5) * jitter,
          z + (hash2(Math.round(a * 4), Math.round(b * 4), 73) - 0.5) * jitter,
          0.85 + h * 0.3,
          kind === 'vine' ? -FIELD_ANGLE : h * TAU,
          h,
        );
      }
    }
  };
  plant(Land.Olives, 'olive', 10, 10, 6);
  plant(Land.Vines, 'vine', 3.3, 5, 6);
  plant(Land.Orchard, null, 7, 7, 6);

  // Avenues up the longer tracks.
  for (const t of sites.tracks) {
    if (t.half > 2 || t.points.length < 5) continue;
    const kind: TreeKind = hash2(Math.round(t.x0), Math.round(t.z0), 74) < 0.5 ? 'poplar' : 'cypress';
    for (let i = 1; i < t.points.length - 1; i++) {
      const a = t.points[i]!;
      const b = t.points[i + 1]!;
      const d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      for (const side of [-1, 1]) {
        const off = side * (t.half + 2.1);
        const h = hash2(i, side, 75);
        put(kind, a.x - ((b.z - a.z) / d) * off, a.z + ((b.x - a.x) / d) * off, 0.8 + h * 0.2, h * TAU, h);
      }
    }
  }
  // Palms along the front, between the road and the sea.
  const coast = roads.roads.find((r) => r.id === 'highway')!;
  for (let i = 0; i < coast.n; i += 4) {
    if (coast.z[i]! < 380 || Math.abs(coast.x[i]!) > 440 || coast.isBridge(i)) continue;
    const seaward = coast.offset(i, 1).z > coast.z[i]! ? 1 : -1;
    const p = coast.offset(i, seaward * (coast.half + 5.8));
    const h = hash2(i, 9, 76);
    put('palm', p.x, p.z, 0.85 + h * 0.35, h * TAU, h);
  }
  // Oleanders in flower on the way into town.
  for (let i = 4; i < coast.n; i += 1.5) {
    if (i > 18 && i < coast.n - 40) continue;
    for (const side of [-1, 1]) {
      const p = coast.offset(i, side * (coast.half + 4.4 + hash2(Math.round(i * 2), side, 77)));
      const h = hash2(Math.round(i * 2), side, 78);
      put('oleander', p.x, p.z, 0.8 + h * 0.4, h * TAU, h);
    }
  }
}

function placeRoadside(s: Scatter, terrain: Terrain, roads: RoadNetwork, sites: Sites): void {
  const plan: PlanPoint = { u: 0, v: 0 };
  const rng = new Rng(9191);
  const free = (x: number, z: number, gap: number): boolean => {
    const hit = roads.open(x, z);
    return (
      (!hit || hit.dist > hit.road.half + gap) && townDistance(x, z, plan) > 3 && !sites.taken(x, z, 0.6)
    );
  };

  for (const road of roads.roads) {
    if (road.kind === 'ramp' || road.kind === 'trail' || road.kind === 'runway') continue;
    // Painted marker posts, as on old mountain roads.
    const gap = road.kind === 'highway' ? 7 : road.kind === 'motorway' || road.kind === 'straight' ? 9 : 5;
    for (let i = 6; i < road.n - 6; i += gap) {
      if (road.isBridge(i) || road.isTunnel(i) || road.id === 'cypress') continue;
      for (const side of [-1, 1]) {
        const p = road.offset(i, side * (road.half + 1.15));
        if (!free(p.x, p.z, 0.9)) continue;
        s.props.push({
          kind: 'bollard',
          x: p.x,
          y: terrain.height(p.x, p.z),
          z: p.z,
          rot: Math.atan2(p.tz, p.tx),
          tint: 0,
        });
      }
    }
  }

  // An avenue of cypresses on the lane north of town.
  const lane = roads.roads.find((r) => r.id === 'cypress')!;
  for (let i = 5; i < lane.n - 5; i += 2.4) {
    for (const side of [-1, 1]) {
      const p = lane.offset(i, side * (lane.half + 3));
      if (!free(p.x, p.z, 2.2)) continue;
      s.trees.push({
        kind: 'cypress',
        x: p.x,
        y: terrain.height(p.x, p.z),
        z: p.z,
        scale: rng.range(0.95, 1.12),
        rot: rng.range(0, TAU),
        tint: rng.next(),
      });
    }
  }

  // Telegraph poles along the hill road.
  const hills = roads.roads.find((r) => r.id === 'hills')!;
  let previous: Pole | null = null;
  for (let i = 10; i < hills.n - 10; i += 11) {
    const p = hills.offset(i, -(hills.half + 5.2));
    if (!free(p.x, p.z, 3) || hills.isBridge(i) || !clearOf(s.farms, p.x, p.z, 1)) {
      if (previous) previous.linked = false;
      previous = null;
      continue;
    }
    const pole: Pole = {
      x: p.x,
      y: terrain.height(p.x, p.z),
      z: p.z,
      angle: Math.atan2(p.tz, p.tx),
      linked: true,
    };
    s.poles.push(pole);
    previous = pole;
  }
  if (previous) previous.linked = false;
  // Keep trees off the poles and wires.
  s.trees = s.trees.filter(
    (t) => t.kind === 'vine' || s.poles.every((p) => Math.hypot(p.x - t.x, p.z - t.z) > 3.4),
  );
}

/** Lamps along the road through the village and round the lake, and benches that look out over the ice. */
function furnishNevola(s: Scatter, terrain: Terrain, roads: RoadNetwork, sites: Sites): void {
  const lamps = (id: string, from: number, to: number, gap: number): void => {
    const road = roads.roads.find((r) => r.id === id)!;
    for (let i = from, k = 0; i < Math.min(to, road.n - 6); i += gap, k++) {
      const side = k % 2 ? 1 : -1;
      const p = road.offset(i, side * (road.half + 1.7));
      const near = roads.nearest(p.x, p.z);
      if ((near && near.dist < near.road.half + 1.3) || sites.placeDistance(p.x, p.z) < -4) continue;
      const angle = Math.atan2(p.tz, p.tx) - (side * Math.PI) / 2;
      s.lamps.push({ x: p.x, y: terrain.height(p.x, p.z), z: p.z, angle });
    }
  };
  const neve = roads.roads.find((r) => r.id === 'neve')!;
  const middle = Math.round(roads.nearest(LAKE.x, -1045, (r) => r === neve)!.t);
  lamps('neve', middle - 40, middle + 40, 6);
  lamps('lago', 8, Infinity, 9);
  const [square] = sites.of('square');
  if (!square) return;
  for (const x of [-4.2, 0, 4.2]) {
    const p = toWorld(square, x, SQUARE.posts[2][1] - 2.6);
    s.benches.push({ ...p, y: terrain.height(p.x, p.z), angle: square.angle + Math.PI });
  }
}

/** Distance along a street to the closest junction with a crossing street. */
function junctionGap(street: Street, along: number): number {
  let gap = Infinity;
  for (const o of STREETS) {
    if (o.axis === street.axis) continue;
    gap = Math.min(gap, Math.abs(along - o.at) - o.half - o.walk);
  }
  return gap;
}

function placeTown(s: Scatter): void {
  const rng = new Rng(3131);
  const isWalk = (u: number, v: number): boolean => classifyPlan(u, v) === Surface.Pavement;

  for (const street of STREETS) {
    const [lo, hi] = street.axis === 'u' ? [TOWN.v0, TOWN.v1] : [TOWN.u0, TOWN.u1];
    const avenue = street.half > 5;
    const at = (along: number, across: number): PlanPoint =>
      street.axis === 'u' ? { u: street.at + across, v: along } : { u: along, v: street.at + across };
    const heading = street.axis === 'u' ? Math.PI / 2 : 0;

    // Trees and lamps along the kerb.
    const spacing = avenue ? 11 : 27;
    let k = 0;
    for (let a = lo + 9; a < hi - 8; a += spacing) {
      k++;
      if (junctionGap(street, a) < 2.5) continue;
      for (const side of [-1, 1]) {
        if (!avenue && (k + (side > 0 ? 1 : 0)) % 2) continue;
        const p = at(a, side * (street.half + (avenue ? 0.95 : 0.4)));
        // Leave alley mouths open.
        const clearA = at(a - 2.6, side * (street.half + 0.8));
        const clearB = at(a + 2.6, side * (street.half + 0.8));
        if (!isWalk(p.u, p.v) || !isWalk(clearA.u, clearA.v) || !isWalk(clearB.u, clearB.v)) continue;
        const w = onTown(p.u, p.v);
        if (avenue && k % 2) {
          s.trees.push({
            kind: 'round',
            x: w.x,
            y: w.y + CURB,
            z: w.z,
            scale: rng.range(0.72, 0.86),
            rot: rng.range(0, TAU),
            tint: rng.next(),
          });
        } else {
          s.lamps.push({
            x: w.x,
            y: w.y + CURB,
            z: w.z,
            angle:
              street.axis === 'u'
                ? w.angle + (side > 0 ? Math.PI : 0)
                : w.angle + (side > 0 ? -Math.PI / 2 : Math.PI / 2),
          });
        }
      }
    }

    // Parked cars.
    for (let a = lo + 14; a < hi - 14; a += 6.4) {
      for (const side of avenue ? [-1, 1] : [1]) {
        if (!rng.chance(avenue ? 0.26 : 0.24)) continue;
        if (junctionGap(street, a) < 7) continue;
        const kerb = (d: number): boolean => {
          const q = at(a + d, side * (street.half + 0.5));
          return isWalk(q.u, q.v);
        };
        if (!kerb(-4) || !kerb(0) || !kerb(4)) continue;
        // Keep the player's start clear.
        if (avenue && Math.abs(a + 66) < 13) continue;
        const p = at(a, side * (street.half - 1.05));
        const w = onTown(p.u, p.v);
        // Italian rules: park on the right... mostly.
        const flip = side > 0 === (street.axis === 'u') ? Math.PI : 0;
        const yaw = w.angle + heading + flip + rng.range(-0.03, 0.03);
        const e = 1.3;
        const ahead = townHeight(w.x + Math.cos(yaw) * e, w.z + Math.sin(yaw) * e);
        const behind = townHeight(w.x - Math.cos(yaw) * e, w.z - Math.sin(yaw) * e);
        s.cars.push({
          x: w.x,
          y: w.y,
          z: w.z,
          yaw,
          pitch: Math.atan2(ahead - behind, 2 * e),
          color: rng.pick(PARKED_COLORS),
        });
      }
    }
  }

  for (const block of BLOCKS) {
    // Alley clutter and washing lines.
    for (const a of block.alleys) {
      const alongU = a.axis === 'v';
      const start = alongU ? a.u0 : a.v0;
      const end = alongU ? a.u1 : a.v1;
      const mid = alongU ? (a.v0 + a.v1) / 2 : (a.u0 + a.u1) / 2;
      const half = (alongU ? a.v1 - a.v0 : a.u1 - a.u0) / 2;
      const point = (along: number, across: number): PlanPoint =>
        alongU ? { u: along, v: mid + across } : { u: mid + across, v: along };
      const walled = (along: number): boolean => {
        const l = point(along, half + 0.6);
        const r = point(along, -half - 0.6);
        return isWalk(l.u, l.v) && isWalk(r.u, r.v) && along > start + 5 && along < end - 5;
      };
      for (let q = start + 6; q < end - 5; q += rng.range(5, 9)) {
        if (!walled(q) || !walled(q - 1.5) || !walled(q + 1.5)) continue;
        if (rng.chance(0.55)) {
          const p0 = point(q, half + 0.05);
          const p1 = point(q + rng.range(-1, 1), -half - 0.05);
          const w0 = onTown(p0.u, p0.v);
          const w1 = onTown(p1.u, p1.v);
          s.laundry.push({
            ax: w0.x,
            az: w0.z,
            bx: w1.x,
            bz: w1.z,
            y: Math.max(w0.y, w1.y) + rng.range(5.1, 6.4),
            seed: rng.int(1, 1e9),
          });
        }
        if (rng.chance(0.6)) {
          const side = rng.chance(0.5) ? 1 : -1;
          const kind = rng.pick(['crate', 'crate', 'bin', 'pot', 'pot', 'barrel'] as const);
          const count = kind === 'crate' ? rng.int(1, 3) : kind === 'pot' ? rng.int(1, 2) : 1;
          for (let i = 0; i < count; i++) {
            const stacked = kind === 'crate' && i === 2;
            const p = point(q + (stacked ? 0.4 : i * 0.85), side * (half - 0.48));
            const w = onTown(p.u, p.v);
            s.props.push({
              kind,
              x: w.x,
              y: w.y + (stacked ? 0.6 : 0),
              z: w.z,
              rot: w.angle + rng.range(-0.25, 0.25),
              tint: rng.next(),
            });
          }
        }
      }
    }

    if (block.kind === 'plaza') {
      const ring = [
        [-30, 14],
        [-30, 30],
        [-30, 46],
        [28, 14],
        [28, 30],
        [28, 46],
      ] as const;
      for (const [u, v] of ring) {
        const w = onTown(u, v);
        s.trees.push({
          kind: 'round',
          x: w.x,
          y: w.y + 0.07,
          z: w.z,
          scale: 0.95,
          rot: rng.range(0, TAU),
          tint: rng.next(),
        });
        const side = Math.sign(u);
        const b = onTown(u - side * 2.6, v);
        s.benches.push({
          x: b.x,
          y: b.y + 0.07,
          z: b.z,
          angle: b.angle + (side > 0 ? Math.PI / 2 : -Math.PI / 2),
        });
      }
      for (const cu of [-22, 20]) {
        for (let i = 0; i < 4; i++) {
          const u = cu + (i % 2 ? 2.6 : -2.6);
          const v = 60 + Math.floor(i / 2) * 5.4;
          const w = onTown(u, v);
          s.parasols.push({ x: w.x, y: w.y + 0.07, z: w.z, tint: cu < 0 ? 0 : 1 });
          for (let c = 0; c < 3; c++) {
            const a = (c / 3) * TAU + rng.range(0, 1);
            const q = onTown(u + 1.25 + Math.cos(a) * 0.8, v + Math.sin(a) * 0.8);
            s.props.push({ kind: 'chair', x: q.x, y: q.y + 0.07, z: q.z, rot: a, tint: rng.next() });
          }
          const t = onTown(u + 1.25, v);
          s.props.push({ kind: 'table', x: t.x, y: t.y + 0.07, z: t.z, rot: 0, tint: rng.next() });
        }
      }
    }

    if (block.kind === 'park') {
      for (let i = 0; i < 26; i++) {
        const u = lerp(block.u0 + 4, block.u1 - 4, rng.next());
        const v = lerp(block.v0 + 4, block.v1 - 4, rng.next());
        if (Math.abs(u - (block.u0 + block.u1) / 2) < 5) continue;
        const w = onTown(u, v);
        s.trees.push({
          kind: rng.pick(['round', 'round', 'pine', 'cypress', 'bush'] as const),
          x: w.x,
          y: w.y + CURB,
          z: w.z,
          scale: rng.range(0.8, 1.15),
          rot: rng.range(0, TAU),
          tint: rng.next(),
        });
      }
    }
  }

  // Roadworks cones near the eastern gate: something harmless to slalom.
  for (let i = 0; i < 7; i++) {
    const w = onTown(140 + i * 5, -6.2 + i * 0.35);
    s.props.push({ kind: 'cone', x: w.x, y: w.y, z: w.z, rot: 0, tint: 0 });
  }
}

function placeSigns(s: Scatter, roads: RoadNetwork): void {
  const named = (id: string): Road => roads.roads.find((r) => r.id === id)!;
  const highway = named('highway');
  const hills = named('hills');
  const lane = named('cypress');
  /** `ahead` is the direction of travel the sign is read in: +1 with increasing samples. */
  const add = (
    road: RoadNetwork['roads'][number],
    t: number,
    ahead: 1 | -1,
    text: string,
    arrow: RoadSign['arrow'],
    color: RoadSign['color'],
  ): void => {
    // Step back from the junction until the post stands clear of every other carriageway.
    let p = road.offset(t, ahead * (road.half + 2.3));
    for (let k = 0; k < 40; k++) {
      p = road.offset(t - ahead * k * 1.5, ahead * (road.half + 2.3));
      const other = roads.nearest(p.x, p.z, (r) => r !== road);
      if (!other || other.dist > other.road.half + 1.6) break;
    }
    s.signs.push({
      x: p.x,
      y: p.y - 0.2,
      z: p.z,
      angle: Math.atan2(p.tz, p.tx) + (ahead > 0 ? Math.PI : 0),
      text,
      arrow,
      color,
    });
  };
  const end = highway.n - 1;
  const m = (metres: number): number => metres / SAMPLE_STEP;
  add(highway, m(26), 1, 'Costa', 'up', 'green');
  add(highway, end - m(26), -1, 'Costa', 'up', 'green');
  add(highway, m(170), -1, 'Centro', 'up', 'white');
  add(highway, end - m(170), 1, 'Centro', 'up', 'white');
  const je = roads.nearest(hills.x[hills.n - 1]!, hills.z[hills.n - 1]!, (r) => r === highway)!;
  const jw = roads.nearest(hills.x[0]!, hills.z[0]!, (r) => r === highway)!;
  add(highway, je.t - m(46), 1, 'Colline', 'left', 'blue');
  add(highway, je.t + m(46), -1, 'Colline', 'right', 'blue');
  add(highway, jw.t - m(46), 1, 'Colline', 'left', 'blue');
  add(highway, jw.t + m(46), -1, 'Colline', 'right', 'blue');
  const jn = roads.nearest(lane.x[lane.n - 1]!, lane.z[lane.n - 1]!, (r) => r === hills)!;
  add(hills, jn.t - m(34), 1, 'Centro', 'right', 'white');
  add(hills, jn.t + m(34), -1, 'Centro', 'left', 'white');
  add(lane, m(24), 1, 'Colline', 'up', 'blue');
  const motorway = named('motorway');
  const pass = named('pass');
  const link = (
    on: Road,
    x: number,
    z: number,
    text: string,
    color: RoadSign['color'],
    swap = false,
  ): void => {
    const t = roads.nearest(x, z, (r) => r === on)!.t;
    add(on, t - m(48), 1, text, swap ? 'right' : 'left', color);
    add(on, t + m(48), -1, text, swap ? 'left' : 'right', color);
  };
  const last = (r: Road): number => r.n - 1;
  link(highway, motorway.x[0]!, motorway.z[0]!, 'Autostrada', 'green', true);
  link(highway, motorway.x[last(motorway)]!, motorway.z[last(motorway)]!, 'Autostrada', 'green', true);
  link(hills, pass.x[0]!, pass.z[0]!, 'Passo', 'blue');
  link(hills, pass.x[last(pass)]!, pass.z[last(pass)]!, 'Passo', 'blue');
  signCity(roads, add);

  // Every trail and every road on the plain is signed from the roads it leaves, and the way to the top all along.
  const NAMES: Record<string, readonly [string, string]> = {
    bosco: ['Belvedere', 'Belvedere'],
    levanto: ['', 'Belvedere'],
    poggio: ['Belvedere', ''],
    vigne: ['Vigne', 'Vigne'],
    bassa: ['Bosco', 'Bosco'],
    dorsale: ['Cresta', 'Cresta'],
    pineta: ['Pineta', 'Pineta'],
    rettilineo: ['Rettilineo', ''],
    saline: ['Rettilineo', 'Città'],
    laguna: ['Rettilineo', 'Costa'],
    faro: ['Rettilineo', 'Costa'],
    aeroporto: ['Aeroporto', 'Costa'],
    cala: ['Faro', 'Faro'],
    ritorno: ['Aeroporto', ''],
    lanterna: ['Faro', ''],
  };
  for (const trail of roads.roads) {
    const names = NAMES[trail.id];
    if (!names) continue;
    for (const end of [0, 1] as const) {
      const text = names[end]!;
      const t = end ? trail.n - 1 : 0;
      const hit = roads.nearest(trail.x[t]!, trail.z[t]!, (q) => q !== trail && q.kind !== 'ramp');
      if (!text || !hit) continue;
      const h = hit.road.at(hit.t);
      const p = trail.at(end ? t - m(24) : m(24));
      const right = (p.x - h.x) * -h.tz + (p.z - h.z) * h.tx > 0;
      const color = trail.kind === 'trail' ? 'white' : 'blue';
      add(hit.road, hit.t - m(30), 1, text, right ? 'right' : 'left', color);
      add(hit.road, hit.t + m(30), -1, text, right ? 'left' : 'right', color);
    }
  }
}

/** Lamps along the front of the airfield, cars behind it, and cones round what is parked there. */
function furnishAirfield(s: Scatter, terrain: Terrain): void {
  const rng = new Rng(5151);
  const on = (x: number, z: number): { x: number; y: number; z: number } => {
    const w = airfieldToWorld(x, z);
    return { ...w, y: terrain.paving.level(w.x, w.z) };
  };
  for (const x of AIRFIELD.lamps) s.lamps.push({ ...on(x, -49), angle: HEADING + Math.PI / 2, tall: true });
  for (const x of [-190, -84, 84, 186]) {
    s.lamps.push({ ...on(x, 45.2), angle: HEADING - Math.PI / 2, tall: true });
  }
  const { x0, x1, z0, z1 } = CAR_PARK;
  s.lamps.push({ ...on(x0 - 1.4, (z0 + z1) / 2), angle: HEADING, tall: true });
  for (let i = 0; i * 3.2 < x1 - x0 - 4; i++) {
    for (const back of [true, false]) {
      if (rng.chance(back ? 0.28 : 0.55)) continue;
      s.cars.push({
        ...on(x0 + 3 + i * 3.2, back ? z0 + 3.6 : z0 + 15.4),
        yaw: HEADING + (rng.chance(0.7) ? 1 : -1) * (Math.PI / 2) + rng.range(-0.03, 0.03),
        pitch: 0,
        color: rng.pick(PARKED_COLORS),
      });
    }
  }
  const { liner, propliner, freighter, terminal } = AIRFIELD;
  for (const [at, spots] of [
    [
      liner,
      [
        [23, 0],
        [9, 12],
        [9, -12],
        [-9, 21],
        [-9, -21],
      ],
    ],
    [
      propliner,
      [
        [18, 0],
        [9, 8],
        [9, -8],
        [2, 19],
        [2, -19],
      ],
    ],
    [
      freighter,
      [
        [17, 0],
        [10.6, 8],
        [10.6, -8],
        [4, 21.4],
        [4, -21.4],
        [-13, 3.4],
        [-13, -3.4],
      ],
    ],
  ] as const) {
    const [c, q] = [Math.cos(at.angle), Math.sin(at.angle)];
    for (const [u, v] of spots) {
      const p = on(at.x + u * c - v * q, at.z + u * q + v * c);
      s.props.push({ kind: 'cone', ...p, rot: 0, tint: 0 });
    }
  }
  // Freight on its way to the ramp.
  for (const [x, z] of [
    [-126, -14],
    [-127.2, -14.2],
    [-126.4, -15.4],
    [-128, 9],
    [-129.1, 8.6],
  ] as const) {
    s.props.push({ kind: 'crate', ...on(x, z), rot: rng.range(0, 1), tint: rng.next() });
  }
  // A place to sit and watch.
  const front = terminal.z + terminal.depth / 2;
  for (let i = 0; i < 4; i++) {
    const x = terminal.x - 24 + i * 5.2;
    s.parasols.push({ ...on(x, front + 3.4), tint: i % 2 });
    s.props.push({ kind: 'table', ...on(x + 1.2, front + 3.4), rot: 0, tint: rng.next() });
    for (const a of [0.4, 2.5, 4.6]) {
      const p = on(x + 1.2 + Math.cos(a) * 0.8, front + 3.4 + Math.sin(a) * 0.8);
      s.props.push({ kind: 'chair', ...p, rot: a, tint: rng.next() });
    }
  }
  for (const x of [2, 12, 20]) s.benches.push({ ...on(terminal.x + x, front + 1.6), angle: HEADING });
}

/** What stands about on the quays, all of it off to the sides, and the lamps along the piers. */
function furnishDocks(s: Scatter): void {
  const rng = new Rng(6161);
  for (const p of PIERS) {
    for (let u = 13; u < p.long; u += 26) {
      for (const side of [-1, 1]) {
        const at = onPier(p, u, side * (pierHalf(p, u) + 0.05));
        s.lamps.push({ ...at, y: pierHeight(u), angle: HEADING - (side * Math.PI) / 2, tall: false });
      }
    }
  }
  for (const q of QUAYS) {
    const on = (u: number, v: number): { x: number; y: number; z: number } => ({
      ...onQuay(q, u, v),
      y: quayHeight(q, u),
    });
    for (const u of [20, 56, 92]) {
      for (const side of [-1, 1]) {
        s.lamps.push({ ...on(u, side * (q.half - 1.6)), angle: HEADING - (side * Math.PI) / 2, tall: true });
      }
    }
    // Fish boxes and barrels, waiting to be fetched.
    for (const [u, v] of [
      [74, 19],
      [75.2, 19.3],
      [74.4, 20.4],
      [40, -19.6],
      [41.3, -19.2],
      [60, 20],
    ] as const) {
      s.props.push({ kind: 'crate', ...on(u, v), rot: rng.range(0, 1), tint: rng.next() });
    }
    for (const [u, v] of [
      [43, -20],
      [43.8, -19.3],
      [62, 19.2],
    ] as const) {
      s.props.push({ kind: 'barrel', ...on(u, v), rot: 0, tint: rng.next() });
    }
    s.benches.push({ ...on(12, q.half - 2), angle: HEADING + Math.PI });
    s.benches.push({ ...on(12, 2 - q.half), angle: HEADING });
    for (const u of [8, 15]) {
      const v = q.half - 5;
      s.parasols.push({ ...on(u, v), tint: u % 2 });
      s.props.push({ kind: 'table', ...on(u + 1.2, v), rot: 0, tint: rng.next() });
      for (const a of [0.4, 2.5, 4.6]) {
        const c = on(u + 1.2 + Math.cos(a) * 0.8, v + Math.sin(a) * 0.8);
        s.props.push({ kind: 'chair', ...c, rot: a, tint: rng.next() });
      }
    }
  }
}

/** Cars, benches and a table or two at the top of the mountain. */
function furnishBelvedere(s: Scatter, terrain: Terrain, sites: Sites): void {
  for (const p of sites.of('belvedere')) {
    const rng = new Rng(p.seed);
    const on = (x: number, z: number): { x: number; y: number; z: number } => {
      const w = toWorld(p, x, z);
      return { ...w, y: terrain.height(w.x, w.z) };
    };
    for (const i of BELVEDERE.taken) {
      const w = on(BELVEDERE.bays[i]!, BELVEDERE.stop + rng.range(-0.5, 0));
      s.cars.push({
        ...w,
        yaw: p.angle + Math.PI / 2 + rng.range(-0.03, 0.03),
        pitch: 0,
        color: rng.pick(PARKED_COLORS),
      });
    }
    for (const x of BELVEDERE.benches) s.benches.push({ ...on(x, 18.4), angle: p.angle });
    for (const [x, z] of [
      [-10, -14.5],
      [-6.5, -11.5],
    ] as const)
      s.parasols.push({ ...on(x, z), tint: rng.chance(0.5) ? 0 : 1 });
  }
}
