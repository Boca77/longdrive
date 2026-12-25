/** Finds the way from one place to another along the lanes. */
import { lerp } from '../core/math';
import { type Lane, type LanePose, PACE } from './lanes';

/** A place on a lane, and what it cost to get there (seconds). */
export interface Stop {
  lane: Lane;
  s: number;
  cost: number;
}

/** A stretch of one lane. */
export interface Leg {
  lane: Lane;
  from: number;
  to: number;
}

export interface Place {
  x: number;
  z: number;
  /** Tells roads that cross over each other apart. */
  y?: number;
  /** Which way to be heading there, if it matters. */
  yaw?: number;
}

interface Link {
  id: number;
  at: number;
  lane: Lane;
  s: number;
  /** Seconds lost by taking it. */
  toll: number;
}

interface Mark {
  lane: Lane;
  s: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** How a stop was reached: down a chain of links, from one of the stops the search began at. */
interface Trail {
  stop: Stop;
  back: Trail | null;
}

const MARK = 8;
const CELL = 48;
/** How far across a junction a driver may turn where traffic never does. */
const ACROSS = 36;

const key = (x: number, z: number): number =>
  (Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
const isOpen = (l: Lane): boolean =>
  l.kind === 'motorway' ||
  l.kind === 'highway' ||
  l.kind === 'country' ||
  l.kind === 'pass' ||
  l.kind === 'trail' ||
  l.kind === 'straight' ||
  l.kind === 'runway';

/** Smallest first. */
class Queue {
  private readonly heap: Trail[] = [];

  get size(): number {
    return this.heap.length;
  }

  push(t: Trail): void {
    const { heap } = this;
    let i = heap.push(t) - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (heap[up]!.stop.cost <= t.stop.cost) break;
      heap[i] = heap[up]!;
      i = up;
    }
    heap[i] = t;
  }

  pop(): Trail {
    const { heap } = this;
    const top = heap[0]!;
    const last = heap.pop()!;
    if (!heap.length) return top;
    let i = 0;
    for (;;) {
      let k = i * 2 + 1;
      if (k >= heap.length) break;
      if (k + 1 < heap.length && heap[k + 1]!.stop.cost < heap[k]!.stop.cost) k++;
      if (heap[k]!.stop.cost >= last.stop.cost) break;
      heap[i] = heap[k]!;
      i = k;
    }
    heap[i] = last;
    return top;
  }
}

/** Whoever knows the way. */
export interface Guide {
  /** The quickest way through all the places in turn, or null if there is none. */
  route(places: readonly Place[]): Leg[] | null;
}

export class Router implements Guide {
  private readonly links = new Map<Lane, Link[]>();
  private readonly cells = new Map<number, Mark[]>();
  private count = 0;

  constructor(readonly lanes: readonly Lane[]) {
    const pose: LanePose = { x: 0, y: 0, z: 0, yaw: 0 };
    for (const lane of lanes) {
      this.links.set(
        lane,
        lane.exits.map((e) => ({ id: this.count++, at: e.at, lane: e.lane, s: e.s, toll: 0 })),
      );
      if (lane.kind === 'turn') continue;
      const n = Math.max(1, Math.round(lane.length / MARK));
      for (let i = 0; i <= n; i++) {
        const s = (lane.length * i) / n;
        const mark = { lane, s, ...lane.pose(s, 0, pose) };
        const k = key(mark.x, mark.z);
        const list = this.cells.get(k);
        if (list) list.push(mark);
        else this.cells.set(k, [mark]);
      }
    }
    // Traffic only ever turns right where country roads meet. Anyone else may cross the road.
    for (const lane of lanes) {
      if (!isOpen(lane)) continue;
      const end = { ...lane.pose(lane.length, 0, pose) };
      for (const m of this.around(end, ACROSS)) {
        if (!isOpen(m.lane) || m.lane === lane || !ahead(end, m)) continue;
        const s = Math.min(m.lane.length, m.s + 12);
        this.links.get(lane)!.push({ id: this.count++, at: lane.length, lane: m.lane, s, toll: 1.5 });
      }
      const start = { ...lane.pose(0, 0, pose) };
      for (const m of this.around(start, ACROSS)) {
        if (!isOpen(m.lane) || m.lane === lane || !ahead(m, start, start.yaw)) continue;
        const at = Math.max(0, m.s - 12);
        this.links.get(m.lane)!.push({ id: this.count++, at, lane, s: 0, toll: 1.5 });
      }
    }
  }

  /** The nearest mark of every lane within `reach` of a place, on the same level. */
  private around(p: Place, reach: number): Mark[] {
    const best = new Map<Lane, { m: Mark; d: number }>();
    const r = Math.ceil(reach / CELL);
    for (let i = -r; i <= r; i++) {
      for (let j = -r; j <= r; j++) {
        for (const m of this.cells.get(key(p.x + i * CELL, p.z + j * CELL)) ?? []) {
          const d = Math.hypot(m.x - p.x, m.z - p.z);
          if (d > reach || (p.y !== undefined && Math.abs(m.y - p.y) > 3.5)) continue;
          const was = best.get(m.lane);
          if (!was || d < was.d) best.set(m.lane, { m, d });
        }
      }
    }
    return [...best.values()].sort((a, b) => a.d - b.d).map((b) => b.m);
  }

  /** Lanes that would do for a place, those furthest off or facing the other way at a cost. */
  near(p: Place): Stop[] {
    for (const reach of [20, 60, 180, 700, 2400]) {
      const marks = this.around(p, reach);
      if (!marks.length) continue;
      const dist = (m: Mark): number => Math.hypot(m.x - p.x, m.z - p.z);
      const least = dist(marks[0]!);
      const out: Stop[] = [];
      for (const m of marks) {
        const d = dist(m);
        if (d > least + 11) break;
        const wrong = p.yaw !== undefined && Math.cos(m.yaw - p.yaw) < 0;
        out.push({ lane: m.lane, s: m.s, cost: d / 6 + (wrong ? 12 : 0) });
      }
      return out;
    }
    return [];
  }

  /** The quickest way through all the places in turn, or null if there is none. */
  route(places: readonly Place[]): Leg[] | null {
    let trails: Trail[] = this.near(places[0]!).map((stop) => ({ stop, back: null }));
    for (const p of places.slice(1)) {
      const goals = this.near(p);
      const on = new Map<Lane, Stop[]>();
      for (const g of goals) on.set(g.lane, [...(on.get(g.lane) ?? []), g]);
      trails = this.search(trails, on, goals.length);
      if (!trails.length) return null;
    }
    const legs: Leg[] = [];
    const end = trails.reduce((a, b) => (b.stop.cost < a.stop.cost ? b : a));
    // Each trail names a place on a lane; how far that lane was followed is known one step later.
    const chain: Stop[] = [];
    for (let t: Trail | null = end; t; t = t.back) chain.push(t.stop);
    chain.reverse();
    for (let i = 0; i + 1 < chain.length; i += 2) {
      const [a, b] = [chain[i]!, chain[i + 1]!];
      const last = legs.at(-1);
      if (last && last.lane === a.lane && Math.abs(last.to - a.s) < 0.01) last.to = b.s;
      else legs.push({ lane: a.lane, from: a.s, to: b.s });
    }
    return legs;
  }

  /**
   * Spreads out from where the trails so far lead until every goal is reached that can be. Stops
   * come in pairs: where a lane is joined, and where it is left.
   */
  private search(from: readonly Trail[], goals: ReadonlyMap<Lane, Stop[]>, wanted: number): Trail[] {
    const queue = new Queue();
    const seen = new Set<number>();
    const found = new Map<Stop, Trail>();
    for (const t of from) queue.push({ stop: t.stop, back: t.back });
    const best = { cost: Infinity };
    const id = new WeakMap<Trail, number>();
    while (queue.size && found.size < wanted) {
      const t = queue.pop();
      // Goals close together are reached one soon after the other.
      if (t.stop.cost > best.cost + 25) break;
      const link = id.get(t);
      if (link !== undefined) {
        if (seen.has(link)) continue;
        seen.add(link);
      }
      const { lane, s, cost } = t.stop;
      const pace = PACE[lane.kind];
      for (const g of goals.get(lane) ?? []) {
        if (g.s < s) continue;
        const total = cost + (g.s - s) / pace + g.cost;
        const was = found.get(g);
        if (was && was.stop.cost <= total) continue;
        const left: Trail = { stop: { lane, s: g.s, cost: total }, back: t };
        found.set(g, { stop: { ...left.stop }, back: left });
        best.cost = Math.min(best.cost, total);
      }
      for (const l of this.links.get(lane)!) {
        if (l.at < s - 0.01 || seen.has(l.id)) continue;
        const at = cost + (l.at - s) / pace;
        const left: Trail = { stop: { lane, s: l.at, cost: at }, back: t };
        const next: Trail = { stop: { lane: l.lane, s: l.s, cost: at + l.toll }, back: left };
        id.set(next, l.id);
        queue.push(next);
      }
    }
    return [...found.values()];
  }
}

/** Whether a place lies ahead of where one is and which way one faces. */
function ahead(p: Mark | LanePose, q: { x: number; z: number }, yaw = p.yaw): boolean {
  const dx = q.x - p.x;
  const dz = q.z - p.z;
  return dx * Math.cos(yaw) + dz * Math.sin(yaw) > 0.35 * Math.hypot(dx, dz);
}

export interface PathPoint {
  x: number;
  y: number;
  z: number;
  lane: Lane;
}

/** A line of points about `step` metres apart along the legs, rounding off where they meet. */
export function trace(legs: readonly Leg[], step: number): PathPoint[] {
  const out: PathPoint[] = [];
  const a: LanePose = { x: 0, y: 0, z: 0, yaw: 0 };
  const b: LanePose = { x: 0, y: 0, z: 0, yaw: 0 };
  legs.forEach((leg, k) => {
    const n = Math.max(1, Math.round((leg.to - leg.from) / step));
    for (let i = 0; i <= n; i++) {
      const p = leg.lane.pose(lerp(leg.from, leg.to, i / n), 0, a);
      const last = out.at(-1);
      if (last && Math.hypot(p.x - last.x, p.z - last.z) < step * 0.4) continue;
      out.push({ x: p.x, y: p.y, z: p.z, lane: leg.lane });
    }
    const next = legs[k + 1];
    if (!next) return;
    leg.lane.pose(leg.to, 0, a);
    next.lane.pose(next.from, 0, b);
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d < step * 1.5) return;
    const h = d * 0.45;
    const m = Math.round(d / step);
    for (let i = 1; i < m; i++) {
      const t = i / m;
      const u = 1 - t;
      const [w0, w1, w2, w3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      out.push({
        x: w0 * a.x + w1 * (a.x + Math.cos(a.yaw) * h) + w2 * (b.x - Math.cos(b.yaw) * h) + w3 * b.x,
        y: lerp(a.y, b.y, t),
        z: w0 * a.z + w1 * (a.z + Math.sin(a.yaw) * h) + w2 * (b.z - Math.sin(b.yaw) * h) + w3 * b.z,
        lane: leg.lane,
      });
    }
  });
  return out;
}
