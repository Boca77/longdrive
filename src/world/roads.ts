import { clamp, lerp, smoothstep } from '../core/math';
import { naturalHeight } from './nature';
import { CENTRE, SUBURBS } from './city';
import type { District, Street, Vec2 } from './district';
import { AVENUE, OLD_TOWN, STREETS } from './town';

export type RoadKind = 'motorway' | 'highway' | 'country' | 'pass' | 'ramp' | 'trail' | 'straight' | 'runway';

export interface RoadHit {
  road: Road;
  /** Fractional sample index. */
  t: number;
  /** Signed lateral offset; positive to the right of the direction of travel. */
  lat: number;
  dist: number;
  /** Road surface height at this offset. */
  y: number;
}

export const SAMPLE_STEP = 4;
const CELL = 40;
const VERGE = 8;
/** How far the masonry of a portal stands out in front of the hill. */
export const PORTAL_APRON = 6;
/** Where two roads part, the wedge between them is paved over until it is this wide. */
export const GORE = 2.6;
/** The paving runs on under the first of the parapets, where the wedge is a little wider again. */
export const GORE_END = GORE + 1.8;
/** Two stretches of road further apart in height than this pass over one another. */
const LEVEL = 3;

/** Centripetal-ish Catmull-Rom through control points, resampled to an even spacing. */
export function resample(points: readonly Vec2[], step: number): Vec2[] {
  const dense: Vec2[] = [];
  const at = (i: number): Vec2 => points[clamp(i, 0, points.length - 1)]!;
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = at(i);
    const p2 = at(i + 1);
    const p0 = i > 0 ? at(i - 1) : { x: 2 * p1.x - p2.x, z: 2 * p1.z - p2.z };
    const p3 = i + 2 < points.length ? at(i + 2) : { x: 2 * p2.x - p1.x, z: 2 * p2.z - p1.z };
    const d01 = Math.sqrt(Math.hypot(p1.x - p0.x, p1.z - p0.z)) || 1;
    const d12 = Math.sqrt(Math.hypot(p2.x - p1.x, p2.z - p1.z)) || 1;
    const d23 = Math.sqrt(Math.hypot(p3.x - p2.x, p3.z - p2.z)) || 1;
    const tangent = (a: number, b: number, c: number, da: number, db: number): number =>
      ((b - a) / da - (c - a) / (da + db) + (c - b) / db) * d12;
    const m1x = tangent(p0.x, p1.x, p2.x, d01, d12);
    const m1z = tangent(p0.z, p1.z, p2.z, d01, d12);
    const m2x = tangent(p1.x, p2.x, p3.x, d12, d23);
    const m2z = tangent(p1.z, p2.z, p3.z, d12, d23);
    const n = 64;
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      dense.push({
        x: h00 * p1.x + h10 * m1x + h01 * p2.x + h11 * m2x,
        z: h00 * p1.z + h10 * m1z + h01 * p2.z + h11 * m2z,
      });
    }
  }
  dense.push({ ...at(points.length - 1) });

  const lengths = [0];
  for (let i = 1; i < dense.length; i++) {
    const a = dense[i - 1]!;
    const b = dense[i]!;
    lengths.push(lengths[i - 1]! + Math.hypot(b.x - a.x, b.z - a.z));
  }
  const total = lengths[lengths.length - 1]!;
  const count = Math.max(2, Math.round(total / step));
  const out: Vec2[] = [];
  let k = 0;
  for (let i = 0; i <= count; i++) {
    const target = (i / count) * total;
    while (k < lengths.length - 2 && lengths[k + 1]! < target) k++;
    const a = dense[k]!;
    const b = dense[k + 1]!;
    const f = clamp((target - lengths[k]!) / Math.max(1e-6, lengths[k + 1]! - lengths[k]!), 0, 1);
    out.push({ x: lerp(a.x, b.x, f), z: lerp(a.z, b.z, f) });
  }
  return out;
}

function smoothArray(values: Float64Array, radius: number, passes: number): Float64Array {
  let src = values;
  const n = src.length;
  for (let p = 0; p < passes; p++) {
    const prefix = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i]! + src[i]!;
    const dst = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const r = Math.min(radius, i, n - 1 - i);
      dst[i] = (prefix[i + r + 1]! - prefix[i - r]!) / (2 * r + 1);
    }
    src = dst;
  }
  return src;
}

/** Midway between the tightest hulls of a given slope above and below the values. */
function limitSlope(values: Float64Array, rise: number): Float64Array {
  const n = values.length;
  const lo = values.slice();
  const hi = values.slice();
  for (let i = 1; i < n; i++) {
    lo[i] = Math.min(lo[i]!, lo[i - 1]! + rise);
    hi[i] = Math.max(hi[i]!, hi[i - 1]! - rise);
  }
  for (let i = n - 2; i >= 0; i--) {
    lo[i] = Math.min(lo[i]!, lo[i + 1]! + rise);
    hi[i] = Math.max(hi[i]!, hi[i + 1]! - rise);
  }
  return lo.map((v, i) => (v + hi[i]!) / 2);
}

/** Joins a road end to something that already has a height. */
export interface RoadPin {
  heightAt: (x: number, z: number) => number;
  /** Half-width of what we join, so the overlap follows it exactly. */
  reach: number;
  /** Set where a slip road runs alongside before parting; `reach` is then worked out from the gap. */
  host?: Road;
  /** Set where a street of a town runs on as this road. */
  gate?: Gate;
}

/** The end of a street at the edge of a district. */
export interface Gate {
  district: District;
  street: Street;
  /** The last street it crosses before leaving. */
  last: Street;
}

/** A road this one must clear, and by how much. */
export interface Crossing {
  road: Road;
  gap: number;
  /** Distance over which it climbs to that height. */
  ease: number;
}

interface Build {
  /** Smoothing of the longitudinal profile, in samples. */
  radius: number;
  /** Distance over which ends ease onto what they join. */
  ease: number;
  camber: number;
  /** Highest the road climbs before it goes underground. */
  cap: number;
  /** Steepest gradient it is built to. */
  grade: number;
}

const BUILD: Record<RoadKind, Build> = {
  motorway: { radius: 30, ease: 240, camber: 11, cap: 46, grade: 0.062 },
  highway: { radius: 16, ease: 200, camber: 9, cap: Infinity, grade: 0.06 },
  country: { radius: 9, ease: 130, camber: 4, cap: Infinity, grade: 0.09 },
  pass: { radius: 13, ease: 130, camber: 2.2, cap: Infinity, grade: 0.118 },
  ramp: { radius: 4, ease: 0, camber: 2, cap: Infinity, grade: 1 },
  trail: { radius: 5, ease: 130, camber: 1.2, cap: Infinity, grade: 0.18 },
  straight: { radius: 30, ease: 200, camber: 9, cap: Infinity, grade: 0.05 },
  runway: { radius: 60, ease: 1, camber: 0, cap: Infinity, grade: 0.02 },
};

/** Roads that go through a mountain rather than over it, and how high they get. */
const CAPS: Readonly<Record<string, number>> = { neve: 158 };
/** How steeply such a road climbs to get there from where it starts. */
const CAP_RISE = 0.092;

/** Cover needed over the carriageway before tunnelling beats a cutting. */
const TUNNEL_COVER = 12.5;

/** The side roads across the lagoon to the straight, those on the island, and the lane round the lake; see spit.ts, isleRoads.ts and neveRoads.ts. */
const QUIET_ROADS: ReadonlySet<string> = new Set([
  'saline',
  'laguna',
  'faro',
  'aeroporto',
  'isola',
  'ritorno',
  'cala',
  'lago',
]);

/** Calls back with every run of set samples. */
function runs(flags: Uint8Array, visit: (from: number, to: number) => void): void {
  for (let i = 0; i < flags.length; i++) {
    if (!flags[i]) continue;
    let j = i;
    while (j < flags.length && flags[j]) j++;
    visit(i, j);
    i = j;
  }
}

export class Road {
  readonly n: number;
  readonly x: Float64Array;
  readonly z: Float64Array;
  /** Unit tangent. */
  readonly tx: Float64Array;
  readonly tz: Float64Array;
  readonly y: Float64Array;
  /** Cross slope: height change per metre to the right. */
  readonly cross: Float64Array;
  /** Signed curvature, positive turning right. */
  readonly curvature: Float64Array;
  /** 1 where the road is on an embankment or at grade, 0 on bridges and in tunnels. */
  readonly fill: Float64Array;
  /** 1 where the road runs underground. */
  readonly tunnel: Uint8Array;
  readonly length: number;
  readonly step: number;
  /** Whether there is never any traffic on it but the player. */
  readonly quiet: boolean;
  /** The streets it carries on from, at its start and its end. */
  readonly gates: readonly [Gate | null, Gate | null];

  constructor(
    readonly id: string,
    readonly kind: RoadKind,
    readonly half: number,
    points: readonly Vec2[],
    start: RoadPin,
    end: RoadPin,
    over: readonly Crossing[] = [],
  ) {
    this.gates = [start.gate ?? null, end.gate ?? null];
    this.quiet = kind === 'trail' || kind === 'straight' || kind === 'runway' || QUIET_ROADS.has(id);
    const pts = resample(points, SAMPLE_STEP);
    const n = (this.n = pts.length);
    const build = BUILD[kind];
    this.x = Float64Array.from(pts, (p) => p.x);
    this.z = Float64Array.from(pts, (p) => p.z);
    this.tx = new Float64Array(n);
    this.tz = new Float64Array(n);
    this.cross = new Float64Array(n);
    this.fill = new Float64Array(n).fill(1);
    this.tunnel = new Uint8Array(n);
    const curvature = new Float64Array(n);
    let length = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(n - 1, i + 1);
      const dx = this.x[b]! - this.x[a]!;
      const dz = this.z[b]! - this.z[a]!;
      const d = Math.hypot(dx, dz) || 1;
      this.tx[i] = dx / d;
      this.tz[i] = dz / d;
      if (i > 0) length += Math.hypot(this.x[i]! - this.x[i - 1]!, this.z[i]! - this.z[i - 1]!);
    }
    this.length = length;
    this.step = length / (n - 1);
    for (let i = 1; i < n - 1; i++) {
      const c = this.tx[i - 1]! * this.tz[i + 1]! - this.tz[i - 1]! * this.tx[i + 1]!;
      curvature[i] = c / (2 * this.step);
    }
    this.curvature = smoothArray(curvature, kind === 'ramp' ? 2 : 4, 2);

    const natural = Float64Array.from(pts, (p) => naturalHeight(p.x, p.z));
    const reachS = this.reachOf(start, 1);
    const reachE = this.reachOf(end, -1);
    const rim = Float64Array.from(pts, (p) => naturalHeight(p.x, p.z, false));
    const profile =
      kind === 'ramp' ? this.slip(start, end, reachS, reachE) : this.surface(rim, build, start, end, over);
    this.y = smoothArray(profile, 2, 1);
    // Smoothing keeps the endpoints; re-pin the overlap so junctions are seamless.
    for (let i = 0; i < n; i++) {
      const s = i * this.step;
      if (s <= reachS) this.y[i] = start.heightAt(this.x[i]!, this.z[i]!);
      if (length - s <= reachE) this.y[i] = end.heightAt(this.x[i]!, this.z[i]!);
    }

    const blend = kind === 'ramp' ? 22 : 40;
    for (let i = 0; i < n; i++) {
      const s = i * this.step;
      const e = length - s;
      const x = this.x[i]!;
      const z = this.z[i]!;
      const rx = -this.tz[i]!;
      const rz = this.tx[i]!;
      const camber = clamp(-this.curvature[i]! * build.camber, -0.055, 0.055);
      const slopeOf = (h: (x: number, z: number) => number): number =>
        (h(x + rx * half, z + rz * half) - h(x - rx * half, z - rz * half)) / (2 * half);
      const ws = smoothstep(reachS + blend, reachS, s);
      const we = smoothstep(reachE + blend, reachE, e);
      let c = camber * (1 - Math.max(ws, we));
      if (ws > 0) c += slopeOf(start.heightAt) * ws;
      if (we > 0) c += slopeOf(end.heightAt) * we;
      this.cross[i] = c;
    }
    this.structures(natural, start, end, reachS, reachE);
  }

  /** How far from an end the road still overlaps what it joins. */
  private reachOf(pin: RoadPin, dir: 1 | -1): number {
    const { host } = pin;
    if (!host) return pin.reach;
    const net = new RoadNetwork([host]);
    for (let k = 0; k < this.n; k++) {
      const i = dir > 0 ? k : this.n - 1 - k;
      const hit = net.nearest(this.x[i]!, this.z[i]!);
      // As long as the ledges that carry the kerbs would still run into each other.
      if (!hit || hit.dist > host.half + this.half + 2.1) return k * this.step;
    }
    return this.length / 2;
  }

  /** Slip roads ramp evenly from one carriageway to the other. */
  private slip(start: RoadPin, end: RoadPin, reachS: number, reachE: number): Float64Array {
    const out = new Float64Array(this.n);
    const at = (pin: RoadPin, i: number): number => pin.heightAt(this.x[i]!, this.z[i]!);
    const a = Math.min(this.n - 1, Math.ceil(reachS / this.step));
    const b = Math.max(a + 1, this.n - 1 - Math.ceil(reachE / this.step));
    const ya = at(start, a);
    const yb = at(end, b);
    for (let i = 0; i < this.n; i++) {
      if (i <= a) out[i] = at(start, i);
      else if (i >= b) out[i] = at(end, i);
      else {
        const t = (i - a) / (b - a);
        out[i] = lerp(ya, yb, lerp(t, smoothstep(0, 1, t), 0.6));
      }
    }
    return out;
  }

  /** Heavily smoothed natural ground, eased onto whatever each end joins and over what it crosses. */
  private surface(
    rim: Float64Array,
    build: Build,
    start: RoadPin,
    end: RoadPin,
    over: readonly Crossing[],
  ): Float64Array {
    const cap = CAPS[this.id];
    const foot = cap ? start.heightAt(this.x[0]!, this.z[0]!) : 0;
    const raw = rim.map((h, i) =>
      clamp(h, 6.5, cap ? Math.min(cap, foot + i * this.step * CAP_RISE) : build.cap),
    );
    let profile = smoothArray(raw, build.radius, 3);
    const heights = over.map(({ road, gap, ease }) => {
      const c = meet(this, road);
      return { at: c.a, y: road.at(c.b).y + gap, ease };
    });
    // Each pass holds the fixed points and then takes out whatever gradient that left too steep.
    for (const k of [1, 0.6, 0.35]) {
      for (const h of heights) {
        for (let i = 0; i < this.n; i++) {
          const w = smoothstep(38 + h.ease * k, 38, Math.abs(i - h.at) * this.step);
          if (w > 0) profile[i] = lerp(profile[i]!, h.y, w);
        }
      }
      for (let i = 0; i < this.n; i++) {
        const s = i * this.step;
        const x = this.x[i]!;
        const z = this.z[i]!;
        const ws = smoothstep(start.reach + build.ease * k, start.reach, s);
        const we = smoothstep(end.reach + build.ease * k, end.reach, this.length - s);
        if (ws > 0) profile[i] = lerp(profile[i]!, start.heightAt(x, z), ws);
        if (we > 0) profile[i] = lerp(profile[i]!, end.heightAt(x, z), we);
      }
      if (k > 0.5) profile = smoothArray(limitSlope(profile, build.grade * this.step), 5, 2);
    }
    if (this.kind === 'trail') {
      // Too steep for easing alone: never further from either end than it can climb by there.
      const from = Math.min(this.n - 1, Math.ceil(start.reach / this.step));
      const to = Math.max(0, this.n - 1 - Math.ceil(end.reach / this.step));
      const rise = build.grade * this.step;
      const [a, b] = [profile[from]!, profile[to]!];
      profile = limitSlope(profile, rise);
      for (let i = from; i <= to; i++) {
        const lo = Math.max(a - (i - from) * rise, b - (to - i) * rise);
        const hi = Math.min(a + (i - from) * rise, b + (to - i) * rise);
        profile[i] = clamp(profile[i]!, Math.min(lo, hi), Math.max(lo, hi));
      }
    }
    return profile;
  }

  /** Decides where the road leaves the ground: bridges over drops, tunnels under hills. */
  private structures(
    natural: Float64Array,
    start: RoadPin,
    end: RoadPin,
    reachS: number,
    reachE: number,
  ): void {
    // Trails keep to the ground, whatever it does.
    if (this.kind === 'trail') return;
    const { n } = this;
    const bridge = new Uint8Array(n);
    const ramp = this.kind === 'ramp';
    for (let i = 0; i < n; i++) {
      const s = i * this.step;
      const e = this.length - s;
      if (ramp) {
        // Alongside another road, stand or span exactly as it does.
        const pin = s <= reachS + 6 ? start : e <= reachE + 6 ? end : null;
        const hit = pin?.host && new RoadNetwork([pin.host]).nearest(this.x[i]!, this.z[i]!);
        bridge[i] = hit ? (hit.road.isBridge(hit.t) ? 1 : 0) : this.y[i]! - natural[i]! > 5.2 ? 1 : 0;
        continue;
      }
      const nearEnd = s < 60 || e < 60;
      bridge[i] = !nearEnd && this.y[i]! - natural[i]! > 5.2 ? 1 : 0;
      if (nearEnd) continue;
      let cover = Infinity;
      for (const lat of [-1, 0, 1]) {
        const d = lat * (this.half + 3);
        cover = Math.min(cover, naturalHeight(this.x[i]! - this.tz[i]! * d, this.z[i]! + this.tx[i]! * d));
      }
      this.tunnel[i] = cover - this.y[i]! > TUNNEL_COVER ? 1 : 0;
    }
    // Join tunnels with only a sliver of daylight between them, then drop anything too short to build.
    const open = this.tunnel.map((t) => 1 - t);
    runs(open, (i, j) => {
      if (i > 0 && j < n && (j - i) * this.step < 36) {
        let deep = true;
        for (let k = i; k < j; k++) deep &&= natural[k]! - this.y[k]! > 8.5;
        if (deep) this.tunnel.fill(1, i, j);
      }
    });
    runs(this.tunnel, (i, j) => {
      if ((j - i) * this.step < 44) this.tunnel.fill(0, i, j);
    });
    if (!ramp) {
      runs(bridge, (i, j) => {
        if ((j - i) * this.step < 28) bridge.fill(0, i, j);
      });
    }
    for (let i = 0; i < n; i++) this.fill[i] = bridge[i] || this.tunnel[i] ? 0 : 1;
  }

  isTunnel(i: number): boolean {
    return this.tunnel[clamp(Math.round(i), 0, this.n - 1)] === 1;
  }

  /** Tunnel mouths: the last open sample, and which way along the road leads in. */
  portals(): { at: number; dir: 1 | -1 }[] {
    const out: { at: number; dir: 1 | -1 }[] = [];
    runs(this.tunnel, (i, j) => out.push({ at: i - 0.5, dir: 1 }, { at: j - 0.5, dir: -1 }));
    return out;
  }

  /** Off the ground: neither resting on it nor under it. */
  isBridge(i: number): boolean {
    const k = clamp(Math.round(i), 0, this.n - 1);
    return this.fill[k] === 0 && this.tunnel[k] === 0;
  }

  /** Whether the stretch between two samples is carried by a bridge: it is as soon as either end is. */
  isDeck(t: number): boolean {
    return this.isBridge(Math.floor(t)) || this.isBridge(Math.ceil(t));
  }

  /** Whether there is a roof overhead: in a tunnel, or in the masonry that stands out before its mouth. */
  isRoofed(t: number): boolean {
    const out = PORTAL_APRON / this.step;
    return this.isTunnel(t) || this.isTunnel(t - out) || this.isTunnel(t + out);
  }

  /** Interpolated centreline pose at a fractional sample index. */
  at(t: number): { x: number; z: number; y: number; tx: number; tz: number; cross: number } {
    const c = clamp(t, 0, this.n - 1.0001);
    const i = Math.floor(c);
    const f = c - i;
    const tx = lerp(this.tx[i]!, this.tx[i + 1]!, f);
    const tz = lerp(this.tz[i]!, this.tz[i + 1]!, f);
    const l = Math.hypot(tx, tz) || 1;
    return {
      x: lerp(this.x[i]!, this.x[i + 1]!, f),
      z: lerp(this.z[i]!, this.z[i + 1]!, f),
      y: lerp(this.y[i]!, this.y[i + 1]!, f),
      tx: tx / l,
      tz: tz / l,
      cross: lerp(this.cross[i]!, this.cross[i + 1]!, f),
    };
  }

  /** World position `lat` metres right of the centreline. */
  offset(t: number, lat: number): { x: number; y: number; z: number; tx: number; tz: number } {
    const p = this.at(t);
    return {
      x: p.x - p.tz * lat,
      z: p.z + p.tx * lat,
      y: p.y + p.cross * lat,
      tx: p.tx,
      tz: p.tz,
    };
  }
}

/** The wedge between two roads that part or meet, see `RoadNetwork.gore`. */
interface Gore {
  other: Road;
  width: number;
  y: number;
}

/** Stretches of road, laid out for reading them quickly one after the other. */
interface Segments {
  roads: readonly Road[];
  /** Which sample of its road each begins at. */
  at: Int32Array;
  /** Where each begins, how far it goes, and that squared: x, z, dx, dz, length². */
  lines: Float64Array;
}

export class RoadNetwork {
  /** Half the width of the widest road. */
  private readonly widest: number;

  /** The segments in and around each square, by row and column, worked out when first asked for. */
  private readonly blocks = new Map<number, Segments | null>();
  private readonly cells = new Map<number, number[]>();
  /** Roads that pass over themselves, once anyone has asked. */
  private crossers: Set<Road> | null = null;
  private readonly gores = new Map<Road, Map<number, Gore | null>>();

  constructor(readonly roads: readonly Road[]) {
    this.widest = Math.max(0, ...roads.map((r) => r.half));
    roads.forEach((road, r) => {
      for (let i = 0; i < road.n - 1; i++) {
        const key = this.key(road.x[i]!, road.z[i]!);
        const list = this.cells.get(key);
        const id = r * 65536 + i;
        if (list) list.push(id);
        else this.cells.set(key, [id]);
      }
    });
  }

  private key(x: number, z: number): number {
    return (Math.floor(x / CELL) + 512) * 4096 + Math.floor(z / CELL) + 512;
  }

  /** Closest road within about 36 m, weighting by distance to the road's edge. */
  nearest(x: number, z: number, filter?: (road: Road) => boolean): RoadHit | null {
    let best: RoadHit | null = null;
    let bestEdge = Infinity;
    this.scan(x, z, (road, i, f, dist, lat) => {
      const edge = dist - road.half;
      if (edge >= bestEdge || (filter && !filter(road))) return;
      bestEdge = edge;
      best = { road, t: i + f, lat, dist, y: 0 };
    });
    return best && levelled(best, x, z);
  }

  /** The closest point of every road within about 36 m, or whose edge is within `reach`, farthest edge first. */
  around(x: number, z: number, reach = Infinity): RoadHit[] {
    const out: RoadHit[] = [];
    // Segments of a road mostly follow each other.
    let hit: RoadHit | undefined;
    this.scan(
      x,
      z,
      (road, i, f, dist, lat) => {
        if (dist > road.half + reach) return;
        if (hit?.road !== road) {
          hit = out.find((h) => h.road === road);
          if (!hit) out.push((hit = { road, t: 0, lat: 0, dist: Infinity, y: 0 }));
        }
        if (dist >= hit.dist) return;
        hit.t = i + f;
        hit.dist = dist;
        hit.lat = lat;
      },
      reach + this.widest,
    );
    for (const h of out) levelled(h, x, z);
    return out.length > 1 ? out.sort((a, b) => b.dist - b.road.half - (a.dist - a.road.half)) : out;
  }

  /** Small squares within a few metres of any road's edge, so that open country costs next to nothing. */
  private verges: Set<number> | null = null;

  /** Whether a road's edge may be within ten metres, of a place or of anywhere up to `along` metres
   * east or west of it. Never says no when one is. */
  close(x: number, z: number, along = 0): boolean {
    if (!this.verges) {
      this.verges = new Set();
      for (const road of this.roads) {
        const r = road.half + 10 + road.step;
        for (let i = 0; i < road.n; i++) {
          const [x0, x1] = [road.x[i]! - r, road.x[i]! + r].map((v) => Math.floor(v / VERGE) + 2048);
          const [z0, z1] = [road.z[i]! - r, road.z[i]! + r].map((v) => Math.floor(v / VERGE) + 2048);
          for (let a = x0!; a <= x1!; a++) for (let b = z0!; b <= z1!; b++) this.verges.add(a * 4096 + b);
        }
      }
    }
    const row = Math.floor(z / VERGE) + 2048;
    for (let a = Math.floor((x - along) / VERGE); a <= Math.floor((x + along) / VERGE); a++) {
      if (this.verges.has((a + 2048) * 4096 + row)) return true;
    }
    return false;
  }

  /** As {@link around}, and also where a road that passes over itself, as loops do, is close by twice. */
  levels(x: number, z: number): RoadHit[] {
    const out = this.around(x, z);
    const crossers = (this.crossers ??= new Set(this.roads.filter(crossesItself)));
    if (!out.some((h) => h.dist <= h.road.half + 6 && crossers.has(h.road))) return out;
    const over: RoadHit[] = [];
    this.scan(x, z, (road, i, f, dist, lat) => {
      if (dist > road.half + 6 || !crossers.has(road)) return;
      const hit = levelled({ road, t: i + f, lat, dist, y: 0 }, x, z);
      if (Math.abs(out.find((h) => h.road === road)!.y - hit.y) < LEVEL) return;
      const k = over.findIndex((h) => h.road === road);
      if (k < 0) over.push(hit);
      else if (dist < over[k]!.dist) over[k] = hit;
    });
    if (!over.length) return out;
    return out.concat(over).sort((a, b) => b.dist - b.road.half - (a.dist - a.road.half));
  }

  /** Closest road that is open to the sky here, tunnel mouths included. */
  open(x: number, z: number): RoadHit | null {
    const hits = this.around(x, z);
    for (let k = hits.length - 1; k >= 0; k--) {
      const { road, t } = hits[k]!;
      const deep = (d: number): boolean => road.isTunnel(clamp(Math.round(t + d), 0, road.n - 1));
      if (!deep(0) || !deep(-5) || !deep(5)) return hits[k]!;
    }
    return null;
  }

  /** Closest other road at about the same level: one you could drive onto. */
  beside(road: Road, x: number, y: number, z: number): RoadHit | null {
    let best: RoadHit | null = null;
    for (const h of this.levels(x, z)) if (h.road !== road && Math.abs(h.y - y) < 2.6) best = h;
    return best;
  }

  /**
   * The wedge between a road and another that has just left it or is about to join it, on one side at a
   * sample: which road, how wide it is, and how high the other edge. Null where there is none.
   */
  gore(road: Road, t: number, side: number, most = GORE): Gore | null {
    // Everything along a road asks about the same few samples.
    if (most !== GORE || !Number.isInteger(t)) return this.wedge(road, t, side, most);
    let known = this.gores.get(road);
    if (!known) this.gores.set(road, (known = new Map()));
    const key = side > 0 ? t + 1 : -t - 1;
    let gore = known.get(key);
    if (gore === undefined) known.set(key, (gore = this.wedge(road, t, side, most)));
    return gore;
  }

  private wedge(road: Road, t: number, side: number, most: number): Gore | null {
    const edge = road.offset(t, side * road.half);
    let best: Gore | null = null;
    for (const h of this.levels(edge.x, edge.z)) {
      if (h.road === road || h.road.kind === 'trail' || Math.abs(h.y - edge.y) > 0.6) continue;
      const width = Math.max(0, h.dist - h.road.half);
      if (width > most || (best && width >= best.width)) continue;
      // It has to lie on that side, not run across the end of this road.
      const p = road.offset(t, side * (road.half + width + 0.5));
      const there = this.levels(p.x, p.z).find((q) => q.road === h.road);
      if (there && there.dist < there.road.half) best = { other: h.road, width, y: there.y };
    }
    return best;
  }

  /** Every segment in the nine squares round a place, or null where there is none. */
  private near(x: number, z: number): Segments | null {
    const cx = Math.floor(x / CELL) + 512;
    const cz = Math.floor(z / CELL) + 512;
    const key = cx * 4096 + cz;
    let found = this.blocks.get(key);
    if (found === undefined) {
      const ids: number[] = [];
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        for (let gz = cz - 1; gz <= cz + 1; gz++) ids.push(...(this.cells.get(gx * 4096 + gz) ?? []));
      }
      found = ids.length ? this.gather(ids) : null;
      this.blocks.set(key, found);
    }
    return found;
  }

  private gather(ids: readonly number[]): Segments {
    const lines = new Float64Array(ids.length * 5);
    const roads: Road[] = [];
    ids.forEach((id, k) => {
      const road = this.roads[id >> 16]!;
      const i = id & 65535;
      roads.push(road);
      const dx = road.x[i + 1]! - road.x[i]!;
      const dz = road.z[i + 1]! - road.z[i]!;
      lines.set([road.x[i]!, road.z[i]!, dx, dz, dx * dx + dz * dz], k * 5);
    });
    return { roads, at: Int32Array.from(ids, (id) => id & 65535), lines };
  }

  /** Visits the closest point of every segment nearby, but for those farther off than `within`. */
  private scan(
    x: number,
    z: number,
    visit: (road: Road, i: number, f: number, dist: number, lat: number) => void,
    within = Infinity,
  ): void {
    const segments = this.near(x, z);
    if (!segments) return;
    const { roads, at, lines } = segments;
    const most = within * within;
    for (let k = 0, o = 0; k < at.length; k++, o += 5) {
      const ax = lines[o]!;
      const az = lines[o + 1]!;
      const dx = lines[o + 2]!;
      const dz = lines[o + 3]!;
      const f = clamp(((x - ax) * dx + (z - az) * dz) / lines[o + 4]!, 0, 1);
      const px = x - (ax + dx * f);
      const pz = z - (az + dz * f);
      const square = px * px + pz * pz;
      if (square > most) continue;
      // Not `hypot`, which takes ten times as long, and this is asked millions of times.
      const dist = Math.sqrt(square);
      visit(roads[k]!, at[k]!, f, dist, px * -dz + pz * dx > 0 ? dist : -dist);
    }
  }
}

function crossesItself(road: Road): boolean {
  const reach = 2 * road.half + 12;
  for (let i = 0; i < road.n; i++) {
    for (let j = i + 1; j < road.n; j++) {
      const dx = road.x[i]! - road.x[j]!;
      const dz = road.z[i]! - road.z[j]!;
      const square = dx * dx + dz * dz;
      if (square < reach * reach && Math.abs(road.y[i]! - road.y[j]!) >= LEVEL) return true;
      // Nor will it be back within reach any sooner than it takes to get there.
      j += Math.max(0, Math.floor((Math.sqrt(square) - reach) / (road.step * 1.5)) - 1);
    }
  }
  return false;
}

function levelled(hit: RoadHit, x: number, z: number): RoadHit {
  const { road, t } = hit;
  let { lat } = hit;
  if (t <= 0 || t >= road.n - 1) {
    // Past the end, only what is off to the side counts, not how far past it is.
    const k = Math.round(t);
    lat = (z - road.z[k]!) * road.tx[k]! - (x - road.x[k]!) * road.tz[k]!;
  }
  const i = Math.min(Math.floor(t), road.n - 2);
  const f = t - i;
  hit.y =
    lerp(road.y[i]!, road.y[i + 1]!, f) +
    lerp(road.cross[i]!, road.cross[i + 1]!, f) * clamp(lat, -road.half - 2, road.half + 2);
  return hit;
}

/** Sample indices where two roads cross in plan. */
export function meet(a: Road, b: Road): { a: number; b: number } {
  const net = new RoadNetwork([b]);
  let best = { a: 0, b: 0 };
  let gap = Infinity;
  // Ends are junctions, not crossings.
  const skip = Math.min(30, a.n >> 2);
  for (let i = skip; i < a.n - skip; i++) {
    const hit = net.nearest(a.x[i]!, a.z[i]!);
    if (hit && hit.dist < gap) {
      gap = hit.dist;
      best = { a: i, b: hit.t };
    }
  }
  if (gap > 6) throw new Error(`${a.id} never crosses ${b.id}`);
  return best;
}

/** Follows one road's surface exactly, for slip roads. */
function alongside(host: Road): RoadPin {
  const net = new RoadNetwork([host]);
  return {
    host,
    reach: 0,
    heightAt: (x, z) => {
      const h = net.nearest(x, z);
      if (!h) throw new Error(`Slip road strays from ${host.id}`);
      return h.y;
    },
  };
}

const RAMP_HALF = 3.1;

/**
 * Cloverleaf where `m` crosses `h`: a loop and an outer slip road in each quadrant, for driving on
 * the right. Points are laid out in a local plan, `p` to the right of `m` and `q` along it, that
 * bends with both roads.
 */
function cloverleaf(id: string, m: Road, h: Road, radius: number, taper: number): Road[] {
  const c = meet(m, h);
  const o = m.at(c.a);
  const ht = h.at(c.b);
  // Whether h runs to the right of m or to its left.
  const along = -o.tz * ht.tx + o.tx * ht.tz > 0 ? 1 : -1;
  const onM = (p: number, q: number): Vec2 => m.offset(c.a + q / m.step, p);
  const onH = (p: number, q: number): Vec2 => h.offset(c.b + (along * p) / h.step, -along * q);
  const between = (p: number, q: number): Vec2 => {
    const a = onM(0, q);
    const b = onH(p, 0);
    return { x: a.x + b.x - o.x, z: a.z + b.z - o.z };
  };
  const out: Road[] = [];
  for (let k = 0; k < 4; k++) {
    // `d` is the direction driven before turning, `s` the right-hand side of it.
    const [dp, dq] = (
      [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
      ] as const
    )[k]!;
    const [sp, sq] = [dq, -dp];
    const from = k % 2 === 0 ? m : h;
    const to = k % 2 === 0 ? h : m;
    const place = (s: number, d: number, on: Road | null): Vec2 => {
      const p = sp * s + dp * d;
      const q = sq * s + dq * d;
      return on === m ? onM(p, q) : on === h ? onH(p, q) : between(p, q);
    };
    const a = from.half + RAMP_HALF + 1.2;
    const b = to.half + RAMP_HALF + 1.2;
    const la = from.half - RAMP_HALF - 0.25;
    const lb = to.half - RAMP_HALF - 0.25;
    // Past the crossing, off to the right and round three quarters of a circle.
    const loop: Vec2[] = [
      place(la, b + radius - taper, from),
      place(la, b + radius - taper + 14, from),
      place(la + 1.4, b + radius - taper + 32, from),
      place(a - 1.4, b + radius - 13, from),
    ];
    for (let i = 0; i <= 9; i++) {
      const t = (i / 9) * Math.PI * 1.5;
      loop.push(place(a + radius * (1 - Math.cos(t)), b + radius * (1 + Math.sin(t)), null));
    }
    loop.push(
      place(a + radius - 13, b - 1.4, to),
      place(a + radius - taper + 32, lb + 1.4, to),
      place(a + radius - taper + 14, lb, to),
      place(a + radius - taper, lb, to),
    );
    out.push(new Road(`${id}-loop-${k}`, 'ramp', RAMP_HALF, loop, alongside(from), alongside(to)));
    // Before the crossing, straight across the corner outside the loop.
    // Far enough for each to have its own parapet, as they are not at the same height there.
    const corner = (a + b) / 2 + radius + (radius + 2 * RAMP_HALF + 5) / Math.SQRT2;
    const slip = [
      place(la, -(corner + 88), from),
      place(la, -(corner + 74), from),
      place(la + 1.6, -(corner + 58), from),
      place(a + 1.5, -(corner + 40), from),
      place(a + 15, -(corner + 20), null),
      place(corner, -corner, null),
      place(corner + 20, -(b + 15), null),
      place(corner + 40, -(b + 1.5), to),
      place(corner + 58, -(lb + 1.6), to),
      place(corner + 74, -lb, to),
      place(corner + 88, -lb, to),
    ];
    out.push(new Road(`${id}-slip-${k}`, 'ramp', RAMP_HALF, slip, alongside(from), alongside(to)));
  }
  return out;
}

interface Exit {
  at: Vec2;
  out: Vec2;
  pin: RoadPin;
}

/** Where a street leaves its district: `side` is which end of it. */
function gate(district: District, street: Street, side: 1 | -1): Exit {
  const { u0, u1, v0, v1 } = district.bounds;
  const [u, v] = street.axis === 'v' ? [side > 0 ? u1 : u0, street.at] : [street.at, side > 0 ? v1 : v0];
  const { angle } = district.frame(u, v);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const across = street.axis === 'v' ? district.uStreets : district.vStreets;
  return {
    at: district.toWorld(u, v),
    out: street.axis === 'v' ? { x: side * c, z: side * s } : { x: -side * s, z: side * c },
    pin: {
      heightAt: district.height,
      reach: 2,
      gate: { district, street, last: side > 0 ? across.at(-1)! : across[0]! },
    },
  };
}

const along = (g: Exit, d: number): Vec2 => ({
  x: g.at.x + g.out.x * d,
  z: g.at.z + g.out.z * d,
});

/** Point on a road nearest to a target, used to attach side roads. */
export function attach(road: Road, x: number, z: number): { at: Vec2; pin: RoadPin; side: Vec2 } {
  const net = new RoadNetwork([road]);
  const hit = net.nearest(x, z);
  if (!hit) throw new Error(`No junction target near ${x},${z}`);
  const p = road.at(hit.t);
  const sign = hit.lat >= 0 ? 1 : -1;
  return {
    at: { x: p.x, z: p.z },
    side: { x: -p.tz * sign, z: p.tx * sign },
    pin: {
      reach: road.half + 5,
      heightAt: (qx, qz) => {
        const h = net.nearest(qx, qz);
        return h ? h.y : p.y;
      },
    },
  };
}

export function buildRoads(): RoadNetwork {
  const east = gate(OLD_TOWN, AVENUE, 1);
  const west = gate(OLD_TOWN, AVENUE, -1);

  const highway = new Road(
    'highway',
    'highway',
    7,
    [
      east.at,
      along(east, 60),
      { x: 420, z: 14 },
      { x: 565, z: 62 },
      { x: 685, z: 176 },
      { x: 698, z: 316 },
      { x: 590, z: 418 },
      { x: 410, z: 432 },
      { x: 200, z: 398 },
      { x: 10, z: 414 },
      { x: -210, z: 438 },
      { x: -430, z: 418 },
      { x: -612, z: 344 },
      { x: -704, z: 208 },
      { x: -648, z: 62 },
      { x: -482, z: -18 },
      along(west, 70),
      west.at,
    ],
    east.pin,
    west.pin,
  );

  const jw = attach(highway, -712, 200);
  const je = attach(highway, 704, 210);
  const hills = new Road(
    'hills',
    'country',
    3.9,
    [
      jw.at,
      { x: jw.at.x + jw.side.x * 34, z: jw.at.z + jw.side.z * 34 },
      { x: -812, z: 118 },
      { x: -806, z: -30 },
      { x: -738, z: -178 },
      { x: -604, z: -290 },
      { x: -480, z: -436 },
      { x: -290, z: -476 },
      { x: -132, z: -398 },
      { x: 30, z: -432 },
      { x: 150, z: -502 },
      { x: 250, z: -508 },
      { x: 384, z: -506 },
      { x: 505, z: -494 },
      { x: 596, z: -436 },
      { x: 664, z: -340 },
      { x: 748, z: -262 },
      { x: 806, z: -112 },
      { x: 812, z: 40 },
      { x: 776, z: 150 },
      { x: je.at.x + je.side.x * 34, z: je.at.z + je.side.z * 34 },
      je.at,
    ],
    jw.pin,
    je.pin,
  );

  const north = gate(
    OLD_TOWN,
    STREETS.find((s) => s.axis === 'u' && s.at === 40)!,
    -1,
  );
  const jn = attach(hills, 36, -414);
  const cypress = new Road(
    'cypress',
    'country',
    3.6,
    [
      north.at,
      along(north, 46),
      { x: 118, z: -276 },
      { x: 74, z: -346 },
      { x: jn.at.x + jn.side.x * 26, z: jn.at.z + jn.side.z * 26 },
      jn.at,
    ],
    north.pin,
    jn.pin,
  );

  // The pass: up the western spurs, round behind the peak and down the hairpins above the tunnel.
  const pw = attach(hills, -426, -500);
  const pe = attach(hills, -28, -470);
  const pass = new Road(
    'pass',
    'pass',
    3.8,
    [
      pw.at,
      { x: pw.at.x + pw.side.x * 30, z: pw.at.z + pw.side.z * 30 },
      { x: -430, z: -560 },
      { x: -442, z: -660 },
      { x: -470, z: -770 },
      { x: -480, z: -870 },
      { x: -486, z: -960 },
      { x: -436, z: -1022 },
      { x: -372, z: -996 },
      { x: -296, z: -990 },
      { x: -226, z: -1034 },
      { x: -186, z: -1104 },
      { x: -150, z: -1168 },
      { x: -150, z: -1212 },
      { x: -194, z: -1226 },
      { x: -244, z: -1200 },
      { x: -290, z: -1150 },
      { x: -372, z: -1094 },
      { x: -434, z: -1066 },
      { x: -470, z: -1064 },
      { x: -492, z: -1090 },
      { x: -474, z: -1120 },
      { x: -436, z: -1128 },
      { x: -386, z: -1132 },
      { x: -312, z: -1176 },
      { x: -272, z: -1226 },
      { x: -206, z: -1266 },
      { x: -138, z: -1274 },
      { x: -76, z: -1250 },
      { x: -56, z: -1206 },
      { x: -86, z: -1150 },
      { x: -96, z: -1080 },
      { x: -86, z: -1018 },
      { x: -50, z: -980 },
      { x: -50, z: -950 },
      { x: -78, z: -938 },
      { x: -122, z: -956 },
      { x: -158, z: -950 },
      { x: -164, z: -918 },
      { x: -132, z: -898 },
      { x: -84, z: -888 },
      { x: -30, z: -870 },
      { x: 0, z: -846 },
      { x: -4, z: -814 },
      { x: -36, z: -804 },
      { x: -70, z: -826 },
      { x: -108, z: -842 },
      { x: -138, z: -820 },
      { x: -128, z: -786 },
      { x: -88, z: -768 },
      { x: -40, z: -772 },
      { x: 16, z: -790 },
      { x: 72, z: -832 },
      { x: 100, z: -906 },
      { x: 104, z: -972 },
      { x: 152, z: -1030 },
      { x: 206, z: -1048 },
      { x: 256, z: -1014 },
      { x: 316, z: -962 },
      { x: 344, z: -900 },
      { x: 318, z: -842 },
      { x: 268, z: -796 },
      { x: 170, z: -748 },
      { x: 70, z: -714 },
      { x: -4, z: -660 },
      { x: -30, z: -580 },
      { x: pe.at.x + pe.side.x * 30, z: pe.at.z + pe.side.z * 30 },
      pe.at,
    ],
    pw.pin,
    pe.pin,
  );

  // The motorway: from the seafront past the town, through the mountains and back to the coast.
  const ms = attach(highway, 388, 400);
  const mw = attach(highway, -675, 300);
  const motorway = new Road(
    'motorway',
    'motorway',
    11.2,
    [
      ms.at,
      { x: ms.at.x + ms.side.x * 40, z: ms.at.z + ms.side.z * 40 },
      { x: 388, z: 250 },
      { x: 386, z: 110 },
      { x: 386, z: -90 },
      { x: 385, z: -250 },
      { x: 384, z: -400 },
      { x: 378, z: -530 },
      { x: 348, z: -650 },
      { x: 288, z: -756 },
      { x: 204, z: -834 },
      { x: 96, z: -884 },
      { x: -56, z: -908 },
      { x: -300, z: -902 },
      { x: -520, z: -868 },
      { x: -740, z: -790 },
      { x: -908, z: -650 },
      { x: -994, z: -460 },
      { x: -1010, z: -240 },
      { x: -1034, z: -90 },
      { x: -1048, z: 30 },
      { x: -1050, z: 119 },
      { x: -1047, z: 194 },
      { x: -1027, z: 266 },
      { x: -982, z: 326 },
      { x: -919, z: 365 },
      { x: -845, z: 378 },
      { x: -772, z: 363 },
      { x: mw.at.x + mw.side.x * 60, z: mw.at.z + mw.side.z * 60 },
      mw.at,
    ],
    ms.pin,
    mw.pin,
    [
      { road: highway, gap: 7.4, ease: 210 },
      { road: hills, gap: 7.4, ease: 330 },
    ],
  );

  return new RoadNetwork([
    highway,
    motorway,
    hills,
    cypress,
    pass,
    ...cloverleaf('town', motorway, highway, 30, 68),
    ...cloverleaf('hills', motorway, hills, 27, 62),
    ...cityRoads(highway, hills, motorway),
  ]);
}

/** The roads across the ridge. */
export const CITY_ROADS: ReadonlySet<string> = new Set([
  'riviera',
  'levante',
  'ring',
  'corso',
  'ponente',
  'marina',
]);

/** The roads round the city, and the two that join it to the farmland across the ridge. */
function cityRoads(highway: Road, hills: Road, motorway: Road): Road[] {
  const [avenueU, avenueV] = CENTRE.streets.filter((s) => s.main) as [Street, Street];
  const cn = gate(CENTRE, avenueU, -1);
  const cs = gate(CENTRE, avenueU, 1);
  const cw = gate(CENTRE, avenueV, -1);
  const ce = gate(CENTRE, avenueV, 1);

  // Along the sea to the city, right round it, and in at its northern gate.
  const rs = attach(highway, -552, 386);
  const riviera = new Road(
    'riviera',
    'highway',
    7,
    [
      rs.at,
      { x: rs.at.x + rs.side.x * 36, z: rs.at.z + rs.side.z * 36 },
      { x: -670, z: 438 },
      { x: -780, z: 443 },
      { x: -900, z: 434 },
      { x: -1060, z: 406 },
      { x: -1230, z: 393 },
      { x: -1420, z: 400 },
      { x: -1620, z: 404 },
      { x: -1800, z: 392 },
      { x: -1980, z: 374 },
      { x: -2160, z: 362 },
      { x: -2330, z: 358 },
      { x: -2500, z: 360 },
      { x: -2680, z: 364 },
      { x: -2860, z: 376 },
      { x: -3030, z: 384 },
      { x: -3190, z: 370 },
      { x: -3298, z: 312 },
      { x: -3354, z: 210 },
      { x: -3364, z: 60 },
      { x: -3364, z: -120 },
      { x: -3368, z: -290 },
      { x: -3350, z: -440 },
      { x: -3270, z: -552 },
      { x: -3130, z: -596 },
      { x: -2980, z: -604 },
      { x: -2840, z: -602 },
      { x: -2720, z: -603 },
      { x: -2648, z: -596 },
      { x: -2583, z: -569 },
      { x: -2533, z: -519 },
      { x: -2506, z: -454 },
      { x: -2500, z: -384 },
      { x: -2500, z: -320 },
      { x: -2500, z: -260 },
      along(cn, 40),
      cn.at,
    ],
    rs.pin,
    cn.pin,
  );

  const ls = attach(riviera, -1764, 380);
  const ln = attach(riviera, -2526, -574);
  const levante = new Road(
    'levante',
    'highway',
    7,
    [
      ls.at,
      { x: ls.at.x + ls.side.x * 36, z: ls.at.z + ls.side.z * 36 },
      { x: -1764, z: 240 },
      { x: -1768, z: 120 },
      { x: -1770, z: -20 },
      { x: -1770, z: -140 },
      { x: -1770, z: -290 },
      { x: -1776, z: -410 },
      { x: -1820, z: -530 },
      { x: -1920, z: -604 },
      { x: -2060, z: -630 },
      { x: -2200, z: -632 },
      { x: -2330, z: -624 },
      { x: ln.at.x + ln.side.x * 60, z: ln.at.z + ln.side.z * 60 },
      ln.at,
    ],
    ls.pin,
    ln.pin,
  );

  const link = (
    id: string,
    kind: RoadKind,
    half: number,
    from: Exit,
    to: ReturnType<typeof attach>,
    via: Vec2[],
  ) =>
    new Road(
      id,
      kind,
      half,
      [from.at, along(from, 26), ...via, { x: to.at.x + to.side.x * 26, z: to.at.z + to.side.z * 26 }, to.at],
      from.pin,
      to.pin,
    );
  const corso = link('corso', 'highway', 7, ce, attach(levante, -1790, 92), [
    { x: -2060, z: 66 },
    { x: -1920, z: 86 },
  ]);
  const ponente = link('ponente', 'highway', 7, cw, attach(riviera, -3340, 60), [
    { x: -2940, z: 60 },
    { x: -3018, z: 60 },
    { x: -3110, z: 60 },
    { x: -3230, z: 60 },
  ]);
  const marina = link('marina', 'highway', 7, cs, attach(riviera, -2500, 340), []);

  const [colle, alto, lido] = SUBURBS as [District, District, District];
  const middle = (d: District, axis: Street['axis'], at: number): Street =>
    d.streets.find((s) => s.axis === axis && s.at === at)!;
  const lane = (id: string, from: Exit, to: ReturnType<typeof attach>): Road =>
    link(id, 'country', 3.9, from, to, []);
  const homes = [
    lane('colle-west', gate(colle, middle(colle, 'v', -26), -1), attach(riviera, -3340, -330)),
    lane('colle-north', gate(colle, middle(colle, 'u', 0), -1), attach(riviera, -3160, -570)),
    lane('levante-north', gate(alto, middle(alto, 'u', -48), -1), attach(levante, -2090, -605)),
    lane('levante-east', gate(alto, middle(alto, 'v', 29), 1), attach(levante, -1800, -395)),
    lane('lido-north', gate(lido, middle(lido, 'u', 40), -1), attach(corso, -1912, 110)),
    lane('lido-south', gate(lido, middle(lido, 'u', -40), 1), attach(riviera, -2005, 350)),
  ];

  // The ring motorway: over the old one, through the ridge and round two sides of the city.
  const te = attach(hills, -830, -30);
  const tw = attach(riviera, -3012, 366);
  const over = { gap: 7.4, ease: 210 };
  const ring = new Road(
    'ring',
    'motorway',
    11.2,
    [
      te.at,
      { x: te.at.x + te.side.x * 44, z: te.at.z + te.side.z * 44 },
      { x: -920, z: -76 },
      { x: -1034, z: -92 },
      { x: -1150, z: -106 },
      { x: -1300, z: -130 },
      { x: -1480, z: -145 },
      { x: -1640, z: -142 },
      { x: -1770, z: -140 },
      { x: -1910, z: -143 },
      { x: -2050, z: -180 },
      { x: -2170, z: -262 },
      { x: -2290, z: -326 },
      { x: -2400, z: -345 },
      { x: -2500, z: -346 },
      { x: -2620, z: -343 },
      { x: -2760, z: -322 },
      { x: -2890, z: -258 },
      { x: -2982, z: -154 },
      { x: -3015, z: -40 },
      { x: -3018, z: 60 },
      { x: -3018, z: 180 },
      { x: -3014, z: 290 },
      { x: tw.at.x + tw.side.x * 44, z: tw.at.z + tw.side.z * 44 },
      tw.at,
    ],
    te.pin,
    tw.pin,
    [
      { road: motorway, ...over },
      { road: levante, ...over },
      { road: riviera, ...over },
      { road: ponente, ...over },
    ],
  );
  return [
    riviera,
    levante,
    ring,
    corso,
    ponente,
    marina,
    ...homes,
    ...cloverleaf('ridge', ring, motorway, 30, 68),
    ...cloverleaf('levante', ring, levante, 30, 68),
    ...cloverleaf('colle', ring, riviera, 30, 68),
    ...cloverleaf('ponente', ring, ponente, 30, 68),
  ];
}
