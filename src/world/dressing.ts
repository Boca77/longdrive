/** Second pass over the finished map: the small things that make a place feel lived in. */
import { CENTRE, OBELISK, SUBURBS, townDistance } from './city';
import type { District } from './district';
import { hash2, noise2, Rng, TAU } from '../core/math';
import { inMap, Land, landAt, type LandInfo } from './land';
import { cowSpots, toWorld } from './landmarks';
import { MAP, offshore } from './nature';
import type { Road, RoadNetwork } from './roads';
import type { Scatter } from './scatter';
import type { Sites } from './sites';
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
  townHeight,
} from './town';

export interface Spot {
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

export interface GantryPanel {
  text: string;
  arrow: 'up' | 'right';
  exit?: boolean;
}

export type BeachKind = 'parasol' | 'lounger' | 'hut' | 'boat' | 'jetty';
export interface BeachThing extends Spot {
  kind: BeachKind;
  angle: number;
  tint: number;
}

export type Stall = Spot & { angle: number; seed: number };
type Scooter = Spot & { yaw: number; color: number };

export interface Dressing {
  /** Masonry arches between the walls of an alley. */
  arches: Span[];
  /** Strings of little flags and bulbs across a street. */
  bunting: Span[];
  scooters: Scooter[];
  planters: (Spot & { seed: number })[];
  stalls: Stall[];
  manholes: (Spot & { angle: number })[];
  pigeons: (Spot & { yaw: number })[];
  boulders: (Spot & { r: number; rot: number; shape: number; tint: number })[];
  /** Dry-stone walls beside a road, in sample indices. */
  walls: { road: Road; lat: number; from: number; to: number }[];
  balloons: (Spot & { tint: number })[];
  /** Tall double lamps down the middle of the motorway. */
  masts: (Spot & { angle: number })[];
  /** Sign bridges: the way they face and what each panel says. */
  gantries: { road: Road; t: number; ahead: 1 | -1; panels: readonly GantryPanel[] }[];
  /** Woodland floor: 0 logs, 1 stumps, 2 toadstools. */
  litter: (Spot & { kind: number; rot: number; k: number })[];
  /** Post-and-rail runs. */
  fences: Spot[][];
  beach: BeachThing[];
}

const SCOOTERS = [0x8fc4b7, 0xf2e8d5, 0xd9593f, 0xe8b84a, 0x7f9fc0, 0xe9a7a0] as const;

const onTown = (u: number, v: number): Spot & { angle: number } => {
  const p = planToWorld(u, v);
  return { ...p, y: townHeight(p.x, p.z), angle: planFrame(u, v).angle };
};

export function dress(terrain: Terrain, roads: RoadNetwork, s: Scatter, sites: Sites): Dressing {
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
    masts: [],
    gantries: [],
    litter: [],
    fences: [],
    beach: [],
  };
  dressAlleys(out, s);
  dressStreets(out, s);
  dressPlaza(out);
  dressSquares(out);
  dressCountry(out, terrain, roads, s, sites);
  dressMotorway(out, roads);
  dressBeach(out, terrain, roads, s, sites);
  fencePaddocks(out, terrain, roads, sites);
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

/** Flocks on the squares and lawns of the city. */
function dressSquares(out: Dressing): void {
  const rng = new Rng(6161);
  const flock = (d: District, u: number, v: number, lift: number, count: number): void => {
    for (let i = 0; i < count; i++) {
      const w = d.spot(u + rng.range(-3.4, 3.4), v + rng.range(-3.4, 3.4));
      out.pigeons.push({ x: w.x, y: w.y + lift, z: w.z, yaw: rng.range(0, TAU) });
    }
  };
  for (const [a, r] of [
    [0.7, 13],
    [2.5, 15],
    [4.4, 14],
  ] as const) {
    flock(CENTRE, OBELISK.u + Math.cos(a) * r, OBELISK.v + Math.sin(a) * r * 0.8, 0.07, 11);
  }
  for (const d of [CENTRE, ...SUBURBS]) {
    for (const b of d.blocks) {
      if (b.kind === 'park') flock(d, (b.u0 + b.u1) / 2 + 4, (b.v0 + b.v1) / 2 - 3, CURB, 9);
    }
  }
}

function dressCountry(out: Dressing, terrain: Terrain, roads: RoadNetwork, s: Scatter, sites: Sites): void {
  const plan: PlanPoint = { u: 0, v: 0 };
  const info: LandInfo = { land: Land.Meadow, edge: 0, fu: 0, fv: 0, id: 0 };
  const trunks = new Map<number, { x: number; z: number }[]>();
  const cell = (x: number, z: number): number => Math.floor(x / 8 + 512) * 4096 + Math.floor(z / 8 + 512);
  for (const t of s.trees) {
    if (t.kind === 'vine') continue;
    const k = cell(t.x, t.z);
    const list = trunks.get(k);
    if (list) list.push(t);
    else trunks.set(k, [t]);
  }
  const open = (x: number, z: number, pad: number): boolean => {
    for (const dx of [-8, 0, 8]) {
      for (const dz of [-8, 0, 8]) {
        for (const t of trunks.get(cell(x + dx, z + dz)) ?? []) {
          if (Math.abs(t.x - x) <= pad && Math.abs(t.z - z) <= pad) return false;
        }
      }
    }
    return true;
  };
  const clear = (x: number, z: number, pad: number): boolean =>
    open(x, z, pad) &&
    !sites.taken(x, z, pad) &&
    s.farms.every((f) => Math.hypot(f.x - x, f.z - z) > Math.max(f.width, f.depth) * 0.6 + 3) &&
    s.signs.every((g) => Math.hypot(g.x - x, g.z - z) > 2.5) &&
    s.poles.every((g) => Math.hypot(g.x - x, g.z - z) > 1.5);

  const step = 13;
  for (let gx = Math.ceil(MAP.x0 / step); gx <= Math.floor(MAP.x1 / step); gx++) {
    for (let gz = Math.ceil(MAP.z0 / step); gz <= Math.floor(MAP.z1 / step); gz++) {
      const h = (k: number): number => hash2(gx, gz, 900 + k);
      const x = (gx + h(0)) * step;
      const z = (gz + h(1)) * step;
      if (!inMap(x, z) || (z > 560 && offshore(x, z) > 20)) continue;
      const { land } = landAt(x, z, info);
      const wild =
        land === Land.Mountain || (land === Land.Forest && terrain.height(x, z) > 150)
          ? 0.2
          : land === Land.Shore
            ? 0.16
            : land === Land.Scrub
              ? 0.17
              : 0.01;
      // Fallen wood, stumps and toadstools under the trees.
      const shade =
        land === Land.Wood ||
        ((land === Land.Forest || land === Land.Mountain) && terrain.height(x, z) < 110);
      const near = roads.nearest(x, z);
      if (near && near.dist < near.road.half + 5) continue;
      if (
        shade &&
        near &&
        h(21) < 0.5 &&
        townDistance(x, z, plan) > 6 &&
        clear(x, z, 1.4) &&
        terrain.slope(x, z) < 0.5
      ) {
        const y = terrain.height(x, z);
        out.litter.push({ kind: Math.floor(h(22) * 3), x, y, z, rot: h(23) * TAU, k: 0.8 + h(24) * 0.5 });
        continue;
      }
      const y = terrain.height(x, z);
      if (h(2) > wild + noise2(x * 0.03, z * 0.03, 91) * wild) continue;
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
          r: ((i ? 0.35 : 0.6) + h(12 + i) * 0.6) * (land === Land.Mountain && !near ? 2.6 : 1),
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
    if ((road.kind !== 'country' && road.kind !== 'pass') || road.id === 'cypress') continue;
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
            !road.isTunnel(k) &&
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

function dressMotorway(out: Dressing, roads: RoadNetwork): void {
  const road = roads.roads.find((r) => r.id === 'motorway')!;
  const at = (x: number, z: number): number => roads.nearest(x, z, (r) => r === road)!.t;
  for (let i = 20; i < road.n - 20; i += 9) {
    // Lit around the interchanges and the tunnel mouths.
    const lit = road.z[i]! > -680 && road.x[i]! > 0;
    if (!lit || road.isTunnel(i)) continue;
    const p = road.offset(i, 0);
    out.masts.push({ x: p.x, y: p.y, z: p.z, angle: Math.atan2(p.tz, p.tx) });
  }
  const ring = roads.roads.find((r) => r.id === 'ring')!;
  for (let i = 24; i < ring.n - 24; i += 9) {
    // Lit all the way round the city.
    if (ring.x[i]! > -1540 || ring.isTunnel(i)) continue;
    const p = ring.offset(i, 0);
    out.masts.push({ x: p.x, y: p.y, z: p.z, angle: Math.atan2(p.tz, p.tx) });
  }
  const town = at(386, 12);
  const hills = at(384, -506);
  const m = (metres: number): number => metres / road.step;
  const add = (t: number, ahead: 1 | -1, ...panels: GantryPanel[]): void => {
    out.gantries.push({ road, t, ahead, panels });
  };
  add(town - m(250), 1, { text: 'Montagne', arrow: 'up' }, { text: 'Centro', arrow: 'right', exit: true });
  add(town + m(210), -1, { text: 'Mare', arrow: 'up' }, { text: 'Centro', arrow: 'right', exit: true });
  add(hills - m(215), 1, { text: 'Tunnel', arrow: 'up' }, { text: 'Colline', arrow: 'right', exit: true });
  add(hills + m(150), -1, { text: 'Mare', arrow: 'up' }, { text: 'Colline', arrow: 'right', exit: true });
  add(at(-1008, -240), 1, { text: 'Costa', arrow: 'up' }, { text: 'Mare', arrow: 'up' });
  add(at(-1008, -200), -1, { text: 'Montagne', arrow: 'up' }, { text: 'Tunnel', arrow: 'up' });
  const over = (x: number, z: number, ahead: 1 | -1, on: string, off: string): void => {
    const t = roads.nearest(x, z, (r) => r === ring)!.t;
    const panels: GantryPanel[] = [
      { text: on, arrow: 'up' },
      { text: off, arrow: 'right', exit: true },
    ];
    out.gantries.push({ road: ring, t, ahead, panels });
  };
  over(-1545, -145, 1, 'Ponente', 'Centro');
  over(-2250, -308, 1, 'Mare', 'Colle');
  over(-2990, -140, 1, 'Mare', 'Centro');
  over(-3018, 268, -1, 'Colle', 'Centro');
  over(-2755, -322, -1, 'Levante', 'Centro');
  over(-2010, -163, -1, 'Colline', 'Levante');
  over(-1250, -122, -1, 'Colline', 'Tunnel');
}

/** A bathing beach below the coast road, and boats drawn up along the rest of the shore. */
function dressBeach(out: Dressing, terrain: Terrain, roads: RoadNetwork, s: Scatter, sites: Sites): void {
  const rng = new Rng(8181);
  /** Where the beach at a given x first drops to a height, walking out to sea. */
  const reach = (x: number, h: number): number => {
    let z = 440;
    while (z < 560 && terrain.height(x, z) > h) z += 0.5;
    return z;
  };
  const put = (kind: BeachKind, x: number, z: number, angle: number): boolean => {
    const near = roads.nearest(x, z);
    if (near && near.dist < near.road.half + 6) return false;
    if (sites.taken(x, z, 2) || s.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 1.6)) return false;
    out.beach.push({ kind, x, y: terrain.height(x, z), z, angle, tint: rng.int(0, 1000) });
    return true;
  };
  for (let x = 96; x < 356; x += rng.range(5.2, 7)) {
    const row = rng.int(0, 2);
    const z = reach(x, 2.3 - row * 0.55);
    if (!rng.chance(0.86) || !put('parasol', x, z, rng.range(-0.2, 0.2))) continue;
    for (const side of [-1, 1]) {
      if (rng.chance(0.85)) put('lounger', x + side * 1.15, z + 0.5, rng.range(-0.15, 0.15));
    }
  }
  for (let i = 0; i < 12; i++) put('hut', 128 + i * 3.1, reach(128 + i * 3.1, 3.7), 0);
  for (let i = 0; i < 9; i++) put('hut', 268 + i * 3.1, reach(268 + i * 3.1, 3.7), 0);
  for (const x of [60, 232]) put('jetty', x, reach(x, 0.7), 0);
  for (let x = -640; x < 470; x += rng.range(34, 90)) {
    if (x < 90 || x > 360) put('boat', x, reach(x, 0.9), rng.range(0.7, 2.4));
  }
}

/** Fences round the grazing, broken by a gateway. */
function fencePaddocks(out: Dressing, terrain: Terrain, roads: RoadNetwork, sites: Sites): void {
  const posts = 26;
  for (const p of [...sites.of('flock'), ...sites.of('herd')]) {
    let run: Spot[] = [];
    const flush = (): void => {
      if (run.length > 2) out.fences.push(run);
      run = [];
    };
    const cows = p.kind === 'herd' ? cowSpots(p) : [];
    const span = Math.max(p.r, ...cows.map((c) => Math.hypot(c.x, c.z))) + 2.5;
    for (let i = 0; i <= posts - 2; i++) {
      const a = (i / posts) * TAU;
      const w = toWorld(p, Math.cos(a) * span, Math.sin(a) * span * 0.92);
      const near = roads.nearest(w.x, w.z);
      if ((near && near.dist < near.road.half + 2.5) || sites.trackDistance(w.x, w.z) < 1) flush();
      else run.push({ x: w.x, y: terrain.height(w.x, w.z), z: w.z });
    }
    flush();
  }
}
