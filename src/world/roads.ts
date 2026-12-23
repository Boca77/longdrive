import { clamp, lerp, smoothstep } from '../core/math';
import { naturalHeight } from './nature';
import { planFrame, planToWorld, townHeight, TOWN, type Vec2 } from './town';

export type RoadKind = 'motorway' | 'highway' | 'country' | 'pass' | 'ramp';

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

/** Centripetal-ish Catmull-Rom through control points, resampled to an even spacing. */
function resample(points: readonly Vec2[], step: number): Vec2[] {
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
};

/** Cover needed over the carriageway before tunnelling beats a cutting. */
const TUNNEL_COVER = 12.5;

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

  constructor(
    readonly id: string,
    readonly kind: RoadKind,
    readonly half: number,
    points: readonly Vec2[],
    start: RoadPin,
    end: RoadPin,
    over: readonly Crossing[] = [],
  ) {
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
      if (!hit || hit.dist > host.half + this.half + 0.5) return k * this.step;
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
    const raw = rim.map((h) => clamp(h, 6.5, build.cap));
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

export class RoadNetwork {
  private readonly cells = new Map<number, number[]>();

  constructor(readonly roads: readonly Road[]) {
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
    return best && levelled(best);
  }

  /** The closest point of every road within about 36 m, farthest edge first. */
  around(x: number, z: number): RoadHit[] {
    const out: RoadHit[] = [];
    this.scan(x, z, (road, i, f, dist, lat) => {
      let hit = out.find((h) => h.road === road);
      if (!hit) out.push((hit = { road, t: 0, lat: 0, dist: Infinity, y: 0 }));
      if (dist >= hit.dist) return;
      hit.t = i + f;
      hit.dist = dist;
      hit.lat = lat;
    });
    for (const h of out) levelled(h);
    return out.length > 1 ? out.sort((a, b) => b.dist - b.road.half - (a.dist - a.road.half)) : out;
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
    for (const h of this.around(x, z)) if (h.road !== road && Math.abs(h.y - y) < 2.6) best = h;
    return best;
  }

  private scan(
    x: number,
    z: number,
    visit: (road: Road, i: number, f: number, dist: number, lat: number) => void,
  ): void {
    const cx = Math.floor(x / CELL) + 512;
    const cz = Math.floor(z / CELL) + 512;
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gz = cz - 1; gz <= cz + 1; gz++) {
        const list = this.cells.get(gx * 4096 + gz);
        if (!list) continue;
        for (const id of list) {
          const road = this.roads[id >> 16]!;
          const i = id & 65535;
          const ax = road.x[i]!;
          const az = road.z[i]!;
          const dx = road.x[i + 1]! - ax;
          const dz = road.z[i + 1]! - az;
          const len2 = dx * dx + dz * dz;
          const f = clamp(((x - ax) * dx + (z - az) * dz) / len2, 0, 1);
          const px = x - (ax + dx * f);
          const pz = z - (az + dz * f);
          const dist = Math.hypot(px, pz);
          visit(road, i, f, dist, px * -dz + pz * dx > 0 ? dist : -dist);
        }
      }
    }
  }
}

function levelled(hit: RoadHit): RoadHit {
  const { road, t, lat } = hit;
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
    const corner = (a + b) / 2 + radius + (radius + 2 * RAMP_HALF + 2.2) / Math.SQRT2;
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

const gate = (u: number, v: number, du: number, dv: number): { at: Vec2; out: Vec2 } => {
  const at = planToWorld(u, v);
  const { angle } = planFrame(u, v);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { at, out: { x: du * c - dv * s, z: du * s + dv * c } };
};

const along = (g: { at: Vec2; out: Vec2 }, d: number): Vec2 => ({
  x: g.at.x + g.out.x * d,
  z: g.at.z + g.out.z * d,
});

/** Point on a road nearest to a target, used to attach side roads. */
function attach(road: Road, x: number, z: number): { at: Vec2; pin: RoadPin; side: Vec2 } {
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
  const townPin: RoadPin = { heightAt: townHeight, reach: 2 };
  const east = gate(TOWN.u1, 0, 1, 0);
  const west = gate(TOWN.u0, 0, -1, 0);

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
    townPin,
    townPin,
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

  const north = gate(40, TOWN.v0, 0, -1);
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
    townPin,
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
  ]);
}
