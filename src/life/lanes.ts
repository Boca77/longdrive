/**
 * Where traffic can drive: every lane of every road and street, and the turns between them.
 *
 * Pure data, built once. A lane is a line of evenly spaced points; an exit joins some place along
 * one lane to some place along another, so a journey is just a chain of exits.
 */
import { angleDelta, clamp, lerp } from '../core/math';
import type { Road } from '../world/roads';
import { Surface } from '../world/surfaces';
import { AVENUE, planToWorld, type Street, STREETS } from '../world/town';
import type { GroundSample, World } from '../world/world';

export type LaneKind = 'motorway' | 'highway' | 'country' | 'pass' | 'ramp' | 'avenue' | 'street' | 'turn';

export interface Exit {
  /** Metres along this lane where it leaves, and where it arrives on the next. */
  at: number;
  lane: Lane;
  s: number;
  /** Chance of taking it when passing by; relative weight at the end of a lane. */
  weight: number;
}

export interface LanePose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Cruising speed in m/s. */
const PACE: Record<LaneKind, number> = {
  motorway: 29,
  highway: 22,
  country: 15.5,
  pass: 11.5,
  ramp: 13,
  avenue: 10.5,
  street: 7.5,
  turn: 6.5,
};

const STEP = 2;

export class Lane {
  readonly n: number;
  readonly length: number;
  private readonly x: Float32Array;
  private readonly y: Float32Array;
  private readonly z: Float32Array;
  private readonly yaw: Float32Array;
  private readonly step: number;
  /** Safe speed at each point. */
  private readonly limit: Float32Array;
  /** In order along the lane; those at its very end are where it leads. */
  readonly exits: Exit[] = [];
  /** Turns that cross this one: only one of a pair may be in use. */
  readonly conflicts = new Set<Lane>();
  /** Traffic to give way to before setting off. */
  yields: { lane: Lane; s: number } | null = null;

  constructor(
    readonly id: number,
    readonly kind: LaneKind,
    points: readonly { x: number; y: number; z: number }[],
    /** Sideways shift for overtaking, or 0 where there is no room. */
    readonly pass: number,
    /** Whether lorries and coaches fit. */
    readonly wide: boolean,
    pace = PACE[kind],
  ) {
    const at = [0];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      at.push(at[i - 1]! + Math.hypot(b.x - a.x, b.z - a.z));
    }
    this.length = at[at.length - 1]!;
    const n = (this.n = Math.max(2, Math.round(this.length / STEP) + 1));
    this.step = this.length / (n - 1);
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.z = new Float32Array(n);
    this.yaw = new Float32Array(n);
    this.limit = new Float32Array(n);
    let k = 0;
    for (let i = 0; i < n; i++) {
      const s = i * this.step;
      while (k < points.length - 2 && at[k + 1]! < s) k++;
      const f = clamp((s - at[k]!) / (at[k + 1]! - at[k]! || 1), 0, 1);
      this.x[i] = lerp(points[k]!.x, points[k + 1]!.x, f);
      this.y[i] = lerp(points[k]!.y, points[k + 1]!.y, f);
      this.z[i] = lerp(points[k]!.z, points[k + 1]!.z, f);
    }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(n - 1, i + 1);
      this.yaw[i] = Math.atan2(this.z[b]! - this.z[a]!, this.x[b]! - this.x[a]!);
    }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 2);
      const b = Math.min(n - 1, i + 2);
      const bend = Math.abs(angleDelta(this.yaw[a]!, this.yaw[b]!)) / ((b - a) * this.step);
      this.limit[i] = Math.max(3.4, Math.min(pace, Math.sqrt(3.2 / Math.max(bend, 1e-4))));
    }
  }

  /** Pose at `s` metres along, `lat` metres to the right. */
  pose(s: number, lat: number, out: LanePose): LanePose {
    const t = clamp(s / this.step, 0, this.n - 1.0001);
    const i = Math.floor(t);
    const f = t - i;
    const yaw = this.yaw[i]! + angleDelta(this.yaw[i]!, this.yaw[i + 1]!) * f;
    out.x = lerp(this.x[i]!, this.x[i + 1]!, f) - Math.sin(yaw) * lat;
    out.z = lerp(this.z[i]!, this.z[i + 1]!, f) + Math.cos(yaw) * lat;
    out.y = lerp(this.y[i]!, this.y[i + 1]!, f);
    out.yaw = yaw;
    return out;
  }

  pace(s: number): number {
    return this.limit[clamp(Math.round(s / this.step), 0, this.n - 1)]!;
  }

  /** Climb per metre. */
  slope(s: number): number {
    const i = clamp(Math.floor(s / this.step), 0, this.n - 2);
    return (this.y[i + 1]! - this.y[i]!) / this.step;
  }
}

/** Which way each side street runs; the outer ring goes round clockwise. */
const ONE_WAY: Record<Street['axis'], Record<number, 1 | -1>> = {
  v: { [-165]: 1, [-88]: -1, [84]: 1, [160]: -1 },
  u: { [-200]: -1, [-122]: 1, [-42]: -1, [40]: -1, [118]: 1, [200]: 1 },
};
/** Side streets have a parked row on one side, so traffic keeps to the other. */
const STREET_LAT = -0.95;
const AVENUE_LAT = 2.6;

/** Lane centres to the right of the middle, inner first, with room to overtake. */
const LATS: Record<Road['kind'], readonly { lat: number; pass: number }[]> = {
  motorway: [
    { lat: 2.93, pass: 3.6 },
    { lat: 6.65, pass: -3.6 },
  ],
  highway: [
    { lat: 1.75, pass: 3.35 },
    { lat: 5.1, pass: -3.35 },
  ],
  country: [{ lat: 1.95, pass: -3.5 }],
  pass: [{ lat: 1.9, pass: -3.3 }],
  ramp: [{ lat: 0, pass: 0 }],
};

interface End {
  lane: Lane;
  s: number;
}

export function buildLanes(world: World): Lane[] {
  const lanes: Lane[] = [];
  const sample: GroundSample = { y: 0, surface: Surface.Asphalt };
  const pose: LanePose = { x: 0, y: 0, z: 0, yaw: 0 };
  const add = (
    kind: LaneKind,
    points: readonly { x: number; y: number; z: number }[],
    pass = 0,
    wide = true,
    pace?: number,
  ): Lane => {
    const lane = new Lane(lanes.length, kind, points, pass, wide, pace);
    lanes.push(lane);
    return lane;
  };
  const join = (from: Lane, at: number, to: Lane, s: number, weight: number): void => {
    from.exits.push({ at, lane: to, s, weight });
    from.exits.sort((a, b) => a.at - b.at);
  };

  /** A smooth turn between two lanes, entered with probability or weight `weight`. */
  const turn = (from: End, to: End, weight: number, wide: boolean, kind: LaneKind = 'turn'): Lane => {
    const a = { ...from.lane.pose(from.s, 0, pose) };
    const b = { ...to.lane.pose(to.s, 0, pose) };
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const bend = Math.abs(angleDelta(a.yaw, b.yaw));
    // Country corners are cut close, to stay off the grass.
    const hug = Math.abs(from.lane.pose(from.s, 0, pose).x) > 230 ? 0.56 : 0.4;
    const k = d * lerp(0.34, hug, bend / (Math.PI / 2));
    const px = [a.x, a.x + Math.cos(a.yaw) * k, b.x - Math.cos(b.yaw) * k, b.x];
    const pz = [a.z, a.z + Math.sin(a.yaw) * k, b.z - Math.sin(b.yaw) * k, b.z];
    const count = Math.max(6, Math.round(d / 1.5));
    const points = [];
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const u = 1 - t;
      const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      const x = w.reduce((sum, v, j) => sum + v * px[j]!, 0);
      const z = w.reduce((sum, v, j) => sum + v * pz[j]!, 0);
      const { y } = world.ground(x, lerp(a.y, b.y, t) + 1, z, sample);
      points.push({ x, y, z });
    }
    // Slip roads are taken at speed; street corners are not.
    const pace = kind === 'turn' && bend < 0.35 ? 9.5 : undefined;
    const lane = add(kind, points, 0, wide, pace);
    join(from.lane, from.s, lane, 0, weight);
    join(lane, lane.length, to.lane, to.s, 1);
    return lane;
  };

  const crossing = (turns: readonly Lane[]): void => {
    const p: LanePose = { ...pose };
    const q: LanePose = { ...pose };
    for (const a of turns) {
      for (const b of turns) {
        if (a === b || a.conflicts.has(b)) continue;
        let close = a.exits[0]!.lane === b.exits[0]!.lane;
        for (let s = 0; s <= a.length && !close; s += 1.2) {
          a.pose(s, 0, p);
          for (let r = 0; r <= b.length && !close; r += 1.2) {
            b.pose(r, 0, q);
            close = Math.hypot(p.x - q.x, p.z - q.z) < 2.9;
          }
        }
        if (close) {
          a.conflicts.add(b);
          b.conflicts.add(a);
        }
      }
    }
  };

  // --- Country roads ---
  interface Strand {
    road: Road;
    dir: 1 | -1;
    lat: number;
    lane: Lane;
    /** Distance along the lane of a road sample. */
    s: (t: number) => number;
  }
  const strands: Strand[] = [];
  /** How far short of each end of a road its lanes stop, leaving room for the turns. */
  const trim = (road: Road, end: 0 | 1): number => {
    if (road.kind === 'ramp') return 30;
    if (road.id === 'highway') return 10;
    if (road.id === 'cypress' && end === 0) return 9;
    const t = end ? road.n - 1 : 0;
    const host = world.roads.nearest(road.x[t]!, road.z[t]!, (r) => r !== road && r.kind !== 'ramp')!.road;
    return host.half + (road.half > 9 ? 17 : 11);
  };
  for (const road of world.roads.roads) {
    const from = trim(road, 0) / road.step;
    const to = road.n - 1 - trim(road, 1) / road.step;
    for (const dir of road.kind === 'ramp' ? ([1] as const) : ([1, -1] as const)) {
      for (const { lat, pass } of LATS[road.kind]) {
        const points = [];
        const count = Math.ceil(to - from);
        for (let i = 0; i <= count; i++) {
          const t = dir > 0 ? lerp(from, to, i / count) : lerp(to, from, i / count);
          const p = road.offset(t, dir * lat);
          points.push({ x: p.x, z: p.z, y: world.ground(p.x, p.y + 1, p.z, sample).y });
        }
        const lane = add(road.kind, points, pass);
        const s = (t: number): number =>
          clamp((dir > 0 ? t - from : to - t) / (to - from), 0, 1) * lane.length;
        strands.push({ road, dir, lat, lane, s });
      }
    }
  }
  const of = (road: Road, dir: 1 | -1): Strand[] =>
    strands.filter((k) => k.road === road && k.dir === dir).sort((a, b) => a.lat - b.lat);

  // Slip roads leave from and join the outermost lane going their way.
  for (const road of world.roads.roads) {
    if (road.kind !== 'ramp') continue;
    const ramp = of(road, 1)[0]!;
    for (const end of [0, 1] as const) {
      const t = end ? road.n - 1 - 30 / road.step : 30 / road.step;
      const p = road.at(t);
      const hit = world.roads.nearest(p.x, p.z, (r) => {
        if (r.kind === 'ramp') return false;
        const h = new Set(['motorway', 'highway', 'hills']);
        return h.has(r.id) && Math.abs(world.roads.around(p.x, p.z).find((k) => k.road === r)!.y - p.y) < 2;
      })!;
      const h = hit.road.at(hit.t);
      const dir = h.tx * p.tx + h.tz * p.tz > 0 ? 1 : -1;
      const host = of(hit.road, dir).at(-1)!;
      const s = host.s(hit.t);
      if (end === 0)
        turn({ lane: host.lane, s: Math.max(0, s - 34) }, { lane: ramp.lane, s: 0 }, 0.22, true, 'ramp');
      else {
        const to = { lane: host.lane, s: Math.min(host.lane.length, s + 34) };
        const merge = turn({ lane: ramp.lane, s: ramp.lane.length }, to, 1, true, 'ramp');
        merge.yields = to;
      }
    }
  }

  // Side roads: traffic turns right on to and off the near side of the road they meet.
  for (const road of world.roads.roads) {
    if (road.kind === 'ramp' || road.id === 'highway') continue;
    for (const end of [0, 1] as const) {
      if (road.id === 'cypress' && end === 0) continue;
      const t = end ? road.n - 1 : 0;
      const hit = world.roads.nearest(road.x[t]!, road.z[t]!, (r) => r !== road && r.kind !== 'ramp')!;
      const back = road.at(end ? t - 30 / road.step : 30 / road.step);
      const h = hit.road.at(hit.t);
      const side = (back.x - h.x) * -h.tz + (back.z - h.z) * h.tx > 0 ? 1 : -1;
      const near = of(hit.road, side).at(-1)!;
      const s = near.s(hit.t);
      const room = road.half + (road.half > 9 ? 10 : 11);
      const turns: Lane[] = [];
      for (const k of of(road, end ? 1 : -1)) {
        const to = { lane: near.lane, s: Math.min(near.lane.length, s + room) };
        const merge = turn({ lane: k.lane, s: k.lane.length }, to, 1, true);
        merge.yields = to;
        turns.push(merge);
      }
      for (const k of of(road, end ? -1 : 1)) {
        turn({ lane: near.lane, s: Math.max(0, s - room) }, { lane: k.lane, s: 0 }, 0.2, true);
      }
      crossing(turns);
    }
  }

  // --- Town streets, cut at every crossing ---
  interface Node {
    into: End[];
    out: End[];
  }
  const nodes = new Map<string, Node>();
  const node = (u: number, v: number): Node => {
    const key = `${u},${v}`;
    let n = nodes.get(key);
    if (!n) nodes.set(key, (n = { into: [], out: [] }));
    return n;
  };
  const crossingsOf = (s: Street): Street[] =>
    STREETS.filter((o) => o.axis !== s.axis).sort((a, b) => a.at - b.at);
  for (const street of STREETS) {
    const wide = street === AVENUE;
    const across = crossingsOf(street);
    const tracks = wide
      ? ([
          [1, AVENUE_LAT],
          [-1, -AVENUE_LAT],
        ] as const)
      : ([[ONE_WAY[street.axis][street.at]!, STREET_LAT]] as const);
    for (let i = 0; i < across.length - 1; i++) {
      const a = across[i]!;
      const b = across[i + 1]!;
      const lo = a.at + a.half + 2.6;
      const hi = b.at - b.half - 2.6;
      for (const [dir, lat] of tracks) {
        const points = [];
        const count = Math.ceil((hi - lo) / 2);
        for (let k = 0; k <= count; k++) {
          const along = dir > 0 ? lerp(lo, hi, k / count) : lerp(hi, lo, k / count);
          const [u, v] = street.axis === 'u' ? [street.at + lat, along] : [along, street.at + lat];
          const p = planToWorld(u, v);
          points.push({ ...p, y: world.ground(p.x, 1e4, p.z, sample).y });
        }
        const lane = add(wide ? 'avenue' : 'street', points, wide ? -3 : 0, wide);
        const at = (o: Street): Node => (street.axis === 'u' ? node(street.at, o.at) : node(o.at, street.at));
        at(dir > 0 ? a : b).out.push({ lane, s: 0 });
        at(dir > 0 ? b : a).into.push({ lane, s: lane.length });
      }
    }
  }
  // The three gates, where country roads take over from the street.
  const highway = world.road('highway');
  const cypress = world.road('cypress');
  for (const k of of(highway, 1)) {
    node(200, 0).out.push({ lane: k.lane, s: 0 });
    node(-200, 0).into.push({ lane: k.lane, s: k.lane.length });
  }
  for (const k of of(highway, -1)) {
    node(-200, 0).out.push({ lane: k.lane, s: 0 });
    node(200, 0).into.push({ lane: k.lane, s: k.lane.length });
  }
  node(40, -165).out.push({ lane: of(cypress, 1)[0]!.lane, s: 0 });
  node(40, -165).into.push({ lane: of(cypress, -1)[0]!.lane, s: of(cypress, -1)[0]!.lane.length });

  for (const n of nodes.values()) {
    const turns: Lane[] = [];
    for (const from of n.into) {
      const a = from.lane.pose(from.s, 0, pose).yaw;
      for (const to of n.out) {
        const bend = Math.abs(angleDelta(a, to.lane.pose(to.s, 0, pose).yaw));
        if (bend > 2.4) continue;
        const straight = bend < 0.6;
        turns.push(turn(from, to, straight ? 2.4 : 1, straight && from.lane.wide && to.lane.wide));
      }
    }
    crossing(turns);
  }
  return lanes;
}
