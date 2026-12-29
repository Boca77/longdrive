/**
 * Skopje's streets as those who drive them see them: lanes, turns and traffic lights, laid out as
 * somebody comes near, and the way from one place to another through all of the city.
 */
import { angleDelta, clamp, lerp } from '../core/math';
import { across, crossing, Lane, type LaneKind } from '../life/lanes';
import type { Guide, Leg, Place } from '../life/routes';
import type { Streets, VehicleKind } from '../life/traffic';
import { ROUND, type SignalPost } from '../world/signals';
import { latin } from './latin';
import { type Edge, type Lie, Way } from './lie';
import type { SkopjeWorld } from './world';

/** What a sort of street is to traffic, and how fast it goes there in metres a second. */
const SORTS: Partial<Record<number, { kind: LaneKind; pace: number }>> = {
  [Way.Motorway]: { kind: 'motorway', pace: 28 },
  [Way.Trunk]: { kind: 'highway', pace: 21 },
  [Way.Primary]: { kind: 'avenue', pace: 15 },
  [Way.Secondary]: { kind: 'avenue', pace: 14 },
  [Way.Tertiary]: { kind: 'block', pace: 12.5 },
  [Way.Residential]: { kind: 'street', pace: 8.5 },
  [Way.Unclassified]: { kind: 'street', pace: 9.5 },
  [Way.Living]: { kind: 'street', pace: 6 },
  [Way.Service]: { kind: 'street', pace: 5 },
};

const MIX: Streets['mix'] = {
  motorway: { hatch: 4, coupe: 4, van: 2, lorry: 2, coach: 0.8 },
  highway: { hatch: 4, coupe: 3, van: 2, lorry: 1, coach: 0.6 },
  avenue: { hatch: 5, coupe: 3, van: 1.8, bus: 1.5, scooter: 0.7 },
  block: { hatch: 5, coupe: 2.4, van: 1.8, bus: 0.6, lorry: 0.3, scooter: 0.8, bicycle: 0.5 },
  street: { hatch: 5, coupe: 2, van: 1.4, scooter: 1, bicycle: 1 },
} satisfies Partial<Record<LaneKind, Partial<Record<VehicleKind, number>>>>;

/** How many are drawn to a street, by its sort. */
const DRAW = [3, 3, 2.6, 2.2, 1.4, 0.5, 0.5, 0.2] as const;

/** Lanes are laid out this far about the player, and again once they have come so far. */
const REACH = 440;
const AGAIN = 90;
/** How many streets are laid out in one go for somebody who can wait. */
const AT_ONCE = 24;
/** Lights this close together are one crossing. */
const TOGETHER = 38;

/**
 * An edge, one way along it: twice its number, and one more for the way against which it is drawn.
 */
type Arc = number;

/** Where the lanes of an arc run, to the right of the middle of the street, from left to right. */
export function latsOf(e: Edge, back = false): number[] {
  if (e.oneway) {
    const n = Math.max(1, e.lanes[0]);
    const w = n > 1 ? (e.width - 0.8) / n : 0;
    return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * w);
  }
  const [n, o] = (back ? [e.lanes[1], e.lanes[0]] : e.lanes).map((v) => Math.max(1, v)) as [number, number];
  if (n !== o) {
    // The middle line lies further over where there are more lanes one way than the other.
    const w = (e.width - 0.9) / (n + o);
    return Array.from({ length: n }, (_, i) => ((o - n) / 2 + i + 0.5) * w);
  }
  const w = (e.width / 2 - (n > 1 ? 0.4 : 0)) / n;
  // Cars are parked along narrow streets.
  return Array.from({ length: n }, (_, i) => (i + 0.5) * w - (n === 1 && e.width < 7 ? 0.12 : 0));
}

interface Turning {
  lane: Lane;
  from: Lane;
  into: Arc;
  bend: number;
  rank: number;
}

export class CityStreets implements Streets, Guide {
  readonly lanes: Lane[] = [];
  readonly mix = MIX;
  readonly posts: readonly SignalPost[];
  private readonly lie: Lie;
  /** Arcs by the junction they set out from: those of junction `n` from `first[n]` on. */
  private readonly first: Int32Array;
  private readonly leaving: Int32Array;
  /** How far short of each junction streets end. */
  private readonly room: Float32Array;
  private readonly length: Float32Array;
  /** Whether traffic goes there by itself: not up a drive, and not where it would be stuck. */
  private readonly open: Uint8Array;
  /** Which junctions lead to the rest of the city, and to which it leads. */
  private readonly leads: Uint8Array;
  private readonly led: Uint8Array;
  private readonly laid = new Map<Arc, readonly Lane[]>();
  private readonly crossed = new Set<number>();
  /** The crossing with lights that a junction belongs to, and its main direction. */
  private readonly lights = new Map<number, { id: number; yaw: number; offset: number }>();
  private at = { x: Infinity, z: Infinity };
  /** Streets about a new place, not all of them laid out yet. */
  private coming: Arc[] | null = null;

  constructor(private readonly world: SkopjeWorld) {
    const lie = (this.lie = world.lie);
    const n = lie.nodes.length / 2;
    const m = lie.edges.length;
    this.length = new Float32Array(m);
    this.room = new Float32Array(n);
    const wide = new Float32Array(n);
    const arms = new Uint8Array(n);
    const count = new Int32Array(n + 1);
    for (const e of lie.edges) {
      const l = e.line;
      let long = 0;
      for (let i = 2; i < l.length; i += 2) long += Math.hypot(l[i]! - l[i - 2]!, l[i + 1]! - l[i - 1]!);
      this.length[e.id] = long;
      if (e.way > Way.Service) continue;
      count[e.a + 1]!++;
      if (!e.oneway) count[e.b + 1]!++;
      if (e.way > Way.Living) continue;
      for (const at of [e.a, e.b]) {
        arms[at]!++;
        wide[at] = Math.max(wide[at]!, e.width / 2);
      }
    }
    // As far as the tools leave the middle of a junction unpainted.
    for (let i = 0; i < n; i++)
      this.room[i] = arms[i]! >= 3 ? wide[i]! * 1.15 + 1.6 : arms[i] === 1 ? 4 : 1.5;
    for (let i = 0; i < n; i++) count[i + 1]! += count[i]!;
    this.first = count.slice();
    this.leaving = new Int32Array(count[n]!);
    for (const e of lie.edges) {
      if (e.way > Way.Service) continue;
      this.leaving[count[e.a]!++] = e.id * 2;
      if (!e.oneway) this.leaving[count[e.b]!++] = e.id * 2 + 1;
    }
    this.open = this.findOpen();
    [this.leads, this.led] = this.findWhole();
    this.findLights();
    this.posts = this.placePosts();
  }

  private edge(arc: Arc): Edge {
    return this.lie.edges[arc >> 1]!;
  }

  private tail(arc: Arc): number {
    const e = this.edge(arc);
    return arc & 1 ? e.b : e.a;
  }

  private head(arc: Arc): number {
    const e = this.edge(arc);
    return arc & 1 ? e.a : e.b;
  }

  private from(node: number): Int32Array {
    return this.leaving.subarray(this.first[node]!, this.first[node + 1]!);
  }

  /** Which way an arc goes where it sets out, or where it arrives, looked at from a little way off. */
  private heading(arc: Arc, end: 0 | 1): number {
    const l = this.edge(arc).line;
    const n = l.length / 2;
    const at = (k: number): [number, number] => {
      const i = arc & 1 ? n - 1 - k : k;
      return [l[i * 2]!, l[i * 2 + 1]!];
    };
    const p = at(end ? n - 1 : 0);
    let q = p;
    for (let k = 1; k < n; k++) {
      q = at(end ? n - 1 - k : k);
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 9) break;
    }
    const s = end ? -1 : 1;
    return Math.atan2((q[1] - p[1]) * s, (q[0] - p[0]) * s);
  }

  /** All that leads on for ever: whatever ends in nothing is taken away until nothing more does. */
  private findOpen(): Uint8Array {
    const { edges } = this.lie;
    const open = new Uint8Array(edges.length * 2);
    const ways = new Int32Array(this.first.length);
    const into = new Map<number, Arc[]>();
    for (const e of edges) {
      if (e.way > Way.Living || e.unpaved) continue;
      for (const arc of e.oneway ? [e.id * 2] : [e.id * 2, e.id * 2 + 1]) {
        open[arc] = 1;
        ways[this.tail(arc)]!++;
        const list = into.get(this.head(arc));
        if (list) list.push(arc);
        else into.set(this.head(arc), [arc]);
      }
    }
    const stuck = [...into.keys()].filter((n) => !ways[n]);
    while (stuck.length) {
      for (const arc of into.get(stuck.pop()!) ?? []) {
        if (!open[arc]) continue;
        open[arc] = 0;
        const tail = this.tail(arc);
        if (!--ways[tail]!) stuck.push(tail);
      }
    }
    return open;
  }

  /** All junctions from which the main streets can be reached, and all that can be reached from it. */
  private findWhole(): [Uint8Array, Uint8Array] {
    const { edges } = this.lie;
    const into = new Map<number, number[]>();
    for (const e of edges) {
      if (e.way > Way.Service) continue;
      for (const [a, b] of e.oneway
        ? [[e.a, e.b]]
        : [
            [e.a, e.b],
            [e.b, e.a],
          ]) {
        const list = into.get(b!);
        if (list) list.push(a!);
        else into.set(b!, [a!]);
      }
    }
    // Any street that goes both ways, and is not cut off at the edge of the map, will do.
    const main = edges.filter((e) => !e.oneway && e.way <= Way.Tertiary);
    const start = main.reduce((a, b) => (this.length[b.id]! > this.length[a.id]! ? b : a)).b;
    const spread = (next: (n: number) => Iterable<number>): Uint8Array => {
      const seen = new Uint8Array(this.room.length);
      seen[start] = 1;
      const queue = [start];
      while (queue.length) {
        for (const n of next(queue.pop()!)) {
          if (seen[n]) continue;
          seen[n] = 1;
          queue.push(n);
        }
      }
      return seen;
    };
    return [
      spread((n) => into.get(n) ?? []),
      spread((n) => Array.from(this.from(n), (arc) => this.head(arc))),
    ];
  }

  /** Puts lights that stand close together in step. */
  private findLights(): void {
    const { nodes, lit, edges } = this.lie;
    const all: number[] = [];
    for (let i = 0; i < lit.length; i++) if (lit[i]) all.push(i);
    const group = new Map(all.map((n) => [n, n]));
    const root = (n: number): number => {
      while (group.get(n) !== n) n = group.get(n)!;
      return n;
    };
    for (const a of all)
      for (const b of all)
        if (
          a < b &&
          Math.hypot(nodes[a * 2]! - nodes[b * 2]!, nodes[a * 2 + 1]! - nodes[b * 2 + 1]!) < TOGETHER
        )
          group.set(root(b), root(a));
    /** The way the largest street goes there. */
    const main = new Map<number, { way: number; width: number; yaw: number }>();
    for (const e of edges) {
      if (e.way > Way.Living) continue;
      for (const [node, arc, end] of [
        [e.a, e.id * 2, 0],
        [e.b, e.id * 2, 1],
      ] as const) {
        if (!lit[node]) continue;
        const id = root(node);
        const was = main.get(id);
        if (!was || e.way < was.way || (e.way === was.way && e.width > was.width))
          main.set(id, { way: e.way, width: e.width, yaw: this.heading(arc, end) });
      }
    }
    for (const n of all) {
      const id = root(n);
      const yaw = main.get(id)?.yaw;
      if (yaw !== undefined) this.lights.set(n, { id, yaw, offset: (id * 7.9) % ROUND });
    }
  }

  /** The light that whoever comes along an arc has to wait for. */
  private lightOf(arc: Arc): Lane['signal'] {
    const light = this.lights.get(this.head(arc));
    // Once past the first of them there is no stopping.
    if (!light || this.lights.get(this.tail(arc))?.id === light.id) return null;
    const axis = Math.abs(Math.cos(this.heading(arc, 1) - light.yaw)) > Math.SQRT1_2 ? 'u' : 'v';
    return { axis, offset: light.offset };
  }

  private placePosts(): SignalPost[] {
    const out: SignalPost[] = [];
    for (const n of this.lights.keys()) {
      for (const e of this.world.streetsAbout(this.lie.nodes[n * 2]!, this.lie.nodes[n * 2 + 1]!, 1)) {
        if (e.way > Way.Living) continue;
        for (const arc of e.oneway ? [e.id * 2] : [e.id * 2, e.id * 2 + 1]) {
          if (this.head(arc) !== n) continue;
          const signal = this.lightOf(arc);
          if (!signal || this.length[e.id]! < 8) continue;
          const over = Math.min(6.2, Math.max(1.6, (e.oneway ? e.width : e.width / 2) - 1.2));
          // On the right if it can be, else on the left, and never in the middle of another street.
          for (const side of e.oneway ? [1, -1] : [1]) {
            const p = this.place(arc, this.span(arc)[1] + 0.4, side * (e.width / 2 + 0.6));
            if (this.onStreet(p.x, p.z)) continue;
            out.push({ x: p.x, y: p.y + 0.1, z: p.z, yaw: p.yaw, arm: over * side, ...signal });
            break;
          }
        }
      }
    }
    return out;
  }

  private onStreet(x: number, z: number): boolean {
    for (const e of this.world.streetsAbout(x, z, 1)) {
      const l = e.line;
      for (let i = 0; i + 3 < l.length; i += 2) {
        const [dx, dz] = [l[i + 2]! - l[i]!, l[i + 3]! - l[i + 1]!];
        const t = clamp(((x - l[i]!) * dx + (z - l[i + 1]!) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        if (Math.hypot(x - l[i]! - dx * t, z - l[i + 1]! - dz * t) < e.width / 2 + 0.3) return true;
      }
    }
    return false;
  }

  /** How far along an arc its lanes begin and end. */
  private span(arc: Arc): [number, number] {
    const long = this.length[arc >> 1]!;
    let a = this.room[this.tail(arc)]!;
    let b = this.room[this.head(arc)]!;
    const k = Math.min(1, (long * 0.8) / (a + b));
    a *= k;
    b *= k;
    return [a, long - b];
  }

  /** A place on a street, so far along an arc and so far to the right of the middle. */
  private place(arc: Arc, s: number, lat: number): { x: number; y: number; z: number; yaw: number } {
    const e = this.edge(arc);
    const l = e.line;
    const n = l.length / 2;
    let left = arc & 1 ? this.length[e.id]! - s : s;
    let i = 0;
    let d: number;
    for (; ; i++) {
      d = Math.hypot(l[i * 2 + 2]! - l[i * 2]!, l[i * 2 + 3]! - l[i * 2 + 1]!);
      if (left <= d || i === n - 2) break;
      left -= d;
    }
    const t = clamp(left / (d || 1), 0, 1);
    const way = (k: number): [number, number] => {
      const [a, b] = [clamp(k, 0, n - 2), clamp(k, 0, n - 2) + 1];
      const [dx, dz] = [l[b * 2]! - l[a * 2]!, l[b * 2 + 1]! - l[a * 2 + 1]!];
      const q = Math.hypot(dx, dz) || 1;
      return [dx / q, dz / q];
    };
    // Round the corners, and not in jumps.
    const here = way(i);
    const next = t > 0.5 ? way(i + 1) : way(i - 1);
    const f = Math.abs(t - 0.5);
    const dir = arc & 1 ? -1 : 1;
    const [tx, tz] = [lerp(here[0], next[0], f) * dir, lerp(here[1], next[1], f) * dir];
    const q = Math.hypot(tx, tz) || 1;
    const x = lerp(l[i * 2]!, l[i * 2 + 2]!, t) - (tz / q) * lat;
    const z = lerp(l[i * 2 + 1]!, l[i * 2 + 3]!, t) + (tx / q) * lat;
    return { x, y: this.world.streetHeight(e, i, t, x, z), z, yaw: Math.atan2(tz, tx) };
  }

  /** The lanes of an arc, from left to right. */
  lanesOf(arc: Arc): readonly Lane[] {
    const had = this.laid.get(arc);
    if (had) return had;
    const e = this.edge(arc);
    const { kind, pace } = SORTS[e.way]!;
    const [a, b] = this.span(arc);
    const lats = latsOf(e, !!(arc & 1));
    const gap = lats.length > 1 ? lats[1]! - lats[0]! : 0;
    const n = Math.max(1, Math.ceil((b - a) / 4));
    const lanes = lats.map((lat, i) => {
      const points = Array.from({ length: n + 1 }, (_, k) => this.place(arc, a + ((b - a) * k) / n, lat));
      const pass = gap ? (i ? -gap : gap) : !e.oneway && e.width >= 6 ? -2 * lat : 0;
      const lane = new Lane(
        this.lanes.length,
        kind,
        points,
        pass,
        e.width >= 6.5,
        e.link ? Math.min(pace, 11) : pace,
      );
      lane.quiet = !this.open[arc];
      lane.name = latin(e.name);
      lane.lead = () => this.cross(this.head(arc));
      this.lanes.push(lane);
      return lane;
    });
    this.laid.set(arc, lanes);
    return lanes;
  }

  /** Lays out all the turns at a junction. */
  private cross(node: number): void {
    if (this.crossed.has(node)) return;
    this.crossed.add(node);
    const [x, z] = [this.lie.nodes[node * 2]!, this.lie.nodes[node * 2 + 1]!];
    const about = [...this.world.streetsAbout(x, z, 1)];
    const into = about.flatMap((e) =>
      e.way > Way.Living ? [] : [e.id * 2, e.id * 2 + 1].filter((a) => this.open[a] && this.head(a) === node),
    );
    const out = [...this.from(node)].filter((a) => this.open[a]);
    const turns: Turning[] = [];
    const ground = {
      ground: (px: number, _y: number, pz: number, s: { y: number }) => {
        s.y = this.world.decks.over(px, _y, pz, 0.6)?.y ?? this.world.lie.height(px, pz) + 0.05;
        return s;
      },
    } as unknown as SkopjeWorld;
    for (const arc of into) {
      const lanes = this.lanesOf(arc);
      const yaw = this.heading(arc, 1);
      const e = this.edge(arc);
      const rank = e.way + (e.link ? 0.5 : 0);
      const ways = out
        .filter((o) => o >> 1 !== arc >> 1 || out.length === 1)
        .map((o) => ({ o, bend: angleDelta(yaw, this.heading(o, 0)) }));
      if (!ways.length) ways.push(...out.map((o) => ({ o, bend: Math.PI })));
      const signal = this.lightOf(arc);
      const n = lanes.length;
      const join = (i: number, o: Arc, j: number, bend: number): void => {
        const from = lanes[i]!;
        const to = this.lanesOf(o)[j]!;
        const { points } = across({ lane: from, s: from.length }, { lane: to, s: 0 }, ground);
        const wide = from.wide && to.wide;
        const pace =
          Math.abs(bend) < 0.45 ? Math.min(SORTS[e.way]!.pace, SORTS[this.edge(o).way]!.pace) : undefined;
        const lane = new Lane(this.lanes.length, 'turn', points, 0, wide, pace);
        lane.signal = signal;
        const share = Math.abs(bend) < 0.5 ? 2.6 : Math.abs(bend) > 2.6 ? 0.15 : 1;
        from.exits.push({ at: from.length, lane, s: 0, weight: share * DRAW[this.edge(o).way]! });
        lane.exits.push({ at: lane.length, lane: to, s: 0, weight: 1 });
        this.lanes.push(lane);
        turns.push({ lane, from, into: o, bend, rank });
      };
      const used = new Set<number>();
      for (const { o, bend } of ways) {
        const m = this.lanesOf(o).length;
        if (bend > 0.5) {
          join(n - 1, o, m - 1, bend);
          used.add(n - 1);
        } else if (bend < -0.5) {
          join(0, o, 0, bend);
          used.add(0);
        } else {
          // Lanes that come to an end do so on the left.
          for (let i = 0; i < n; i++) {
            join(i, o, clamp(m - n + i, 0, m - 1), bend);
            used.add(i);
          }
        }
      }
      // Nobody is left without anywhere to go.
      for (let i = 0; i < n; i++) {
        if (used.has(i)) continue;
        const { o, bend } = ways.reduce((p, q) => (Math.abs(q.bend) < Math.abs(p.bend) ? q : p));
        join(i, o, clamp(i, 0, this.lanesOf(o).length - 1), bend);
      }
    }
    if (into.length + out.length < 3) return;
    crossing(turns.map((t) => t.lane));
    const by = new Map(turns.map((t) => [t.lane, t]));
    for (const t of turns) {
      const to = new Set<Lane>();
      for (const other of [...t.lane.conflicts]) {
        const o = by.get(other)!;
        // Whoever comes out of the same lane is followed, and not waited for.
        if (o.from === t.from) {
          t.lane.conflicts.delete(other);
          continue;
        }
        const minor = !t.lane.signal && Math.floor(t.rank) > Math.floor(o.rank);
        // Turning left, one lets pass who comes the other way.
        const left = t.bend < -0.5 && Math.abs(o.bend) < 0.5 && o.rank <= t.rank && o.into !== t.into;
        if (minor || left) to.add(o.from);
      }
      if (to.size) t.lane.yields = [...to].map((lane) => ({ lane, s: lane.length }));
    }
  }

  about(x: number, z: number, patient = false): readonly Lane[] | null {
    if (!patient) this.coming = null;
    if (!this.coming) {
      if (Math.hypot(x - this.at.x, z - this.at.z) < AGAIN) return null;
      this.at = { x, z };
      const arcs = [...this.world.streetsAbout(x, z, REACH)].flatMap((e) => [e.id * 2, e.id * 2 + 1]);
      this.coming = arcs.filter((arc) => this.open[arc]);
    }
    const { coming } = this;
    // Those that have been driven on before cost nothing.
    let left = patient ? AT_ONCE : Infinity;
    for (const arc of coming) {
      if (this.laid.has(arc)) continue;
      if (!left--) return null;
      this.lanesOf(arc);
    }
    this.coming = null;
    return coming.flatMap((arc) => this.lanesOf(arc));
  }

  // --- The way there ---------------------------------------------------------------------------

  /** Arcs that would do for a place, how far along, and the seconds it costs to get onto them. */
  private near(p: Place, goal: boolean): { arc: Arc; s: number; cost: number }[] {
    const found: { arc: Arc; s: number; cost: number; d: number }[] = [];
    for (const reach of [40, 160, 640, 2400]) {
      for (const e of this.world.streetsAbout(p.x, p.z, reach)) {
        const l = e.line;
        let best = { d: Infinity, s: 0, yaw: 0, y: 0 };
        let s = 0;
        for (let i = 0; i + 3 < l.length; i += 2) {
          const [dx, dz] = [l[i + 2]! - l[i]!, l[i + 3]! - l[i + 1]!];
          const long = Math.hypot(dx, dz) || 1e-6;
          const t = clamp(((p.x - l[i]!) * dx + (p.z - l[i + 1]!) * dz) / (long * long), 0, 1);
          const [x, z] = [l[i]! + dx * t, l[i + 1]! + dz * t];
          const d = Math.hypot(p.x - x, p.z - z);
          if (d < best.d)
            best = {
              d,
              s: s + long * t,
              yaw: Math.atan2(dz, dx),
              y: this.world.streetHeight(e, i / 2, t, x, z),
            };
          s += long;
        }
        if (best.d > reach || (p.y !== undefined && Math.abs(best.y - p.y) > 3.5 && best.d < 60)) continue;
        for (const back of e.oneway ? [0] : [0, 1]) {
          const arc = e.id * 2 + back;
          if (!(goal ? this.led[this.tail(arc)] : this.leads[this.head(arc)])) continue;
          const yaw = best.yaw + back * Math.PI;
          const wrong = p.yaw !== undefined && Math.cos(yaw - p.yaw) < 0;
          found.push({
            arc,
            s: back ? this.length[e.id]! - best.s : best.s,
            cost: best.d / 5 + (wrong ? 14 : 0),
            d: best.d,
          });
        }
      }
      if (found.length) break;
    }
    const least = Math.min(...found.map((f) => f.d));
    return found.filter((f) => f.d < least + 12);
  }

  /** Seconds to drive so far along an arc. */
  private time(arc: Arc, far: number): number {
    const e = this.edge(arc);
    return far / (SORTS[e.way]!.pace * (e.link ? 0.7 : 1));
  }

  route(places: readonly Place[]): Leg[] | null {
    interface Step {
      arc: Arc;
      /** Where on it one starts, seconds from the first place on, and how one got there. */
      s: number;
      cost: number;
      back: Step | null;
      /** Where it was left, if not at its end. */
      to: number;
    }
    let open: Step[] = this.near(places[0]!, false).map((p) => ({ ...p, back: null, to: Infinity }));
    for (const place of places.slice(1)) {
      const goals = new Map<Arc, { s: number; cost: number }>();
      for (const g of this.near(place, true)) goals.set(g.arc, g);
      if (!goals.size) return null;
      const heap = new Heap<Step>();
      const done = new Set<Arc>();
      const ends: Step[] = [];
      let best = Infinity;
      for (const o of open) heap.push(o, o.cost);
      const { nodes } = this.lie;
      // Never less than it takes as the crow flies.
      const guess = (n: number): number =>
        Math.hypot(nodes[n * 2]! - place.x, nodes[n * 2 + 1]! - place.z) / 28;
      while (heap.size) {
        const [at, cost] = heap.pop();
        if (cost > best + 20) break;
        // One set out in the middle of the first arc, and may come back to its beginning.
        if (at.s === 0) {
          if (done.has(at.arc)) continue;
          done.add(at.arc);
        }
        const goal = goals.get(at.arc);
        if (goal && goal.s >= at.s) {
          const total = at.cost + this.time(at.arc, goal.s - at.s) + goal.cost;
          best = Math.min(best, total);
          ends.push({ arc: at.arc, s: goal.s, cost: total, back: { ...at, to: goal.s }, to: Infinity });
        }
        const node = this.head(at.arc);
        const there = at.cost + this.time(at.arc, this.length[at.arc >> 1]! - at.s);
        const yaw = this.heading(at.arc, 1);
        const ways = this.from(node);
        for (const next of ways) {
          if (done.has(next)) continue;
          const back = next >> 1 === at.arc >> 1;
          const bend = back ? Math.PI : Math.abs(angleDelta(yaw, this.heading(next, 0)));
          const toll =
            (bend > 2.6 ? (ways.length > 1 ? 25 : 4) : bend > 0.6 ? 2.5 : 0) +
            (this.lights.has(node) ? 4 : 0);
          const c = there + toll;
          heap.push({ arc: next, s: 0, cost: c, back: at, to: Infinity }, c + guess(this.tail(next)));
        }
      }
      if (!ends.length) return null;
      open = ends;
    }
    const legs: Leg[] = [];
    const last = open.reduce((a, b) => (b.cost < a.cost ? b : a));
    // The last step only says where the last place is.
    for (let t = last.back; t; t = t.back) {
      const lanes = this.lanesOf(t.arc);
      const lane = lanes[lanes.length > 2 ? 1 : lanes.length - 1]!;
      const [a] = this.span(t.arc);
      const from = clamp(t.s - a, 0, lane.length);
      legs.unshift({ lane, from, to: clamp(t.to - a, from, lane.length) });
    }
    // Where a place on the way was passed, two legs are one.
    return legs.filter((l, i) => {
      const next = legs[i + 1];
      if (!next || next.lane !== l.lane || Math.abs(next.from - l.to) > 0.5) return true;
      next.from = l.from;
      return false;
    });
  }
}

/** Smallest first. */
class Heap<T> {
  private readonly items: T[] = [];
  private readonly ranks: number[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: T, rank: number): void {
    const { items, ranks } = this;
    let i = items.length;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (ranks[up]! <= rank) break;
      items[i] = items[up]!;
      ranks[i] = ranks[up]!;
      i = up;
    }
    items[i] = item;
    ranks[i] = rank;
  }

  pop(): [T, number] {
    const { items, ranks } = this;
    const top: [T, number] = [items[0]!, ranks[0]!];
    const item = items.pop()!;
    const rank = ranks.pop()!;
    const n = items.length;
    if (!n) return top;
    let i = 0;
    for (;;) {
      let k = i * 2 + 1;
      if (k >= n) break;
      if (k + 1 < n && ranks[k + 1]! < ranks[k]!) k++;
      if (ranks[k]! >= rank) break;
      items[i] = items[k]!;
      ranks[i] = ranks[k]!;
      i = k;
    }
    items[i] = item;
    ranks[i] = rank;
    return top;
  }
}
