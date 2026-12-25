/** Puts walls and roofs on the footprints of one square of the city. */
import { ShapeUtils, Vector2 } from 'three';
import { hash2 } from '../core/math';
import { type Bare, strip } from '../render/bake';
import { BLANK, FacadeBuilder, SHOPS } from '../render/city/facade';
import { blend, frame, GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import type { Lie } from './lie';
import { build as buildMark } from './marks';
import { putMonuments } from './monuments';
import { type House, Kind, type Rings, Roof, type Tile } from './tile';

const hues = (...list: number[]): Rgb[] => list.map(rgb);
/** Plaster, and here and there bare brick that is still waiting for some. */
const HOMES = hues(
  0xf2ead9,
  0xe9dcc0,
  0xf4f0e6,
  0xe3cfae,
  0xd09068,
  0xc58460,
  0xdfd3c6,
  0xefe0b8,
  0xe8c9a8,
  0xd8dccb,
  0xecd9c9,
);
const FLATS = hues(0xcfc6b8, 0xc2b8aa, 0xd9cdb9, 0xbfb4a8, 0xd3bfa2, 0xc9c4bc, 0xb8a897, 0xdcc9b0);
const OFFICES = hues(0xd8d2c6, 0xbcc6c9, 0xc9bda9, 0xb9b2a8);
const HALLS = hues(0xcfcac0, 0xb8c0c2, 0xa7b3b8, 0xc9b79c, 0xd6cdbd);
const OLD = hues(0xf1e8d6, 0xe8d8b8, 0xf5eee0, 0xe2cba2, 0xd9c3a5);
const TILES = hues(0xb5583a, 0xa84c33, 0xc06a44, 0x9c5038, 0x8f5a48, 0xb96242);
const TAR = hues(0x9c9288, 0x8d857c, 0xa89e92, 0x958a80);
const SHEETS = hues(0x9fa8aa, 0xb4b5b0, 0x8f9da3, 0xa9927c);
export const STONE = rgb(0xd9c8ab);
export const LEAD = rgb(0x93a0a4);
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
  return {
    house,
    rings: house.rings,
    x: u * c - v * s,
    z: u * s + v * c,
    long: (turned ? v1 - v0 : u1 - u0) / 2,
    wide: (turned ? u1 - u0 : v1 - v0) / 2,
    angle: turned ? angle + Math.PI / 2 : angle,
    square: house.rings.length === 1 && Math.abs(areaOf(ring)) > best.size * 0.87,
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
    if (p.square) {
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

/** Height of a storey and the sort of windows in it, by what a building is for. */
function dressOf(
  h: House,
  away: number,
): { storey: number; style: number; shops: boolean; wall: Rgb; roof: Rgb } {
  const { seed: s, kind } = h;
  const some = (n: number): number => hash2(s, n, 77);
  const middle = away < 1900;
  const tiles = pick(TILES, s >> 2);
  const tar = pick(TAR, s >> 3);
  switch (kind) {
    case Kind.House:
      return { storey: 2.9, style: some(1) < 0.7 ? 1 : 2, shops: false, wall: pick(HOMES, s), roof: tiles };
    case Kind.Flats:
      return {
        storey: 2.9,
        style: some(1) < 0.55 ? 2 : some(1) < 0.75 ? 3 : 1,
        shops: middle ? some(2) < 0.62 : some(2) < 0.2,
        wall: pick(FLATS, s),
        roof: tar,
      };
    case Kind.Tower:
      return {
        storey: 3,
        style: some(1) < 0.5 ? 2 : some(1) < 0.8 ? 3 : 4,
        shops: false,
        wall: pick(FLATS, s),
        roof: tar,
      };
    case Kind.Office:
      return {
        storey: 3.4,
        style: some(1) < 0.4 ? 0 : some(1) < 0.75 ? 3 : 4,
        shops: middle && some(2) < 0.5,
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
        style: some(1) < 0.45 ? 3 : BLANK,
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

const SLOPE = 0.42;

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
  if (h.kind === Kind.Mosque) {
    shrine(y, p, false);
    return;
  }
  if (h.kind === Kind.Church) {
    shrine(y, p, true);
    return;
  }
  y.stop(p);
  let from = p.low - 0.5;
  if (p.high - p.low > 0.3) {
    y.round(p.rings, from, p.high + 0.15, 0, 1, BLANK, h.seed, look.wall === STONE ? STONE : PLINTH);
    from = p.high + 0.15;
  } else from = p.low - 0.1;
  const all = p.top - from;
  const shop = look.shops && all > 3 ? Math.min(3.5, all) : 0;
  const roof = shade(look.roof, 0.9 + 0.2 * hash2(h.seed, 5, 3));
  const wall = shade(look.wall, 0.94 + 0.1 * hash2(h.seed, 9, 3));
  if (shop) y.round(p.rings, from, from + shop, 0, 1, SHOPS, h.seed, wall);
  const rest = all - shop;
  if (rest > 0.8) {
    const n = Math.max(1, Math.round(rest / look.storey));
    y.round(p.rings, from + shop, p.top, 1, 1 + n, look.style, h.seed, wall);
  }
  const pitch = h.roof === Roof.Hip || h.roof === Roof.Gable;
  if (pitch && p.square && p.wide < 13) y.pitched(p, p.top, SLOPE, h.roof === Roof.Gable, roof, wall);
  else if (pitch && y.sloped(p.rings, p.top, SLOPE, roof)) return;
  else if (h.roof === Roof.Shallow && p.square) y.pitched(p, p.top, 0.14, true, roof, wall, 0.2);
  else {
    // The wall goes on a little past the roof.
    y.round(p.rings, p.top, p.top + 0.45, 0, 1, BLANK, h.seed, shade(wall, 0.93));
    y.cap(p.rings, p.top + 0.45, roof);
  }
}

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
    const [u, v] = [p.long * 0.92, p.wide + 1.1];
    const [x, z] = [p.x + c * u - s * v, p.z + s * u + c * v];
    y.minaret(x, y.lie.height(x, z), z, Math.max(17, (p.top - p.low) * 2.6));
  }
}

/** What a square of the city looks like from any distance. */
export interface Shell {
  panes: Bare | null;
  solid: Bare | null;
  /** See `Yard.hard`. */
  hard: Float32Array;
}

export function raise(lie: Lie, tile: Tile): Shell {
  const y = new Yard(lie);
  for (const h of tile.houses) {
    const p = measure(lie, h);
    if (h.mark && buildMark(y, p)) continue;
    put(y, h, p);
  }
  putMonuments(lie, tile, y);
  return {
    panes: y.panes.empty ? null : strip(y.panes.build()),
    solid: y.solid.empty ? null : strip(y.solid.build()),
    hard: new Float32Array(y.hard),
  };
}

/** What only shows from close by: balconies, chimneys, what stands about on roofs. */
export function trim(lie: Lie, tile: Tile): Bare | null {
  const g = new GeoBuilder();
  for (const h of tile.houses) {
    if (h.mark) continue;
    const p = measure(lie, h);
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
    const flats = h.kind === Kind.Flats || h.kind === Kind.Tower;
    const level = h.roof === Roof.Flat && (flats || h.kind === Kind.Office || h.kind === Kind.Public);
    if (level && p.wide > 5) {
      // The head of the stairs, tanks and a mast.
      g.at = frame(p.x, p.top + 0.4, p.z, p.angle);
      const u = (some(4) - 0.5) * p.long;
      g.box(u - 2.2, 0, -1.6, u + 2.2, 2.4, 1.6, shade(CREAM, 0.9), { top: pick(TAR, h.seed) });
      if (some(5) < 0.6) g.box(-u - 0.9, 0, 0.5, -u + 0.6, 1.1, 1.5, rgb(0x8f979a));
      if (some(6) < 0.5) g.beam([u, 2.4, 0], [u, 6.2, 0], 0.05, IRON);
      g.reset();
    }
    if (flats) balconies(g, lie, h, p, some);
    else if (h.kind === Kind.House && p.top - p.high > 4.6 && some(7) < 0.55) balconies(g, lie, h, p, some);
  }
  return g.empty ? null : strip(g.build());
}

const CREAM = rgb(0xe9dfcd);

function balconies(g: GeoBuilder, lie: Lie, h: House, p: Plot, some: (n: number) => number): void {
  const look = dressOf(h, Math.hypot(p.x, p.z));
  const from = p.high - p.low > 0.3 ? p.high + 0.15 : p.low - 0.1;
  const all = p.top - from;
  const shop = look.shops && all > 3 ? Math.min(3.5, all) : 0;
  const n = Math.max(1, Math.round((all - shop) / look.storey));
  const step = (all - shop) / n;
  const wall = shade(look.wall, 0.94 + 0.1 * hash2(h.seed, 9, 3));
  const rail = some(11) < 0.4 ? blend(wall, CREAM, 0.6) : some(11) < 0.7 ? shade(wall, 0.8) : IRON;
  const house = h.kind === Kind.House;
  walls(p.rings).forEach((w, k) => {
    if (w.long < (house ? 5 : 8) || (house && some(k + 40) < 0.6) || (!house && some(k + 40) < 0.25)) return;
    const wide = 2.9;
    const every = house ? w.long : 2 * 2.9 + 2.9 * (some(12) < 0.5 ? 0 : 1);
    const count = house ? 1 : Math.floor((w.long - 1) / every);
    g.at = frame(
      (w.a[0] + w.b[0]) / 2,
      from + shop,
      (w.a[1] + w.b[1]) / 2,
      Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]),
    );
    for (let i = 0; i < count; i++) {
      const u = (i - (count - 1) / 2) * every;
      for (let f = house || shop < 1 ? 1 : 0; f < n; f++) {
        const y = f * step;
        const d = house ? 1.25 : 1.15;
        g.box(u - wide / 2, y - 0.14, -0.05, u + wide / 2, y, d, shade(wall, 0.9), { bottom: true });
        if (rail === IRON) {
          for (const h of [0.45, 0.92])
            g.box(u - wide / 2, y + h, d - 0.05, u + wide / 2, y + h + 0.05, d, rail);
          for (const x of [u - wide / 2, u, u + wide / 2 - 0.05])
            g.quad([x, y, d], [x + 0.05, y, d], [x + 0.05, y + 0.92, d], [x, y + 0.92, d], rail);
        } else g.box(u - wide / 2, y, 0, u + wide / 2, y + 0.95, d, rail, { top: shade(wall, 0.7) });
        // Boxes that cool the rooms in summer, and awnings.
        const luck = hash2(h.seed + i * 13, f * 7 + k, 5);
        if (luck < 0.3)
          g.box(u + wide / 2 + 0.3, y + 0.6, 0, u + wide / 2 + 1.1, y + 1.15, 0.32, rgb(0xe9e6df));
      }
    }
    g.reset();
  });
  void lie;
}
