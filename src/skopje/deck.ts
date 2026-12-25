/** Bridges, flyovers and the ramps up to them. */
import { type Bare, strip } from '../render/bake';
import { frame, GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { type Edge, Lay, LIFT, type Lie, TILE, Way } from './lie';
import { CONCRETE, CONCRETE_DARK, LINE, PAVED_RGB, STEEL } from './look';

/** A stretch of street that is carried: its line, how high it is, and the way across at each point. */
export interface Run {
  id: number;
  edge: Edge;
  half: number;
  n: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  /** To the right, long enough that the edges stay apart evenly in bends. */
  ax: Float32Array;
  az: Float32Array;
  /** Metres from its start. */
  s: Float32Array;
}

export interface Over {
  y: number;
  run: Run;
  /** The point it lies after, and how far on to the next. */
  i: number;
  t: number;
  /** Metres from the middle, to the right. */
  lat: number;
}

const CELL = 32;
/** How far below a deck one is still taken to be on it. */
const REACH = 1.3;
/** From here up it stands on pillars, and below there is a wall down to the ground. */
const OPEN = 2.7;
export const THICK = 0.95;
const STONE = rgb(0xcdbb9d);
const COBBLE = rgb(0xb7a68f);

/** The old bridge of stone in the middle of it all. */
export const isStone = (r: Run): boolean =>
  r.edge.way >= Way.Pedestrian && r.edge.way !== Way.Rail && Math.hypot(r.x[r.n >> 1]!, r.z[r.n >> 1]!) < 60;

/** The two bridges of ten years ago: white, on arches, with rails like those of a palace. */
export const isFine = (r: Run): boolean => /^Мост на (уметноста|цивилизациите)/.test(r.edge.name);
const PALE = rgb(0xf3efe4);

export class Decks {
  readonly runs: Run[] = [];
  private readonly cells = new Map<number, number[]>();

  constructor(
    private readonly lie: Lie,
    edges: readonly Edge[] = lie.edges,
  ) {
    for (const e of edges) if (e.deck) this.cut(e, e.deck);
    this.runs.forEach((r, k) => {
      for (let i = 0; i < r.n - 1; i++) {
        const pad = r.half + 1;
        const [x0, x1] = [Math.min(r.x[i]!, r.x[i + 1]!) - pad, Math.max(r.x[i]!, r.x[i + 1]!) + pad];
        const [z0, z1] = [Math.min(r.z[i]!, r.z[i + 1]!) - pad, Math.max(r.z[i]!, r.z[i + 1]!) + pad];
        for (let u = Math.floor(x0 / CELL); u <= Math.floor(x1 / CELL); u++)
          for (let v = Math.floor(z0 / CELL); v <= Math.floor(z1 / CELL); v++) {
            const key = (u + 1024) * 4096 + v + 1024;
            const list = this.cells.get(key);
            if (list) list.push(k * 4096 + i);
            else this.cells.set(key, [k * 4096 + i]);
          }
      }
    });
  }

  /** The stretches of a street that are up on something, each from ground to ground. */
  private cut(e: Edge, deck: Float32Array): void {
    const up = (i: number): boolean => !Number.isNaN(deck[i] ?? NaN);
    const n = deck.length;
    for (let i = 0; i < n - 1; i++) {
      if (!up(i) && !up(i + 1)) continue;
      let j = i;
      while (j < n - 1 && (up(j) || up(j + 1))) j++;
      this.add(e, deck, i, j);
      i = j;
    }
  }

  private add(edge: Edge, deck: Float32Array, from: number, to: number): void {
    const n = to - from + 1;
    const run: Run = {
      id: this.runs.length,
      edge,
      half: edge.width / 2,
      n,
      x: new Float32Array(n),
      y: new Float32Array(n),
      z: new Float32Array(n),
      ax: new Float32Array(n),
      az: new Float32Array(n),
      s: new Float32Array(n),
    };
    const { x, y, z, ax, az, s } = run;
    for (let i = 0; i < n; i++) {
      x[i] = edge.line[(from + i) * 2]!;
      z[i] = edge.line[(from + i) * 2 + 1]!;
      const h = deck[from + i]!;
      y[i] = Number.isNaN(h) ? this.lie.height(x[i]!, z[i]!) + LIFT[Lay.Road]! : h;
      if (i) s[i] = s[i - 1]! + Math.hypot(x[i]! - x[i - 1]!, z[i]! - z[i - 1]!);
    }
    for (let i = 0; i < n; i++) {
      const way = (k: number): [number, number] => {
        const a = Math.min(Math.max(k, 0), n - 2);
        const [dx, dz] = [x[a + 1]! - x[a]!, z[a + 1]! - z[a]!];
        const l = Math.hypot(dx, dz) || 1;
        return [-dz / l, dx / l];
      };
      const [p, q] = [way(i - 1), way(i)];
      const k = Math.max(0.45, 1 + p[0] * q[0] + p[1] * q[1]);
      ax[i] = (p[0] + q[0]) / k;
      az[i] = (p[1] + q[1]) / k;
    }
    this.runs.push(run);
  }

  private near(x: number, z: number): readonly number[] {
    return this.cells.get((Math.floor(x / CELL) + 1024) * 4096 + Math.floor(z / CELL) + 1024) ?? [];
  }

  /** The highest deck at a place that is not above `y`, or above whatever is there. */
  over(x: number, y: number, z: number, pad = 0, not?: Run): Over | null {
    let best: Over | null = null;
    for (const id of this.near(x, z)) {
      const r = this.runs[Math.floor(id / 4096)]!;
      if (r === not) continue;
      const i = id % 4096;
      const [ax, az] = [r.x[i]!, r.z[i]!];
      const [dx, dz] = [r.x[i + 1]! - ax, r.z[i + 1]! - az];
      const l2 = dx * dx + dz * dz;
      if (!l2) continue;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2));
      const [ox, oz] = [x - ax - dx * t, z - az - dz * t];
      if (Math.hypot(ox, oz) > r.half + pad) continue;
      const h = r.y[i]! + (r.y[i + 1]! - r.y[i]!) * t;
      if (h > y + REACH || (best && h <= best.y)) continue;
      const l = Math.sqrt(l2);
      best = { y: h, run: r, i, t, lat: (oz * dx - ox * dz) / l };
    }
    return best;
  }

  /** The underside of the lowest deck above a place. */
  under(x: number, y: number, z: number): number {
    let low = Infinity;
    for (const id of this.near(x, z)) {
      const r = this.runs[Math.floor(id / 4096)]!;
      const i = id % 4096;
      const [ax, az] = [r.x[i]!, r.z[i]!];
      const [dx, dz] = [r.x[i + 1]! - ax, r.z[i + 1]! - az];
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) > r.half) continue;
      const h = r.y[i]! + (r.y[i + 1]! - r.y[i]!) * t - THICK;
      if (h > y && h < low) low = h;
    }
    return low;
  }
}

/** Sorts of surface, for what a run is. */
export const layOf = (r: Run): number =>
  r.edge.way === Way.Rail
    ? Lay.Ballast
    : r.edge.way >= Way.Pedestrian
      ? Lay.Plaza
      : r.edge.unpaved
        ? Lay.Dirt
        : Lay.Road;

/**
 * Builds the decks whose stretches lie in a square. `free` says whether something may stand on the
 * ground at a place. Returns what is solid about them as well, see `Yard.hard`.
 */
export function layDecks(
  lie: Lie,
  decks: Decks,
  x0: number,
  z0: number,
  free: (x: number, z: number) => boolean,
): { mesh: Bare | null; paint: Bare | null; hard: number[] } {
  const g = new GeoBuilder();
  const paint = new GeoBuilder();
  const hard: number[] = [];
  const mine = (x: number, z: number): boolean => x >= x0 && x < x0 + TILE && z >= z0 && z < z0 + TILE;
  for (const r of decks.runs) {
    let any = false;
    for (let i = 0; i < r.n - 1 && !any; i++)
      any = mine((r.x[i]! + r.x[i + 1]!) / 2, (r.z[i]! + r.z[i + 1]!) / 2);
    if (!any) continue;
    const stone = isStone(r);
    const foot = r.edge.way >= Way.Pedestrian && r.edge.way !== Way.Rail;
    const top = stone ? COBBLE : PAVED_RGB[layOf(r)]!;
    const fine = isFine(r);
    const [wall, dark]: [Rgb, Rgb] = stone
      ? [STONE, shade(STONE, 0.86)]
      : fine
        ? [PALE, shade(PALE, 0.8)]
        : [CONCRETE, CONCRETE_DARK];
    if (fine) spans(g, lie, r, mine);
    const at = (i: number, lat: number, dy: number): P3 => [
      r.x[i]! + r.ax[i]! * lat,
      r.y[i]! + dy,
      r.z[i]! + r.az[i]! * lat,
    ];
    const ground = (i: number, lat: number): number =>
      lie.height(r.x[i]! + r.ax[i]! * lat, r.z[i]! + r.az[i]! * lat);
    const out = r.half + 0.28;
    let due = 11;
    for (let i = 0; i < r.n - 1; i++) {
      const [mx, mz] = [(r.x[i]! + r.x[i + 1]!) / 2, (r.z[i]! + r.z[i + 1]!) / 2];
      const long = r.s[i + 1]! - r.s[i]!;
      due -= long;
      const pier = due <= 0;
      if (pier) due += r.half > 5 ? 24 : 17;
      if (!mine(mx, mz) || long < 0.01) continue;
      const my = (r.y[i]! + r.y[i + 1]!) / 2;
      g.quad(at(i, -r.half, 0), at(i, r.half, 0), at(i + 1, r.half, 0), at(i + 1, -r.half, 0), top);
      const high = my - lie.height(mx, mz);
      const open = high > OPEN;
      if (open && !stone) {
        g.quad(
          at(i, out, -THICK),
          at(i, -out, -THICK),
          at(i + 1, -out, -THICK),
          at(i + 1, out, -THICK),
          dark,
        );
      }
      for (const side of [-1, 1]) {
        const lat = side * out;
        const [ex, ez] = [
          mx + ((r.ax[i]! + r.ax[i + 1]!) / 2) * side * (r.half + 0.5),
          mz + ((r.az[i]! + r.az[i + 1]!) / 2) * side * (r.half + 0.5),
        ];
        const beside = decks.over(ex, my, ez, 0.05, r);
        const joined = beside !== null && Math.abs(beside.y - my) < 0.75;
        const [p, q] = side > 0 ? [i, i + 1] : [i + 1, i];
        const low = (k: number): number =>
          open ? r.y[k]! - THICK : Math.min(ground(k, lat) - 0.4, r.y[k]! - 0.1);
        const face = (u: number, d0: (k: number) => number, d1: number, c: Rgb): void => {
          const [a, b] = [at(p, u, 0), at(q, u, 0)];
          // Seen from outside, whichever side it is on.
          g.quad(
            [b[0], d0(q), b[2]],
            [a[0], d0(p), a[2]],
            [a[0], r.y[p]! + d1, a[2]],
            [b[0], r.y[q]! + d1, b[2]],
            c,
          );
        };
        if (stone) arches(g, lie, r, i, side, out, STONE);
        else if (!joined || open) face(lat, low, joined ? 0 : 0.02, open ? wall : shade(wall, 0.95));
        if (joined || high < 0.55) {
          if (!joined) g.quad(...edge(at, i, side, r.half, out), wall);
          continue;
        }
        // A parapet of concrete along roads, and railings along footways.
        const rail = foot && !stone;
        const tall = stone ? 0.85 : rail ? 1.05 : 0.86;
        if (fine) {
          const [a, b] = [at(p, lat, 0), at(q, lat, 0)];
          g.quad(...edge(at, i, side, r.half, out), wall);
          const ends = (v: P3, up: number): P3 => [v[0], v[1] + up, v[2]];
          g.beam(ends(a, 0.09), ends(b, 0.09), 0.13, wall);
          g.beam(ends(a, 1), ends(b, 1), 0.13, wall);
          const n = Math.max(1, Math.round(long / 0.55));
          for (let s = 0; s < n; s++) {
            const t = (s + 0.5) / n;
            const m = (k: 0 | 1 | 2): number => a[k] + (b[k] - a[k]) * t;
            const [x, y, z] = [m(0), m(1), m(2)];
            g.cylinder(x, y + 0.15, z, 0.07, y + 0.45, 0.12, 5, wall, { cap: false });
            g.cylinder(x, y + 0.45, z, 0.12, y + 0.92, 0.06, 5, wall, { cap: false });
          }
        } else if (rail) {
          g.quad(...edge(at, i, side, r.half, out), wall);
          for (const h of [0.35, 0.7, 1.05])
            g.beam(at(i, side * (r.half + 0.1), h), at(i + 1, side * (r.half + 0.1), h), 0.025, STEEL);
          for (let s = 0; s < long; s += 2) {
            const t = s / long;
            const [a, b] = [at(i, side * (r.half + 0.1), 0), at(i + 1, side * (r.half + 0.1), 0)];
            const m = (k: 0 | 1 | 2): number => a[k] + (b[k] - a[k]) * t;
            g.beam([m(0), m(1), m(2)], [m(0), m(1) + 1.05, m(2)], 0.03, STEEL);
          }
        } else {
          face(lat, (k) => r.y[k]!, tall, wall);
          const [a, b, c, d] = edge(at, i, side, r.half, out);
          const up = (v: P3): P3 => [v[0], v[1] + tall, v[2]];
          g.quad(up(a), up(b), up(c), up(d), shade(wall, 1.08));
          const inner = side * r.half;
          const [m, n] = [at(p, inner, 0), at(q, inner, 0)];
          g.quad(m, n, up(n), up(m), shade(wall, 0.96));
        }
        const [a, b] = [at(i, side * (r.half + 0.14), 0), at(i + 1, side * (r.half + 0.14), 0)];
        const bottom = open ? my - THICK : Math.min(ground(i, lat), ground(i + 1, lat)) - 1;
        const w = Math.hypot(b[0] - a[0], b[2] - a[2]);
        hard.push(
          (a[0] + b[0]) / 2,
          (a[2] + b[2]) / 2,
          w / 2 + 0.05,
          0.15,
          Math.atan2(b[2] - a[2], b[0] - a[0]),
          bottom,
          my + 1,
          0,
        );
      }
      if (pier && open && !stone && !fine && high > 3.2) pillars(g, lie, r, i, free, hard, dark);
      if (r.edge.way <= Way.Tertiary && !r.edge.oneway && r.half > 2.9) {
        for (let s = 1; s + 3 <= long + 0.5 || s === 1; s += 7.5) {
          const [t0, t1] = [Math.min(1, s / long), Math.min(1, (s + 3) / long)];
          const m = (t: number, lat: number): P3 => {
            const [a, b] = [at(i, lat, 0.014), at(i + 1, lat, 0.014)];
            return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
          };
          paint.quad(m(t0, -0.07), m(t0, 0.07), m(t1, 0.07), m(t1, -0.07), LINE);
        }
      }
    }
    // Round where it meets others, so that no wedge stays open between them.
    for (const [end, node] of [
      [0, r.edge.a],
      [r.n - 1, r.edge.b],
    ] as const) {
      const [x, z] = [r.x[end]!, r.z[end]!];
      if (!mine(x, z) || Math.hypot(x - lie.nodes[node * 2]!, z - lie.nodes[node * 2 + 1]!) > 0.5) continue;
      if (r.y[end]! - lie.height(x, z) < 0.5) continue;
      g.cylinder(x, r.y[end]! - THICK, z, r.half, r.y[end]! - 0.012, r.half, 14, dark, { capColor: top });
    }
  }
  return {
    mesh: g.empty ? null : strip(g.build()),
    paint: paint.empty ? null : strip(paint.build()),
    hard,
  };
}

/** Arches of white concrete under a bridge, from bank to bank, on two stout piers in the river. */
function spans(g: GeoBuilder, lie: Lie, r: Run, mine: (x: number, z: number) => boolean): void {
  const all = r.s[r.n - 1]!;
  const at = (s: number, lat: number, y: (deck: number, ground: number) => number): P3 => {
    let i = 0;
    while (i < r.n - 2 && r.s[i + 1]! < s) i++;
    const t = Math.min(1, Math.max(0, (s - r.s[i]!) / (r.s[i + 1]! - r.s[i]! || 1)));
    const lerp = (l: Float32Array): number => l[i]! + (l[i + 1]! - l[i]!) * t;
    const [x, z] = [lerp(r.x) + lerp(r.ax) * lat, lerp(r.z) + lerp(r.az) * lat];
    return [x, y(lerp(r.y), lie.height(x, z)), z];
  };
  const n = Math.max(1, Math.round(all / 28));
  const steps = 12;
  for (let k = 0; k < n; k++) {
    const [s0, s1] = [(all * k) / n, (all * (k + 1)) / n];
    for (const lat of [-r.half * 0.8, 0, r.half * 0.8])
      for (let j = 0; j < steps; j++) {
        const rib = (m: number): P3 => {
          const u = (m / steps) * 2 - 1;
          return at(s0 + ((s1 - s0) * m) / steps, lat, (deck, ground) => {
            const crown = deck - THICK - 0.25;
            const foot = Math.max(ground - 0.5, crown - 4.6);
            return foot + (crown - foot) * (1 - u * u);
          });
        };
        const [a, b] = [rib(j), rib(j + 1)];
        if (!mine((a[0] + b[0]) / 2, (a[2] + b[2]) / 2)) continue;
        g.beam(a, b, 0.34, shade(PALE, 0.93));
      }
    if (!k) continue;
    const p = at(s0, 0, (_, ground) => ground - 1);
    const q = at(s0, 0, (deck) => deck - THICK);
    if (!mine(p[0], p[2])) continue;
    const e = at(s0, 1, (deck) => deck);
    g.at = frame(p[0], 0, p[2], Math.atan2(e[2] - p[2], e[0] - p[0]));
    g.box(-r.half - 0.5, p[1], -1, r.half + 0.5, q[1] - 3.6, 1, PALE);
    g.box(-r.half, q[1] - 3.6, -0.6, r.half, q[1], 0.6, shade(PALE, 0.95));
    g.reset();
  }
}

/** The ledge outside the road, from above. */
function edge(
  at: (i: number, lat: number, dy: number) => P3,
  i: number,
  side: number,
  half: number,
  out: number,
): [P3, P3, P3, P3] {
  const [a, b] = side > 0 ? [half, out] : [-out, -half];
  return [at(i, a, 0), at(i, b, 0), at(i + 1, b, 0), at(i + 1, a, 0)];
}

function pillars(
  g: GeoBuilder,
  lie: Lie,
  r: Run,
  i: number,
  free: (x: number, z: number) => boolean,
  hard: number[],
  c: Rgb,
): void {
  const angle = Math.atan2(r.az[i]!, r.ax[i]!);
  const lats = r.half > 6 ? [-r.half * 0.55, r.half * 0.55] : [0];
  const spots = lats.map((l) => [r.x[i]! + r.ax[i]! * l, r.z[i]! + r.az[i]! * l] as const);
  if (!spots.every(([x, z]) => free(x, z))) return;
  const w = Math.min(0.7, r.half * 0.35);
  for (const [x, z] of spots) {
    const low = lie.height(x, z);
    g.cylinder(x, low - 1, z, w, r.y[i]! - THICK - 0.6, w, 12, c, { cap: false });
    hard.push(x, z, w, w, 0, low - 2, r.y[i]! - THICK, 0);
  }
  g.at = frame(r.x[i]!, r.y[i]! - THICK - 0.7, r.z[i]!, angle);
  g.box(-r.half * 0.9, 0, -w, r.half * 0.9, 0.72, w, c, { bottom: true });
  g.reset();
}

/** The old bridge from the side: one round arch after the other, with stout piers between them. */
function arches(g: GeoBuilder, lie: Lie, r: Run, i: number, side: number, out: number, c: Rgb): void {
  const span = 15.5;
  const [s0, s1] = [r.s[i]!, r.s[i + 1]!];
  const steps = Math.max(1, Math.ceil((s1 - s0) / 0.8));
  const spot = (s: number, lat: number): { x: number; z: number; top: number; low: number; foot: number } => {
    const t = (s - s0) / (s1 - s0);
    const lerp = (l: Float32Array): number => l[i]! + (l[i + 1]! - l[i]!) * t;
    const [x, z] = [lerp(r.x) + lerp(r.ax) * lat, lerp(r.z) + lerp(r.az) * lat];
    const top = lerp(r.y);
    const foot = lie.height(x, z) - 0.6;
    const u = ((s % span) / span) * 2 - 1;
    const wide = 0.74;
    const rise = Math.abs(u) < wide ? Math.sqrt(1 - (u / wide) ** 2) : -1;
    const crown = top - 1.15;
    return {
      x,
      z,
      top,
      foot,
      low:
        rise < 0 || crown - foot < 1.4 ? foot : Math.max(foot, foot + (crown - foot) * (0.35 + 0.65 * rise)),
    };
  };
  for (let k = 0; k < steps; k++) {
    const [a, b] = [s0 + ((s1 - s0) * k) / steps, s0 + ((s1 - s0) * (k + 1)) / steps];
    const [p, q] = [spot(a, side * out), spot(b, side * out)];
    const [l, m] = side > 0 ? [q, p] : [p, q];
    g.quad(
      [l.x, l.low, l.z],
      [m.x, m.low, m.z],
      [m.x, m.top + 0.02, m.z],
      [l.x, l.top + 0.02, l.z],
      shade(c, 0.85),
      c,
    );
    if (side < 0) continue;
    // The vault underneath, from one side to the other.
    const [n, o] = [spot(a, -out), spot(b, -out)];
    if (p.low > p.foot + 0.05 || q.low > q.foot + 0.05)
      g.quad([p.x, p.low, p.z], [n.x, p.low, n.z], [o.x, q.low, o.z], [q.x, q.low, q.z], shade(c, 0.6));
  }
}
