/** The line a race follows, with all that a driver needs to know about it. */
import { angleDelta, clamp, lerp } from '../core/math';
import type { Lane } from '../life/lanes';
import { type Guide, trace } from '../life/routes';
import type { Pose } from '../world/world';
import type { Course } from './courses';

export interface Gate {
  /** Metres along the track. */
  s: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** How far from its middle still counts as going through. */
  reach: number;
}

export interface TrackPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Room to either side of the line. */
  left: number;
  right: number;
}

const STEP = 3;
/** Room behind the start line for everybody to line up. */
export const LINE = 34;
/** Road left after the finish, to slow down on. */
const RUN_OFF = 45;
const GATE_EVERY = 230;

/** Room left and right of the middle of a lane, with nobody else on the road. */
function roomOf(l: Lane): [number, number] {
  switch (l.kind) {
    case 'motorway':
      return l.pass > 0 ? [1, 5.6] : [4.6, 2];
    case 'highway':
      return l.pass > 0 ? [5.6, 3.6] : [8.6, 0.4];
    case 'country':
      return [3.4, 0.3];
    case 'pass':
      return [3.4, 0.4];
    case 'straight':
      return [7.6, 1.6];
    case 'runway':
      return [16, 8];
    case 'ramp':
    case 'trail':
      return [0.8, 0.8];
    case 'avenue':
      return [3.4, 0];
    case 'block':
      return [2.2, 0];
    case 'street':
    case 'turn':
      return [0, 0];
  }
}

const smooth = (v: Float32Array, r: number): Float32Array =>
  v.map((_, i) => {
    const k = Math.min(r, i, v.length - 1 - i);
    let sum = 0;
    for (let j = i - k; j <= i + k; j++) sum += v[j]!;
    return sum / (2 * k + 1);
  });

const narrowest = (v: Float32Array, r: number): Float32Array =>
  v.map((_, i) => Math.min(...v.subarray(Math.max(0, i - r), i + r + 1)));

export class Track {
  readonly n: number;
  readonly step: number;
  readonly length: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly yaw: Float32Array;
  /** How sharply it bends, 1/m. */
  readonly bend: Float32Array;
  private readonly left: Float32Array;
  private readonly right: Float32Array;
  /** What has to be driven through, in order; the last is the finish. */
  readonly gates: readonly Gate[];

  constructor(
    readonly course: Course,
    router: Guide,
  ) {
    const legs = router.route(course.via);
    if (!legs) throw new Error(`No way through ${course.id}`);
    const path = trace(legs, STEP);
    const at = [0];
    for (let i = 1; i < path.length; i++) {
      at.push(at[i - 1]! + Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.z - path[i - 1]!.z));
    }
    const long = at.at(-1)!;
    const n = Math.round(long / STEP) + 1;
    const raw = [0, 1, 2, 3, 4].map(() => new Float32Array(n));
    let k = 0;
    for (let i = 0; i < n; i++) {
      const s = (long * i) / (n - 1);
      while (k < path.length - 2 && at[k + 1]! < s) k++;
      const [a, b] = [path[k]!, path[k + 1]!];
      const f = clamp((s - at[k]!) / (at[k + 1]! - at[k]!), 0, 1);
      const room = roomOf(a.lane);
      [lerp(a.x, b.x, f), lerp(a.y, b.y, f), lerp(a.z, b.z, f), ...room].forEach((v, j) => (raw[j]![i] = v));
    }
    this.n = n;
    this.x = smooth(smooth(raw[0]!, 1), 1);
    this.y = raw[1]!;
    this.z = smooth(smooth(raw[2]!, 1), 1);
    this.left = smooth(narrowest(raw[3]!, 6), 5);
    this.right = smooth(narrowest(raw[4]!, 6), 5);
    this.length = long;
    this.step = long / (n - 1);
    this.yaw = new Float32Array(n);
    this.bend = new Float32Array(n);
    const { x, z, yaw } = this;
    for (let i = 0; i < n; i++) {
      const [a, b] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
      yaw[i] = Math.atan2(z[b]! - z[a]!, x[b]! - x[a]!);
    }
    for (let i = 0; i < n; i++) {
      const [a, b] = [Math.max(0, i - 2), Math.min(n - 1, i + 2)];
      this.bend[i] = Math.abs(angleDelta(yaw[a]!, yaw[b]!)) / ((b - a) * this.step);
    }
    const run = this.finish - LINE;
    const count = Math.max(2, Math.round(run / GATE_EVERY));
    this.gates = Array.from({ length: count }, (_, i) => {
      const s = LINE + (run * (i + 1)) / count;
      const p = this.at(s);
      return { s, x: p.x, y: p.y, z: p.z, yaw: p.yaw, reach: 12 + 0.6 * (p.left + p.right) };
    });
  }

  get finish(): number {
    return this.length - RUN_OFF;
  }

  /** Metres from the start line to the finish. */
  get distance(): number {
    return this.finish - LINE;
  }

  at(s: number): TrackPoint {
    const t = clamp(s / this.step, 0, this.n - 1.001);
    const i = Math.floor(t);
    const f = t - i;
    const mix = (v: Float32Array): number => lerp(v[i]!, v[i + 1]!, f);
    const yaw = this.yaw[i]! + angleDelta(this.yaw[i]!, this.yaw[i + 1]!) * f;
    return {
      x: mix(this.x),
      y: mix(this.y),
      z: mix(this.z),
      yaw,
      left: mix(this.left),
      right: mix(this.right),
    };
  }

  /** Where to put a car, `lat` metres to the right of the line. */
  pose(s: number, lat = 0): Pose & { y: number } {
    const p = this.at(s);
    return { x: p.x - Math.sin(p.yaw) * lat, y: p.y + 1, z: p.z + Math.cos(p.yaw) * lat, yaw: p.yaw };
  }

  /** A place in the line-up: 0 is the front. The more there are, the closer they stand. */
  slot(i: number, of = 4): { s: number; lat: number } {
    const s = LINE - 6 - i * Math.min(7, 28 / Math.max(1, of - 1));
    const { left, right } = this.at(s);
    return { s, lat: i % 2 ? Math.min(right, 1.2) : -Math.min(left, 1.9) };
  }

  /** The nearest place on the line to a point, looked for from `from` to `to` metres along. */
  locate(x: number, z: number, from: number, to: number): { s: number; lat: number } {
    const lo = clamp(Math.floor(from / this.step), 0, this.n - 2);
    const hi = clamp(Math.ceil(to / this.step), lo + 1, this.n - 1);
    let best = { s: lo * this.step, lat: 0 };
    let least = Infinity;
    for (let i = lo; i < hi; i++) {
      const ax = this.x[i]!;
      const az = this.z[i]!;
      const dx = this.x[i + 1]! - ax;
      const dz = this.z[i + 1]! - az;
      const f = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      const ox = x - ax - dx * f;
      const oz = z - az - dz * f;
      const d = ox * ox + oz * oz;
      if (d >= least) continue;
      least = d;
      const side = dx * oz - dz * ox;
      best = { s: (i + f) * this.step, lat: Math.sign(side) * Math.sqrt(d) };
    }
    return best;
  }
}
