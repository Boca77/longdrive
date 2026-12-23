import { clamp, lerp, smoothstep } from '../core/math';
import { naturalHeight } from './nature';
import { planFrame, planToWorld, townHeight, TOWN, type Vec2 } from './town';

export type RoadKind = 'highway' | 'country';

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

/** Joins a road end to something that already has a height. */
export interface RoadPin {
  heightAt: (x: number, z: number) => number;
  /** Half-width of what we join, so the overlap follows it exactly. */
  reach: number;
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
  /** 1 where the road is on an embankment or at grade, 0 on bridges. */
  readonly fill: Float64Array;
  readonly length: number;
  readonly step: number;

  constructor(
    readonly id: string,
    readonly kind: RoadKind,
    readonly half: number,
    points: readonly Vec2[],
    start: RoadPin,
    end: RoadPin,
  ) {
    const pts = resample(points, SAMPLE_STEP);
    const n = (this.n = pts.length);
    this.x = Float64Array.from(pts, (p) => p.x);
    this.z = Float64Array.from(pts, (p) => p.z);
    this.tx = new Float64Array(n);
    this.tz = new Float64Array(n);
    this.cross = new Float64Array(n);
    this.fill = new Float64Array(n);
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
    this.curvature = smoothArray(curvature, 4, 2);

    // Longitudinal profile: heavily smoothed natural ground, eased onto whatever each end joins.
    const raw = new Float64Array(n);
    for (let i = 0; i < n; i++) raw[i] = Math.max(6.5, naturalHeight(this.x[i]!, this.z[i]!));
    const radius = kind === 'highway' ? 16 : 9;
    const profile = smoothArray(raw, radius, 3);
    const ease = kind === 'highway' ? 200 : 130;
    for (let i = 0; i < n; i++) {
      const s = i * this.step;
      const e = length - s;
      const x = this.x[i]!;
      const z = this.z[i]!;
      const ws = smoothstep(start.reach + ease, start.reach, s);
      const we = smoothstep(end.reach + ease, end.reach, e);
      if (ws > 0) profile[i] = lerp(profile[i]!, start.heightAt(x, z), ws);
      if (we > 0) profile[i] = lerp(profile[i]!, end.heightAt(x, z), we);
    }
    this.y = smoothArray(profile, 2, 1);
    // Smoothing keeps the endpoints; re-pin the overlap so junctions are seamless.
    for (let i = 0; i < n; i++) {
      const s = i * this.step;
      const e = length - s;
      if (s <= start.reach) this.y[i] = start.heightAt(this.x[i]!, this.z[i]!);
      if (e <= end.reach) this.y[i] = end.heightAt(this.x[i]!, this.z[i]!);
    }

    for (let i = 0; i < n; i++) {
      const s = i * this.step;
      const e = length - s;
      const x = this.x[i]!;
      const z = this.z[i]!;
      const rx = -this.tz[i]!;
      const rz = this.tx[i]!;
      const camber = clamp(-this.curvature[i]! * (kind === 'highway' ? 9 : 4), -0.055, 0.055);
      const slopeOf = (h: (x: number, z: number) => number): number =>
        (h(x + rx * half, z + rz * half) - h(x - rx * half, z - rz * half)) / (2 * half);
      const ws = smoothstep(start.reach + 40, start.reach, s);
      const we = smoothstep(end.reach + 40, end.reach, e);
      let c = camber * (1 - Math.max(ws, we));
      if (ws > 0) c += slopeOf(start.heightAt) * ws;
      if (we > 0) c += slopeOf(end.heightAt) * we;
      this.cross[i] = c;
    }

    // Where the ground falls well away beneath the road, it becomes a bridge.
    const bridge = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const s = i * this.step;
      const nearEnd = s < 60 || length - s < 60;
      bridge[i] = !nearEnd && this.y[i]! - naturalHeight(this.x[i]!, this.z[i]!) > 5.2 ? 1 : 0;
    }
    // Drop bridges too short to be worth building.
    for (let i = 0; i < n;) {
      if (!bridge[i]) {
        i++;
        continue;
      }
      let j = i;
      while (j < n && bridge[j]) j++;
      if ((j - i) * this.step < 28) bridge.fill(0, i, j);
      i = j;
    }
    for (let i = 0; i < n; i++) this.fill[i] = bridge[i] ? 0 : 1;
  }

  isBridge(i: number): boolean {
    return this.fill[clamp(Math.round(i), 0, this.n - 1)] === 0;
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

  /** Closest road within about 36 m, optionally weighting by distance to the road's edge. */
  nearest(x: number, z: number, filter?: (road: Road) => boolean): RoadHit | null {
    let best: RoadHit | null = null;
    let bestEdge = Infinity;
    const cx = Math.floor(x / CELL) + 512;
    const cz = Math.floor(z / CELL) + 512;
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gz = cz - 1; gz <= cz + 1; gz++) {
        const list = this.cells.get(gx * 4096 + gz);
        if (!list) continue;
        for (const id of list) {
          const road = this.roads[id >> 16]!;
          if (filter && !filter(road)) continue;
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
          const edge = dist - road.half;
          if (edge >= bestEdge) continue;
          bestEdge = edge;
          const lat = px * -dz + pz * dx > 0 ? dist : -dist;
          best = { road, t: i + f, lat, dist, y: 0 };
        }
      }
    }
    if (best) {
      const { road, t, lat } = best;
      const i = Math.min(Math.floor(t), road.n - 2);
      const f = t - i;
      best.y =
        lerp(road.y[i]!, road.y[i + 1]!, f) +
        lerp(road.cross[i]!, road.cross[i + 1]!, f) * clamp(lat, -road.half - 2, road.half + 2);
    }
    return best;
  }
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
      { x: 176, z: -526 },
      { x: 356, z: -506 },
      { x: 482, z: -388 },
      { x: 610, z: -332 },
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

  return new RoadNetwork([highway, hills, cypress]);
}
