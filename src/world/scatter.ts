/** Placement of everything that stands on the ground: trees, lamps, props, parked cars. */
import { hash2, lerp, noise2, Rng, smoothstep, TAU } from '../core/math';
import { FIELD_ANGLE, inMap, Land, landAt, type LandInfo } from './land';
import { shoreDistance } from './nature';
import { SAMPLE_STEP, type RoadNetwork } from './roads';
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
  townDistance,
  townHeight,
  WALLS,
} from './town';

export const TREE_KINDS = ['round', 'cypress', 'pine', 'olive', 'bush', 'vine'] as const;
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
}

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
}

export const PARKED_COLORS = [
  0xf2e8d5, 0x6fa8a5, 0xd8a13c, 0xb9483c, 0x54749a, 0x8a9a5b, 0xe7cfa6, 0x4c5866,
] as const;

export const FOUNTAIN = { u: -1, v: 38 } as const;
export const CHURCH = { u: -1, v: 68, width: 17, depth: 19 } as const;

const onTown = (u: number, v: number): { x: number; y: number; z: number; angle: number } => {
  const p = planToWorld(u, v);
  return { ...p, y: townHeight(p.x, p.z), angle: planFrame(u, v).angle };
};

export function generateScatter(terrain: Terrain, roads: RoadNetwork): Scatter {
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
  };
  placeFarms(s, terrain, roads);
  placeCountryTrees(s, terrain, roads);
  placeRoadside(s, terrain, roads);
  placeTown(s);
  placeSigns(s, roads);
  return s;
}

function clearOf(farms: readonly Building[], x: number, z: number, pad: number): boolean {
  return farms.every((f) => Math.hypot(f.x - x, f.z - z) > Math.max(f.width, f.depth) * 0.6 + pad);
}

function placeFarms(s: Scatter, terrain: Terrain, roads: RoadNetwork): void {
  const rng = new Rng(4242);
  const plan: PlanPoint = { u: 0, v: 0 };
  const info: LandInfo = { land: Land.Meadow, edge: 0, fu: 0, fv: 0, id: 0 };
  for (let attempt = 0; attempt < 900 && s.farms.length < 22; attempt++) {
    const road = rng.pick(roads.roads);
    const t = rng.range(20, road.n - 20);
    const side = rng.chance(0.5) ? 1 : -1;
    const lat = side * (road.half + rng.range(20, 62));
    const p = road.offset(t, lat);
    if (townDistance(p.x, p.z, plan) < 34 || !inMap(p.x, p.z)) continue;
    const near = roads.nearest(p.x, p.z);
    if (near && near.dist < near.road.half + 17) continue;
    if (road.isBridge(t) || terrain.slope(p.x, p.z) > 0.13) continue;
    const { land } = landAt(p.x, p.z, info);
    if (land === Land.Mountain || shoreDistance(p.x, p.z) > -24) continue;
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
      const hit = roads.nearest(x, z);
      if (hit && hit.dist < hit.road.half + 6) continue;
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

function placeCountryTrees(s: Scatter, terrain: Terrain, roads: RoadNetwork): void {
  const plan: PlanPoint = { u: 0, v: 0 };
  const info: LandInfo = { land: Land.Meadow, edge: 0, fu: 0, fv: 0, id: 0 };
  const cos = Math.cos(FIELD_ANGLE);
  const sin = Math.sin(FIELD_ANGLE);

  const put = (kind: TreeKind, x: number, z: number, scale: number, rot: number, tint: number) => {
    if (!inMap(x, z)) return;
    const road = roads.nearest(x, z);
    const pad = kind === 'vine' || kind === 'bush' ? 4 : 5.5;
    if (road && road.dist < road.road.half + pad) return;
    if (townDistance(x, z, plan) < 6) return;
    if (!clearOf(s.farms, x, z, kind === 'round' || kind === 'pine' ? 4 : 2)) return;
    const y = terrain.height(x, z);
    if (y < 2.4) return;
    s.trees.push({ kind, x, y, z, scale, rot, tint });
  };

  // Jittered scatter for wild land, hedgerows and lone trees.
  const step = 9;
  for (let gx = -110; gx <= 110; gx++) {
    for (let gz = -110; gz <= 110; gz++) {
      const h = (k: number): number => hash2(gx, gz, 700 + k);
      const x = (gx + h(0) * 0.9) * step;
      const z = (gz + h(1) * 0.9) * step;
      const { land, edge } = landAt(x, z, info);
      const roll = h(2);
      const pick = h(3);
      const size = 0.75 + h(4) * 0.55;
      const rot = h(5) * TAU;
      const tint = h(6);
      const grove = noise2(x * 0.02, z * 0.02, 71);
      switch (land) {
        case Land.Wood:
          if (roll < 0.34 + grove * 0.3)
            put(pick < 0.66 ? 'round' : pick < 0.86 ? 'pine' : 'cypress', x, z, size, rot, tint);
          break;
        case Land.Mountain:
          if (roll < 0.14 + grove * 0.16 && terrain.height(x, z) < 96)
            put(pick < 0.5 ? 'round' : pick < 0.8 ? 'cypress' : 'pine', x, z, size, rot, tint);
          break;
        case Land.Scrub:
          if (roll < 0.13 + grove * 0.1) put(pick < 0.6 ? 'bush' : 'round', x, z, size, rot, tint);
          break;
        case Land.Shore:
          if (roll < 0.07 + smoothstep(0.1, 0.6, grove) * 0.2)
            put(pick < 0.7 ? 'pine' : 'bush', x, z, size * 1.05, rot, tint);
          break;
        case Land.Meadow:
          if (roll < 0.035) put('round', x, z, size * 1.15, rot, tint);
          break;
        default:
          if (edge < 5.5 && roll < 0.34)
            put(pick < 0.42 ? 'bush' : pick < 0.78 ? 'round' : 'cypress', x, z, size, rot, tint);
      }
      if (land === Land.Wheat && edge > 14 && roll > 0.978) {
        const road = roads.nearest(x, z);
        if ((!road || road.dist > road.road.half + 7) && townDistance(x, z, plan) > 12) {
          s.bales.push({ x, y: terrain.height(x, z), z, rot });
        }
      }
    }
  }

  // Planted rows, aligned with the field grid.
  const plant = (want: Land, kind: TreeKind, du: number, dv: number, margin: number): void => {
    const span = 1000;
    for (let a = -span; a <= span; a += du) {
      for (let b = -span; b <= span; b += dv) {
        const x = a * cos - b * sin;
        const z = a * sin + b * cos;
        if (Math.abs(x) > 880 || Math.abs(z) > 880) continue;
        const { land, edge } = landAt(x, z, info);
        if (land !== want || edge < margin) continue;
        const h = hash2(Math.round(a * 4), Math.round(b * 4), 72);
        const jitter = kind === 'olive' ? 0.9 : 0.12;
        put(
          kind,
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
}

function placeRoadside(s: Scatter, terrain: Terrain, roads: RoadNetwork): void {
  const plan: PlanPoint = { u: 0, v: 0 };
  const rng = new Rng(9191);
  const free = (x: number, z: number, gap: number): boolean => {
    const hit = roads.nearest(x, z);
    return (!hit || hit.dist > hit.road.half + gap) && townDistance(x, z, plan) > 3;
  };

  for (const road of roads.roads) {
    // Painted marker posts, as on old mountain roads.
    const gap = road.kind === 'highway' ? 7 : 5;
    for (let i = 6; i < road.n - 6; i += gap) {
      if (road.isBridge(i) || road.id === 'cypress') continue;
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
  const [highway, hills, lane] = roads.roads as [
    RoadNetwork['roads'][number],
    RoadNetwork['roads'][number],
    RoadNetwork['roads'][number],
  ];
  /** `ahead` is the direction of travel the sign is read in: +1 with increasing samples. */
  const add = (
    road: RoadNetwork['roads'][number],
    t: number,
    ahead: 1 | -1,
    text: string,
    arrow: RoadSign['arrow'],
    color: RoadSign['color'],
  ): void => {
    const p = road.offset(t, ahead * (road.half + 2.3));
    const hit = roads.nearest(p.x, p.z);
    s.signs.push({
      x: p.x,
      y: (hit?.y ?? p.y) - 0.2,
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
}
