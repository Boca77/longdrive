/** Bridges, flyovers and the ramps up to them. */
import { type Bare, strip } from '../render/bake';
import { frame, GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { type Edge, Lay, LIFT, type Lie, TILE, Way } from './lie';
import { CONCRETE, CONCRETE_DARK, LINE, PAVED_RGB, STEEL } from './look';
import { candelabra } from './masonry';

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
  /** Set for what several streets lie on together: one bridge from rail to rail. */
  bed?: Great;
  /** The bridge that carries this street, if it is one of those. */
  on?: Run;
}

/** A bridge over the Vardar that is more than its lanes: with pavements on both sides, and a face of its own. */
interface Great {
  name: RegExp;
  /** Only the streets that pass within some metres of here belong to it. */
  x: number;
  z: number;
  /** Metres from rail to rail. */
  wide: number;
  /** How many spans it has, and whether they are arches or beams that thicken towards the piers. */
  spans: number;
  arch: boolean;
  /** Its colour, what its rails are like, and how far apart its lamps stand. */
  c: Rgb;
  rail: 'iron' | 'stone';
  lamps: number;
}

const GREATS: readonly Great[] = [
  // The lions sit at its four corners.
  {
    name: /^Мост Гоце Делчев/,
    x: -190,
    z: -231,
    wide: 29,
    spans: 3,
    arch: false,
    c: rgb(0xd5d0c5),
    rail: 'stone',
    lamps: 19,
  },
  {
    name: /^Мост Вера Ацева/,
    x: 332,
    z: 197,
    wide: 16,
    spans: 3,
    arch: true,
    c: rgb(0xd8ceb9),
    rail: 'stone',
    lamps: 15,
  },
  {
    name: /^Крсте Мисирков/,
    x: 628,
    z: 238,
    wide: 30,
    spans: 3,
    arch: false,
    c: rgb(0xc2bcb1),
    rail: 'iron',
    lamps: 26,
  },
];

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
  !r.bed &&
  r.edge.way >= Way.Pedestrian &&
  r.edge.way !== Way.Rail &&
  Math.hypot(r.x[r.n >> 1]!, r.z[r.n >> 1]!) < 60;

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
    for (const b of GREATS) this.widen(b);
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

  /** Puts one bridge under the streets that cross the river side by side. */
  private widen(b: Great): void {
    const mine = this.runs.filter(
      (r) => b.name.test(r.edge.name) && Math.hypot(r.x[r.n >> 1]! - b.x, r.z[r.n >> 1]! - b.z) < 70,
    );
    const first = mine.reduce<Run | null>((a, r) => (!a || r.s[r.n - 1]! > a.s[a.n - 1]! ? r : a), null);
    if (!first) return;
    // Its middle line lies between those of the outermost lanes.
    const lats: number[] = [0];
    const i = first.n >> 1;
    for (const r of mine) {
      if (r === first) continue;
      let best = [Infinity, 0];
      for (let k = 0; k < r.n; k++) {
        const [dx, dz] = [r.x[k]! - first.x[i]!, r.z[k]! - first.z[i]!];
        const d = Math.hypot(dx, dz);
        if (d < best[0]!) best = [d, dx * first.ax[i]! + dz * first.az[i]!];
      }
      lats.push(best[1]!);
    }
    const shift = (Math.min(...lats) + Math.max(...lats)) / 2;
    const n = first.n;
    const line = new Float32Array(n * 2);
    const deck = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      line[k * 2] = first.x[k]! + first.ax[k]! * shift;
      line[k * 2 + 1] = first.z[k]! + first.az[k]! * shift;
      // No higher than the lowest of the lanes that lie on it.
      deck[k] = first.y[k]!;
      for (const r of mine) {
        for (let j = 0; j < r.n; j++) {
          const d = Math.abs((r.x[j]! - first.x[k]!) * first.az[k]! - (r.z[j]! - first.z[k]!) * first.ax[k]!);
          if (d < 9) deck[k] = Math.min(deck[k]!, r.y[j]!);
        }
      }
      deck[k]! -= 0.03;
    }
    const edge: Edge = {
      ...first.edge,
      way: Way.Pedestrian,
      width: b.wide,
      line,
      deck,
      lanes: [0, 0],
      a: -1,
      b: -1,
    };
    this.add(edge, deck, 0, n - 1);
    const bed = this.runs.at(-1)!;
    bed.bed = b;
    // Whatever runs along on top of it needs neither rails nor pillars.
    for (const r of this.runs) {
      if (r === bed || r.edge.way === Way.Rail) continue;
      const k = r.n >> 1;
      let d = Infinity;
      for (let j = 0; j < n; j++) d = Math.min(d, Math.hypot(r.x[k]! - bed.x[j]!, r.z[k]! - bed.z[j]!));
      const flat = Math.abs(r.ax[k]! * first.ax[i]! + r.az[k]! * first.az[i]!) > 0.9;
      if (flat && d < b.wide / 2 + 1 && Math.abs(r.y[k]! - bed.y[i]!) < 2.4) r.on = bed;
    }
  }

  /** The stretches of a street that are up on something, each from ground to ground. */
  private cut(e: Edge, deck: Float32Array): void {
    // What leads on from its last point lies on the ground.
    const up = (i: number): boolean => !Number.isNaN((deck[i] ?? NaN) + (deck[i + 1] ?? NaN));
    const n = deck.length;
    for (let i = 0; i < n - 1; i++) {
      if (!up(i)) continue;
      let j = i;
      while (j < n - 1 && up(j)) j++;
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
    // Of each deck it is the piece right below that counts, or slopes would have steps in them.
    let mine: Over | null = null;
    let near = Infinity;
    const settle = (): void => {
      if (mine && mine.y <= y + REACH && (!best || mine.y > best.y)) best = mine;
      mine = null;
      near = Infinity;
    };
    let last = -1;
    // Pieces of one deck stand next to each other in here.
    for (const id of this.near(x, z)) {
      const k = Math.floor(id / 4096);
      if (k !== last) settle();
      last = k;
      const r = this.runs[k]!;
      if (r === not) continue;
      const i = id % 4096;
      const [ax, az] = [r.x[i]!, r.z[i]!];
      const [dx, dz] = [r.x[i + 1]! - ax, r.z[i + 1]! - az];
      const l = Math.hypot(dx, dz);
      if (!l) continue;
      const along = ((x - ax) * dx + (z - az) * dz) / l;
      const lat = ((z - az) * dx - (x - ax) * dz) / l;
      const past = Math.max(-along, along - l, 0);
      const d = Math.hypot(lat, past);
      if (d > r.half + pad || d >= near) continue;
      // It goes on past its end only as far as it takes to meet the next one round a bend.
      const end = along < 0 ? i === 0 : i === r.n - 2;
      if (end && past > pad + 0.1 + Math.abs(lat) * 0.35) continue;
      near = d;
      const t = Math.min(1, Math.max(0, along / l));
      mine = { y: r.y[i]! + (r.y[i + 1]! - r.y[i]!) * t, run: r, i, t, lat };
    }
    settle();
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
 * Builds the decks whose stretches lie in a square. `on` says what lies on the ground at a place.
 * Returns what is solid about them as well, see `Yard.hard`.
 */
export function layDecks(
  lie: Lie,
  decks: Decks,
  x0: number,
  z0: number,
  on: (x: number, z: number) => number,
): { mesh: Bare | null; paint: Bare | null; hard: number[] } {
  const free = (x: number, z: number): boolean => {
    const v = on(x, z);
    return v === Lay.None || v === Lay.Verge || v === Lay.Water;
  };
  const drives = (x: number, z: number): boolean => {
    const v = on(x, z);
    return v === Lay.Road || v === Lay.Lot || v === Lay.Dirt;
  };
  const g = new GeoBuilder();
  const paint = new GeoBuilder();
  const hard: number[] = [];
  const mine = (x: number, z: number): boolean => x >= x0 && x < x0 + TILE && z >= z0 && z < z0 + TILE;
  for (const r of decks.runs) {
    if (r.bed) great(g, lie, r, r.bed, mine, hard);
    // People walk on the pavement of the bridge itself.
    if (r.on && r.edge.way >= Way.Pedestrian) continue;
    let any = false;
    for (let i = 0; i < r.n - 1 && !any; i++)
      any = mine((r.x[i]! + r.x[i + 1]!) / 2, (r.z[i]! + r.z[i + 1]!) / 2);
    if (!any) continue;
    const stone = isStone(r);
    const foot = r.edge.way >= Way.Pedestrian && r.edge.way !== Way.Rail;
    const top = stone ? COBBLE : r.bed ? PAVED_RGB[Lay.Walk]! : PAVED_RGB[layOf(r)]!;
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
      // Over a street it is open below as well, however little of the piece that is.
      const bridges =
        high > 1.6 &&
        [0.05, 0.25, 0.5, 0.75, 0.95].some((t) =>
          [-out, 0, out].some((lat) => {
            const [a, b] = [at(i, lat, 0), at(i + 1, lat, 0)];
            const [x, z] = [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t];
            return drives(x, z) && a[1] + (b[1] - a[1]) * t - lie.height(x, z) > 3;
          }),
        );
      const open = high > OPEN || bridges;
      if (open && !stone && !r.bed && !r.on) {
        g.quad(
          at(i, out, -THICK),
          at(i, -out, -THICK),
          at(i + 1, -out, -THICK),
          at(i + 1, out, -THICK),
          dark,
        );
      }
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
      if (r.bed || r.on) continue;
      for (const side of [-1, 1]) {
        const lat = side * out;
        const [ex, ez] = [
          mx + ((r.ax[i]! + r.ax[i + 1]!) / 2) * side * (r.half + 0.5),
          mz + ((r.az[i]! + r.az[i + 1]!) / 2) * side * (r.half + 0.5),
        ];
        const beside = decks.over(ex, my, ez, 0.05, r);
        const joined =
          beside !== null
            ? Math.abs(beside.y - my) < 0.75
            : // Nor is there a rail where a street on the ground comes in from the side.
              high < 1 && drives(ex, ez);
        // Another street may come in only somewhere along this piece.
        let met = false;
        for (const t of [0.08, 0.3, 0.7, 0.92]) {
          const m = (k: 0 | 2, u: number): number => {
            const [a, b] = [at(i, side * u, 0)[k], at(i + 1, side * u, 0)[k]];
            return a + (b - a) * t;
          };
          const y = r.y[i]! + (r.y[i + 1]! - r.y[i]!) * t;
          const o = decks.over(m(0, r.half + 0.14), y, m(2, r.half + 0.14), -0.1, r);
          if (o && o.run.edge.way <= Way.Service && Math.abs(o.y - y) < 0.75) met = true;
        }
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
        if (joined || met || high < 0.55) {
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
    }
    // Round where it meets others, so that no wedge stays open between them.
    for (const [end, node] of [
      [0, r.edge.a],
      [r.n - 1, r.edge.b],
    ] as const) {
      const [x, z] = [r.x[end]!, r.z[end]!];
      if (
        r.bed ||
        r.on ||
        !mine(x, z) ||
        Math.hypot(x - lie.nodes[node * 2]!, z - lie.nodes[node * 2 + 1]!) > 0.5
      )
        continue;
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

/** One of the great bridges: its faces, its piers in the river, and rails and lamps along both sides. */
function great(
  g: GeoBuilder,
  lie: Lie,
  r: Run,
  b: Great,
  mine: (x: number, z: number) => boolean,
  hard: number[],
): void {
  const all = r.s[r.n - 1]!;
  const at = (s: number, lat: number): { x: number; z: number; y: number; low: number } => {
    let i = 0;
    while (i < r.n - 2 && r.s[i + 1]! < s) i++;
    const t = Math.min(1, Math.max(0, (s - r.s[i]!) / (r.s[i + 1]! - r.s[i]! || 1)));
    const lerp = (l: Float32Array): number => l[i]! + (l[i + 1]! - l[i]!) * t;
    const [x, z] = [lerp(r.x) + lerp(r.ax) * lat, lerp(r.z) + lerp(r.az) * lat];
    return { x, z, y: lerp(r.y), low: lie.height(x, z) };
  };
  // It begins and ends where the banks fall away.
  let [from, to] = [0, all];
  while (from < all / 3 && at(from, 0).y - at(from, 0).low < 2.4) from += 1;
  while (to > all / 1.5 && at(to, 0).y - at(to, 0).low < 2.4) to -= 1;
  const span = (to - from) / b.spans;
  const half = b.wide / 2;
  const dark = shade(b.c, 0.72);
  /** The underside: thin in the middle of a span, and deep over the piers. */
  const under = (s: number): number => {
    const p = at(s, 0);
    if (s <= from || s >= to) return Math.min(p.low - 0.4, p.y - 0.9);
    const u = (((s - from) / span) % 1) * 2 - 1;
    const room = Math.max(0.6, p.y - p.low - 1.1);
    const k = b.arch ? 1 - Math.sqrt(Math.max(0, 1 - u * u)) : u * u;
    return p.y - (b.arch ? 0.8 : 1) - Math.min(room, b.arch ? 4.4 : 1.7) * k;
  };
  // Closer together towards the piers, where an arch comes down steeply.
  const cuts: number[] = [];
  const even = (a: number, b: number): void => {
    const n = Math.ceil((b - a) / 2);
    for (let i = 0; i < n; i++) cuts.push(a + ((b - a) * i) / n);
  };
  even(0, from);
  for (let k = 0; k < b.spans; k++)
    for (let i = 0; i < 16; i++) cuts.push(from + span * (k + (1 - Math.cos((Math.PI * i) / 16)) / 2));
  even(to, all);
  cuts.push(all);
  for (let k = 0; k + 1 < cuts.length; k++) {
    const [s0, s1] = [cuts[k]!, cuts[k + 1]!];
    const [c0, c1] = [at(s0, 0), at(s1, 0)];
    if (!mine((c0.x + c1.x) / 2, (c0.z + c1.z) / 2)) continue;
    const [d0, d1] = [under(s0), under(s1)];
    for (const side of [-1, 1]) {
      const [p, q] = [at(s0, side * half), at(s1, side * half)];
      const [l, m, dl, dm] = side > 0 ? [q, p, d1, d0] : [p, q, d0, d1];
      g.quad([l.x, dl, l.z], [m.x, dm, m.z], [m.x, m.y, m.z], [l.x, l.y, l.z], shade(b.c, 0.86), b.c);
      // A ledge that throws a line of shadow, and the rail on it.
      const [p2, q2] = [at(s0, side * (half + 0.3)), at(s1, side * (half + 0.3))];
      const [l2, m2] = side > 0 ? [q2, p2] : [p2, q2];
      const [i2, j2] =
        side > 0 ? [at(s1, half - 0.35), at(s0, half - 0.35)] : [at(s0, -half + 0.35), at(s1, -half + 0.35)];
      const c = shade(b.c, 1.08);
      g.quad(
        [l2.x, l2.y - 0.35, l2.z],
        [m2.x, m2.y - 0.35, m2.z],
        [m2.x, m2.y + 0.16, m2.z],
        [l2.x, l2.y + 0.16, l2.z],
        c,
      );
      g.quad(
        [l2.x, l2.y + 0.16, l2.z],
        [m2.x, m2.y + 0.16, m2.z],
        [j2.x, j2.y + 0.16, j2.z],
        [i2.x, i2.y + 0.16, i2.z],
        c,
      );
      g.quad(
        [m2.x, m2.y - 0.35, m2.z],
        [l2.x, l2.y - 0.35, l2.z],
        [l.x, l.y - 0.35, l.z],
        [m.x, m.y - 0.35, m.z],
        dark,
      );
      const up = (v: { x: number; y: number; z: number }, h: number): P3 => [v.x, v.y + h, v.z];
      if (b.rail === 'stone') {
        g.beam(up(p, 0.22), up(q, 0.22), 0.12, c);
        g.beam(up(p, 1.08), up(q, 1.08), 0.12, c);
        for (const t of [0.17, 0.5, 0.83]) {
          const [x, z, y] = [p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t, p.y + (q.y - p.y) * t];
          g.cylinder(x, y + 0.2, z, 0.08, y + 0.55, 0.12, 5, c, { cap: false });
          g.cylinder(x, y + 0.55, z, 0.12, y + 1, 0.07, 5, c, { cap: false });
        }
      } else {
        for (const h of [0.4, 0.75, 1.1]) g.beam(up(p, h), up(q, h), 0.03, STEEL);
        g.beam(up(p, 0), up(p, 1.12), 0.045, STEEL);
      }
      const w = Math.hypot(q.x - p.x, q.z - p.z);
      hard.push(
        (p.x + q.x) / 2,
        (p.z + q.z) / 2,
        w / 2 + 0.05,
        0.2,
        Math.atan2(q.z - p.z, q.x - p.x),
        p.y - 1.2,
        p.y + 1.1,
        0,
      );
    }
    const [e, f, h, i] = [at(s0, -half), at(s0, half), at(s1, half), at(s1, -half)];
    g.quad([f.x, d0, f.z], [e.x, d0, e.z], [i.x, d1, i.z], [h.x, d1, h.z], dark);
  }
  for (let k = 1; k < b.spans; k++) {
    const s = from + span * k;
    const p = at(s, 0);
    if (!mine(p.x, p.z)) continue;
    const q = at(s, 1);
    g.at = frame(p.x, 0, p.z, Math.atan2(q.z - p.z, q.x - p.x));
    // Walls that stand in the stream, sharp towards it.
    const y1 = p.y - 1;
    const y2 = under(s + 0.01);
    g.box(-half + 0.4, p.low - 1.5, -0.85, half - 0.4, y1, 0.85, b.c, { base: dark });
    for (const e of [-1, 1]) {
      const u = e * (half - 0.4);
      g.box(
        Math.min(u, u + e * 1.5),
        p.low - 1.5,
        -0.6,
        Math.max(u, u + e * 1.5),
        y2 - 0.4,
        0.6,
        shade(b.c, 0.95),
        { base: dark },
      );
    }
    g.reset();
  }
  for (let s = 4; s < all - 2; s += b.lamps)
    for (const side of [-1, 1]) {
      const p = at(s, side * (half - 0.2));
      if (!mine(p.x, p.z)) continue;
      if (b.rail === 'stone') {
        g.at = frame(p.x, p.y, p.z);
        g.box(-0.32, 0, -0.32, 0.32, 1.3, 0.32, shade(b.c, 1.08));
        g.reset();
        candelabra(g, p.x, p.y + 1.25, p.z, shade(b.c, 1.08), 4.6);
      } else {
        const q = at(s, side * (half - 2.4));
        g.cylinder(p.x, p.y, p.z, 0.1, p.y + 8, 0.06, 6, STEEL, { cap: false });
        g.beam([p.x, p.y + 7.9, p.z], [q.x, p.y + 8.2, q.z], 0.05, STEEL);
      }
    }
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

/**
 * The arches of the old bridge from the southern bank to the northern: how wide each of them is. Those over
 * the deep water are the widest, and none is quite like the next.
 */
const ARCHES = [6.2, 7.6, 9.4, 11.6, 13.4, 14.2, 14.6, 14.2, 13, 11.2, 9.2, 7.4, 6];
const PIER = 3.6;

/** The old bridge from the side: one round arch after the other, with stout piers between them. */
function arches(g: GeoBuilder, lie: Lie, r: Run, i: number, side: number, out: number, c: Rgb): void {
  const [s0, s1] = [r.s[i]!, r.s[i + 1]!];
  const all = r.s[r.n - 1]!;
  const scale = all / (ARCHES.reduce((a, b) => a + b, 0) + PIER * (ARCHES.length + 1));
  const steps = Math.max(1, Math.ceil((s1 - s0) / 0.55));
  const spot = (s: number, lat: number): { x: number; z: number; top: number; low: number; foot: number } => {
    const t = (s - s0) / (s1 - s0);
    const lerp = (l: Float32Array): number => l[i]! + (l[i + 1]! - l[i]!) * t;
    const [x, z] = [lerp(r.x) + lerp(r.ax) * lat, lerp(r.z) + lerp(r.az) * lat];
    const top = lerp(r.y);
    const foot = lie.height(x, z) - 0.6;
    let low = foot;
    let from = PIER * scale;
    for (const w of ARCHES) {
      const wide = w * scale;
      if (s > from && s < from + wide) {
        // Half a circle, on straight walls if there is height left under it.
        const u = ((s - from) / wide) * 2 - 1;
        const crown = top - 1.25;
        const rise = Math.min(wide / 2, crown - foot - 0.3);
        if (rise > 0.8) low = Math.max(foot, crown - rise + rise * Math.sqrt(1 - u * u));
        break;
      }
      from += wide + PIER * scale;
    }
    return { x, z, top, foot, low };
  };
  for (let k = 0; k < steps; k++) {
    const [a, b] = [s0 + ((s1 - s0) * k) / steps, s0 + ((s1 - s0) * (k + 1)) / steps];
    const [p, q] = [spot(a, side * out), spot(b, side * out)];
    const [l, m] = side > 0 ? [q, p] : [p, q];
    const ring = (v: { low: number; foot: number; top: number }): number =>
      Math.min(v.top - 0.3, v.low > v.foot + 0.05 ? v.low + 0.55 : v.low);
    // The stones round each arch are paler than the wall over it.
    g.quad([l.x, l.low, l.z], [m.x, m.low, m.z], [m.x, ring(m), m.z], [l.x, ring(l), l.z], shade(c, 1.1));
    g.quad(
      [l.x, ring(l), l.z],
      [m.x, ring(m), m.z],
      [m.x, m.top + 0.02, m.z],
      [l.x, l.top + 0.02, l.z],
      shade(c, 0.84),
      c,
    );
    if (side < 0) continue;
    // The vault underneath, from one side to the other.
    const [n, o] = [spot(a, -out), spot(b, -out)];
    if (p.low > p.foot + 0.05 || q.low > q.foot + 0.05)
      g.quad([p.x, p.low, p.z], [n.x, p.low, n.z], [o.x, q.low, o.z], [q.x, q.low, q.z], shade(c, 0.6));
  }
  // What parts the water before each pier, with a roof of stone on it.
  let from = 0;
  for (let k = 0; k <= ARCHES.length; k++) {
    const mid = from + (PIER * scale) / 2;
    from += (PIER + (ARCHES[k] ?? 0)) * scale;
    if (mid < s0 || mid >= s1 || !k || k === ARCHES.length) continue;
    const p = spot(mid, side * out);
    const e = spot(mid, side * (out + 1));
    if (p.top - p.foot < 3.2) continue;
    const angle = Math.atan2(e.z - p.z, e.x - p.x);
    const h = Math.min(3.4, (p.top - p.foot) * 0.55);
    const w = PIER * scale * 0.48;
    g.at = frame(p.x, p.foot, p.z, angle);
    const tip = 2.3;
    g.quad([0, 0, w], [tip, 0, 0], [tip, h, 0], [0, h, w], shade(c, 0.86), c);
    g.quad([tip, 0, 0], [0, 0, -w], [0, h, -w], [tip, h, 0], shade(c, 0.8), shade(c, 0.94));
    g.tri([0, h, w], [tip, h, 0], [0, h + 1.5, 0], shade(c, 1.08));
    g.tri([tip, h, 0], [0, h, -w], [0, h + 1.5, 0], shade(c, 1));
    g.reset();
  }
  // Half way over stands the stone with the niche, where the date used to be.
  if (side > 0 && all / 2 >= s0 && all / 2 < s1) {
    const p = spot(all / 2, out - 0.1);
    const e = spot(all / 2, out + 1);
    g.at = frame(p.x, p.top, p.z, Math.atan2(e.z - p.z, e.x - p.x));
    g.box(-0.5, -0.2, -1.5, 0.45, 2.7, 1.5, c);
    g.box(-0.62, 2.7, -1.65, 0.6, 3, 1.65, shade(c, 1.1), { bottom: true });
    g.quad([-0.52, 0.6, -0.6], [-0.52, 0.6, 0.6], [-0.52, 2.1, 0.6], [-0.52, 2.1, -0.6], shade(c, 0.55));
    g.reset();
  }
}
