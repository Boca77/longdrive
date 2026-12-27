/**
 * The fronts of ordinary houses in San Francisco: bays that stand out over the pavement, a cornice, a garage beside the
 * steps, and fire escapes on larger ones. Which wall looks at a street, how wide and how high it is comes from the map;
 * which of them have bays is made up, for nobody has written that down.
 */
import { hash2 } from '../core/math';
import { blend, frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { rod } from './kit';
import type { Lie } from './lie';
import { type Plot, shelf, walls } from './raise';
import { type House, Kind } from './tile';

type Wall = ReturnType<typeof walls>[number];
type Piece = readonly [ax: number, az: number, bx: number, bz: number, half: number];

const CELL = 32;
/** Paths and anything smaller have no fronts. */
const LAST = 8;
let known: { lie: Lie; cells: Map<number, Piece[]> } | null = null;

/** The streets, in squares, made once for each city. */
function streets(lie: Lie): Map<number, Piece[]> {
  if (known?.lie === lie) return known.cells;
  const cells = new Map<number, Piece[]>();
  for (const e of lie.edges) {
    if (e.way > LAST || e.deck) continue;
    for (let i = 2; i < e.line.length; i += 2) {
      const [ax, az, bx, bz] = [e.line[i - 2]!, e.line[i - 1]!, e.line[i]!, e.line[i + 1]!];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / CELL));
      const at = (t: number): [number, number] => [ax + (bx - ax) * t, az + (bz - az) * t];
      for (let k = 0; k < n; k++) {
        const [p, q] = [at(k / n), at((k + 1) / n)];
        const key = Math.floor((p[0] + q[0]) / 2 / CELL) * 4096 + Math.floor((p[1] + q[1]) / 2 / CELL);
        const piece: Piece = [...p, ...q, e.width / 2];
        const list = cells.get(key);
        if (list) list.push(piece);
        else cells.set(key, [piece]);
      }
    }
  }
  known = { lie, cells };
  return cells;
}

/** Whether a wall looks at a street, with nothing but the pavement between them. */
export function fronts(lie: Lie, w: Wall): boolean {
  const cells = streets(lie);
  const [x, z] = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
  const [ci, cj] = [Math.floor(x / CELL), Math.floor(z / CELL)];
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (const [ax, az, bx, bz, half] of cells.get((ci + i) * 4096 + cj + j) ?? []) {
        const [dx, dz] = [bx - ax, bz - az];
        const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        const [vx, vz] = [ax + dx * t - x, az + dz * t - z];
        const far = Math.hypot(vx, vz);
        if (far < half + 9 && vx * w.n[0] + vz * w.n[1] > far * 0.9) return true;
      }
  return false;
}

interface Dressed {
  foot: number;
  storey: number;
  wall: Rgb;
  shops: boolean;
}

const WHITE = rgb(0xece8de);
const GLASS = rgb(0x4a5a62);
const IRON = rgb(0x2d2f31);
const GARAGE = [0xe6e2d8, 0x8a6a4c, 0xcfcabf, 0x6f7a7d, 0xd9d2c0].map(rgb);
const DOOR = [0x5a2f28, 0x2f4a3c, 0x27364a, 0x6b4a32, 0x1f2326].map(rgb);

/** A sash window with its frame, on a face from `a` to `b` in the plan. */
function sash(g: GeoBuilder, a: [number, number], b: [number, number], y0: number, y1: number, trim: Rgb) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [nx, nz] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  const at = (t: number, y: number, out: number): P3 => [
    a[0] + (b[0] - a[0]) * t + nx * -out,
    y,
    a[1] + (b[1] - a[1]) * t + nz * -out,
  ];
  // Outwards is to the left of the way from a to b, as z points out of the wall.
  const pane = (t0: number, t1: number, h0: number, h1: number, out: number, c: Rgb): void =>
    g.quad(at(t0, h0, -out), at(t1, h0, -out), at(t1, h1, -out), at(t0, h1, -out), c);
  const e = Math.min(0.24, 0.16 / l + 0.1);
  pane(e - 0.09 / l, 1 - e + 0.09 / l, y0 - 0.1, y1 + 0.14, 0.03, trim);
  pane(e, 1 - e, y0, y1, 0.05, GLASS);
  pane(e, 1 - e, (y0 + y1) / 2 - 0.035, (y0 + y1) / 2 + 0.035, 0.07, trim);
}

/** One bay from the first floor to the eaves. */
function bay(
  g: GeoBuilder,
  m: number,
  wide: number,
  y0: number,
  floors: number,
  step: number,
  c: Rgb,
  trim: Rgb,
) {
  const deep = 0.85;
  const [o, i] = [wide / 2, wide / 2 - 0.62];
  const plan: [number, number][] = [
    [m - o, 0],
    [m - i, deep],
    [m + i, deep],
    [m + o, 0],
  ];
  const top = y0 + floors * step;
  for (let k = 0; k < 3; k++) {
    const [a, b] = [plan[k]!, plan[k + 1]!];
    const tone = k === 1 ? c : shade(c, 0.9);
    g.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], top, b[1]], [a[0], top, a[1]], tone);
    for (let f = 0; f < floors; f++) sash(g, a, b, y0 + f * step + 0.75, y0 + (f + 1) * step - 0.45, trim);
  }
  g.quad([m - o, y0, 0], [m + o, y0, 0], [m + i, y0, deep], [m - i, y0, deep], shade(c, 0.6));
  g.quad([m - i, top, deep], [m + i, top, deep], [m + o, top, 0], [m - o, top, 0], shade(c, 0.8));
  for (let f = 0; f <= floors; f++) {
    const y = y0 + f * step;
    g.box(m - i - 0.06, y - 0.1, deep - 0.1, m + i + 0.06, y + 0.1, deep + 0.07, trim, { bottom: true });
  }
}

/** Landings of iron at each floor, with ladders from one to the next. */
function escape(g: GeoBuilder, u: number, y0: number, floors: number, step: number): void {
  const [w, d] = [1.7, 1];
  for (let f = 0; f < floors; f++) {
    const y = y0 + f * step;
    g.box(u - w, y - 0.05, 0, u + w, y, d, IRON, { bottom: true });
    for (const h of [0.5, 1]) {
      rod(g, [u - w, y + h, d], [u + w, y + h, d], 0.025, IRON);
      for (const e of [-w, w]) rod(g, [u + e, y + h, 0], [u + e, y + h, d], 0.025, IRON);
    }
    for (const e of [-w, 0, w]) rod(g, [u + e, y, d], [u + e, y + 1, d], 0.025, IRON);
    if (f + 1 < floors)
      for (const o of [0.35, 0.75]) rod(g, [u - 1.2, y, o], [u + 1.1, y + step, o], 0.035, IRON);
  }
}

/** Puts the front on every wall of a house that looks at a street. */
export function bayfront(
  g: GeoBuilder,
  lie: Lie,
  h: House,
  p: Plot,
  some: (n: number) => number,
  { foot, storey, wall, shops }: Dressed,
): void {
  const home = h.kind === Kind.House || h.kind === Kind.Flats;
  if (!home && !(h.kind === Kind.Shop && p.top - p.low > 6)) return;
  const all = p.top - foot;
  if (all < 5) return;
  const c = shade(wall, 0.94 + 0.1 * hash2(h.seed, 9, 3));
  const trim = blend(wall, WHITE, 0.8);
  const shop = shops ? Math.min(3.5, all) : 0;
  const n = Math.max(1, Math.round((all - shop) / storey));
  const step = (all - shop) / n;
  const low = all < 19;
  for (const w of walls(p.rings)) {
    if (w.long < 4.4 || !fronts(lie, w)) continue;
    const [x, z] = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
    g.at = frame(x, 0, z, Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]));
    const half = w.long / 2;
    // The cornice, on small brackets.
    shelf(g, -half, p.top - 0.15, half, p.top + 0.5, low ? 0.55 : 0.8, trim);
    if (low)
      for (let u = -half + 0.4; u < half - 0.2; u += 0.8)
        shelf(g, u - 0.07, p.top - 0.5, u + 0.07, p.top - 0.15, 0.4, trim);
    const first = foot + (shop || step);
    const floors = shop ? n : n - 1;
    if (low && floors > 0 && some(50) < 0.74) {
      const count = Math.max(1, Math.round(w.long / 6.4));
      const every = w.long / count;
      const wide = Math.min(2.9, every - 1);
      if (wide > 1.7)
        for (let k = 0; k < count; k++) {
          // A single bay is on one side, over the garage, and the steps on the other.
          const off = count === 1 ? (some(51) < 0.5 ? -1 : 1) * Math.max(0, half - wide / 2 - 0.5) : 0;
          bay(g, -half + (k + 0.5) * every + off, wide, first, floors, step, c, trim);
        }
    } else if (!low && h.kind === Kind.Flats && some(52) < 0.5 && w.long > 9)
      escape(g, (some(53) - 0.5) * (w.long - 5), first, floors - 1, step);
    if (shop) continue;
    // The ground is higher at one end of the wall than at the other: each door stands on what is before it.
    const ground = (u: number): number => {
      const d = (u + half) / w.long;
      return (
        lie.height(w.a[0] + (w.b[0] - w.a[0]) * d + w.n[0], w.a[1] + (w.b[1] - w.a[1]) * d + w.n[1]) + 0.05
      );
    };
    const side = some(51) < 0.5 ? -1 : 1;
    const door = side * -(half - 1.1);
    if (low && w.long > 5.2) {
      const u = side * (half - 1.9);
      const y = ground(u);
      if (y + 2.3 < first) {
        const tone = GARAGE[Math.floor(some(54) * GARAGE.length)]!;
        shelf(g, u - 1.4, y - 0.4, u + 1.4, y + 2.25, 0.08, trim);
        for (let k = 0; k < 4; k++)
          shelf(g, u - 1.27, y + k * 0.53, u + 1.27, y + k * 0.53 + 0.49, 0.12, tone);
      }
    }
    const y = Math.min(ground(door) + (low ? 0.5 : 0.1), first - 2.4);
    shelf(g, door - 0.7, y - 0.05, door + 0.7, y + 2.35, 0.07, trim);
    shelf(g, door - 0.5, y, door + 0.5, y + 2.1, 0.11, DOOR[Math.floor(some(55) * DOOR.length)]!);
    if (low)
      for (let k = 0; k < 3; k++)
        shelf(g, door - 0.75, y - 1, door + 0.75, y - k * 0.17, 0.35 * (k + 1), rgb(0xb5afa5));
  }
  g.reset();
}
