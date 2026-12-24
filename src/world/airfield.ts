/**
 * The airfield at the end of the long straight: a concrete apron with taxiways out to the runway, a row
 * of buildings looking out over it, and the aircraft parked there.
 *
 * It is all laid out in one frame of its own: +x along the runway, and +z across the apron towards it.
 */
import { clamp01, lerp } from '../core/math';
import { holdFloor, HOLD } from './aircraft';
import { HEADING, onStraight, RUNWAY_FROM } from './plain';
import type { Road, RoadNetwork } from './roads';

/** The middle of the apron: metres along the straight, and north of it. */
const HERE = { s: 3660, north: 100 } as const;
const ORIGIN = onStraight(HERE.s, -HERE.north);
const COS = Math.cos(HEADING);
const SIN = Math.sin(HEADING);
/** Where the edge of the runway lies in this frame. */
const RUNWAY_EDGE = HERE.north - 15;

export const airfieldToWorld = (x: number, z: number): { x: number; z: number } => ({
  x: ORIGIN.x + x * COS - z * SIN,
  z: ORIGIN.z + x * SIN + z * COS,
});

export const worldToAirfield = (x: number, z: number): { x: number; z: number } => ({
  x: (x - ORIGIN.x) * COS + (z - ORIGIN.z) * SIN,
  z: -(x - ORIGIN.x) * SIN + (z - ORIGIN.z) * COS,
});

export const AIRFIELD = {
  /** The middle of the grounds, for the map. */
  middle: ORIGIN,
  /** Two great hangars, and the old one that was there before them. */
  hangars: [
    { x: -146, z: -72, width: 50, depth: 38, height: 15.5, tint: 0 },
    { x: -90, z: -72, width: 50, depth: 38, height: 15.5, tint: 1 },
    { x: -46, z: -59, width: 21, depth: 15, height: 7.6, tint: 0 },
  ],
  hut: { x: -25, z: -60, width: 8, depth: 6 },
  tower: { x: -3, z: -64, radius: 2.7, height: 21 },
  terminal: { x: 44, z: -65, width: 60, depth: 14, height: 5.6 },
  tanks: [
    { x: 92, z: -70, r: 4 },
    { x: 103, z: -70, r: 4 },
    { x: 114, z: -70, r: 4 },
  ],
  /** Where the fire engine stands. */
  station: { x: 146, z: -66, width: 26, depth: 14, height: 6 },
  liner: { x: 44, z: 2, angle: 1.02 },
  propliner: { x: -22, z: 4, angle: 1.02 },
  freighter: { x: -104, z: 0, angle: 0.16 },
  /** In the first hangar, for repair, with its nose to the doors. */
  repair: { x: -146, z: -73, angle: Math.PI / 2 },
  /** Out in the grass, where it was left long ago. */
  wreck: { x: -300, z: -26, angle: -0.5 },
  /** Light aircraft in a row. */
  light: Array.from({ length: 6 }, (_, i) => ({ x: 98 + i * 15, z: -16, angle: 1.25, tint: i })),
  /** Two more in the old hangar and before it. */
  biplane: { x: -47, z: -58, angle: 1.45, tint: 1 },
  stairs: [
    { x: 53.6, z: 14.6, angle: 2.59 },
    { x: -16.8, z: 11.2, angle: 2.59 },
  ],
  tankers: [{ x: -58, z: -14, angle: 0.5 }],
  engines: [{ x: 146, z: -53, angle: Math.PI / 2 }],
  /** A tug with its train of luggage carts. */
  tug: { x: 26, z: -30, angle: 0.12, carts: 3 },
  socks: [
    { x: 62, z: 62 },
    { x: -330, z: 62 },
  ],
  flags: [68, 72, 76].map((x) => ({ x: x + 3, z: -53 })),
  radar: { x: 176, z: -112 },
  barrels: [
    [-32.6, -53],
    [-31.7, -52.6],
    [-32.3, -51.9],
    [122, -66],
    [122.8, -65.4],
  ],
  lamps: [-172, -118, -64, -12, 10, 78, 128, 164],
} as const;

export type PavingKind = 'apron' | 'taxiway' | 'yard';
/** A convex slab, with its corners in order round it. */
export interface Slab {
  kind: PavingKind;
  corners: readonly (readonly [number, number])[];
  /** Lines of the edges: outward normal and offset. */
  edges: readonly (readonly [number, number, number])[];
}

function slab(kind: PavingKind, corners: readonly (readonly [number, number])[]): Slab {
  const n = corners.length;
  const mx = corners.reduce((a, c) => a + c[0], 0) / n;
  const mz = corners.reduce((a, c) => a + c[1], 0) / n;
  const edges = corners.map(([x0, z0], i) => {
    const [x1, z1] = corners[(i + 1) % n]!;
    const l = Math.hypot(x1 - x0, z1 - z0);
    let [nx, nz] = [(z1 - z0) / l, -(x1 - x0) / l];
    if (nx * (mx - x0) + nz * (mz - z0) > 0) [nx, nz] = [-nx, -nz];
    return [nx, nz, nx * x0 + nz * z0] as const;
  });
  return { kind, corners, edges };
}

const rect = (kind: PavingKind, x0: number, z0: number, x1: number, z1: number): Slab =>
  slab(kind, [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
  ]);

/** Middles of the taxiways that run from the apron to the runway, and half their width. */
export const TAXIWAYS = [-168, 0, 168] as const;
export const TAXI_HALF = 9;
/** The taxiway along the runway to its near end. */
export const BACK_TRACK = { from: -452, to: -200, z: 18 } as const;
export const APRON = { x0: -200, x1: 194, z0: -48, z1: 44, back: -94 } as const;
/** The road in from the lagoon bridge, along the edge of the car park. */
const LINK = { z0: -22, z1: -10 } as const;
export const CAR_PARK = { x0: 200, x1: 240, z0: -52, z1: -22 } as const;
/** Wide corners where a taxiway meets something. */
const FLARE = 13;

/** Everything paved at the airfield, all of it level with the runway. */
export class Paving {
  readonly slabs: readonly Slab[];
  private readonly runway: Road | undefined;
  private readonly road: Road | undefined;

  constructor(roads: RoadNetwork) {
    this.runway = roads.roads.find((r) => r.id === 'pista');
    this.road = roads.roads.find((r) => r.id === 'aeroporto');
    if (!this.runway || !this.road) {
      this.slabs = [];
      return;
    }
    const { x0, x1, z0, z1, back } = APRON;
    const slabs = [rect('apron', x0, z0, x1, z1), rect('yard', x0, back, x1, z0)];
    const flares = (x: number, z: number, toX: 1 | -1, toZ: 1 | -1): Slab =>
      slab('taxiway', [
        [x, z],
        [x + toX * FLARE, z],
        [x, z + toZ * FLARE],
      ]);
    for (const x of [...TAXIWAYS, BACK_TRACK.from]) {
      const from = x === BACK_TRACK.from ? BACK_TRACK.z + TAXI_HALF : z1;
      slabs.push(rect('taxiway', x - TAXI_HALF, from, x + TAXI_HALF, RUNWAY_EDGE + 0.3));
      for (const side of [-1, 1] as const) {
        slabs.push(flares(x + side * TAXI_HALF, RUNWAY_EDGE + 0.3, side, -1));
        if (from === z1 || side > 0) slabs.push(flares(x + side * TAXI_HALF, from, side, 1));
      }
    }
    slabs.push(
      rect('taxiway', BACK_TRACK.from - TAXI_HALF, BACK_TRACK.z - TAXI_HALF, x0, BACK_TRACK.z + TAXI_HALF),
      flares(x0, BACK_TRACK.z - TAXI_HALF, -1, -1),
    );
    // Out to the edge of the road, wherever that is.
    const edge = (z: number): number => {
      let x: number = CAR_PARK.x1;
      while (x < 330 && this.roadDistance(x, z) > -0.4) x += 0.1;
      return x;
    };
    slabs.push(
      slab('yard', [
        [x1, LINK.z0],
        [edge(LINK.z0), LINK.z0],
        [edge(LINK.z1), LINK.z1],
        [x1, LINK.z1],
      ]),
      rect('yard', CAR_PARK.x0, CAR_PARK.z0, CAR_PARK.x1, CAR_PARK.z1),
    );
    this.slabs = slabs;
  }

  private roadDistance(x: number, z: number): number {
    const p = airfieldToWorld(x, z);
    const { road } = this;
    let best = Infinity;
    for (let i = Math.floor(road!.n * 0.6); i < road!.n; i++) {
      best = Math.min(best, Math.hypot(road!.x[i]! - p.x, road!.z[i]! - p.z));
    }
    return best - road!.half;
  }

  /** Signed distance past the edge of the nearest paving, exact only close to it; Infinity well away. */
  distance(x: number, z: number): number {
    if (!this.slabs.length) return Infinity;
    const p = worldToAirfield(x, z);
    if (p.x < -520 || p.x > 340 || p.z < APRON.back - 60 || p.z > RUNWAY_EDGE + 60) return Infinity;
    let best = Infinity;
    for (const { edges } of this.slabs) {
      let d = -Infinity;
      for (const [nx, nz, at] of edges) d = Math.max(d, p.x * nx + p.z * nz - at);
      best = Math.min(best, d);
    }
    return best;
  }

  /** Height of the paving, or of what would be paving, at a place. */
  level(x: number, z: number): number {
    const { runway, road } = this;
    if (!runway || !road) return 0;
    const p = worldToAirfield(x, z);
    const t = Math.min(runway.n - 1.001, Math.max(0, (p.x + HERE.s - RUNWAY_FROM) / runway.step));
    const i = Math.floor(t);
    const y = lerp(runway.y[i]!, runway.y[i + 1]!, t - i);
    const far = clamp01((p.x - APRON.x1) / 40);
    if (far === 0) return y;
    // Down to the road it leads to.
    let best = Infinity;
    let at = 0;
    for (let k = Math.floor(road.n * 0.6); k < road.n; k++) {
      const d = Math.hypot(road.x[k]! - x, road.z[k]! - z);
      if (d < best) [best, at] = [d, k];
    }
    return lerp(y, road.y[at]!, far);
  }

  /** The floor of the freighter's hold, or its ramp, for a wheel that is up on it. */
  hold(x: number, y: number, z: number): number | null {
    if (!this.slabs.length) return null;
    const { freighter } = AIRFIELD;
    const p = worldToAirfield(x, z);
    const [dx, dz] = [p.x - freighter.x, p.z - freighter.z];
    if (Math.abs(dx) > 18 || Math.abs(dz) > 18) return null;
    const c = Math.cos(freighter.angle);
    const s = Math.sin(freighter.angle);
    const up = holdFloor(dx * c + dz * s, -dx * s + dz * c);
    if (up === null) return null;
    const floor = this.level(x, z) + up;
    return y > floor - 0.7 ? floor : null;
  }

  /** The roof over the hold, for whoever is in it. */
  roof(x: number, y: number, z: number): number {
    const floor = this.hold(x, y, z);
    if (floor === null || y > floor + HOLD.high) return Infinity;
    const under = floor - this.level(x, z);
    return under > HOLD.floor - 0.01 ? floor + HOLD.high : Infinity;
  }
}

/** A little lamp in the ground, and what it marks. */
export interface FieldLamp {
  x: number;
  z: number;
  marks: 'edge' | 'end' | 'taxiway';
}

/** Lamps along both edges of the runway and across its far end, and on the taxiways. */
export function fieldLamps(): FieldLamp[] {
  const out: FieldLamp[] = [];
  const crossings = [...TAXIWAYS, BACK_TRACK.from];
  for (let x = -460; x < 850; x += 50) {
    const open = crossings.every((t) => Math.abs(x - t) > TAXI_HALF + FLARE + 1);
    // Nor in the mouth of the road from the lagoon.
    if (open && Math.abs(x - 290) > 24) out.push({ x, z: RUNWAY_EDGE - 0.9, marks: 'edge' });
    out.push({ x, z: RUNWAY_EDGE + 30.9, marks: 'edge' });
  }
  for (let k = 2; k <= 6; k++) {
    for (const side of [-1, 1]) out.push({ x: 869, z: HERE.north + side * k * 2.2, marks: 'end' });
  }
  for (const t of TAXIWAYS) {
    for (const side of [-1, 1]) out.push({ x: t + side * (TAXI_HALF + 0.6), z: 64.5, marks: 'taxiway' });
  }
  for (let x = BACK_TRACK.from + 30; x < BACK_TRACK.to - 14; x += 36) {
    for (const side of [-1, 1]) {
      out.push({ x, z: BACK_TRACK.z + side * (TAXI_HALF + 0.6), marks: 'taxiway' });
    }
  }
  return out;
}
