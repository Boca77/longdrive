/** The lie of the land in and around Skopje, and what is known of the whole city from the start. */
import { clamp, lerp, smoothstep } from '../core/math';
import { Quay } from './bank';
import type { Cuttings } from './cutting';
import { Landings } from './landing';
import { Reader } from './read';
import { raised } from './plateau';
import { terrace } from './terrace';
import { Tones } from './tones';
import { Viaduct } from './viaduct';
import { type Box, CITY } from './where';

/** The map, in metres from the middle of the city, in Skopje that of the Stone Bridge: x to the east, z to the south. */
export const AREA: Box = CITY.area;
/** The part of it with the city proper, which is known from afar in finer detail; all of it, if the city does not say. */
export const TOWN: Box = CITY.town ?? AREA;
/** Metres from one height to the next, across a square of the city, and across what one file holds. */
export const GRID = 8;
export const TILE = 512;
/** How many small squares there are to each side of one: what only shows from close by comes and goes with those. */
export const CELLS = 4;
/** In which of them a place is, by metres from the corner of the square. What is over the edge belongs to the last. */
export function cellOf(x: number, z: number): number {
  const at = (v: number): number => Math.min(CELLS - 1, Math.max(0, Math.floor((v / TILE) * CELLS)));
  return at(z) * CELLS + at(x);
}
export const SHEET = 1024;
export const NX = (AREA.x1 - AREA.x0) / GRID + 1;
export const NZ = (AREA.z1 - AREA.z0) / GRID + 1;
export const TILES_X = (AREA.x1 - AREA.x0) / TILE;
export const TILES_Z = (AREA.z1 - AREA.z0) / TILE;
/** Parts of a metre in which places are written down. */
export const UNIT = 16;
/** The game counts heights from 200 metres over the sea, a little below the lowest of the city. */
const FLOOR = 0;
const FINE = 32;
/** The land is a smooth surface over one height in so many, and what is left where people live. */
const WIDE = 8;
const MX = (NX - 1) / WIDE + 1;
const MZ = (NZ - 1) / WIDE + 1;
const WATER_STEP = 64;
/** Metres past its shore that a lake still says how high the water is. */
const SHORE = 12;
const WX = (AREA.x1 - AREA.x0) / WATER_STEP + 1;
const WZ = (AREA.z1 - AREA.z0) / WATER_STEP + 1;

/** What lies on the ground, in the order of the tools. */
export const Lay = {
  None: 0,
  Road: 1,
  Walk: 2,
  Plaza: 3,
  Lot: 4,
  Dirt: 5,
  Verge: 6,
  Path: 7,
  Ballast: 8,
  Water: 9,
} as const;
/** How far each of them stands above the land. */
export const LIFT = [0, 0.05, 0.19, 0.13, 0.04, 0.03, 0.2, 0.06, 0.09, 0] as const;

/** Sorts of street, from the widest down, as OpenStreetMap has them. */
export const Way = {
  Motorway: 0,
  Trunk: 1,
  Primary: 2,
  Secondary: 3,
  Tertiary: 4,
  Residential: 5,
  Unclassified: 6,
  Living: 7,
  Service: 8,
  Track: 9,
  Pedestrian: 10,
  Footway: 11,
  Path: 12,
  Cycleway: 13,
  Steps: 14,
  Rail: 15,
} as const;

export interface Edge {
  id: number;
  way: number;
  oneway: boolean;
  link: boolean;
  unpaved: boolean;
  width: number;
  /** Lanes with and against the way it is drawn. */
  lanes: readonly [number, number];
  name: string;
  /** The junctions at its ends. */
  a: number;
  b: number;
  /** x and z in turn. */
  line: Float32Array;
  /** Height where it is up on a deck, else NaN; `null` if it never is. */
  deck: Float32Array | null;
}

interface Still {
  level: number;
  /** x and z in turn, not closed. */
  ring: Float32Array;
  box: readonly [number, number, number, number];
}

/** Whether a place is in a ring, or no further from it than that. */
function about(ring: Float32Array, x: number, z: number, far: number): boolean {
  let within = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [ax, az, bx, bz] = [ring[j]!, ring[j + 1]!, ring[i]!, ring[i + 1]!];
    if (az > z !== bz > z && x < ax + ((bx - ax) * (z - az)) / (bz - az)) within = !within;
    const [dx, dz] = [bx - ax, bz - az];
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    if (Math.hypot(x - ax - t * dx, z - az - t * dz) < far) return true;
  }
  return within;
}

/** Numbers in a grid, each written down as what it differs from what those to the west and north of it say. */
function heightsIn<T extends Int32Array | Uint16Array>(
  r: Reader,
  nx: number,
  nz: number,
  h: T = new Int32Array(nx * nz) as T,
): T {
  const small = r.raw(nx * nz);
  const large = Array.from({ length: r.vu() }, () => r.vu());
  for (let j = 0, i = 0, k = 0; j < nz; j++) {
    // How much this row has gained over the last so far.
    let more = 0;
    for (let x = 0; x < nx; x++, i++) {
      const s = small[i]!;
      const v = s < 255 ? s : large[k++]!;
      more += v & 1 ? -(v + 1) / 2 : v / 2;
      h[i] = (j ? h[i - nx]! : 0) + more;
    }
  }
  return h;
}

export class Lie {
  private readonly heights = new Uint16Array(NX * NZ);
  private readonly water = new Float32Array(WX * WZ);
  readonly names: string[] = [''];
  /** Junctions: x and z in turn, and whether there are lights. */
  readonly nodes: Float32Array;
  readonly lit: Uint8Array;
  readonly edges: Edge[] = [];
  /** How the banks of the Vardar are built up in the city, if the file says so. */
  readonly quay: Quay | null = null;
  /** What colours its walls have, if the file says so. */
  readonly tones: Tones | null = null;
  /** Lakes and ponds, each with a level of its own: the grid has only that of the rivers. */
  private readonly still: Still[] = [];

  private readonly landings: Landings;

  /** What keeps the ground from standing out of the bridges, once those are known. */
  cuttings: Cuttings | null = null;

  /** What carries the railway through the middle of the city, and the platforms on it. */
  readonly viaduct: Viaduct | null = null;

  constructor(readonly bytes: Uint8Array) {
    const r = new Reader(bytes);
    this.readHeights(r);
    let level = 0;
    for (let i = 0; i < this.water.length; i++) this.water[i] = FLOOR + (level += r.vs()) / FINE;
    for (let n = r.vu(); n > 0; n--) this.names.push(r.text());
    const n = r.vu();
    this.nodes = new Float32Array(n * 2);
    this.lit = new Uint8Array(n);
    let [x, z] = [0, 0];
    for (let i = 0; i < n; i++) {
      x += r.vs();
      z += r.vs();
      this.nodes[i * 2] = AREA.x0 + x / UNIT;
      this.nodes[i * 2 + 1] = AREA.z0 + z / UNIT;
      this.lit[i] = r.u8();
    }
    let a = 0;
    for (let id = 0, m = r.vu(); id < m; id++) {
      const way = r.u8();
      const flags = r.u8();
      const width = r.vu() / 10;
      const lanes = r.u8();
      const name = this.names[r.vu()]!;
      a += r.vs();
      const b = a + r.vs();
      const from = [this.nodes[a * 2]! - AREA.x0, this.nodes[a * 2 + 1]! - AREA.z0];
      const line = r.line(AREA.x0, AREA.z0, UNIT, [from[0]! * UNIT, from[1]! * UNIT]);
      let deck: Float32Array | null = null;
      if (flags & 4) {
        deck = new Float32Array(line.length / 2);
        for (let i = 0; i < deck.length; i++) {
          const v = r.vu();
          deck[i] = v ? FLOOR + (v - 1) / FINE : NaN;
        }
      }
      this.edges.push({
        id,
        way,
        oneway: !!(flags & 1),
        link: !!(flags & 2),
        unpaved: !!(flags & 8),
        width,
        lanes: [lanes >> 4, lanes & 15],
        name,
        a,
        b,
        line,
        deck,
      });
    }
    this.landings = new Landings(this.edges);
    // Where a city has no quay there is a nought in its place.
    if (r.at < bytes.length && !bytes[r.at]) r.at++;
    else if (r.at < bytes.length)
      this.quay = new Quay(
        r,
        { x0: AREA.x0, z0: AREA.z0, unit: UNIT },
        (px, pz) => this.level(px, pz),
        (px, pz) => this.land(px, pz),
      );
    if (r.at < bytes.length) this.tones = new Tones(r, AREA.x0, AREA.z0);
    if (r.at < bytes.length) this.readStill(r);
    if (r.at < bytes.length)
      this.viaduct = new Viaduct(r, { x0: AREA.x0, z0: AREA.z0, unit: UNIT, fine: FINE });
  }

  private readHeights(r: Reader): void {
    const base = heightsIn(r, MX, MZ);
    const h = this.heights;
    heightsIn(r, NX, NZ, h);
    // The same spline as in `land`, in whole numbers as the tools do it: first along the rows, then across them.
    const rows = new Int32Array(NX * MZ);
    for (let j = 0; j < MZ; j++) {
      for (let x = 0; x < NX; x++) {
        const c = (x + WIDE / 2) >> 3;
        const k = x - c * WIDE;
        const at = j * MX;
        const [west, here, east] = [at + Math.max(0, c - 1), at + c, at + Math.min(MX - 1, c + 1)];
        rows[j * NX + x] =
          base[west]! * (4 - k) ** 2 + base[here]! * (96 - 2 * k * k) + base[east]! * (4 + k) ** 2;
      }
    }
    for (let z = 0, i = 0; z < NZ; z++) {
      const c = (z + WIDE / 2) >> 3;
      const k = z - c * WIDE;
      const [a, b, d] = [(4 - k) ** 2, 96 - 2 * k * k, (4 + k) ** 2];
      const [north, here, south] = [Math.max(0, c - 1) * NX, c * NX, Math.min(MZ - 1, c + 1) * NX];
      // What is left may be less than nothing, and wraps round to what it should be.
      for (let x = 0; x < NX; x++, i++)
        h[i]! += (rows[north + x]! * a + rows[here + x]! * b + rows[south + x]! * d + 8192) >> 14;
    }
  }

  private readStill(r: Reader): void {
    for (let n = r.vu(); n > 0; n--) {
      const level = FLOOR + r.vs() / FINE;
      const ring = r.line(AREA.x0, AREA.z0, 1);
      const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < ring.length; i++) {
        const k = i % 2;
        box[k] = Math.min(box[k]!, ring[i]! - SHORE);
        box[k + 2] = Math.max(box[k + 2]!, ring[i]! + SHORE);
      }
      this.still.push({ level, ring, box });
    }
  }

  /** At one of the places measured. */
  private spot(i: number, j: number): number {
    return this.heights[clamp(j, 0, NZ - 1) * NX + clamp(i, 0, NX - 1)]!;
  }

  /** Height of the land, with the quay cut into it. */
  height(x: number, z: number): number {
    const built = terrace(x, z);
    if (built !== null) return built;
    const raw = this.landed(x, z);
    return this.dug(x, z, this.quay ? this.quay.height(x, z, raw) : raw);
  }

  private dug(x: number, z: number, h: number): number {
    return this.cuttings ? this.cuttings.below(x, z, h) : h;
  }

  /** The same without the stairs of the quay, for the paving that runs on below them. */
  paving(x: number, z: number): number {
    const built = terrace(x, z);
    if (built !== null) return built;
    const raw = this.landed(x, z);
    return this.dug(x, z, this.quay ? this.quay.height(x, z, raw, false) : raw);
  }

  /** The land, but level from side to side where a street comes down from a bridge, as the bridge is. */
  private landed(x: number, z: number): number {
    let h = this.land(x, z);
    for (const p of this.landings.near(x, z)) {
      const [dx, dz] = [x - p.x, z - p.z];
      const s = dx * p.ux + dz * p.uz;
      const t = Math.abs(dz * p.ux - dx * p.uz);
      if (s < -8 || s > 14 || t > p.half + 3) continue;
      const w = smoothstep(-8, -3, s) * (1 - smoothstep(2, 14, s)) * (1 - smoothstep(p.half, p.half + 3, t));
      if (w > 0) h = lerp(h, this.land(p.x + p.ux * s, p.z + p.uz * s), w);
    }
    return h + raised(x, z);
  }

  /** As it was measured: a smooth surface over the heights, as the tools have it too. */
  land(x: number, z: number): number {
    const u = (x - AREA.x0) / GRID;
    const v = (z - AREA.z0) / GRID;
    const i = Math.floor(u + 0.5);
    const j = Math.floor(v + 0.5);
    const s = u - i;
    const t = v - j;
    const [a0, a1, a2] = [0.5 * (0.5 - s) ** 2, 0.75 - s * s, 0.5 * (0.5 + s) ** 2];
    const [b0, b1, b2] = [0.5 * (0.5 - t) ** 2, 0.75 - t * t, 0.5 * (0.5 + t) ** 2];
    const row = (k: number): number =>
      a0 * this.spot(i - 1, k) + a1 * this.spot(i, k) + a2 * this.spot(i + 1, k);
    return FLOOR + (b0 * row(j - 1) + b1 * row(j) + b2 * row(j + 1)) / FINE;
  }

  /** How it rises along x and z. */
  slope(x: number, z: number): [number, number] {
    const e = 1;
    return [
      (this.paving(x + e, z) - this.paving(x - e, z)) / (2 * e),
      (this.paving(x, z + e) - this.paving(x, z - e)) / (2 * e),
    ];
  }

  /** How high water stands about a place, if there is any. */
  level(x: number, z: number): number {
    for (const { level, ring, box } of this.still)
      if (x > box[0] && z > box[1] && x < box[2] && z < box[3] && about(ring, x, z, SHORE)) return level;
    const u = clamp((x - AREA.x0) / WATER_STEP, 0, WX - 1.001);
    const v = clamp((z - AREA.z0) / WATER_STEP, 0, WZ - 1.001);
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [s, t] = [u - i, v - j];
    const w = this.water;
    const k = j * WX + i;
    return (w[k]! * (1 - s) + w[k + 1]! * s) * (1 - t) + (w[k + WX]! * (1 - s) + w[k + WX + 1]! * s) * t;
  }

  inside(x: number, z: number, pad = 0): boolean {
    return x > AREA.x0 + pad && x < AREA.x1 - pad && z > AREA.z0 + pad && z < AREA.z1 - pad;
  }
}
