/** Second pass over the finished map: the small things that make a place feel lived in. */
import { hash2, noise2, Rng, TAU } from '../core/math';
import { inMap, Land, landAt, type LandInfo } from './land';
import type { Road, RoadNetwork } from './roads';
import type { Scatter } from './scatter';
import { Surface } from './surfaces';
import type { Terrain } from './terrain';
import {
  BLOCKS,
  classifyPlan,
  CURB,
  type PlanPoint,
  planFrame,
  planToWorld,
  STREETS,
  TOWN,
  townDistance,
  townHeight,
} from './town';

interface Spot {
  x: number;
  y: number;
  z: number;
}

interface Span {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  y: number;
  seed: number;
}

export interface Dressing {
  /** Masonry arches between the walls of an alley. */
  arches: Span[];
  /** Strings of little flags and bulbs across a street. */
  bunting: Span[];
  scooters: (Spot & { yaw: number; color: number })[];
  planters: (Spot & { seed: number })[];
  stalls: (Spot & { angle: number; seed: number })[];
  manholes: (Spot & { angle: number })[];
  pigeons: (Spot & { yaw: number })[];
  boulders: (Spot & { r: number; rot: number; shape: number; tint: number })[];
  /** Dry-stone walls beside a road, in sample indices. */
  walls: { road: Road; lat: number; from: number; to: number }[];
  balloons: (Spot & { tint: number })[];
}

const SCOOTERS = [0x8fc4b7, 0xf2e8d5, 0xd9593f, 0xe8b84a, 0x7f9fc0, 0xe9a7a0] as const;

const onTown = (u: number, v: number): Spot & { angle: number } => {
  const p = planToWorld(u, v);
  return { ...p, y: townHeight(p.x, p.z), angle: planFrame(u, v).angle };
};

export function dress(terrain: Terrain, roads: RoadNetwork, s: Scatter): Dressing {
  const out: Dressing = {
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
  };
  dressAlleys(out, s);
  dressStreets(out, s);
  dressPlaza(out);
  dressCountry(out, terrain, roads, s);
  for (const [x, y, z, tint] of [
    [250, 92, -430, 0],
    [-330, 118, -380, 1],
    [430, 134, -120, 2],
    [-520, 104, 150, 3],
    [90, 150, -640, 1],
    [600, 120, 330, 0],
  ] as const) {
    out.balloons.push({ x, y, z, tint });
  }
  return out;
}

function dressAlleys(out: Dressing, s: Scatter): void {
  const rng = new Rng(6161);
  const built = (u: number, v: number): boolean => classifyPlan(u, v) === Surface.Pavement;
  for (const block of BLOCKS) {
    for (const a of block.alleys) {
      const alongU = a.axis === 'v';
      const [start, end] = alongU ? [a.u0, a.u1] : [a.v0, a.v1];
      const mid = alongU ? (a.v0 + a.v1) / 2 : (a.u0 + a.u1) / 2;
      const half = (alongU ? a.v1 - a.v0 : a.u1 - a.u0) / 2;
      const at = (along: number, across: number): PlanPoint =>
        alongU ? { u: along, v: mid + across } : { u: mid + across, v: along };
      for (let q = start + 8; q < end - 7; q += rng.range(9, 17)) {
        const clear = [-1.2, 0, 1.2].every((d) =>
          [-1, 1].every((side) => {
            const p = at(q + d, side * (half + 0.6));
            return built(p.u, p.v);
          }),
        );
        if (!clear) continue;
        const l = at(q, half + 0.1);
        const r = at(q, -half - 0.1);
        const A = onTown(l.u, l.v);
        const B = onTown(r.u, r.v);
        const cx = (A.x + B.x) / 2;
        const cz = (A.z + B.z) / 2;
        const busy = s.laundry.some((w) => Math.hypot((w.ax + w.bx) / 2 - cx, (w.az + w.bz) / 2 - cz) < 2.6);
        if (busy) continue;
        out.arches.push({ ax: A.x, az: A.z, bx: B.x, bz: B.z, y: Math.max(A.y, B.y), seed: rng.int(1, 1e9) });
      }
    }
  }
}

function dressStreets(out: Dressing, s: Scatter): void {
  const rng = new Rng(7171);
  const walk = (u: number, v: number): boolean => classifyPlan(u, v) === Surface.Pavement;
  const clear = (x: number, z: number, gap: number): boolean =>
    s.lamps.every((l) => Math.hypot(l.x - x, l.z - z) > gap) &&
    s.trees.every((t) => Math.hypot(t.x - x, t.z - z) > gap) &&
    out.planters.every((p) => Math.hypot(p.x - x, p.z - z) > gap) &&
    out.scooters.every((p) => Math.hypot(p.x - x, p.z - z) > gap * 0.8);

  for (const street of STREETS) {
    const [lo, hi] = street.axis === 'u' ? [TOWN.v0, TOWN.v1] : [TOWN.u0, TOWN.u1];
    const avenue = street.half > 5;
    const at = (along: number, across: number): PlanPoint =>
      street.axis === 'u' ? { u: street.at + across, v: along } : { u: along, v: street.at + across };
    const heading = street.axis === 'u' ? Math.PI / 2 : 0;
    const junction = (a: number, pad: number): boolean =>
      STREETS.some((o) => o.axis !== street.axis && Math.abs(a - o.at) < o.half + o.walk + pad);

    for (let a = lo + 11; a < hi - 11; a += rng.range(9, 20)) {
      for (const side of [-1, 1]) {
        if (!rng.chance(0.42) || junction(a, 2)) continue;
        const across = side * (street.half + (avenue ? 0.95 : 0.62));
        if (![-2.6, 0, 2.6].every((d) => walk(at(a + d, across).u, at(a + d, across).v))) continue;
        const p = at(a, across);
        const w = onTown(p.u, p.v);
        if (!clear(w.x, w.z, 2)) continue;
        if (rng.chance(avenue ? 0.4 : 0.62)) {
          const n = rng.int(1, 2);
          for (let i = 0; i < n; i++) {
            const q = at(a + (i - (n - 1) / 2) * 0.95, across);
            const c = onTown(q.u, q.v);
            const yaw = c.angle + heading + (side > 0 ? -1 : 1) * (Math.PI / 2 - 0.35) + rng.range(-0.1, 0.1);
            out.scooters.push({ ...c, y: c.y + CURB, yaw, color: rng.pick(SCOOTERS) });
          }
        } else {
          out.planters.push({ ...w, y: w.y + CURB, seed: rng.int(1, 1e9) });
        }
      }
    }

    // Iron covers in the carriageway.
    for (let a = lo + 20; a < hi - 20; a += 31) {
      const p = at(a + rng.range(-8, 8), rng.range(-0.55, 0.55) * street.half);
      if (classifyPlan(p.u, p.v) === Surface.Asphalt) out.manholes.push(onTown(p.u, p.v));
    }

    // Festival strings over the side streets, wherever there are houses on both sides.
    if (avenue || Math.abs(street.at) > 170) continue;
    for (let a = lo + 18; a < hi - 18; a += rng.range(13, 24)) {
      const reach = street.half + street.walk;
      const housed = [-1, 1].every((side) => {
        const p = at(a, side * (reach + 1));
        const b = BLOCKS.find((k) => p.u > k.u0 && p.u < k.u1 && p.v > k.v0 && p.v < k.v1);
        return b?.kind === 'built' && walk(p.u, p.v);
      });
      if (!housed || junction(a, 3) || !rng.chance(0.62)) continue;
      const l = at(a, reach + 0.05);
      const r = at(a + rng.range(-3, 3), -reach - 0.05);
      const A = onTown(l.u, l.v);
      const B = onTown(r.u, r.v);
      out.bunting.push({
        ax: A.x,
        az: A.z,
        bx: B.x,
        bz: B.z,
        y: Math.max(A.y, B.y) + rng.range(5.6, 6.5),
        seed: rng.int(1, 1e9),
      });
    }
  }
}

function dressPlaza(out: Dressing): void {
  const rng = new Rng(8181);
  for (const [u, v, turn] of [
    [-20, 17, 0],
    [-14, 17, 0],
    [12, 17, 0],
    [18, 17, 0],
  ] as const) {
    const w = onTown(u, v);
    out.stalls.push({ ...w, y: w.y + 0.07, angle: w.angle + turn, seed: rng.int(1, 1e9) });
  }
  for (const [u, v] of [
    [-10, 56],
    [8, 56],
    [-35, 22],
    [-35, 38],
    [33, 22],
    [33, 38],
    [-6, 12],
    [4, 12],
  ] as const) {
    const w = onTown(u, v);
    out.planters.push({ ...w, y: w.y + 0.07, seed: rng.int(1, 1e9) });
  }
  for (let i = 0; i < 34; i++) {
    const flock = i % 3;
    const u = [-9, 9, -1][flock]! + rng.range(-3.4, 3.4);
    const v = [30, 44, 50][flock]! + rng.range(-2.6, 2.6);
    const w = onTown(u, v);
    out.pigeons.push({ ...w, y: w.y + 0.07, yaw: rng.range(0, TAU) });
  }
}

function dressCountry(out: Dressing, terrain: Terrain, roads: RoadNetwork, s: Scatter): void {
  const plan: PlanPoint = { u: 0, v: 0 };
  const info: LandInfo = { land: Land.Meadow, edge: 0, fu: 0, fv: 0, id: 0 };
  const clear = (x: number, z: number, pad: number): boolean =>
    s.trees.every((t) => t.kind === 'vine' || Math.abs(t.x - x) > pad || Math.abs(t.z - z) > pad) &&
    s.farms.every((f) => Math.hypot(f.x - x, f.z - z) > Math.max(f.width, f.depth) * 0.6 + 3) &&
    s.signs.every((g) => Math.hypot(g.x - x, g.z - z) > 2.5) &&
    s.poles.every((g) => Math.hypot(g.x - x, g.z - z) > 1.5);

  const step = 13;
  for (let gx = -72; gx <= 72; gx++) {
    for (let gz = -72; gz <= 72; gz++) {
      const h = (k: number): number => hash2(gx, gz, 900 + k);
      const x = (gx + h(0)) * step;
      const z = (gz + h(1)) * step;
      if (!inMap(x, z)) continue;
      const { land } = landAt(x, z, info);
      const wild =
        land === Land.Mountain ? 0.2 : land === Land.Shore ? 0.16 : land === Land.Scrub ? 0.13 : 0.01;
      if (h(2) > wild + noise2(x * 0.03, z * 0.03, 91) * wild) continue;
      const near = roads.nearest(x, z);
      if (near && near.dist < near.road.half + 5) continue;
      const y = terrain.height(x, z);
      if (y < 0.3 || townDistance(x, z, plan) < 10 || !clear(x, z, 2)) continue;
      const count = 1 + Math.floor(h(3) * 3);
      for (let i = 0; i < count; i++) {
        const a = h(4 + i) * TAU;
        const d = i ? 0.9 + h(8 + i) * 0.8 : 0;
        const px = x + Math.cos(a) * d;
        const pz = z + Math.sin(a) * d;
        out.boulders.push({
          x: px,
          y: terrain.height(px, pz),
          z: pz,
          r: (i ? 0.35 : 0.6) + h(12 + i) * (land === Land.Mountain ? 1.1 : 0.6),
          rot: a,
          shape: Math.floor(h(15 + i) * 3),
          tint: h(18 + i),
        });
      }
    }
  }

  // Dry-stone walls in runs along the country roads.
  const rng = new Rng(3535);
  for (const road of roads.roads) {
    if (road.kind === 'highway' || road.id === 'cypress') continue;
    for (const side of [-1, 1]) {
      let i = Math.floor(rng.range(12, 40));
      while (i < road.n - 24) {
        const length = Math.floor(rng.range(6, 16));
        const lat = side * (road.half + 2.5);
        let ok = true;
        for (let k = i; k <= i + length && ok; k++) {
          const p = road.offset(k, lat);
          const other = roads.nearest(p.x, p.z);
          ok =
            !road.isBridge(k) &&
            !!other &&
            other.dist > other.road.half + 1.9 &&
            Math.abs(terrain.height(p.x, p.z) - road.y[k]!) < 1.6 &&
            townDistance(p.x, p.z, plan) > 14 &&
            clear(p.x, p.z, 1.7);
        }
        if (ok) out.walls.push({ road, lat, from: i, to: i + length });
        i += length + Math.floor(rng.range(ok ? 14 : 2, ok ? 50 : 6));
      }
    }
  }
}
