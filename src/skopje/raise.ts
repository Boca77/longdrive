/** Puts walls and roofs on the footprints of one square of the city. */
import { putNets } from './stadiums';
import { ShapeUtils, Vector2 } from 'three';
import { hash2 } from '../core/math';
import { type Bare, strip } from '../render/bake';
import {
  BAYS,
  BLANK,
  FacadeBuilder,
  OWNERS,
  HOLLOW,
  PANELS,
  PLAIN,
  SHOPS,
  STEADY,
} from '../render/city/facade';
import { Springs } from '../render/springs';
import { blend, type Cast, frame, GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { CANVAS, inBazaar, WOODS } from './bazaar';
import { greenhouse } from './farm';
import { garage, over, stand } from './levels';
import { balcony, door, dyed, railOf } from './balcony';
import { bayfront } from './bayfront';
import { putGolden } from './golden';
import { aloft, cooler, coping, dish, fitted, flowers, gutter, plumbed, washing } from './fittings';
import { putSeen, trimSeen } from './fronts';
import { cellOf, CELLS, type Lie } from './lie';
import { CURTAIN, DARK_GLASS, LEAD, STONE } from './look';
import { build as buildMark, isMark } from './marks';
import { detailMonuments, putMonuments } from './monuments';
import { bannerOn, hang } from './banner';
import { sunned } from './looks';
import { equip } from './rooftop';
import { putSites } from './sites';
import { signOn } from './signs';
import { tag } from './tags';
import { PLASTER, SAN_FRANCISCO, SKOPJE } from './where';
import { homelyRelief, type Manner, mannerOf, shaped } from './relief';
import { type House, Kind, type Rings, Roof, type Tile, Tint } from './tile';

export { LEAD, STONE };

const hues = (...list: number[]): Rgb[] => list.map(rgb);
/** Plaster in the colours of these parts: whites and greys first, then ochre, peach and faded green. */
const HOMES = hues(
  0xdedcd6,
  0xcfccc4,
  0xe6e4df,
  0xc8c1b3,
  0xd6ceb6,
  0xb9b6b0,
  0xcdb9a2,
  0xdad7cf,
  0xb9c0b4,
  0xd3cfc7,
  0xc3a78e,
  0xaeaca8,
);
/** Hollow bricks that have been waiting for their plaster for years. */
const BARE = hues(0xb0694a, 0xa9654a, 0xb97452);
const FLATS = hues(
  0xd3d0c9,
  0xc2beb6,
  0xb5b1aa,
  0xcbb79c,
  0xd8cfb8,
  0xa89a8c,
  0xe0ddd6,
  0xb9bdb2,
  0xc4b29e,
  0xaeb0ae,
  0xdedbd3,
  0xb08a74,
);
/** Towers: panels of concrete painted white, or red brick between bands of concrete. */
const TOWERS = hues(0xdcdad4, 0xc8c4bc, 0xa3705c, 0xd0cabe, 0xc9b79f, 0xbcb7ae, 0xd6d2ca);
/** The City Wall was left as it came out of the moulds. */
const RAW = hues(0xc2bcb1, 0xb6b0a6, 0xc9c3b7, 0xafa9a0);
const SHADES = hues(0x3f7d7c, 0xc4502f, 0xd9a441, 0x3f6d94, 0xa83a35, 0xe6dcc6);
const SIGNS = hues(0xc4302b, 0x2f5f9e, 0x2f7d4f, 0xe0a52e, 0x3a3b40, 0xefe8da, 0x7a3b7c, 0xd9622b);
const OFFICES = hues(0xd8d2c6, 0xbcc6c9, 0xc9bda9, 0xb9b2a8);
const HALLS = hues(0xcfcac0, 0xb8c0c2, 0xa7b3b8, 0xc9b79c, 0xd6cdbd);
const OLD = hues(0xf1e8d6, 0xe8d8b8, 0xf5eee0, 0xe2cba2, 0xd9c3a5);
/** Clay, or shingles, grey and brown. */
const TILES = PLASTER
  ? hues(0xa9624a, 0x9b5642, 0xb27252, 0x8f5846, 0x82604f, 0xac6d50)
  : hues(0x6f6a66, 0x7d756d, 0x5f5d5e, 0x857a6e, 0x74685e, 0x8b857d);
/** Glass and stone of the towers downtown. */
const PANES = hues(0x7f9aa6, 0x6f8794, 0x8ba3a8, 0x5f7680, 0x93a9b3);
const STONES = hues(0xcfc8ba, 0xbdb6a9, 0xd9d4c9, 0xa8937f, 0x9c8a7c, 0xc7bca8, 0xb3b1ab);
const TAR = hues(0x94928e, 0x868482, 0xa09e99, 0x8d8a86);
const SHEETS = hues(0x9fa8aa, 0xb4b5b0, 0x8f9da3, 0xa9927c);
const PLINTH = rgb(0xa89b8d);
const IRON = rgb(0x5d5a5c);

export const pick = <T>(list: readonly T[], n: number): T => list[n % list.length]!;

/** A footprint, measured. */
export interface Plot {
  house: House;
  rings: Rings;
  /** Its middle, half its length and width, and the way its length points. */
  x: number;
  z: number;
  long: number;
  wide: number;
  angle: number;
  /** Whether it fills the rectangle round it. */
  square: boolean;
  /** Whether it has all four corners, so that nobody is stopped by one that is not there. */
  full: boolean;
  /** Lowest and highest ground about it, and its eaves. */
  low: number;
  high: number;
  top: number;
}

const areaOf = (r: Float32Array): number => {
  let sum = 0;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) sum += r[j]! * r[i + 1]! - r[i]! * r[j + 1]!;
  return sum / 2;
};

/** Whether there is a corner of the ring near each of those of the rectangle round it. */
function cornered(
  ring: Float32Array,
  r: { angle: number; u0: number; u1: number; v0: number; v1: number },
): boolean {
  const [c, s] = [Math.cos(r.angle), Math.sin(r.angle)];
  for (const u of [r.u0, r.u1])
    for (const v of [r.v0, r.v1]) {
      const [x, z] = [u * c - v * s, u * s + v * c];
      let near = Infinity;
      for (let i = 0; i < ring.length; i += 2)
        near = Math.min(near, Math.hypot(ring[i]! - x, ring[i + 1]! - z));
      if (near > 0.4) return false;
    }
  return true;
}

/** What may stand in the bazaar without belonging to it. */
const OLDEST: ReadonlySet<number> = new Set([Kind.House, Kind.Flats, Kind.Office, Kind.Shop, Kind.Bazaar]);

/** Colours one remembers: ochre, brick, wine, salmon, moss and dusty blue. */
const BOLD = hues(0xd1a04e, 0xb8653f, 0x8a3f3a, 0xd49a78, 0x8f9a6c, 0xc98a45, 0x8298a5, 0xdcc07a, 0xa8734f);

/** Averages of whole pictures are paler and greyer than the plaster was that is in them. */
function fresh(c: Rgb, seed: number): Rgb {
  const grey = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  const up = (v: number): number => Math.min(1, Math.max(0, (grey + (v - grey) * 1.7) * 0.8));
  const own: Rgb = [up(c[0]), up(c[1]), up(c[2])];
  const luck = hash2(seed, 41, 7);
  return luck < 0.24 ? blend(pick(BOLD, Math.floor(luck * 997)), own, 0.25) : own;
}

export function measure(lie: Lie, house: House): Plot {
  const [ring] = house.rings as [Float32Array];
  let best = { size: Infinity, angle: 0, u0: 0, u1: 0, v0: 0, v1: 0 };
  const n = ring.length;
  for (let i = 0; i < n; i += 2) {
    const [dx, dz] = [ring[(i + 2) % n]! - ring[i]!, ring[(i + 3) % n]! - ring[i + 1]!];
    const l = Math.hypot(dx, dz);
    if (l < 1) continue;
    const [c, s] = [dx / l, dz / l];
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let k = 0; k < n; k += 2) {
      const u = ring[k]! * c + ring[k + 1]! * s;
      const v = -ring[k]! * s + ring[k + 1]! * c;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const size = (u1 - u0) * (v1 - v0);
    if (size < best.size) best = { size, angle: Math.atan2(s, c), u0, u1, v0, v1 };
  }
  const { angle, u0, u1, v0, v1 } = best;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
  let [low, high] = [Infinity, -Infinity];
  for (let i = 0; i < n; i += 2) {
    const h = lie.height(ring[i]!, ring[i + 1]!);
    low = Math.min(low, h);
    high = Math.max(high, h);
  }
  const turned = v1 - v0 > u1 - u0;
  if (house.wall === undefined) {
    const [x, z] = [u * c - v * s, u * s + v * c];
    house.wall = lie.tones?.at(x, z, house.seed) ?? null;
    if (house.wall) house.wall = fresh(house.wall, house.seed);
    // Whatever it says on the map, houses in the lanes of the bazaar have one storey, or two, but for a few high ones.
    const old = OLDEST.has(house.kind) && !house.look && !house.mark && best.size < 800 && inBazaar(x, z);
    if (old && !(house.sure && house.top > 8)) {
      house.kind = Kind.Bazaar;
      if (!house.sure) house.top = Math.min(house.top, hash2(house.seed, Math.round(x), 17) < 0.62 ? 3.9 : 6);
      if (house.roof === Roof.Flat) house.roof = Roof.Hip;
    }
  }
  return {
    house,
    rings: house.rings,
    x: u * c - v * s,
    z: u * s + v * c,
    long: (turned ? v1 - v0 : u1 - u0) / 2,
    wide: (turned ? u1 - u0 : v1 - v0) / 2,
    angle: turned ? angle + Math.PI / 2 : angle,
    square: house.rings.length === 1 && Math.abs(areaOf(ring)) > best.size * 0.87,
    full: house.rings.length === 1 && Math.abs(areaOf(ring)) > best.size * 0.97 && cornered(ring, best),
    low,
    high,
    top: Math.max((low + high) / 2 + house.top, high + 2.2),
  };
}

/** Every wall of a footprint from left to right as seen from outside. */
export function walls(
  rings: Rings,
): { a: [number, number]; b: [number, number]; n: [number, number]; long: number }[] {
  const out = [];
  for (const [k, r] of rings.entries()) {
    const turn = areaOf(r) > 0 !== k > 0;
    const n = r.length;
    for (let i = 0; i < n; i += 2) {
      const p: [number, number] = [r[i]!, r[i + 1]!];
      const q: [number, number] = [r[(i + 2) % n]!, r[(i + 3) % n]!];
      const [a, b] = turn ? [q, p] : [p, q];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (long < 0.05) continue;
      out.push({ a, b, n: [-(b[1] - a[1]) / long, (b[0] - a[0]) / long] as [number, number], long });
    }
  }
  return out;
}

/** What walls and roofs are put together in. */
export class Yard {
  readonly panes = new FacadeBuilder();
  readonly solid = new GeoBuilder();
  /** Eight numbers for each: middle, half extents, angle, bottom, top, and whether cameras are stopped. */
  readonly hard: number[] = [];
  readonly springs = new Springs();
  /** Walls that are taken away once one is close, see `block.ts`: which corners of `panes`, and where the house is. */
  readonly sheets: { from: number; to: number; x: number; z: number }[] = [];

  constructor(readonly lie: Lie) {}

  block(
    x: number,
    z: number,
    hx: number,
    hz: number,
    angle: number,
    y0: number,
    y1: number,
    camera = true,
  ): void {
    this.hard.push(x, z, hx, hz, angle, y0, y1, +camera);
  }

  /** Makes what is there solid. */
  stop(p: Plot, top = p.top): void {
    if (p.full) {
      this.block(p.x, p.z, p.long, p.wide, p.angle, p.low - 3, top);
      return;
    }
    for (const w of walls(p.rings)) {
      if (w.long < 0.4) continue;
      const [mx, mz] = [(w.a[0] + w.b[0]) / 2 - w.n[0] * 0.35, (w.a[1] + w.b[1]) / 2 - w.n[1] * 0.35];
      const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
      this.block(mx, mz, w.long / 2, 0.35, angle, p.low - 3, top);
    }
  }

  /** All the walls from one height to another. */
  round(
    rings: Rings,
    y0: number,
    y1: number,
    f0: number,
    f1: number,
    style: number,
    seed: number,
    c: Rgb,
    lit = c,
  ): void {
    for (const { a, b, n, long } of walls(rings)) {
      const face = style !== BLANK && long < 1.8 ? BLANK : style;
      const at = ([x, z]: [number, number], y: number): { p: P3; n: P3 } => ({
        p: [x, y, z],
        n: [n[0], 0, n[1]],
      });
      this.panes.band(HERE, [at(a, y0), at(b, y0)], [at(a, y1), at(b, y1)], f0, f1, face, seed, c, lit);
    }
  }

  /** A level roof, or a ceiling, seen from below. */
  cap(rings: Rings, y: number, c: Rgb, below = false): void {
    const outline = rings.map((r) =>
      Array.from({ length: r.length / 2 }, (_, i) => new Vector2(r[i * 2], r[i * 2 + 1])),
    );
    const points = outline.flat();
    const at = points.map((p) => this.solid.vertex([p.x, y, p.y], [0, below ? -1 : 1, 0], c));
    for (const [i, j, k] of ShapeUtils.triangulateShape(outline[0]!, outline.slice(1)) as [
      number,
      number,
      number,
    ][]) {
      const [p, q, r] = [points[i]!, points[j]!, points[k]!];
      const up = (q.y - p.y) * (r.x - p.x) - (q.x - p.x) * (r.y - p.y);
      if (up > 0 !== below) this.solid.face(at[i]!, at[j]!, at[k]!);
      else this.solid.face(at[i]!, at[k]!, at[j]!);
    }
  }

  /** A pitched roof over a rectangle, with its eaves out over the walls. */
  pitched(p: Plot, y: number, slope: number, gable: boolean, c: Rgb, wall: Rgb, eaves = 0.42): number {
    const g = this.solid;
    g.at = frame(p.x, y, p.z, p.angle);
    const [l, w] = [p.long + eaves, p.wide + eaves];
    const drop = -eaves * slope;
    const ridge = p.wide * slope;
    const r = gable ? l : Math.max(0.02, l - w);
    const lit = shade(c, 1.08);
    const dim = shade(c, 0.45);
    g.quad([-l, drop, w], [l, drop, w], [r, ridge, 0], [-r, ridge, 0], c, lit);
    g.quad([l, drop, -w], [-l, drop, -w], [-r, ridge, 0], [r, ridge, 0], c, lit);
    if (gable) {
      for (const s of [1, -1]) {
        const e = s * p.long;
        const [a, b]: P3[] = [
          [e, 0, s * p.wide],
          [e, 0, -s * p.wide],
        ];
        g.tri(a!, b!, [e, ridge, 0], wall);
        // Under the ends of the roof.
        g.quad([s * l, drop, -s * w], [e, drop, -s * w], [e, ridge, 0], [s * l, ridge, 0], dim);
        g.quad([e, drop, s * w], [s * l, drop, s * w], [s * l, ridge, 0], [e, ridge, 0], dim);
      }
    } else {
      g.tri([l, drop, w], [l, drop, -w], [r, ridge, 0], c, lit);
      g.tri([-l, drop, -w], [-l, drop, w], [-r, ridge, 0], c, lit);
    }
    g.quad([-l, drop, -w], [l, drop, -w], [l, drop, w], [-l, drop, w], dim);
    g.reset();
    return y + ridge;
  }

  /** Sloping in from every wall up to a level part. Returns whether the outline allows for that. */
  sloped(rings: Rings, y: number, slope: number, c: Rgb): boolean {
    if (rings.length > 1) return false;
    const [r] = rings as [Float32Array];
    const n = r.length / 2;
    const s = areaOf(r) > 0 ? 1 : -1;
    let rim = 0;
    for (let i = 0; i < n; i++)
      rim += Math.hypot(r[((i + 1) % n) * 2]! - r[i * 2]!, r[((i + 1) % n) * 2 + 1]! - r[i * 2 + 1]!);
    const deep = Math.min(3.4, (Math.abs(areaOf(r)) / rim) * 0.85);
    const inner = new Float32Array(r.length);
    const outer = new Float32Array(r.length);
    for (let i = 0; i < n; i++) {
      const at = (k: number): [number, number] => [r[((k + n) % n) * 2]!, r[((k + n) % n) * 2 + 1]!];
      const [p, q, t] = [at(i - 1), at(i), at(i + 1)];
      const [l1, l2] = [Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, Math.hypot(t[0] - q[0], t[1] - q[1]) || 1];
      const n1 = [(-(q[1] - p[1]) / l1) * s, ((q[0] - p[0]) / l1) * s];
      const n2 = [(-(t[1] - q[1]) / l2) * s, ((t[0] - q[0]) / l2) * s];
      const k = 1 + n1[0]! * n2[0]! + n1[1]! * n2[1]!;
      if (k < 0.25) return false;
      const [mx, mz] = [(n1[0]! + n2[0]!) / k, (n1[1]! + n2[1]!) / k];
      inner[i * 2] = q[0] + mx * deep;
      inner[i * 2 + 1] = q[1] + mz * deep;
      outer[i * 2] = q[0] - mx * 0.35;
      outer[i * 2 + 1] = q[1] - mz * 0.35;
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [ax, az] = [r[j * 2]! - r[i * 2]!, r[j * 2 + 1]! - r[i * 2 + 1]!];
      const [bx, bz] = [inner[j * 2]! - inner[i * 2]!, inner[j * 2 + 1]! - inner[i * 2 + 1]!];
      if (ax * bx + az * bz <= 0) return false;
    }
    const lit = shade(c, 1.08);
    for (let i = 0; i < n; i++) {
      const [a, b] = s > 0 ? [(i + 1) % n, i] : [i, (i + 1) % n];
      const low = (k: number): P3 => [outer[k * 2]!, y - 0.35 * slope, outer[k * 2 + 1]!];
      const up = (k: number): P3 => [inner[k * 2]!, y + deep * slope, inner[k * 2 + 1]!];
      this.solid.quad(low(a), low(b), up(b), up(a), c, lit);
    }
    this.cap([inner], y + deep * slope, lit);
    return true;
  }

  dome(x: number, y: number, z: number, r: number, c: Rgb, tall = 1, sides = 14): void {
    const g = this.solid;
    const rows = 5;
    const at: number[][] = [];
    for (let j = 0; j <= rows; j++) {
      const a = (j / rows) * (Math.PI / 2);
      at.push(
        Array.from({ length: sides + 1 }, (_, i) => {
          const b = (i / sides) * Math.PI * 2;
          const n: P3 = [Math.cos(a) * Math.cos(b), Math.sin(a), Math.cos(a) * Math.sin(b)];
          return g.vertex(
            [x + n[0] * r, y + n[1] * r * tall, z + n[2] * r],
            n,
            blend(shade(c, 0.92), shade(c, 1.1), j / rows),
          );
        }),
      );
    }
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < sides; i++) {
        const [a, b, d, e] = [at[j]![i]!, at[j]![i + 1]!, at[j + 1]![i + 1]!, at[j + 1]![i]!];
        g.face(a, d, b);
        g.face(a, e, d);
      }
  }

  minaret(x: number, y: number, z: number, high: number, c = STONE): void {
    const g = this.solid;
    const r = 0.055 * high;
    const w = Math.min(1.5, Math.max(0.75, r));
    g.cylinder(x, y - 1, z, w * 1.35, y + high * 0.28, w * 1.25, 10, c, { cap: false });
    g.cylinder(x, y + high * 0.28, z, w * 1.25, y + high * 0.32, w, 10, c, { cap: false });
    g.cylinder(x, y + high * 0.32, z, w, y + high * 0.72, w * 0.94, 10, c, { cap: false });
    g.cylinder(x, y + high * 0.69, z, w * 0.95, y + high * 0.72, w * 1.75, 12, shade(c, 0.9));
    g.cylinder(x, y + high * 0.72, z, w * 1.75, y + high * 0.75, w * 1.75, 12, c);
    g.cylinder(x, y + high * 0.75, z, w * 0.8, y + high * 0.84, w * 0.8, 10, c, { cap: false });
    g.cylinder(x, y + high * 0.84, z, w * 0.98, y + high, 0.03, 10, LEAD, { cap: false });
    this.block(x, z, w * 1.1, w * 1.1, 0, y - 3, y + high);
  }

  cross(x: number, y: number, z: number, high: number, angle = 0, c = rgb(0xe8c25a)): void {
    const g = this.solid;
    g.at = frame(x, y, z, angle);
    const t = high * 0.05;
    g.box(-t, 0, -t, t, high, t, c);
    g.box(-high * 0.28, high * 0.58, -t, high * 0.28, high * 0.68, t, c);
    g.reset();
  }
}

const HERE = frame(0, 0, 0);

interface Dress {
  storey: number;
  style: number;
  shops: boolean;
  wall: Rgb;
  roof: Rgb;
}

/** Sorts of building whose walls are in the colours of the neighbourhood; the others have their own. */
const LOCAL: ReadonlySet<number> = new Set([
  ...[Kind.House, Kind.Flats, Kind.Tower, Kind.Wall, Kind.Office, Kind.Public, Kind.School, Kind.Shop],
]);

const PLASTERED: ReadonlySet<number> = new Set([Kind.House, Kind.Flats, Kind.Tower, Kind.Wall, Kind.School]);

function dressOf(h: House, away: number): Dress {
  const look = usual(h, away);
  if (h.look) return { ...look, storey: h.look.storey, shops: h.look.foot === 'shops', wall: h.look.wall };
  // A few are as one would expect, for where all pictures are of the same three houses.
  if (h.wall && LOCAL.has(h.kind) && look.style && !isBare(h) && hash2(h.seed, 3, 78) < 0.85)
    look.wall = h.wall;
  // Where somebody has looked, there are shops where they have seen one.
  if (h.shops !== undefined && h.kind !== Kind.Bazaar && h.kind !== Kind.Shop) look.shops = h.shops;
  if (PLASTERED.has(h.kind)) look.wall = sunned(look.wall);
  return look;
}

/** Height of a storey and the sort of windows in it, by what a building is for. */
function usual(h: House, away: number): Dress {
  const { seed: s, kind } = h;
  const some = (n: number): number => hash2(s, n, 77);
  const middle = away < 1900;
  const tiles = pick(TILES, s >> 2);
  const tar = pick(TAR, s >> 3);
  switch (kind) {
    case Kind.House:
      return {
        storey: 2.9,
        style: isBare(h) ? 2 : 1,
        shops: false,
        wall: isBare(h) ? pick(BARE, s) : pick(HOMES, s),
        roof: tiles,
      };
    case Kind.Flats:
      return {
        storey: 2.9,
        style: some(1) < 0.55 ? 2 : some(1) < 0.75 ? 3 : 1,
        shops: middle ? some(2) < 0.4 : some(2) < 0.08,
        wall: pick(FLATS, s),
        roof: tar,
      };
    case Kind.Tower:
      // Offices of glass and stone in San Francisco, and no blocks of concrete.
      if (!PLASTER)
        return {
          storey: 3.8,
          style: some(1) < 0.42 ? 0 : some(1) < 0.75 ? 3 : 4,
          shops: false,
          wall: some(1) < 0.42 ? pick(PANES, s) : pick(STONES, s),
          roof: tar,
        };
      return {
        storey: 3,
        style: some(1) < 0.7 ? 2 : 3,
        shops: false,
        wall: pick(TOWERS, s),
        roof: tar,
      };
    case Kind.Wall:
      return {
        storey: 3,
        style: some(1) < 0.5 ? 2 : 3,
        shops: some(2) < 0.5,
        wall: pick(RAW, s),
        roof: tar,
      };
    case Kind.Office:
      return {
        storey: 3.4,
        style: some(1) < 0.4 ? 0 : some(1) < 0.75 ? 3 : 4,
        shops: middle && some(2) < 0.35,
        wall: some(1) < 0.4 ? rgb(0x7f9aa6) : pick(OFFICES, s),
        roof: tar,
      };
    case Kind.Public:
      return {
        storey: 4,
        style: some(1) < 0.6 ? 4 : 2,
        shops: false,
        wall: pick(OFFICES, s + 2),
        roof: h.roof ? tiles : tar,
      };
    case Kind.School:
      return {
        storey: 3.4,
        style: some(1) < 0.6 ? 3 : 2,
        shops: false,
        wall: pick(OLD, s),
        roof: h.roof ? tiles : tar,
      };
    case Kind.Shop:
      return { storey: 3.6, style: 3, shops: true, wall: pick(OFFICES, s), roof: tar };
    case Kind.Bazaar:
      return { storey: 2.7, style: 1, shops: true, wall: pick(OLD, s), roof: tiles };
    case Kind.Works:
      return {
        storey: 5,
        // The towers of a bridge have no windows.
        style: some(1) < 0.45 && (SKOPJE || h.top < 60) ? 3 : BLANK,
        shops: false,
        wall: pick(HALLS, s),
        roof: pick(SHEETS, s >> 2),
      };
    case Kind.Landmark:
      return { storey: 4, style: 4, shops: false, wall: STONE, roof: tar };
    default:
      return {
        storey: 3,
        style: BLANK,
        shops: false,
        wall: pick(HOMES, s + 3),
        roof: h.roof ? tiles : pick(SHEETS, s),
      };
  }
}

/** Roofs that are something else than one would think, as they look from above. */
const SEEN: Partial<Record<number, Rgb>> = {
  [Tint.Red]: rgb(0xa9553c),
  [Tint.Brown]: rgb(0x835343),
  [Tint.White]: rgb(0xd9d8d2),
  [Tint.Pale]: rgb(0xb3afa7),
  [Tint.Dark]: rgb(0x746f6b),
  [Tint.Green]: rgb(0x6d8c78),
  [Tint.Blue]: rgb(0x617f99),
};
/** Sheets of iron that have gone brown, not tiles. */
const RUST = rgb(0x8d6555);
const roofOf = (h: House, else_: Rgb): Rgb =>
  h.kind === Kind.Works && h.roof === Roof.Flat && h.tint === Tint.Red ? RUST : (SEEN[h.tint] ?? else_);

/** The name of a house, over its door and round the corner. Shops have it on a board in their colours. */
function named(g: GeoBuilder, h: House, p: Plot): void {
  const look = dressOf(h, Math.hypot(p.x, p.z));
  const from = footOf(p, look.shops);
  const all = p.top - from;
  const sides = walls(p.rings).filter((w) => w.long > 6);
  if (!sides.length || all < 3) return;
  sides.sort((a, b) => b.long - a.long);
  const first = sides[0]!;
  const other = sides.find((w) => w.n[0] * first.n[0] + w.n[1] * first.n[1] < 0.3);
  const trade = h.kind === Kind.Shop || h.kind === Kind.Works || h.kind === Kind.Office;
  const c = trade ? dyed(pick(SIGNS, h.seed + h.name.length)) : IRON;
  const pale = c[0] + c[1] + c[2] > 1.05;
  const high = Math.min(trade ? 1.9 : 1.5, all * 0.3);
  const y =
    from + Math.max(look.shops ? Math.min(3.6, all - high - 0.1) : 2.9, Math.min(all - high - 0.35, 7.5));
  // In front of what stands out of the wall.
  const off = h.look?.order === 'slabs' ? 1.25 : h.look ? 0.3 : 0;
  for (const w of other ? [first, other] : [first]) {
    const wide = Math.min(w.long * 0.9, trade ? 22 : 26);
    const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
    const [x, z] = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
    if (trade) {
      const lines = h.name.length > 15 && h.name.includes(' ') ? 2 : 1;
      const need = Math.min(wide, (h.name.length / lines + 3) * 6 * (high / (lines * 9.5)));
      g.at = frame(x, y, z, angle);
      shelf(g, -need / 2, 0, need / 2, high, 0.22 + off, c);
      g.reset();
      signOn(g, { x, y, z, angle, out: 0.24 + off }, h.name, need * 0.92, high, pale ? IRON : CREAM, 2);
    } else signOn(g, { x, y, z, angle, out: 0.09 + off }, h.name, wide * 0.8, high, c, 2);
  }
}

const SLOPE = 0.42;

/** The walls of a house: how high its floors are, and what is painted on them from afar. */
export interface Built {
  foot: number;
  top: number;
  /** How high its shops are, 0 without any. */
  shop: number;
  floors: number;
  step: number;
  style: number;
  seed: number;
  /** The same with all that the shader has to know of it, see `PANELS`. */
  made: number;
  wall: Rgb;
  /** Of its lowest storey. */
  low: Rgb;
  manner: Manner | null;
  /** From where to where, in metres and in storeys, with style, number and colour. */
  sheets: (readonly [y0: number, y1: number, f0: number, f1: number, style: number, seed: number, c: Rgb])[];
}

/** Whether its walls are cut open from close by, with real windows in them, see `block.ts`. */
export const opens = (h: House): boolean =>
  SKOPJE && !h.look && !isMark(h.mark) && (h.kind === Kind.Flats || h.kind === Kind.Shop);

export function builtOf(h: House, p: Plot): Built {
  const look = dressOf(h, Math.hypot(p.x, p.z));
  const foot = footOf(p, look.shops);
  const all = p.top - foot;
  const shop = look.shops && all > 3 ? Math.min(3.5, all) : 0;
  const wall = shade(look.wall, 0.94 + 0.1 * hash2(h.seed, 9, 3));
  const near = opens(h);
  const flats = h.kind === Kind.Flats || h.kind === Kind.Wall;
  // The shader lays bricks where it is as red as that, see `redness` in `facade.ts`.
  const brick = near && flats && look.style > 1 && wall[0] > wall[1] * 1.26 && wall[0] > wall[2] * 1.56;
  const made =
    h.seed +
    (near ? STEADY : 0) +
    (h.kind === Kind.House
      ? PLAIN + HOLLOW
      : h.kind === Kind.Bazaar || h.kind === Kind.Public || brick
        ? PLAIN
        : flats && PLASTER
          ? PANELS + OWNERS
          : PANELS);
  const out: Built = {
    ...{ foot, top: p.top, shop, floors: 0, step: 0, style: look.style, seed: h.seed, made, wall, low: wall },
    ...{ manner: null, sheets: [] },
  };
  const { sheets } = out;
  if (shop) {
    const front = h.kind === Kind.Bazaar ? pick(WOODS, h.seed) : wall;
    sheets.push([foot, foot + shop, 0, 1, SHOPS, h.seed + (near ? STEADY : 0), front]);
  }
  const [rest, base] = [all - shop, foot + shop];
  if (rest <= 0.8) {
    // Too low for a window, but not for a wall.
    if (near && rest > 0.01) sheets.push([base, p.top, 0, 1, BLANK, h.seed, wall]);
    return out;
  }
  const n = (out.floors = Math.max(1, Math.round(rest / look.storey)));
  const step = (out.step = rest / n);
  if (modelled(h) && n > 1) {
    out.manner = brick ? 'bones' : mannerOf(h.seed);
    // The ground floor is darker, as the plaster there is made to be brushed against.
    if (!shop) out.low = shade(wall, 0.74);
    sheets.push([base, base + step, 1, 2, look.style, made, out.low]);
    sheets.push([base + step, p.top, 2, 1 + n, look.style, made, wall]);
  } else sheets.push([base, p.top, 1, 1 + n, look.style, made, wall]);
  return out;
}

/** Houses that nobody has plastered yet. */
const isBare = (h: House): boolean => SKOPJE && h.kind === Kind.House && hash2(h.seed, 41, 7) < 0.13;

/** Whether its fronts are given some depth, see `relief.ts`. Towers have ribs of their own. */
const modelled = (h: House): boolean =>
  PLASTER && !h.look && (h.kind === Kind.Flats || h.kind === Kind.School || h.kind === Kind.Office);

/** Where the ground floor begins: on a slope the upper side is let into the hill. */
function footOf(p: Plot, shops: boolean): number {
  const d = p.high - p.low;
  return d > 0.3 ? p.low + 0.1 + d * (shops ? 0.3 : 0.6) : p.low - 0.1;
}

function put(y: Yard, h: House, p: Plot): void {
  const { solid } = y;
  const away = Math.hypot(p.x, p.z);
  const look = dressOf(h, away);
  if (h.kind === Kind.Canopy) {
    y.cap(p.rings, p.top, rgb(0xb9b4aa));
    y.round(p.rings, p.top - 0.35, p.top, 0, 1, BLANK, h.seed, rgb(0xa8a299));
    const [c, s] = [Math.cos(p.angle), Math.sin(p.angle)];
    for (const u of [-0.8, 0.8])
      for (const v of [-0.7, 0.7]) {
        const [a, b] = [u * p.long, v * p.wide];
        const [x, z] = [p.x + a * c - b * s, p.z + a * s + b * c];
        solid.cylinder(x, p.low - 0.5, z, 0.12, p.top - 0.2, 0.12, 6, IRON, { cap: false });
        y.block(x, z, 0.14, 0.14, 0, p.low - 1, p.top - 0.3, false);
      }
    return;
  }
  if (h.kind === Kind.Tunnel) return greenhouse(y, p);
  if (h.kind === Kind.Garage) return garage(y, p);
  if (h.kind === Kind.Stand) return stand(y, p);
  if (h.kind === Kind.Over) {
    const host = h.host ?? h;
    if (host.wall === undefined) measure(y.lie, host);
    const own = dressOf(host, away);
    const wall = shade(own.wall, 0.94 + 0.1 * hash2(host.seed, 9, 3));
    return over(y, p, { storey: own.storey, style: own.style, wall, roof: roofOf(host, own.roof) });
  }
  if (h.kind === Kind.Mosque) {
    shrine(y, p, false);
    return;
  }
  if (h.kind === Kind.Church) {
    if (SKOPJE) shrine(y, p, true);
    else chapel(y, p);
    return;
  }
  if (h.look) {
    putSeen(y, h, p, h.look, footOf(p, look.shops));
    return;
  }
  y.stop(p);
  let from = p.low - 0.5;
  const foot = footOf(p, look.shops);
  if (p.high - p.low > 0.3)
    y.round(p.rings, from, foot, 0, 1, BLANK, h.seed, look.wall === STONE ? STONE : PLINTH);
  from = foot;
  const roof = shade(roofOf(h, look.roof), 0.9 + 0.2 * hash2(h.seed, 5, 3));
  const { shop, wall, floors, step, manner, sheets } = builtOf(h, p);
  const first = y.panes.corners;
  for (const [y0, y1, f0, f1, style, seed, c] of sheets) y.round(p.rings, y0, y1, f0, f1, style, seed, c);
  if (opens(h)) y.sheets.push({ from: first, to: y.panes.corners, x: p.x, z: p.z });
  if (manner) {
    const eaves = h.roof === Roof.Hip || h.roof === Roof.Gable;
    for (const w of walls(p.rings)) {
      face(solid, w, from + shop);
      const top = p.top - from - shop + 0.45;
      shaped(solid, { long: w.long, floors, step, top, style: look.style, eaves }, manner, wall, h.seed);
    }
    solid.reset();
  }
  if (!PLASTER && h.kind === Kind.Tower) crowned(y, p, wall);
  else if (h.kind === Kind.Tower || h.kind === Kind.Wall) ribs(y, p, from + shop, wall);
  const pitch = h.roof === Roof.Hip || h.roof === Roof.Gable;
  if (pitch && p.square && p.wide < 13) y.pitched(p, p.top, SLOPE, h.roof === Roof.Gable, roof, wall);
  else if (pitch && y.sloped(p.rings, p.top, SLOPE, roof)) return;
  else if (h.roof === Roof.Shallow && p.square) y.pitched(p, p.top, 0.14, true, roof, wall, 0.2);
  else {
    // The wall goes on a little past the roof.
    y.round(p.rings, p.top, p.top + 0.45, 0, 1, BLANK, h.seed, shade(wall, 0.93));
    y.cap(p.rings, p.top + 0.45, roof);
    if (h.kind === Kind.Works && p.wide > 18) lanterns(y, p, roof);
  }
}

/** Tells whether a place, along a house and across it from its middle, is within its walls, courtyards left out. */
export function holder(p: Plot): (u: number, v: number) => boolean {
  const [c, s] = [Math.cos(p.angle), Math.sin(p.angle)];
  return (u, v) => {
    const [x, z] = [p.x + u * c - v * s, p.z + u * s + v * c];
    let odd = false;
    for (const ring of p.rings)
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const [ax, az, bx, bz] = [ring[i]!, ring[i + 1]!, ring[j]!, ring[j + 1]!];
        if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd;
      }
    return odd;
  };
}

const lanternRows = (p: Plot): number => Math.max(1, Math.floor((p.wide * 2) / 26));

const EQUIPPED: ReadonlySet<number> = new Set([Kind.Office, Kind.Public, Kind.Shop, Kind.Works, Kind.School]);

/** Machines and skylights on large level roofs, clear of the edge, of the head of the stairs and of rows of glass. */
function machinery(g: GeoBuilder, h: House, p: Plot): void {
  if (h.roof !== Roof.Flat || h.look?.mansard || !EQUIPPED.has(h.kind) || p.wide < 6 || p.long < 9) return;
  const holds = holder(p);
  const rows = lanternRows(p);
  const glazed = h.kind === Kind.Works && p.wide > 18 && !h.look;
  const stairs = !h.look && h.kind !== Kind.Works;
  g.at = frame(p.x, p.top + 0.46, p.z, p.angle);
  equip(g, p.long, p.wide, h.seed + Math.round(p.x), (u, v, room) => {
    if (stairs && Math.abs(v) < 2 + room) return false;
    if (glazed) {
      const each = (p.wide * 2) / rows;
      const off = (((v + p.wide) % each) + each) % each;
      if (Math.abs(off - each / 2) < 3.4 + room) return false;
    }
    const far = room + 0.6;
    return [-far, 0, far].every((a) => [-far, 0, far].every((b) => holds(u + a, v + b)));
  });
  g.reset();
}

/** Rows of glass on the roof of a large hall, that let in light and let out smoke. */
function lanterns(y: Yard, p: Plot, roof: Rgb): void {
  const g = y.solid;
  const holds = holder(p);
  const rows = lanternRows(p);
  const each = (p.wide * 2) / rows;
  const part = 12;
  const tall = 2.3;
  const glass = rgb(0x7d949c);
  g.at = frame(p.x, p.top + 0.45, p.z, p.angle);
  for (let i = 0; i < rows; i++) {
    const v = -p.wide + (i + 0.5) * each;
    let from: number | null = null;
    for (let u = -p.long + 7; u < p.long - 7 + part; u += part) {
      const on = u + part <= p.long - 5 && [u, u + part].every((e) => holds(e, v - 5) && holds(e, v + 5));
      if (on) from ??= u;
      else if (from !== null) {
        const [a, b] = [from, u - 1.5];
        g.quad([a, 0, v + 3], [b, 0, v + 3], [b, tall - 0.8, v + 3], [a, tall - 0.8, v + 3], glass);
        g.quad([b, 0, v - 3], [a, 0, v - 3], [a, tall - 0.8, v - 3], [b, tall - 0.8, v - 3], glass);
        const lit = shade(roof, 1.08);
        g.quad([a, tall - 0.8, v + 3], [b, tall - 0.8, v + 3], [b, tall, v], [a, tall, v], roof, lit);
        g.quad([b, tall - 0.8, v - 3], [a, tall - 0.8, v - 3], [a, tall, v], [b, tall, v], roof, lit);
        for (const [e, k] of [
          [b, 1],
          [a, -1],
        ] as const) {
          g.quad(
            [e, 0, v + 3 * k],
            [e, 0, v - 3 * k],
            [e, tall - 0.8, v - 3 * k],
            [e, tall - 0.8, v + 3 * k],
            glass,
          );
          g.tri([e, tall - 0.8, v + 3 * k], [e, tall - 0.8, v - 3 * k], [e, tall, v], roof);
        }
        from = null;
      }
    }
  }
  g.reset();
}

/** What stands on the roof of a tower of offices: machines behind a wall that is set back. */
function crowned(y: Yard, p: Plot, wall: Rgb): void {
  if (!p.square || p.wide < 7) return;
  const [l, w, high] = [p.long * 0.62, p.wide * 0.62, 3.5 + (p.house.seed % 4)];
  y.solid.at = frame(p.x, p.top, p.z, p.angle);
  y.solid.box(-l, 0, -w, l, high, w, shade(wall, 0.85), { top: shade(wall, 0.6) });
  y.solid.reset();
}

/** How far apart the walls between the flats are that show on the outside of towers. */
const FLAT_WIDE = 6.4;

/** What makes a tower more than a box: upright walls that stand out from it, and steps at the top. */
function ribs(y: Yard, p: Plot, foot: number, wall: Rgb): void {
  const brick = wall[1] < wall[0] * 0.55;
  const c = brick ? CREAM : shade(wall, 1.06);
  const g = y.solid;
  for (const w of walls(p.rings)) {
    if (w.long < 4) continue;
    g.at = frame(
      (w.a[0] + w.b[0]) / 2,
      0,
      (w.a[1] + w.b[1]) / 2,
      Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]),
    );
    const n = Math.max(1, Math.round(w.long / FLAT_WIDE));
    for (let i = 0; i <= n; i++) {
      const u = -w.long / 2 + 0.16 + ((w.long - 0.32) * i) / n;
      g.box(u - 0.16, foot, -0.1, u + 0.16, p.top + (i % 2 ? 1.5 : 0.7), 0.85, brick ? wall : c);
    }
    if (brick)
      for (let h = foot + 6; h < p.top; h += 6) g.box(-w.long / 2, h - 0.2, 0, w.long / 2, h + 0.15, 0.12, c);
  }
  g.reset();
  if (!p.square || p.wide < 6) return;
  // The top floors step back, and end in slabs that lean.
  const { long: l, wide: w } = p;
  const s = p.house.seed;
  g.at = frame(p.x, p.top, p.z, p.angle);
  const parts: [number, number, number][] =
    l > w * 1.5
      ? [
          [-0.55, 0.34, 3.4],
          [0.5, 0.36, s % 2 ? 6 : 3.2],
        ]
      : [[0, 0.55, s % 2 ? 5.6 : 3.2]];
  for (const [at, half, high] of parts) {
    const [u0, u1, v] = [(at - half) * l, (at + half) * l, w * 0.62];
    g.box(u0, 0, -v, u1, high, v, shade(wall, 0.97), { top: shade(wall, 0.7) });
    for (const e of [-1, 1]) {
      const [a, b] = [e * (v + 0.05), e * (v + 1.9)];
      const [lo, hi]: [P3, P3][] = [
        [
          [u0, high + 0.5, a],
          [u1, high + 0.5, a],
        ],
        [
          [u0, high - 1.3, b],
          [u1, high - 1.3, b],
        ],
      ] as [P3, P3][];
      if (e > 0) g.quad(hi![0], hi![1], lo![1], lo![0], shade(c, 0.9), c);
      else g.quad(hi![1], hi![0], lo![0], lo![1], shade(c, 0.9), c);
      if (e > 0) g.quad(lo![0], lo![1], hi![1], hi![0], shade(c, 0.6));
      else g.quad(lo![1], lo![0], hi![0], hi![1], shade(c, 0.6));
    }
  }
  g.reset();
}

/** Mosques in the villages by Saraj that have two minarets in photographs. */
const TWINS = [
  [-8665, 629, 'along'],
  [-7538, 229, 'across'],
] as const;

/** A mosque or a church that nobody has built by hand. */
function shrine(y: Yard, p: Plot, church: boolean): void {
  const { house: h } = p;
  const wall = church
    ? pick(hues(0xf0e6d2, 0xe5d3b4, 0xd9b48f), h.seed)
    : pick(hues(0xeee6d6, 0xdccdb2), h.seed);
  const r = Math.min(p.wide * 0.62, 7);
  y.stop(p);
  y.round(p.rings, p.low - 0.5, p.top, 0, Math.max(1, Math.round(p.top - p.low) / 4.5), 4, h.seed, wall);
  const roof = church ? pick(TILES, h.seed) : LEAD;
  if (!y.sloped(p.rings, p.top, 0.3, roof)) y.cap(p.rings, p.top, roof);
  const foot = p.top + 0.6;
  y.solid.cylinder(p.x, p.top - 0.5, p.z, r, foot + r * (church ? 0.75 : 0.25), r * 0.97, 14, wall, {
    cap: false,
  });
  const up = foot + r * (church ? 0.75 : 0.25);
  y.dome(p.x, up, p.z, r * 1.04, roof, church ? 0.95 : 0.72);
  const [c, s] = [Math.cos(p.angle), Math.sin(p.angle)];
  if (church) {
    y.cross(p.x, up + r * 0.95, p.z, 1.9, p.angle);
    if (p.long < 7) return;
    // A belfry at one end.
    const [x, z] = [p.x + c * (p.long - 1.8), p.z + s * (p.long - 1.8)];
    y.solid.at = frame(x, p.top - 1, z, p.angle);
    y.solid.box(-1.5, 0, -1.5, 1.5, r + 4.5, 1.5, wall);
    y.solid.reset();
    y.dome(x, p.top + r + 3.5, z, 1.55, roof, 1, 10);
    y.cross(x, p.top + r + 5, z, 1.5, p.angle);
  } else {
    // By that corner of the hall which sticks out the furthest, and never into the street beside it.
    const ring = p.rings[0]!;
    let far = 0;
    let [x, z] = [p.x, p.z];
    for (let i = 0; i < ring.length; i += 2) {
      const [dx, dz] = [ring[i]! - p.x, ring[i + 1]! - p.z];
      const d = Math.hypot(dx, dz);
      if (d <= far) continue;
      far = d;
      [x, z] = [p.x + dx * (1 - 1.5 / d), p.z + dz * (1 - 1.5 / d)];
    }
    const tall = Math.max(17, (p.top - p.low) * 2.6);
    y.minaret(x, y.lie.height(x, z), z, tall);
    const twin = TWINS.find(([a, b]) => Math.hypot(p.x - a, p.z - b) < 8);
    if (!twin) return;
    // The other one stands at the next corner, along the hall or across it, wherever there is no lane.
    const [dx, dz] = twin[2] === 'along' ? [c, s] : [-s, c];
    const d = (x - p.x) * dx + (z - p.z) * dz;
    [x, z] = [x - 1.9 * d * dx, z - 1.9 * d * dz];
    y.minaret(x, y.lie.height(x, z), z, tall);
  }
}

/** A church of the west that nobody has built by hand: a hall under a ridge, and a tower with a spire at one end. */
function chapel(y: Yard, p: Plot): void {
  const { house: h } = p;
  const wall = pick(hues(0xd9d2c4, 0xb9a48c, 0xc9c5bd, 0xa8826a), h.seed);
  const roof = pick(TILES, h.seed);
  y.stop(p);
  y.round(p.rings, p.low - 0.5, p.top, 0, Math.max(1, Math.round((p.top - p.low) / 4.5)), 4, h.seed, wall);
  if (p.square && p.wide < 13) y.pitched(p, p.top, 0.7, true, roof, wall);
  else if (!y.sloped(p.rings, p.top, SLOPE, roof)) y.cap(p.rings, p.top, roof);
  if (p.long < 7 || !p.square) return;
  const [c, s] = [Math.cos(p.angle), Math.sin(p.angle)];
  const half = Math.min(2.4, p.wide * 0.4);
  const [x, z] = [p.x + c * (p.long - half - 0.2), p.z + s * (p.long - half - 0.2)];
  const high = Math.min(p.wide, 13) * 0.7 + 5;
  y.solid.at = frame(x, p.top - 1, z, p.angle);
  y.solid.box(-half, 0, -half, half, high, half, wall);
  y.solid.reset();
  const up = p.top - 1 + high;
  y.solid.cylinder(x, up, z, half, up + half * 3, 0.08, 8, roof, { cap: false });
  y.cross(x, up + half * 3, z, 1.5, p.angle);
}

/** What a square of the city looks like from any distance. */
export interface Shell {
  panes: Bare | null;
  /**
   * Where in `panes` the walls that `block.ts` stands in for from close by begin, for each of the small squares, and
   * where the last of them end. All that is always there comes before.
   */
  cuts: Uint32Array;
  solid: Bare | null;
  /** See `Yard.hard`. */
  hard: Float32Array;
  springs: Springs;
  /** See `GeoBuilder.cast`. */
  casts: Cast[];
}

export function raise(lie: Lie, tile: Tile): Shell {
  const y = new Yard(lie);
  for (const h of tile.houses) {
    const p = measure(lie, h);
    if (h.mark && buildMark(y, p)) continue;
    put(y, h, p);
    hang(y.solid, h, p, tile.houses);
  }
  putMonuments(lie, tile, y);
  putSites(tile, y);
  if (SKOPJE) putNets(tile, y);
  else if (SAN_FRANCISCO) putGolden(lie, tile, y);
  const panes = y.panes.empty ? null : strip(y.panes.build());
  return {
    panes,
    cuts: sortOut(panes, y.sheets, tile),
    solid: y.solid.empty ? null : strip(y.solid.build()),
    hard: new Float32Array(y.hard),
    springs: y.springs,
    casts: y.solid.casts,
  };
}

/** Puts walls that come and go behind all others, those of one small square together, and says where they begin. */
function sortOut(panes: Bare | null, sheets: Yard['sheets'], { x0, z0 }: Tile): Uint32Array {
  const cuts = new Uint32Array(CELLS * CELLS + 1);
  if (!panes?.index) return cuts;
  const { index } = panes;
  const [old, gone] = [index.slice(), new Uint8Array(index.length)];
  for (const s of sheets) gone.fill(1, s.from, s.to);
  let at = 0;
  for (let i = 0; i < old.length; i++) if (!gone[i]) index[at++] = old[i]!;
  for (let cell = 0; cell < CELLS * CELLS; cell++) {
    cuts[cell] = at;
    for (const s of sheets)
      if (cellOf(s.x - x0, s.z - z0) === cell) for (let i = s.from; i < s.to; i++) index[at++] = old[i]!;
  }
  cuts[CELLS * CELLS] = at;
  return cuts;
}

/**
 * What only shows from close by: balconies, chimneys, what stands about on roofs. Flats and shops that `opens` lets
 * through have most of it from `block.ts`.
 */
export function trim(lie: Lie, tile: Tile, near: (x: number, z: number) => GeoBuilder): void {
  detailMonuments(lie, tile, near);
  for (const h of tile.houses) {
    if (isMark(h.mark) || h.kind >= Kind.Tunnel) continue;
    const p = measure(lie, h);
    const g = near(p.x, p.z);
    if (h.name) named(g, h, p);
    sprayed(g, h, p);
    fittings(g, h, p);
    machinery(g, h, p);
    if (h.look) {
      trimSeen(g, h, p, h.look, footOf(p, h.look.foot === 'shops'));
      if (h.look.foot === 'plain') entrances(g, h, p);
      continue;
    }
    if (opens(h)) continue;
    const some = (n: number): number => hash2(h.seed * 7 + Math.round(p.x), n + Math.round(p.z), 31);
    if (h.kind === Kind.House && h.roof !== Roof.Flat && p.square) {
      g.at = frame(p.x, p.top, p.z, p.angle);
      const u = p.long * (some(1) - 0.5);
      const v = p.wide * 0.35 * (some(2) < 0.5 ? 1 : -1);
      const high = (p.wide - Math.abs(v)) * SLOPE + 0.9;
      g.box(u - 0.28, 0, v - 0.28, u + 0.28, high, v + 0.28, rgb(some(3) < 0.5 ? 0xc07a58 : 0xd9cdb9), {
        top: rgb(0x4a4446),
      });
      g.reset();
    }
    if (!PLASTER) {
      const dress = dressOf(h, Math.hypot(p.x, p.z));
      shopfronts(g, h, p);
      bayfront(g, lie, h, p, some, {
        foot: footOf(p, dress.shops),
        storey: dress.storey,
        wall: dress.wall,
        shops: dress.shops,
      });
      continue;
    }
    if (h.kind === Kind.House && !h.shops) homely(g, h, p, some);
    const flats = h.kind === Kind.Flats || h.kind === Kind.Tower || h.kind === Kind.Wall;
    if (flats || h.kind === Kind.School || h.kind === Kind.Public) entrances(g, h, p);
    if (h.shops || h.kind === Kind.Bazaar || h.kind === Kind.Shop || flats || h.kind === Kind.Office)
      shopfronts(g, h, p);
    const level = h.roof === Roof.Flat && (flats || h.kind === Kind.Office || h.kind === Kind.Public);
    if (level && p.wide > 5) {
      // The head of the stairs, tanks and a mast.
      g.at = frame(p.x, p.top + 0.4, p.z, p.angle);
      const u = (some(4) - 0.5) * p.long;
      g.box(u - 2.2, 0, -1.6, u + 2.2, 2.4, 1.6, shade(CREAM, 0.9), { top: pick(TAR, h.seed) });
      if (some(5) < 0.6) g.box(-u - 0.9, 0, 0.5, -u + 0.6, 1.1, 1.5, rgb(0x8f979a));
      if (some(6) < 0.5) g.beam([u, 2.4, 0], [u, 6.2, 0], 0.05, IRON);
      aloft(g, p.long, p.wide, h.seed + Math.round(p.x));
      g.reset();
    }
    if (flats) balconies(g, lie, h, p, some, bannerOn(h, p, tile.houses));
    else if (h.kind === Kind.House && p.top - p.high > 4.6 && some(7) < 0.55) balconies(g, lie, h, p, some);
  }
}

const CREAM = rgb(0xe9dfcd);
const SPRAYED: Partial<Record<number, number>> = {
  [Kind.Flats]: 0.2,
  [Kind.Tower]: 0.26,
  [Kind.Wall]: 0.3,
  [Kind.Shed]: 0.3,
  [Kind.Works]: 0.12,
  [Kind.School]: 0.12,
  [Kind.Office]: 0.05,
  [Kind.House]: 0.035,
};
const DOORS = hues(0x6a4630, 0x54382a, 0x8a8d8f, 0xe9e6df, 0x3f4a50);

/** Stands a wall up: along x, with z out of it, from the height of its foot. */
function face(g: GeoBuilder, w: ReturnType<typeof walls>[number], y: number): void {
  const [x, z] = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
  g.at = frame(x, y, z, Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]));
}

/** Sorts of building that people live in, by how much they have hung on them. */
const BUSY: Partial<Record<number, number>> = {
  [Kind.Flats]: 1,
  [Kind.Tower]: 1,
  [Kind.Wall]: 1,
  [Kind.House]: 0.35,
  [Kind.Shop]: 0.5,
  [Kind.Office]: 0.4,
  [Kind.School]: 0.15,
  [Kind.Public]: 0.15,
  [Kind.Bazaar]: 0.2,
};

/** Sills, pipes, gutters and all the rest that is fixed to a house, see `fittings.ts`. */
function fittings(g: GeoBuilder, h: House, p: Plot): void {
  const busy = BUSY[h.kind];
  if (busy === undefined || p.top - p.high < 2.4) return;
  const look = dressOf(h, Math.hypot(p.x, p.z));
  const from = footOf(p, look.shops);
  const all = p.top - from;
  const shop = look.shops && all > 3 ? Math.min(3.5, all) : 0;
  const floors = Math.max(1, Math.round((all - shop) / look.storey));
  const style = h.look ? 0 : look.style;
  const pitch = h.roof === Roof.Hip || h.roof === Roof.Gable;
  const square = p.square && (h.roof === Roof.Shallow || (pitch && p.wide < 13));
  // Two of three family houses that have been plastered have frames round their windows.
  const trimmed = PLASTER && !h.look && h.kind === Kind.House && !isBare(h) && hash2(h.seed, 64, 19) < 0.67;
  const sides = walls(p.rings);
  const long = sides.reduce((a, b) => (b.long > a.long ? b : a));
  sides.forEach((w, k) => {
    if (w.long < 1.8) return;
    face(g, w, from + shop);
    const grid = {
      long: w.long,
      foot: shop + (from - p.low > 0.3 ? from - p.low : 0),
      top: all - shop,
      floors,
      step: (all - shop) / floors,
      style,
      seed: h.seed + Math.round(p.x),
      k,
      own: h.seed,
      wall: look.wall,
      door:
        PLASTER && h.kind === Kind.House && !h.shops && !h.look && w === long
          ? doorway(h, p, w.long, style).i
          : -1,
      framed: trimmed || (modelled(h) && mannerOf(h.seed) === 'framed'),
    };
    if (trimmed && floors > 1) homelyRelief(g, w.long, grid.step, look.wall, h.seed);
    if (all - shop > 0.8 && !opens(h)) fitted(g, grid, PLASTER ? busy : 0);
    if ((PLASTER && !opens(h)) || !fronted(h)) plumbed(g, grid, PLASTER ? busy : 0);
    if (!pitch && !square && !h.look && !(modelled(h) && floors > 1)) coping(g, w.long, grid.top + 0.45);
    if (pitch && !square) gutter(g, -w.long / 2 - 0.3, w.long / 2 + 0.3, grid.top - 0.15, 0.35);
    g.reset();
  });
  if (!square) return;
  const [slope, eaves] = pitch ? [SLOPE, 0.42] : [0.14, 0.2];
  for (const [turn, l, d] of [
    [0, p.long, p.wide],
    [Math.PI, p.long, p.wide],
    [Math.PI / 2, p.wide, p.long],
    [-Math.PI / 2, p.wide, p.long],
  ] as const) {
    if (d === p.long && h.roof !== Roof.Hip) continue;
    g.at = frame(p.x, p.top, p.z, p.angle + turn);
    gutter(g, -l - eaves, l + eaves, -eaves * slope + 0.01, d + eaves);
  }
  g.reset();
}
/** Houses in San Francisco have fronts of their own, see `bayfront.ts`. */
const fronted = (h: House): boolean => h.kind === Kind.House || h.kind === Kind.Flats;

/** Which of the windows along the ground floor of a house its front door stands in place of. */
function doorway(h: House, p: Plot, long: number, style: number): { bay: number; i: number } {
  const bays = Math.max(1, Math.round(long / BAYS[style as 1 | 2]));
  const luck = hash2(h.seed * 7 + Math.round(p.x), 15 + Math.round(p.z), 31);
  return { bay: long / bays, i: Math.floor(luck * bays) };
}

/** A front door under a little roof, floors that show in bare brick, and boxes that cool the rooms. */
function homely(g: GeoBuilder, h: House, p: Plot, some: (n: number) => number): void {
  const look = dressOf(h, 0);
  const from = footOf(p, false);
  const all = p.top - from;
  const n = Math.max(1, Math.round(all / look.storey));
  const step = all / n;
  const sides = walls(p.rings);
  const long = sides.reduce((a, b) => (b.long > a.long ? b : a));
  const bare = isBare(h);
  sides.forEach((w, k) => {
    if (w.long < 2) return;
    face(g, w, from);
    if (bare) {
      // The frame of concrete between the bricks.
      const c = rgb(0xb9b2a6);
      for (let f = 1; f <= n; f++) shelf(g, -w.long / 2, f * step - 0.3, w.long / 2, f * step, 0.05, c);
      for (const u of [-w.long / 2, w.long / 2 - 0.3]) shelf(g, u, -0.1, u + 0.3, n * step, 0.045, c);
    } else if (some(14) < 0.45) {
      // The foot of the wall is painted darker, against the splashes.
      shelf(g, -w.long / 2, -0.3, w.long / 2, 0.55, 0.04, shade(look.wall, 0.62));
    }
    if (w === long) {
      const { bay, i } = doorway(h, p, w.long, look.style);
      const u = (i + 0.5) * bay - w.long / 2;
      const c = pick(DOORS, Math.floor(some(16) * 97));
      // It takes the place of a window, and has a pane beside it as wide as that leaves.
      const half = Math.max(0.68, 0.29 * bay + 0.06);
      const top = Math.max(2.25, 0.82 * step + 0.06);
      shelf(g, u - half, 0, u + half, top, 0.07, shade(c, 1.35));
      const [l, r] = [u - half + 0.1, u - half + 1.1];
      g.quad([l, 0.02, 0.08], [r, 0.02, 0.08], [r, 2.12, 0.08], [l, 2.12, 0.08], c);
      const e = u + half - 0.08;
      if (e - r > 0.16)
        g.quad([r + 0.08, 0.2, 0.08], [e, 0.2, 0.08], [e, 2.12, 0.08], [r + 0.08, 2.12, 0.08], DARK_GLASS);
      shelf(g, u - 1, top + 0.04, u + 1, top + 0.16, 1.1, rgb(0xb0a99d), shade(look.roof, 0.95));
      shelf(g, u - 0.85, -0.5, u + 0.85, 0, 1, rgb(0xa9a297));
    } else if (PLASTER && w.long > 4 && some(k + 60) < 0.4) {
      cooler(g, w.long * (some(k + 70) - 0.5) * 0.6, step * Math.min(n - 1, 1) + 1.9);
    }
    g.reset();
  });
}

/** Tags at arm's height, most of them on flats and halls, and none in the bazaar. */
function sprayed(g: GeoBuilder, h: House, p: Plot): void {
  const often = SPRAYED[h.kind];
  if (!often || p.top - p.high < 2.4) return;
  const shop = h.look ? h.look.foot === 'shops' : dressOf(h, Math.hypot(p.x, p.z)).shops;
  if (shop) return;
  const from = footOf(p, false);
  walls(p.rings).forEach((w, k) => {
    if (w.long < 4) return;
    face(g, w, from);
    for (let i = 0; i < Math.min(4, w.long / 6); i++) {
      const seed = h.seed * 64 + k * 8 + i + Math.round(p.x) * 7;
      if (hash2(seed, 5, 93) > often) continue;
      const u = -w.long / 2 + 0.5 + hash2(seed, 6, 93) * Math.max(0, w.long - 3.6);
      tag(g, u, 0.55 + hash2(seed, 7, 93) * 0.75, seed);
    }
    g.reset();
  });
}

/** The doors of a block, one to each staircase, with a slab over them. */
function entrances(g: GeoBuilder, h: House, p: Plot): void {
  const look = dressOf(h, Math.hypot(p.x, p.z));
  const from = footOf(p, look.shops);
  const sides = walls(p.rings).filter((w) => w.long > 9);
  sides.sort((a, b) => b.long - a.long);
  sides.slice(0, look.shops ? 1 : 2).forEach((w) => {
    face(g, w, from);
    const n = Math.max(1, Math.round(w.long / 19));
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n - 0.5) * w.long;
      shelf(g, u - 1.15, 0, u + 1.15, 2.55, 0.09, rgb(0x8f8a82));
      g.quad(
        [u - 0.95, 0.03, 0.1],
        [u + 0.95, 0.03, 0.1],
        [u + 0.95, 2.35, 0.1],
        [u - 0.95, 2.35, 0.1],
        rgb(0x33424a),
      );
      for (const v of [-0.97, -0.03, 0.91])
        g.quad(
          [u + v, 0.03, 0.115],
          [u + v + 0.06, 0.03, 0.115],
          [u + v + 0.06, 2.35, 0.115],
          [u + v, 2.35, 0.115],
          rgb(0xb9bcba),
        );
      shelf(g, u - 1.7, 2.6, u + 1.7, 2.8, 1.7, rgb(0xaaa399));
      shelf(g, u - 1.5, -0.8, u + 1.5, 0, 1.4, rgb(0xa39c90));
    }
    g.reset();
  });
}

/** Awnings over the shops, each shopkeeper's as they please. */
function shopfronts(g: GeoBuilder, h: House, p: Plot): void {
  const look = dressOf(h, Math.hypot(p.x, p.z));
  const from = footOf(p, look.shops);
  const all = p.top - from;
  if (!look.shops || all <= 3) return;
  const high = Math.min(3.5, all);
  const old = h.kind === Kind.Bazaar;
  walls(p.rings).forEach((w, k) => {
    if (w.long < 3.6) return;
    g.at = frame(
      (w.a[0] + w.b[0]) / 2,
      from,
      (w.a[1] + w.b[1]) / 2,
      Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]),
    );
    // As many as there are bays in the pane behind.
    const n = Math.max(1, Math.round(w.long / 4.2));
    const wide = w.long / n;
    for (let i = 0; i < n; i++) {
      const luck = hash2(h.seed * 31 + i, k * 7 + Math.round(p.x), 21);
      const next = (luck * 17) % 1;
      const [u0, u1] = [-w.long / 2 + i * wide + 0.15, -w.long / 2 + (i + 1) * wide - 0.15];
      const y = high - (old ? 0.75 : 0.62);
      if (luck < (old ? 0.6 : 0.15)) {
        const c = pick(old ? CANVAS : SHADES, Math.floor(next * 97));
        const d = old ? 1.7 : 1.35;
        const drop = 0.62;
        // Most are of one colour.
        const striped = !old && (luck * 29) % 1 < 0.35;
        const m = striped ? 7 : 1;
        g.quad(
          [u1, y - drop, d],
          [u0, y - drop, d],
          [u0, y, 0.02],
          [u1, y, 0.02],
          shade(blend(c, CREAM, 0.4), 0.6),
        );
        for (let j = 0; j < m; j++) {
          const [a, b] = [u0 + ((u1 - u0) * j) / m, u0 + ((u1 - u0) * (j + 1)) / m];
          const tone = j % 2 && striped ? CREAM : c;
          g.quad([a, y - drop, d], [b, y - drop, d], [b, y, 0.02], [a, y, 0.02], tone);
          g.quad(
            [a, y - drop - 0.22, d],
            [b, y - drop - 0.22, d],
            [b, y - drop, d],
            [a, y - drop, d],
            shade(tone, 0.92),
          );
        }
      }
    }
    g.reset();
  });
}

/** A box on a wall, without the side that nobody sees. */
export function shelf(
  g: GeoBuilder,
  u0: number,
  y0: number,
  u1: number,
  y1: number,
  d: number,
  c: Rgb,
  top = c,
  base = c,
): void {
  g.quad([u0, y0, d], [u1, y0, d], [u1, y1, d], [u0, y1, d], base, c);
  g.quad([u1, y0, d], [u1, y0, 0], [u1, y1, 0], [u1, y1, d], base, c);
  g.quad([u0, y0, 0], [u0, y0, d], [u0, y1, d], [u0, y1, 0], base, c);
  g.quad([u0, y1, d], [u1, y1, d], [u1, y1, 0], [u0, y1, 0], top);
  g.quad([u0, y0, 0], [u1, y0, 0], [u1, y0, d], [u0, y0, d], shade(base, 0.8));
}

function balconies(
  g: GeoBuilder,
  lie: Lie,
  h: House,
  p: Plot,
  some: (n: number) => number,
  /** The wall that is hidden behind an advert. */
  hidden = -1,
): void {
  const look = dressOf(h, Math.hypot(p.x, p.z));
  const from = footOf(p, look.shops);
  const all = p.top - from;
  const shop = look.shops && all > 3 ? Math.min(3.5, all) : 0;
  const n = Math.max(1, Math.round((all - shop) / look.storey));
  const step = (all - shop) / n;
  const wall = shade(look.wall, 0.94 + 0.1 * hash2(h.seed, 9, 3));
  const kind = railOf(some(13));
  const rail =
    kind === 'bars'
      ? IRON
      : some(11) < 0.55
        ? blend(wall, CREAM, 0.6)
        : kind === 'sheets'
          ? shade(blend(wall, pick(SHADES, h.seed), 0.45), 0.8)
          : shade(wall, 0.8);
  const house = h.kind === Kind.House;
  walls(p.rings).forEach((w, k) => {
    if (k === hidden) return;
    if (w.long < (house ? 5 : 8) || (house && some(k + 40) < 0.6) || (!house && some(k + 40) < 0.25)) return;
    const high = h.kind === Kind.Tower || h.kind === Kind.Wall;
    const bays = Math.max(1, Math.round(w.long / FLAT_WIDE));
    const every = house ? w.long : high ? (w.long - 0.32) / bays : 2 * 2.9 + 2.9 * (some(12) < 0.5 ? 0 : 1);
    const count = house ? 1 : high ? bays : Math.floor((w.long - 1) / every);
    g.at = frame(
      (w.a[0] + w.b[0]) / 2,
      from + shop,
      (w.a[1] + w.b[1]) / 2,
      Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]),
    );
    for (let i = 0; i < count; i++) {
      const u = (i - (count - 1) / 2) * every;
      if (high && count > 2 && (i + k) % 3 === 2) continue;
      const wide = high ? every - 0.5 : 2.9;
      for (let f = house || shop < 1 ? 1 : 0; f < n; f++) {
        const y = f * step;
        const d = house ? 1.25 : 1.15;
        const [l, r] = [u - wide / 2, u + wide / 2];
        balcony(g, { l, r, y, d, rail, slab: shade(wall, 0.9) }, kind, f < 5);
        // Boxes that cool the rooms in summer, and awnings.
        const luck = hash2(h.seed + i * 13, f * 7 + k, 5);
        const more = (luck * 53) % 1;
        const glazed = !house && more < 0.36;
        // One steps out where the wall has its window nearest to the middle.
        if (!glazed && (look.style === 1 || look.style === 2)) {
          const n = Math.max(1, Math.round(w.long / BAYS[look.style]));
          const bay = w.long / n;
          const at = (Math.floor(u / bay + n / 2) + 0.5 - n / 2) * bay;
          const half = 0.29 * bay + 0.07;
          if (at - half > l && at + half < r) door(g, at, half * 2, y, y + step * 0.83, (luck * 31) % 1);
        }
        if (glazed) {
          // Glazed in, to have a room more.
          const [a, b] = [u - wide / 2 + 0.04, more < 0.25 ? u + wide / 2 - 0.04 : u];
          const frames = more < 0.1 ? rgb(0x7a5236) : rgb(0xefebe2);
          shelf(g, a, y + 0.93, b, y + step - 0.16, d - 0.06, DARK_GLASS);
          for (let q = 0; q <= 4; q++) {
            const e = a + ((b - a) * q) / 4;
            const cloth = (luck * 977 * (q + 1)) % 1;
            if (q < 4 && cloth < 0.42) {
              // A curtain, or a blind that is halfway down.
              const [t, c] = [y + step - 0.16, e + (b - a) / 4];
              const l = cloth < 0.2 ? y + 0.93 : t - (0.4 + cloth * 2);
              g.quad(
                [e, l, d - 0.05],
                [c, l, d - 0.05],
                [c, t, d - 0.05],
                [e, t, d - 0.05],
                shade(CURTAIN, 0.8 + cloth),
              );
            }
            g.quad(
              [e - 0.04, y + 0.93, d - 0.04],
              [e + 0.04, y + 0.93, d - 0.04],
              [e + 0.04, y + step - 0.16, d - 0.04],
              [e - 0.04, y + step - 0.16, d - 0.04],
              frames,
            );
          }
          shelf(g, a, y + step - 0.28, b, y + step - 0.14, d, frames);
        } else if (!house && more < 0.46) {
          // An awning against the sun.
          const c = pick(SHADES, Math.floor(luck * 89));
          const [a, b] = [u - wide / 2 + 0.1, u + wide / 2 - 0.1];
          const [t, l] = [y + step - 0.2, y + step - 0.95];
          g.quad([a, l, d + 0.45], [b, l, d + 0.45], [b, t, 0.02], [a, t, 0.02], c);
          g.quad([b, l, d + 0.45], [a, l, d + 0.45], [a, t, 0.02], [b, t, 0.02], shade(c, 0.6));
        }
        if (luck < 0.45) cooler(g, r + 0.25, y + 0.6, i + f);
        lived(g, l, r, y, d, step, h.seed * 5 + i * 31 + f * 7 + k, house || more >= 0.46);
      }
    }
    g.reset();
  });
  void lie;
}

/** What people keep on a balcony: washing, flowers, a rug over the rail, a dish. `open` if it has not been glazed in. */
function lived(
  g: GeoBuilder,
  l: number,
  r: number,
  y: number,
  d: number,
  step: number,
  seed: number,
  open: boolean,
): void {
  const luck = hash2(seed, 3, 19);
  const more = hash2(seed, 4, 19);
  if (luck < 0.24)
    washing(g, l + 0.1, l + 0.1 + (r - l - 0.2) * (0.5 + more * 0.5), y + 0.86, d + 0.06, seed);
  else if (luck < 0.44)
    flowers(g, l + 0.2, l + 0.2 + (r - l - 0.4) * (0.35 + 0.65 * more), y + 0.95, d - 0.05, seed);
  else if (luck < 0.52) {
    // A rug to be beaten.
    const u = l + 0.3 + more * Math.max(0, r - l - 1.6);
    const c = pick(RUGS, seed);
    for (const [e, tone] of [
      [0, c],
      [0.12, shade(CREAM, 0.8)],
      [0.16, shade(c, 0.8)],
    ] as const)
      g.quad(
        [u + e, y + 0.2 + e, d + 0.02 + e * 0.03],
        [u + 1 - e, y + 0.2 + e, d + 0.02 + e * 0.03],
        [u + 1 - e, y + 0.99 - e, d + 0.02 + e * 0.03],
        [u + e, y + 0.99 - e, d + 0.02 + e * 0.03],
        tone,
      );
  } else if (luck < 0.6) dish(g, more < 0.5 ? l + 0.3 : r - 0.3, y + 1.25, d - 0.1);
  if (!open || more < 0.35) return;
  // Chairs, crates and a cupboard that found no room inside, of which one sees the tops.
  const u = l + 0.25 + more * Math.max(0, r - l - 1.4);
  const high = 0.8 + 0.9 * hash2(seed, 5, 19);
  g.box(u, y, 0.06, u + 0.5 + 0.4 * luck, y + Math.min(high, step - 0.7), 0.5, pick(JUNK, seed));
}
const RUGS = hues(0x8c3a30, 0x3d4f6b, 0x7a6a45, 0x5a2f3a);
const JUNK = hues(0xd8d2c4, 0x7a5236, 0x8c9092, 0x4d5b52, 0xb08f62);
