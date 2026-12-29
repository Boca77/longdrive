/** Bridges, flyovers and the ramps up to them. */
import { SKOPJE } from './where';
import { type Bare, strip } from '../render/bake';
import { frame, GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { Cuttings } from './cutting';
import { type Edge, Lay, LIFT, type Lie, TILE, Way } from './lie';
import { CONCRETE, CONCRETE_DARK, LINE, PAVED_RGB } from './look';
import { lanterns, mast, PAINTED, type Railing, railing, SANDSTONE } from './railings';
import { hangs } from './spans';
import type { Viaduct } from './viaduct';

/** Where the ring road runs on a bank between houses, with walls of green and grey panels against its noise. */
const NOISE = { x: 740, z: -5340, far: 760, panels: [0x7d8f78, 0xa9b08c, 0x6b7d6c].map(rgb) } as const;

/** A stretch of street that is carried: its line, how high it is, and the way across at each point. */
export interface Run {
  id: number;
  edge: Edge;
  half: number;
  /** The pavement or shoulder outside the lanes, to the left and to the right. */
  walk: [number, number];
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
  /** Drawn elsewhere: it is only here to be stood on. */
  plain?: boolean;
  /** The corners of a piece of deck in the fork of two others, and whether it is the last before the gap. */
  fork?: { corners: [P3, P3, P3, P3]; last: boolean };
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
  /** Metres of asphalt in the middle, if the streets of the map are narrower than those there are. */
  road?: number;
  /** Its colour, that of its pavements, what its rails are like, and how far apart its lamps stand. */
  c: Rgb;
  pave?: Rgb;
  rail: Railing;
  lamps: number;
}

/** After their outlines in OpenStreetMap, and pictures taken on them. */
const GREATS: readonly Great[] = [
  // The lions sit at its four corners, and its fence is of gold.
  {
    name: /^Мост Гоце Делчев/,
    x: -190,
    z: -231,
    wide: 32,
    spans: 3,
    arch: false,
    c: rgb(0xd5d0c5),
    rail: 'gold',
    lamps: 21,
  },
  {
    name: /^Мост Вера Ацева/,
    x: 332,
    z: 197,
    wide: 16,
    spans: 3,
    arch: true,
    c: rgb(0xd8ceb9),
    pave: rgb(0xb98a7c),
    rail: 'black',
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
    rail: 'gold',
    lamps: 24,
  },
  // Wide and plain, with yellow bars, as they were built in the seventies.
  {
    name: /./,
    x: 1334,
    z: 230,
    wide: 22,
    road: 14,
    spans: 5,
    arch: false,
    c: rgb(0xbdb7ac),
    rail: 'yellow',
    lamps: 28,
  },
  {
    name: /./,
    x: 3421,
    z: 677,
    wide: 31,
    spans: 5,
    arch: false,
    c: rgb(0xbdb7ac),
    rail: 'yellow',
    lamps: 28,
  },
  {
    name: /./,
    x: -2152,
    z: -1682,
    wide: 24,
    spans: 4,
    arch: false,
    c: rgb(0xbdb7ac),
    rail: 'yellow',
    lamps: 28,
  },
  {
    name: /./,
    x: -4418,
    z: -947,
    wide: 27,
    spans: 4,
    arch: false,
    c: rgb(0xbdb7ac),
    rail: 'yellow',
    lamps: 28,
  },
];
/** The crossing above the boulevard in Avtokomanda, whose railings are three bars one over the other. */
const barred = (x: number, z: number): boolean => SKOPJE && Math.hypot(x - 3100, z + 620) < 330;

export interface Over {
  y: number;
  run: Run;
  /** The point it lies after, and how far on to the next. */
  i: number;
  t: number;
  /** Metres from the middle, to the right. */
  lat: number;
  /** Whether it is a little past where the deck begins or ends. */
  beyond: boolean;
}

const PLAIN: Omit<Edge, 'line' | 'deck' | 'width'> = {
  id: -1,
  way: Way.Pedestrian,
  oneway: false,
  link: false,
  unpaved: false,
  lanes: [0, 0],
  name: '',
  a: -1,
  b: -1,
};
const CELL = 32;
/** How far below a deck one is still taken to be on it. */
const REACH = 1.3;
/** From here up it stands on pillars, and below there is a wall down to the ground. */
const OPEN = 2.7;
export const THICK = 0.95;
const STONE = rgb(0xc4bca9);
const COBBLE = rgb(0xb3a994);
/** What the smallest arches of the old bridge are lined with, by the banks. */
const LINING = rgb(0xa8604a);

/** The old bridge of stone in the middle of it all. */
export const isStone = (r: Run): boolean =>
  SKOPJE &&
  !r.bed &&
  r.edge.way >= Way.Pedestrian &&
  r.edge.way !== Way.Rail &&
  Math.hypot(r.x[r.n >> 1]!, r.z[r.n >> 1]!) < 60;

/** The two bridges of ten years ago: white, on arches, with rails like those of a palace. */
export const isFine = (r: Run): boolean => /^Мост на (уметноста|цивилизациите)/.test(r.edge.name);
const PALE = rgb(0xf3efe4);

/** The great bridges, whose roads hang from cables or rest on trusses, see `spans.ts`. */
const borne = (r: Run, i: number): boolean => hangs(r.x[i]!, r.z[i]!, r.y[i]!);

/** The footbridges over the Vardar that hang from cables: by the ship, and at the hospital in Karpos. */
const HUNG = [
  [-103, -82],
  [-2427, -1774],
] as const;
export const isHung = (r: Run): boolean =>
  SKOPJE &&
  !r.bed &&
  r.edge.way === Way.Footway &&
  r.s[r.n - 1]! > 60 &&
  HUNG.some(([x, z]) => {
    const i = Math.max(
      1,
      r.s.findIndex((s) => s >= r.s[r.n - 1]! / 2),
    );
    const t = (r.s[r.n - 1]! / 2 - r.s[i - 1]!) / (r.s[i]! - r.s[i - 1]!);
    const mid = (l: Float32Array): number => l[i - 1]! + (l[i]! - l[i - 1]!) * t;
    return Math.hypot(mid(r.x) - x, mid(r.z) - z) < 25;
  });

/** The footbridges in the city park: of painted wood with dark planks, and one of stone where the pond begins. */
const PLANKS = rgb(0x6f5a48);
const PARK = [
  [-1302, -1454],
  [-1329, -1340],
  [-1068, -1324],
  [-1351, -1301],
  [-1496, -1318],
  [-1822, -1490],
  [-804, -864],
] as const;
const inPark = (r: Run): Railing | null => {
  if (!SKOPJE || r.bed || r.edge.way < Way.Pedestrian || r.edge.way === Way.Rail) return null;
  const k = PARK.findIndex(([x, z]) => Math.hypot(r.x[r.n >> 1]! - x, r.z[r.n >> 1]! - z) < 14);
  return k < 0 ? null : k === PARK.length - 1 ? 'iron' : 'timber';
};

/** How wide the gap in the fork of two decks may become before it is left open. */
const WEDGE = 4.5;
/** Whether cars drive on it, and it is a deck of its own. */
const driven = (r: Run): boolean => !r.on && !r.bed && !r.plain && r.edge.way <= Way.Service && r.n > 1;

export class Decks {
  readonly runs: Run[] = [];
  private readonly cells = new Map<number, number[]>();
  /** Streets on the ground, in the same squares, wherever there is a deck as well. */
  private readonly below = new Map<number, [Edge, number][]>();

  constructor(
    private readonly lie: Lie,
    edges: readonly Edge[] = lie.edges,
  ) {
    // They begin and end where the ground was before.
    lie.cuttings = null;
    for (const e of edges) if (e.deck) this.cut(e, e.deck);
    if (SKOPJE) for (const b of GREATS) this.widen(b);
    if (lie.viaduct) this.carry(lie.viaduct);
    this.index();
    this.lanes(lie.edges);
    // Room to walk beside the lanes, as far as no other bridge is in the way.
    const walks = this.runs.map((r) => this.beside(r));
    walks.forEach((w, k) => (this.runs[k]!.walk = w));
    this.index();
    for (const r of [...this.runs]) for (const side of [-1, 1] as const) this.join(r, side);
    for (const r of this.runs) if (!r.bed && !r.on && !r.plain) this.refine(r);
    this.index();
    lie.cuttings = new Cuttings(this.runs);
  }

  /** Notes where streets for cars lie on the ground near decks. */
  private lanes(edges: readonly Edge[]): void {
    for (const e of edges) {
      if (e.way > Way.Service) continue;
      const l = e.line;
      for (let i = 0; i * 2 + 3 < l.length; i++) {
        if (!Number.isNaN((e.deck?.[i] ?? NaN) + (e.deck?.[i + 1] ?? NaN))) continue;
        const pad = e.width / 2;
        const [ax, az, bx, bz] = [l[i * 2]!, l[i * 2 + 1]!, l[i * 2 + 2]!, l[i * 2 + 3]!];
        for (let u = Math.floor((Math.min(ax, bx) - pad) / CELL); u * CELL <= Math.max(ax, bx) + pad; u++)
          for (let v = Math.floor((Math.min(az, bz) - pad) / CELL); v * CELL <= Math.max(az, bz) + pad; v++) {
            const key = (u + 1024) * 4096 + v + 1024;
            if (!this.cells.has(key)) continue;
            const list = this.below.get(key);
            if (list) list.push([e, i]);
            else this.below.set(key, [[e, i]]);
          }
      }
    }
  }

  /** Whether a street other than `not` lies on the ground at a place, at about that height: no rail may cross it. */
  lane(x: number, y: number, z: number, not: Edge): boolean {
    const list = this.below.get((Math.floor(x / CELL) + 1024) * 4096 + Math.floor(z / CELL) + 1024);
    if (!list) return false;
    let low = NaN;
    return list.some(([e, i]) => {
      if (e === not) return false;
      const l = e.line;
      const [ax, az] = [l[i * 2]!, l[i * 2 + 1]!];
      const [dx, dz] = [l[i * 2 + 2]! - ax, l[i * 2 + 3]! - az];
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) > e.width / 2 + 0.1) return false;
      if (Number.isNaN(low)) low = this.lie.height(x, z);
      return Math.abs(low - y) < 1.5;
    });
  }

  /** Cuts long pieces of a deck up where a street comes in, so that its rail can end right beside that. */
  private refine(r: Run): void {
    const at: [number, number][] = [];
    for (let i = 0; i < r.n - 1; i++) {
      at.push([i, 0]);
      const long = r.s[i + 1]! - r.s[i]!;
      if (long < 1.4) continue;
      const n = Math.ceil(long / 0.8);
      const met = Array.from({ length: n + 1 }, (_, k) => k / n).some((t) =>
        [-1, 1].some((side) => {
          const m = (l: Float32Array): number => l[i]! + (l[i + 1]! - l[i]!) * t;
          const out = side * (r.half + r.walk[side > 0 ? 1 : 0] + 0.14);
          return this.lane(m(r.x) + m(r.ax) * out, m(r.y), m(r.z) + m(r.az) * out, r.edge);
        }),
      );
      if (met) for (let k = 1; k < n; k++) at.push([i, k / n]);
    }
    at.push([r.n - 1, 0]);
    if (at.length === r.n) return;
    for (const name of ['x', 'y', 'z', 'ax', 'az', 's'] as const) {
      const l = r[name];
      r[name] = Float32Array.from(at, ([i, t]) => (t ? l[i]! + (l[i + 1]! - l[i]!) * t : l[i]!));
    }
    r.n = at.length;
  }

  /** Closes the wedge between a deck and another that turns away from it, up to where a rail may begin. */
  private join(r: Run, side: 1 | -1): void {
    if (!driven(r)) return;
    const brink = r.half + r.walk[side > 0 ? 1 : 0];
    let open: { s: number; wide: number; a: P3; b: P3 }[] = [];
    const close = (): void => {
      const tip = Math.min(...open.map((q) => q.wide));
      const from = open.findIndex((q) => q.wide === tip);
      // Two that run side by side all the way are no fork.
      const fork = tip < 0.9 && (from === 0 || from === open.length - 1);
      if (open.length > 1 && (fork || open.length < 7))
        for (let k = 0; k + 1 < open.length; k++)
          this.wedge(r, open[k]!, open[k + 1]!, from ? k === 0 : k + 2 === open.length);
      open = [];
    };
    const all = r.s[r.n - 1]!;
    const steps = Math.ceil(all / 1.5);
    let i = 0;
    for (let k = 0; k <= steps; k++) {
      const s = (all * k) / steps;
      while (i < r.n - 2 && r.s[i + 1]! < s) i++;
      const t = (s - r.s[i]!) / (r.s[i + 1]! - r.s[i]! || 1);
      const m = (l: Float32Array): number => l[i]! + (l[i + 1]! - l[i]!) * t;
      const [x, y, z, ax, az] = [m(r.x), m(r.y), m(r.z), m(r.ax) * side, m(r.az) * side];
      let found: { s: number; wide: number; a: P3; b: P3 } | null = null;
      if (y - this.lie.height(x + ax * brink, z + az * brink) > 0.5)
        for (let w = 0.05; w < WEDGE; w += 0.2) {
          const [bx, bz] = [x + ax * (brink + w), z + az * (brink + w)];
          const o = this.over(bx, y + 0.4, bz, 0, r);
          if (!o || Math.abs(o.y - y) > 0.7) continue;
          if (w > 0.1 && o.run.id > r.id && driven(o.run))
            found = { s, wide: w, a: [x + ax * brink, y, z + az * brink], b: [bx, o.y, bz] };
          break;
        }
      if (found) open.push(found);
      else close();
    }
    close();
  }

  private wedge(r: Run, p: { a: P3; b: P3 }, q: { a: P3; b: P3 }, last: boolean): void {
    const mid = ([a, b]: [P3, P3]): P3 => [(a[0] + b[0]) / 2, Math.min(a[1], b[1]), (a[2] + b[2]) / 2];
    const [m, n] = [mid([p.a, p.b]), mid([q.a, q.b])];
    const wide = Math.hypot(p.a[0] - p.b[0], p.a[2] - p.b[2]) + Math.hypot(q.a[0] - q.b[0], q.a[2] - q.b[2]);
    const deck = new Float32Array([m[1], n[1]]);
    const line = new Float32Array([m[0], m[2], n[0], n[2]]);
    this.add({ ...r.edge, a: -1, b: -1, width: wide / 2 + 0.3, line, deck }, deck, 0, 1);
    Object.assign(this.runs.at(-1)!, { plain: true, fork: { corners: [p.a, p.b, q.b, q.a], last } });
  }

  private index(): void {
    this.cells.clear();
    this.runs.forEach((r, k) => {
      for (let i = 0; i < r.n - 1; i++) {
        const pad = r.half + Math.max(...r.walk) + 1;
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

  /** How wide the pavement of a street is up there, to the left and to the right. */
  private beside(r: Run): [number, number] {
    const { way, link } = r.edge;
    if (r.bed || r.on || r.plain || way >= Way.Track) return [0, 0];
    const most =
      way <= Way.Trunk ? 1.3 : link ? 0.8 : way <= Way.Tertiary ? 2.2 : way < Way.Service ? 1.5 : 0.6;
    const all = r.s[r.n - 1]!;
    const free = (side: number): number => {
      let room = most;
      for (let i = 0; i < r.n - 1; i++)
        for (const t of [0.15, 0.5, 0.85]) {
          const s = r.s[i]! + (r.s[i + 1]! - r.s[i]!) * t;
          const lerp = (l: Float32Array): number => l[i]! + (l[i + 1]! - l[i]!) * t;
          const near = Math.min(s, all - s) < 14;
          for (const k of new Set(this.near(lerp(r.x), lerp(r.z)).map((id) => Math.floor(id / 4096)))) {
            const o = this.runs[k]!;
            if (o === r || o.on || o.plain) continue;
            const [a, b] = [o.edge.a, o.edge.b];
            // Whatever goes on from here, or comes in, is no neighbour yet.
            if (near && [r.edge.a, r.edge.b].some((n) => n === a || n === b)) continue;
            const gap = this.gap(o, lerp(r.x), lerp(r.z), lerp(r.y), lerp(r.ax) * side, lerp(r.az) * side);
            room = Math.min(room, Math.max(0, (gap - r.half - 0.7) / (o.edge.way < Way.Track ? 2 : 1)));
          }
        }
      return room < 0.35 ? 0 : room;
    };
    return [free(-1), free(1)];
  }

  /** How far another deck of about the same height is to that side, up to where its lanes begin. */
  private gap(o: Run, x: number, z: number, y: number, ax: number, az: number): number {
    let least = Infinity;
    for (let j = 0; j < o.n - 1; j++) {
      const [px, pz] = [o.x[j]!, o.z[j]!];
      const [dx, dz] = [o.x[j + 1]! - px, o.z[j + 1]! - pz];
      const t = Math.min(1, Math.max(0, ((x - px) * dx + (z - pz) * dz) / (dx * dx + dz * dz || 1)));
      const [ux, uz] = [px + dx * t - x, pz + dz * t - z];
      if (Math.abs(o.y[j]! + (o.y[j + 1]! - o.y[j]!) * t - y) > 3.5 || ux * ax + uz * az <= 0) continue;
      least = Math.min(least, Math.hypot(ux, uz) - o.half);
    }
    return least;
  }

  /** What bears the railway, in stretches of about the same width, and its platforms. */
  private carry(v: Viaduct): void {
    for (const b of [v.top, ...v.platforms]) {
      for (let i = 0; i < b.n - 1;) {
        let j = i + 1;
        while (j < b.n - 1 && j - i < 12 && Math.abs(b.half[j + 1]! - b.half[i]!) < 1.5) j++;
        const line = new Float32Array((j - i + 1) * 2);
        for (let k = i; k <= j; k++) line.set([b.x[k]!, b.z[k]!], (k - i) * 2);
        const edge: Edge = {
          ...PLAIN,
          width: Math.min(...b.half.subarray(i, j + 1)) * 2,
          line,
          deck: b.y.slice(i, j + 1),
        };
        this.add(edge, edge.deck!, 0, j - i);
        this.runs.at(-1)!.plain = true;
        i = j;
      }
    }
  }

  /** Puts one bridge under the streets that cross the river side by side. */
  private widen(b: Great): void {
    const mine = this.runs.filter(
      (r) =>
        r.edge.way < Way.Track &&
        !r.bed &&
        b.name.test(r.edge.name) &&
        Math.hypot(r.x[r.n >> 1]! - b.x, r.z[r.n >> 1]! - b.z) < (b.name.source === '.' ? 22 : 70),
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
      if (!flat || d >= b.wide / 2 + 1 || Math.abs(r.y[k]! - bed.y[i]!) >= 2.4) continue;
      r.on = bed;
      if (r.edge.way < Way.Pedestrian) this.reach(r, bed);
    }
  }

  /** Lets lanes begin and end where the bridge below them does, or a strip of bare concrete lies across. */
  private reach(r: Run, bed: Run): void {
    for (const [e, inner] of [
      [0, 1],
      [r.n - 1, r.n - 2],
    ] as const) {
      const [dx, dz] = [r.x[e]! - r.x[inner]!, r.z[e]! - r.z[inner]!];
      const l = Math.hypot(dx, dz) || 1;
      for (const k of [0, bed.n - 1]) {
        const gap = ((bed.x[k]! - r.x[e]!) * dx + (bed.z[k]! - r.z[e]!) * dz) / l;
        const off = Math.hypot(bed.x[k]! - r.x[e]!, bed.z[k]! - r.z[e]!);
        if (gap < 0.05 || gap > 5 || off > bed.half + 5) continue;
        r.y[e]! += ((r.y[e]! - r.y[inner]!) / l) * gap;
        r.x[e]! += (dx / l) * gap;
        r.z[e]! += (dz / l) * gap;
      }
    }
    for (let i = 1; i < r.n; i++)
      r.s[i] = r.s[i - 1]! + Math.hypot(r.x[i]! - r.x[i - 1]!, r.z[i]! - r.z[i - 1]!);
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
      half: Math.max(edge.width / 2, edge.way >= Way.Pedestrian && edge.way !== Way.Rail ? 1.4 : 0),
      walk: [0, 0],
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
      if (mine && mine.y <= y + REACH) {
        // Where one deck ends on another, that other one counts.
        const joint = !!best && best.beyond !== mine.beyond && Math.abs(best.y - mine.y) < 0.6;
        if (!best || (joint ? best.beyond : !beats(best, mine))) best = mine;
      }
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
      const wide = r.half + r.walk[lat > 0 ? 1 : 0];
      if (d > wide + pad || d >= near) continue;
      // It goes on past its end only as far as it takes to meet the next one round a bend.
      const end = along < 0 ? i === 0 : i === r.n - 2;
      if (end && past > pad + 0.1 + Math.abs(lat) * 0.35) continue;
      if (!end && past && outside(r, i, x, z, wide, pad)) continue;
      near = d;
      // In a bend the way across turns little by little, as the deck is drawn.
      const [m0, m1] = [r.ax[i]! * dx + r.az[i]! * dz, r.ax[i + 1]! * dx + r.az[i + 1]! * dz];
      const span = l + (lat * (m1 - m0)) / l;
      const t = Math.min(1, Math.max(0, span > l * 0.2 ? (along - (lat * m0) / l) / span : along / l));
      const kerb = raised(r, Math.abs(lat)) ? KERB * ease(r, r.s[i]! + (r.s[i + 1]! - r.s[i]!) * t) : 0;
      mine = {
        y: r.y[i]! + (r.y[i + 1]! - r.y[i]!) * t + kerb,
        run: r,
        i,
        t,
        lat,
        beyond: end && past > 0.01,
      };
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
      const t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1);
      // On a slope the next piece is higher, but it is not overhead.
      if (t < 0 || t > 1) continue;
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) > r.half + Math.max(...r.walk)) continue;
      const h = r.y[i]! + (r.y[i + 1]! - r.y[i]!) * t - THICK;
      if (h > y && h < low) low = h;
    }
    return low;
  }
}

/**
 * Whether a place lies before the beginning of a deck or past its end, although one of the pieces after
 * the first is not far: where they are shorter than the street is wide.
 */
const outside = (r: Run, i: number, x: number, z: number, wide: number, pad: number): boolean => {
  const past = (k: number, to: number): boolean => {
    const [dx, dz] = [r.x[k]! - r.x[to]!, r.z[k]! - r.z[to]!];
    const l = Math.hypot(dx, dz) || 1;
    const [ox, oz] = [x - r.x[k]!, z - r.z[k]!];
    const lat = Math.abs(ox * dz - oz * dx) / l;
    return lat < wide + pad && (ox * dx + oz * dz) / l > pad + 0.1 + lat * 0.35;
  };
  const last = r.n - 1;
  return (
    (r.s[i]! < wide * 1.5 && past(0, 1)) || (r.s[last]! - r.s[i + 1]! < wide * 1.5 && past(last, last - 1))
  );
};

/** Whether a place on one deck counts, rather than that on another: the higher, but lanes before a pavement. */
const beats = (a: Over, b: Over): boolean => {
  const [p, q] = [raised(a.run, Math.abs(a.lat)), raised(b.run, Math.abs(b.lat))];
  return p !== q && Math.abs(a.y - b.y) < 0.6 ? q : a.y >= b.y;
};
/** Pavements rise from nothing where a bridge begins, so that nobody hits their ends. */
const ease = (r: Run, s: number): number =>
  Math.min(1, Math.max(0, Math.min(s, r.s[r.n - 1]! - s) / 9 - 0.3));

/** How far a pavement stands above the lanes. */
const KERB = 0.13;
/** Whether so far from the middle one walks on a pavement. */
const raised = (r: Run, lat: number): boolean =>
  r.bed?.road ? lat > r.bed.road / 2 : r.walk[0] + r.walk[1] > 0 && lat > r.half && r.edge.way > Way.Trunk;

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
  close: ((x: number, z: number) => GeoBuilder) | null = null,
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
    if (r.fork && mine(r.x[0]!, r.z[0]!)) {
      const [a, b, c, d] = r.fork.corners;
      const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0;
      const low = (p: P3): P3 => [p[0], p[1] - THICK, p[2]];
      const [p, q, s, t] = up ? [a, b, c, d] : [b, a, d, c];
      g.quad(p, q, s, t, PAVED_RGB[Lay.Road]!);
      g.quad(low(q), low(p), low(t), low(s), CONCRETE_DARK);
    }
    if (r.plain) continue;
    if (r.bed) great(g, lie, r, r.bed, mine, hard, close);
    // People walk on the pavement of the bridge itself.
    if (r.on && r.edge.way >= Way.Pedestrian) continue;
    let any = false;
    for (let i = 0; i < r.n - 1 && !any; i++)
      any = mine((r.x[i]! + r.x[i + 1]!) / 2, (r.z[i]! + r.z[i + 1]!) / 2);
    if (!any) continue;
    const stone = isStone(r);
    const foot_ = r.edge.way >= Way.Pedestrian;
    const park = inPark(r);
    const deep = park === 'timber' ? 0.45 : THICK;
    const top =
      park === 'timber'
        ? PLANKS
        : stone
          ? COBBLE
          : r.bed
            ? (r.bed.pave ?? PAVED_RGB[Lay.Walk]!)
            : PAVED_RGB[layOf(r)]!;
    /** From the middle to the rail, on that side. */
    const rim = (side: number): number => r.half + r.walk[side > 0 ? 1 : 0];
    const fine = isFine(r);
    const [wall, dark]: [Rgb, Rgb] = stone
      ? [STONE, shade(STONE, 0.86)]
      : fine
        ? [PALE, shade(PALE, 0.8)]
        : park
          ? [park === 'iron' ? SANDSTONE : PAINTED, shade(PLANKS, 0.7)]
          : [CONCRETE, CONCRETE_DARK];
    if (fine && r.s[r.n - 1]! > 12) spans(g, lie, r, mine);
    const hung = isHung(r);
    if (hung) cables(g, lie, r, mine, hard);
    const at = (i: number, lat: number, dy: number): P3 => [
      r.x[i]! + r.ax[i]! * lat,
      r.y[i]! + dy,
      r.z[i]! + r.az[i]! * lat,
    ];
    const ground = (i: number, lat: number): number =>
      lie.height(r.x[i]! + r.ax[i]! * lat, r.z[i]! + r.az[i]! * lat);
    const out = r.half + 0.28;
    /** How high a piece stands above the ground, and whether it is open below. */
    const piece = (i: number): { high: number; open: boolean } => {
      const [mx, mz] = [(r.x[i]! + r.x[i + 1]!) / 2, (r.z[i]! + r.z[i + 1]!) / 2];
      const my = (r.y[i]! + r.y[i + 1]!) / 2;
      // Beside the old bridge stairs go down on both sides of where it lies on the ground.
      const high =
        my -
        Math.min(
          lie.height(mx, mz),
          ...(stone
            ? [out, -out].map((l) => lie.height(mx + r.ax[i]! * (l + 0.6), mz + r.az[i]! * (l + 0.6)))
            : []),
        );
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
      return { high, open: high > OPEN || bridges };
    };
    /** The wall across the end of a bank, under the deck that goes on from there. */
    const abut = (i: number, ahead: 1 | -1): void => {
      const [from, to] = [-rim(-1) - 0.28, rim(1) + 0.28];
      const n = Math.max(1, Math.round((to - from) / 2));
      for (let k = 0; k < n; k++) {
        const [u, v] = [k, k + 1].map((q) =>
          ahead > 0 ? to - ((to - from) * q) / n : from + ((to - from) * q) / n,
        );
        const foot = (lat: number): number => Math.min(ground(i, lat) - 0.6 - r.y[i]!, -0.05);
        g.quad(
          at(i, u!, foot(u!)),
          at(i, v!, foot(v!)),
          at(i, v!, -0.015),
          at(i, u!, -0.015),
          shade(wall, 0.9),
        );
      }
    };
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
      if (r.bed?.road) {
        const w = r.bed.road / 2;
        g.quad(
          at(i, -w, 0.01),
          at(i, w, 0.01),
          at(i + 1, w, 0.01),
          at(i + 1, -w, 0.01),
          PAVED_RGB[Lay.Road]!,
        );
      }
      for (const side of [-1, 1]) {
        const [a, b] = r.bed?.road ? [r.bed.road / 2, r.half] : [r.half, rim(side)];
        if (b - a < 0.3) continue;
        const up = raised(r, a + 0.01) ? KERB : 0;
        const [p, q] = side > 0 ? [i, i + 1] : [i + 1, i];
        const [hp, hq] = [up * ease(r, r.s[p]!) + 0.004, up * ease(r, r.s[q]!) + 0.004];
        const c = up ? PAVED_RGB[Lay.Walk]! : top;
        // Where another street comes in there is nothing but lanes.
        const [ux, , uz] = at(i, (side * (a + b)) / 2, 0);
        const [vx, , vz] = at(i + 1, (side * (a + b)) / 2, 0);
        const other = up ? decks.over((ux + vx) / 2, my + 0.3, (uz + vz) / 2, 0, r) : null;
        if (
          other &&
          Math.abs(other.y - my) < 0.6 &&
          !raised(other.run, Math.abs(other.lat)) &&
          other.run.on !== r
        )
          continue;
        g.quad(at(p, side * a, hp), at(p, side * b, hp), at(q, side * b, hq), at(q, side * a, hq), c);
        if (!up) continue;
        // The kerb: a face towards the lanes, and a paler strip on top.
        g.quad(at(q, side * a, 0), at(p, side * a, 0), at(p, side * a, hp), at(q, side * a, hq), EDGING);
        const e = side * (a + 0.16);
        g.quad(
          at(p, side * a, hp + 0.004),
          at(p, e, hp + 0.004),
          at(q, e, hq + 0.004),
          at(q, side * a, hq + 0.004),
          EDGING,
        );
      }
      const carried = r.edge.way === Way.Rail && !!lie.viaduct?.find(mx, mz, 1);
      if (r.edge.way === Way.Rail) track(g, close?.(mx, mz) ?? null, at, i, long);
      if (carried) continue;
      const { high, open } = piece(i);
      if (open && !stone && !r.bed && !r.on) {
        g.quad(
          at(i, rim(1) + 0.28, -deep),
          at(i, -rim(-1) - 0.28, -deep),
          at(i + 1, -rim(-1) - 0.28, -deep),
          at(i + 1, rim(1) + 0.28, -deep),
          dark,
        );
      }
      if (r.edge.way <= Way.Unclassified && !r.edge.link && r.half > 2.4) marks(paint, r, at, i, long);
      if (r.bed || r.on) continue;
      if (!open && !stone) {
        if (i === 0 ? high > 0.3 : piece(i - 1).open) abut(i, -1);
        if (i === r.n - 2 ? high > 0.3 : piece(i + 1).open) abut(i + 1, 1);
      }
      for (const side of [-1, 1]) {
        const brink = rim(side);
        const lat = side * (brink + 0.28);
        const [ex, ez] = [
          mx + ((r.ax[i]! + r.ax[i + 1]!) / 2) * side * (brink + 0.5),
          mz + ((r.az[i]! + r.az[i + 1]!) / 2) * side * (brink + 0.5),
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
          const o = decks.over(m(0, brink + 0.14), y, m(2, brink + 0.14), -0.1, r);
          if (o && o.run.edge.way <= Way.Service && Math.abs(o.y - y) < 0.75) met = true;
          if (decks.lane(m(0, brink + 0.14), y, m(2, brink + 0.14), r.edge)) met = true;
        }
        const [p, q] = side > 0 ? [i + 1, i] : [i, i + 1];
        const low = (k: number): number =>
          open ? r.y[k]! - deep : Math.min(ground(k, lat) - 0.4, r.y[k]! - 0.1);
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
        else if (!joined || (open && beside && beside.y < my + 0.05))
          face(lat, low, joined ? 0 : 0.02, open ? wall : shade(wall, 0.95));
        if (joined || met || high < 0.55) {
          if (joined && !open) continue;
          // In pieces, as it may not lie across the lanes of the street that comes in.
          const crossed = met || joined;
          const parts = crossed ? Math.max(1, Math.round(long)) : 1;
          const [a, b, c, d] = edge(at, i, side, brink, brink + 0.28);
          const mix = (u: P3, v: P3, t: number): P3 => [
            u[0] + (v[0] - u[0]) * t,
            u[1] + (v[1] - u[1]) * t,
            u[2] + (v[2] - u[2]) * t,
          ];
          for (let k = 0; k < parts; k++) {
            const [t, u] = [k / parts, (k + 1) / parts];
            const [x, y, z] = mix(mix(a, d, (t + u) / 2), mix(b, c, (t + u) / 2), 0.5);
            const o = crossed ? decks.over(x, y + 0.3, z, 0, r) : null;
            // A little below those lanes, as they may leave a slit there.
            const sunk = o && Math.abs(o.y - y) < 0.75 ? 0.03 : 0;
            const low = (v: P3): P3 => [v[0], v[1] - sunk, v[2]];
            g.quad(
              low(mix(a, d, t)),
              low(mix(b, c, t)),
              low(mix(b, c, u)),
              low(mix(a, d, u)),
              sunk ? top : wall,
            );
          }
          continue;
        }
        const tall = 0.85;
        if (fine) {
          const [a, b] = [at(p, lat, 0), at(q, lat, 0)];
          g.quad(...edge(at, i, side, brink, brink + 0.28), wall);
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
        } else if (stone) {
          face(lat, (k) => r.y[k]!, tall, wall);
          const [a, b, c, d] = edge(at, i, side, brink, brink + 0.28);
          const up = (v: P3): P3 => [v[0], v[1] + tall, v[2]];
          g.quad(up(a), up(b), up(c), up(d), shade(wall, 1.08));
          const inner = side * brink;
          const [m, n] = [at(p, inner, 0), at(q, inner, 0)];
          g.quad(m, n, up(n), up(m), shade(wall, 0.96));
        } else {
          // A curb of concrete, and the railing on it.
          const foot = raised(r, brink) ? KERB + 0.1 : 0.12;
          face(lat, (k) => r.y[k]!, foot, wall);
          g.quad(...edge((a, b) => at(a, b, foot), i, side, brink, brink + 0.28), shade(wall, 1.06));
          const inner = side * brink;
          g.quad(at(p, inner, 0), at(q, inner, 0), at(q, inner, foot), at(p, inner, foot), wall);
          const kind: Railing =
            park ??
            (r.edge.way === Way.Rail ||
            (foot_ && (decks.over(mx, my + 0.8, mz, 5, r)?.run.edge.way ?? 99) > Way.Service)
              ? 'steel'
              : r.edge.way <= Way.Trunk
                ? 'guard'
                : barred(mx, mz)
                  ? 'rails'
                  : 'yellow');
          const l = side * (brink + 0.14);
          railing(kind, at(i, l, foot), at(i + 1, l, foot), g, close?.(mx, mz) ?? null);
        }
        const [a, b] = [at(i, side * (brink + 0.14), 0), at(i + 1, side * (brink + 0.14), 0)];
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
      // A lamp now and then, on the side that has room for it.
      if (lit(r) && Math.floor(r.s[i]! / 28) !== Math.floor(r.s[i + 1]! / 28)) {
        const side = r.walk[1] >= r.walk[0] ? 1 : -1;
        if (r.walk[side > 0 ? 1 : 0] > 0.7) {
          const [x, y, z] = at(i + 1, side * (rim(side) - 0.25), KERB);
          mast(g, x, y, z, -r.ax[i + 1]! * side, -r.az[i + 1]! * side);
        }
      }
      if (r.edge.way === Way.Motorway && r.edge.oneway && !r.edge.link && !r.bed && !r.on) {
        // The ring road has its lamps in the middle, with an arm for either side. One side sees to them.
        const [tx, tz] = [r.az[i]!, -r.ax[i]!];
        if (tx * 0.83 + tz * 0.55 > 0 && Math.floor(r.s[i]! / 32) !== Math.floor(r.s[i + 1]! / 32)) {
          const [x, y, z] = at(i + 1, -rim(-1) - 0.3, 0);
          for (const s of [-1, 1]) mast(g, x, y, z, r.ax[i + 1]! * s, r.az[i + 1]! * s);
        }
        if (Math.hypot(mx - NOISE.x, mz - NOISE.z) < NOISE.far) {
          const c = NOISE.panels[Math.floor(r.s[i]! / 8) % NOISE.panels.length]!;
          const [a, b] = [at(i, rim(1) + 0.34, 0.2), at(i + 1, rim(1) + 0.34, 0.2)];
          const up = (v: P3, h: number): P3 => [v[0], v[1] + h, v[2]];
          for (const [k, tone] of [c, shade(c, 1.2), c].entries()) {
            g.quad(up(a, k * 1.1), up(b, k * 1.1), up(b, k * 1.1 + 1.1), up(a, k * 1.1 + 1.1), tone);
            g.quad(up(b, k * 1.1), up(a, k * 1.1), up(a, k * 1.1 + 1.1), up(b, k * 1.1 + 1.1), tone);
          }
          g.beam(a, up(a, 3.4), 0.09, dark);
        }
      }
      if (pier && open && !stone && !fine && !hung && !borne(r, i) && high > 3.2)
        pillars(g, lie, decks, r, i, free, hard, dark);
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
        (r.edge.way === Way.Rail && lie.viaduct?.find(x, z, 2)) ||
        Math.hypot(x - lie.nodes[node * 2]!, z - lie.nodes[node * 2 + 1]!) > 0.5
      )
        continue;
      if (r.y[end]! - lie.height(x, z) < 0.5) continue;
      const wide = r.half + Math.min(...r.walk);
      const inner = end ? end - 1 : 1;
      const [dx, dz] = [x - r.x[inner]!, z - r.z[inner]!];
      const l = Math.hypot(dx, dz) || 1;
      const [fx, fz] = [x + (dx / l) * (wide + 1), z + (dz / l) * (wide + 1)];
      // A street that was never built any further has a wall across its end.
      if (
        r.edge.way <= Way.Service &&
        r.y[end]! - lie.height(fx, fz) > 1.5 &&
        !lie.edges.some((e) => e !== r.edge && (e.a === node || e.b === node))
      ) {
        const [ox, oz] = [x + (dx / l) * 0.16, z + (dz / l) * 0.16];
        const angle = Math.atan2(dx, -dz);
        const out = rim(1) + 0.28;
        g.at = frame(ox, r.y[end]! - THICK, oz, angle);
        g.box(-out, 0, -0.15, out, THICK + 0.95, 0.15, CONCRETE);
        g.reset();
        hard.push(ox, oz, out, 0.15, angle, r.y[end]! - THICK, r.y[end]! + 1, 0);
        continue;
      }
      // On a slope it slopes as well, or half of it would stand out like a plate.
      const rise = (r.y[end]! - r.y[inner]!) / l;
      const rim_ = (k: number, down: number): P3 => {
        const a = (k / 14) * Math.PI * 2;
        const [px, pz] = [Math.cos(a) * wide, Math.sin(a) * wide];
        const y = r.y[end]! + ((px * dx + pz * dz) / l) * rise - down;
        return [x + px, y, z + pz];
      };
      const middle: P3 = [x, r.y[end]! - 0.012, z];
      for (let k = 0; k < 14; k++) {
        g.quad(rim_(k + 1, 0.012), rim_(k, 0.012), middle, middle, top);
        g.quad(rim_(k + 1, THICK), rim_(k, THICK), rim_(k, 0.012), rim_(k + 1, 0.012), dark);
      }
    }
  }
  return {
    mesh: g.empty ? null : strip(g.build()),
    paint: paint.empty ? null : strip(paint.build()),
    hard,
  };
}

const EDGING = rgb(0xcfc9bb);

const CABLE = rgb(0x4d5358);

/** Two gates of steel with cables over them, from which a footbridge hangs. */
function cables(
  g: GeoBuilder,
  lie: Lie,
  r: Run,
  mine: (x: number, z: number) => boolean,
  hard: number[],
): void {
  const all = r.s[r.n - 1]!;
  const out = r.half + 0.55;
  const spot = (s: number, lat: number, up: number): P3 => {
    let i = 0;
    while (i < r.n - 2 && r.s[i + 1]! < s) i++;
    const t = (s - r.s[i]!) / (r.s[i + 1]! - r.s[i]! || 1);
    const m = (l: Float32Array | Float64Array | number[]): number => l[i]! + (l[i + 1]! - l[i]!) * t;
    return [m(r.x) + m(r.ax) * lat, m(r.y) + up, m(r.z) + m(r.az) * lat];
  };
  const gates = [all * 0.2, all * 0.8] as const;
  const tall = all * 0.085;
  /** How high the cable hangs over the deck. */
  const over = (s: number): number => {
    if (s < gates[0]) return 0.4 + (tall - 0.4) * (s / gates[0]);
    if (s > gates[1]) return 0.4 + (tall - 0.4) * ((all - s) / (all - gates[1]));
    const t = (s - all / 2) / (all / 2 - gates[0]);
    return 1.3 + (tall - 1.3) * t * t;
  };
  const step = 2.4;
  const n = Math.ceil(all / step);
  for (const side of [-1, 1]) {
    for (let k = 0; k < n; k++) {
      const [a, b] = [(all * k) / n, (all * (k + 1)) / n];
      const [p, q] = [spot(a, side * out, over(a)), spot(b, side * out, over(b))];
      if (!mine((p[0] + q[0]) / 2, (p[2] + q[2]) / 2)) continue;
      g.beam(p, q, 0.055, CABLE);
      if (k) g.beam(spot(a, side * out, -0.3), p, 0.022, CABLE);
    }
    for (const s of gates) {
      const [x, y, z] = spot(s, side * out, 0);
      if (!mine(x, z)) continue;
      const foot = lie.height(x, z) - 2;
      g.cylinder(x, foot, z, 0.36, y + tall + 0.3, 0.26, 8, PALE);
      hard.push(x, z, 0.36, 0.36, 0, foot, y + tall, 0);
    }
  }
  for (const s of gates) {
    const [x, , z] = spot(s, 0, 0);
    if (!mine(x, z)) continue;
    for (const up of [tall * 0.62, tall]) g.beam(spot(s, -out, up), spot(s, out, up), 0.2, PALE);
  }
}

const lit = (r: Run): boolean => r.edge.way > Way.Trunk && r.edge.way <= Way.Tertiary && !r.edge.link;

const SLEEPER = rgb(0x6d5f52);
const IRON = rgb(0x8d8f92);

/** Two rails, their sleepers, and the wire above them. */
function track(
  g: GeoBuilder,
  near: GeoBuilder | null,
  at: (i: number, lat: number, dy: number) => P3,
  i: number,
  long: number,
): void {
  for (const lat of [-0.75, 0.75]) g.beam(at(i, lat, 0.13), at(i + 1, lat, 0.13), 0.05, IRON);
  if (!near) return;
  near.beam(at(i, 0, 5.45), at(i + 1, 0, 5.45), 0.014, SLEEPER);
  const n = Math.max(1, Math.round(long / 0.9));
  const mix = (t: number, lat: number): P3 => {
    const [a, b] = [at(i, lat, 0.05), at(i + 1, lat, 0.05)];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };
  for (let k = 0; k < n; k++) near.beam(mix((k + 0.5) / n, -1.2), mix((k + 0.5) / n, 1.2), 0.07, SLEEPER);
}

/** Lines between the lanes, as they are on the street before and after. */
function marks(
  paint: GeoBuilder,
  r: Run,
  at: (i: number, lat: number, dy: number) => P3,
  i: number,
  long: number,
): void {
  const strip = (t0: number, t1: number, lat: number, half: number): void => {
    const m = (t: number, l: number): P3 => {
      const [a, b] = [at(i, l, 0.03), at(i + 1, l, 0.03)];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    };
    paint.quad(m(t0, lat - half), m(t0, lat + half), m(t1, lat + half), m(t1, lat - half), LINE);
  };
  const dashes = (lat: number): void => {
    // Counted from where the bridge begins, so that they go on from piece to piece.
    const [from, to] = [r.s[i]!, r.s[i + 1]!];
    for (let s = Math.floor(from / 7.5) * 7.5 + 1; s < to; s += 7.5) {
      const [a, b] = [Math.max(s, from), Math.min(s + 3, to)];
      if (b > a) strip((a - from) / long, (b - from) / long, lat, 0.07);
    }
  };
  const wide = r.on?.bed?.road ? r.on.bed.road / 2 : r.half;
  const [there, back] = r.edge.lanes;
  const all = Math.max(there + back, wide > 6 ? 4 : 1);
  const lane = (wide * 2) / all;
  for (let k = 1; k < all; k++) {
    const middle = !r.edge.oneway && k === (all === there + back ? back : Math.round(all / 2));
    const lat = -wide + k * lane;
    if (middle && all > 2) for (const e of [-0.12, 0.12]) strip(0, 1, lat + e, 0.05);
    else dashes(lat);
  }
  if (r.edge.way <= Way.Tertiary) for (const e of [-1, 1]) strip(0, 1, e * (wide - 0.28), 0.06);
}

/** One of the great bridges: its faces, its piers in the river, and rails and lamps along both sides. */
function great(
  g: GeoBuilder,
  lie: Lie,
  r: Run,
  b: Great,
  mine: (x: number, z: number) => boolean,
  hard: number[],
  close: ((x: number, z: number) => GeoBuilder) | null,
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
    // On the banks the walls go down into the ground, wherever across the bridge it lies lowest.
    if (s <= from || s >= to)
      return Math.min(p.low - 0.4, at(s, half + 0.4).low - 0.4, at(s, -half - 0.4).low - 0.4, p.y - 0.9);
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
      const [l, m, dl, dm] = side > 0 ? [p, q, d0, d1] : [q, p, d1, d0];
      g.quad([l.x, dl, l.z], [m.x, dm, m.z], [m.x, m.y, m.z], [l.x, l.y, l.z], shade(b.c, 0.86), b.c);
      // A ledge that throws a line of shadow, and the rail on it.
      const [p2, q2] = [at(s0, side * (half + 0.3)), at(s1, side * (half + 0.3))];
      const [l2, m2] = side > 0 ? [p2, q2] : [q2, p2];
      const [i2, j2] =
        side > 0 ? [at(s0, half - 0.35), at(s1, half - 0.35)] : [at(s1, -half + 0.35), at(s0, -half + 0.35)];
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
  // The two ends are walls too, or one could look into the bridge where the ground beside it falls away.
  for (const s of [0, all]) {
    const p = at(s, 0);
    if (!mine(p.x, p.z)) continue;
    const [l, m] = s === 0 ? [at(s, half), at(s, -half)] : [at(s, -half), at(s, half)];
    const low = Math.min(under(s), l.low - 0.4, m.low - 0.4);
    g.quad([m.x, low, m.z], [l.x, low, l.z], [l.x, l.y, l.z], [m.x, m.y, m.z], shade(b.c, 0.86), b.c);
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
  // The rail goes on evenly, whatever is below it.
  const rows = Math.max(1, Math.round(all / 6));
  for (let k = 0; k < rows; k++)
    for (const side of [-1, 1]) {
      const [p, q] = [at((all * k) / rows, side * half), at((all * (k + 1)) / rows, side * half)];
      const [x, z] = [(p.x + q.x) / 2, (p.z + q.z) / 2];
      if (mine(x, z))
        railing(b.rail, [p.x, p.y + 0.14, p.z], [q.x, q.y + 0.14, q.z], g, close?.(x, z) ?? null);
    }
  for (let s = 4; s < all - 2; s += b.lamps)
    for (const side of [-1, 1]) {
      const p = at(s, side * (half - (b.rail === 'yellow' ? 0.7 : 0)));
      if (!mine(p.x, p.z)) continue;
      if (b.rail === 'yellow') {
        const q = at(s, side * (half - 1.7));
        mast(g, p.x, p.y, p.z, q.x - p.x, q.z - p.z);
      } else lanterns(g, p.x, p.y + 0.1, p.z, b.rail === 'black');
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
    for (const lat of [-r.half * 0.8, 0, r.half * 0.8]) {
      // How far it comes down at both its ends. What the ground does in between is no matter.
      const [f0, f1] = [s0, s1].map((s) => {
        const deck = at(s, lat, (d) => d)[1];
        return Math.max(at(s, lat, (_, ground) => ground)[1] - 0.5 - deck, -THICK - 4.85);
      }) as [number, number];
      for (let j = 0; j < steps; j++) {
        const rib = (m: number): P3 => {
          const u = (m / steps) * 2 - 1;
          return at(s0 + ((s1 - s0) * m) / steps, lat, (deck) => {
            const crown = deck - THICK - 0.25;
            const foot = Math.min(crown, deck + f0 + (f1 - f0) * (m / steps));
            return foot + (crown - foot) * (1 - u * u);
          });
        };
        const [a, b] = [rib(j), rib(j + 1)];
        if (!mine((a[0] + b[0]) / 2, (a[2] + b[2]) / 2)) continue;
        g.beam(a, b, 0.34, shade(PALE, 0.93));
      }
    }
    // One between any two arches, and where the ways round the middle of a bridge part and meet.
    for (const s of n > 1 ? (k ? [s0] : []) : [s0, s1]) {
      const p = at(s, 0, (_, ground) => ground - 1);
      const q = at(s, 0, (deck) => deck - THICK);
      if (!mine(p[0], p[2]) || q[1] - p[1] < 4.5) continue;
      const e = at(s, 1, (deck) => deck);
      g.at = frame(p[0], 0, p[2], Math.atan2(e[2] - p[2], e[0] - p[0]));
      g.box(-r.half - 0.5, p[1], -1, r.half + 0.5, q[1] - 3.6, 1, PALE);
      g.box(-r.half, q[1] - 3.6, -0.6, r.half, q[1], 0.6, shade(PALE, 0.95));
      g.reset();
    }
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
  decks: Decks,
  r: Run,
  i: number,
  free: (x: number, z: number) => boolean,
  hard: number[],
  c: Rgb,
): void {
  const angle = Math.atan2(r.az[i]!, r.ax[i]!);
  const lats = r.half + Math.max(...r.walk) > 6 ? [-r.half * 0.55, r.half * 0.55] : [0];
  const w = Math.min(0.7, r.half * 0.35);
  const spot = (l: number): readonly [number, number] => [r.x[i]! + r.ax[i]! * l, r.z[i]! + r.az[i]! * l];
  /** Whether it would stand in the lanes of another deck further down. */
  const pierces = (l: number): boolean => {
    const [x, z] = spot(l);
    const o = decks.over(x, r.y[i]! - THICK - REACH - 0.6, z, w + 0.3, r);
    return !!o && o.run.edge.way <= Way.Service && o.y > lie.height(x, z) + 0.5;
  };
  // Where one deck runs above another, it stands on two legs beside that.
  if (lats.some(pierces))
    for (const [k, side] of [-1, 1].entries()) {
      let l = r.half * 0.55;
      while (l < r.half + 9 && pierces(side * l)) l += 0.5;
      if (l >= r.half + 9) return;
      lats[k] = side * l;
    }
  const spots = lats.map(spot);
  if (!spots.every(([x, z]) => free(x, z))) return;
  for (const [x, z] of spots) {
    const low = lie.height(x, z);
    g.cylinder(x, low - 1, z, w, r.y[i]! - THICK - 0.6, w, 12, c, { cap: false });
    hard.push(x, z, w, w, 0, low - 2, r.y[i]! - THICK, 0);
  }
  g.at = frame(r.x[i]!, r.y[i]! - THICK - 0.7, r.z[i]!, angle);
  const out = Math.max(r.half * 0.9, ...lats.map((l) => Math.abs(l) + w));
  g.box(-out, 0, -w, out, 0.72, w, c, { bottom: true });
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
    const [l, m] = side > 0 ? [p, q] : [q, p];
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
      g.quad(
        [p.x, p.low, p.z],
        [n.x, p.low, n.z],
        [o.x, q.low, o.z],
        [q.x, q.low, q.z],
        Math.abs(a / all - 0.5) > 0.34 ? shade(LINING, 0.75) : shade(c, 0.6),
      );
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
