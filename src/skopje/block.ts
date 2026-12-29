/**
 * Flats and shops that nobody has written down, as they look from close by. From afar their walls are sheets that a
 * shader paints windows on, see `put` in `raise.ts`. Near the car those sheets are taken away, and the same walls stand
 * there with holes in them: windows lie as deep as a hand is long, in frames, behind sills and shutters, there is a door
 * behind every balcony, and shops and stairs are set back from the street.
 *
 * Every window is where the shader has it, in the same colours and with the same lamp on behind it, so that nothing
 * jumps as one gets near. What stands on the walls, and who has which shop, is made up.
 */
import { hash2 } from '../core/math';
import { BAYS, BLANK, OPEN } from '../render/city/facade';
import { blend, type Frame, frame, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';
import { balcony, LEAN, railOf } from './balcony';
import { bannerOn } from './banner';
import { cooler, dish, houseLuck, luckOf, ownOf, plumbed } from './fittings';
import type { Lie } from './lie';
import { type Built, builtOf, holder, measure, opens, pick, type Plot, walls, type Yard } from './raise';
import { halfOf, surround } from './relief';
import { shops, trades } from './shopfront';
import { type House, Kind, Roof, type Tile } from './tile';
import { block, cloth, face, pane, sheet, under, type Wall } from './walling';
import { roofed } from './rooftop';

const hues = (...list: number[]): Rgb[] => list.map(rgb);
const CREAM = rgb(0xe9dfcd);
const STONE = rgb(0xc0b9ac);
const PAVING = rgb(0xa9a49b);
const ZINC = rgb(0xa3a7a7);
const METAL = rgb(0xb9bcbb);
const IRON = rgb(0x5d5a5c);
const BLACK = rgb(0x37393b);
const WHITE = rgb(0xecebe5);
const WOOD = rgb(0x6b4630);
const DARK = rgb(0x3a3d3f);
const LAMP = rgb(0xffe9c4);
const CLAY = rgb(0x9c6248);
/**
 * What people have hung out and put up. None is a plain green: the material of the walls takes that for leaves, see
 * `ROOFS` in `materials.ts`.
 */
const AWNINGS = hues(0xb5452f, 0xd19a3e, 0x3f7f86, 0x9c3530, 0x4a6f94, 0xe6dcc6);
const CLOTHES = hues(0xe9e6df, 0x4a7396, 0xa83a35, 0x5a5e66, 0xd9c7a0, 0x8b6f8f, 0x39424e, 0xc98aa0);
const JUNK = hues(0xd8d2c4, 0x7a5236, 0x8c9092, 0xb08f62);
const LEAVES = hues(0x5a7a38, 0x4d6b2f, 0x668040);
const BLOOMS = hues(0xc8372f, 0xd9688a, 0xe6b83c, 0xefe9e0);

/** How far the glass lies in, and how far balconies stand out. */
const DEEP = 0.18;
const OUT = 1.15;
/** Bottom and top of a window in its storey, of a small one and of those on the stairs, as the shader has them. */
const SILL = 0.32;
const HEAD = 0.82;
const HIGH_SILL = 0.52;
/** So many storeys are close enough to the street for seams, handles and the ends of sills to be seen. */
const NEAR = 3;
/** Half as wide as the way in. */
const GATE = 1.35;

/** Whatever one wall has to know of its house. */
interface Side {
  y: Yard;
  g: GeoBuilder;
  here: Frame;
  b: Built;
  h: House;
  w: Wall;
  k: number;
  /** How many bays there are, and how wide one is. */
  n: number;
  bay: number;
  /** Bays with the stairs behind them. */
  stairs: ReadonlySet<number>;
  some: (a: number, b: number) => number;
}

/** An opening within a storey, measured from its floor, and into how many panes it is divided. */
interface Hole {
  u0: number;
  u1: number;
  y0: number;
  y1: number;
  panes: number;
  door?: boolean;
  /** Which bay it is in. */
  i: number;
  /** Where the bars of a ribbon of windows are, which goes on beyond its ends. */
  bars?: number[];
}

/** Stands the near side of every such house of a square where it belongs. */
export function closeUp(lie: Lie, tile: Tile, near: (x: number, z: number) => Yard): void {
  // Some turn out to belong to the bazaar once they are measured.
  const list = tile.houses.map((h) => ({ h, p: measure(lie, h) })).filter(({ h }) => opens(h));
  if (!list.length) return;
  const beside = neighbours(tile.houses);
  for (const { h, p } of list) house(near(p.x, p.z), tile, h, p, beside(h));
}

/** For a house, whether another one stands right in front of a place, so that nobody sees the wall there. */
function neighbours(houses: readonly House[]): (h: House) => (x: number, z: number) => boolean {
  const all = houses.map((h) => {
    const r = h.rings[0]!;
    let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < r.length; i += 2) {
      [x0, x1] = [Math.min(x0, r[i]!), Math.max(x1, r[i]!)];
      [z0, z1] = [Math.min(z0, r[i + 1]!), Math.max(z1, r[i + 1]!)];
    }
    return { h, r, x0, z0, x1, z1 };
  });
  return (h) => {
    const me = all.find((o) => o.h === h)!;
    const close = all.filter(
      (o) =>
        o !== me &&
        // One that is lower leaves the upper floors in view.
        o.h.top > h.top - 1.5 &&
        o.h.kind < Kind.Tunnel &&
        o.h.kind !== Kind.Canopy &&
        o.x0 < me.x1 + 1 &&
        o.x1 > me.x0 - 1 &&
        o.z0 < me.z1 + 1 &&
        o.z1 > me.z0 - 1,
    );
    return (x, z) =>
      close.some(({ r }) => {
        let odd = false;
        for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
          const [ax, az, bx, bz] = [r[i]!, r[i + 1]!, r[j]!, r[j + 1]!];
          if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd;
        }
        return odd;
      });
  };
}

function house(y: Yard, tile: Tile, h: House, p: Plot, taken: (x: number, z: number) => boolean): void {
  const b = builtOf(h, p);
  const g = y.solid;
  const homes = h.kind === Kind.Flats;
  const sides = walls(p.rings);
  const hidden = bannerOn(h, p, tile.houses);
  const open = sides.map(({ a, b: e, n }) =>
    [0.1, 0.5, 0.9].some(
      (t) => !taken(a[0] + (e[0] - a[0]) * t + n[0] * 0.7, a[1] + (e[1] - a[1]) * t + n[1] * 0.7),
    ),
  );
  // The doors are on the longest sides, one to each staircase, as they are from afar.
  const gates = homes
    ? sides
        .map((w, k) => ({ w, k }))
        .filter(({ w, k }) => w.long > 9 && open[k])
        .sort((s, t) => t.w.long - s.w.long)
        .slice(0, b.shop ? 1 : 2)
        .map(({ k }) => k)
    : [];
  const up: { x: number; z: number; n: Wall['n'] }[] = [];
  sides.forEach((w, k) => {
    const n = Math.max(1, Math.round(w.long / BAYS[b.style]!));
    const bay = w.long / n;
    if (w.long < 1.8 || !open[k]) return asFromAfar(y, w, b);
    const stairs = new Set<number>();
    if (gates.includes(k)) {
      const many = Math.max(1, Math.round(w.long / 19));
      for (let i = 0; i < many; i++) stairs.add(Math.min(n - 1, Math.floor(((i + 0.5) / many) * n)));
      if (k === gates[0])
        for (const i of stairs) {
          const t = (i + 0.5) / n;
          up.push({ x: w.a[0] + (w.b[0] - w.a[0]) * t, z: w.a[1] + (w.b[1] - w.a[1]) * t, n: w.n });
        }
    }
    face(g, w, b.foot);
    const some = (a: number, c: number): number =>
      hash2(h.seed * 11 + a * 3 + k * 101, c * 7 + Math.round(p.x), 57);
    const s: Side = { y, g, here: g.at, b, h, w, k, n, bay, stairs, some };
    const doors = [...stairs].map((i) => (i + 0.5) * bay - w.long / 2);
    if (b.shop)
      shops(
        y,
        g.at,
        b,
        h,
        w,
        doors.map((u) => [u - GATE, u + GATE]),
        trades(tile, w),
      );
    for (const u of doors) entrance(s, u);
    if (b.floors) {
      const out = homes && k !== hidden ? balconies(s) : new Map<number, Out>();
      for (let f = 0; f < b.floors; f++) storey(s, f, out, k === hidden);
    }
    if (w.long >= 5) {
      const foot = b.shop + (b.foot - p.low > 0.3 ? b.foot - p.low : 0);
      face(g, w, b.foot + b.shop);
      plumbed(
        g,
        {
          ...{
            long: w.long,
            foot,
            top: b.top - b.foot - b.shop,
            floors: Math.max(1, b.floors),
            step: b.step || 3,
          },
          ...{ style: b.style, seed: h.seed + Math.round(p.x), k, own: h.seed, wall: b.wall, gates: doors },
        },
        homes ? 1 : 0.5,
      );
    }
    g.reset();
  });
  if (homes && h.roof === Roof.Flat && p.wide > 4) roofed(g, p, up, holder(p), b.wall, h.seed);
}

/** A wall that nobody gets to see, or that is too narrow for a window. */
function asFromAfar(y: Yard, w: Wall, b: Built): void {
  const at = ([x, z]: [number, number], v: number): { p: P3; n: P3 } => ({
    p: [x, v, z],
    n: [w.n[0], 0, w.n[1]],
  });
  const here = frame(0, 0, 0);
  for (const [y0, y1, f0, f1, style, seed, c] of b.sheets) {
    const own = w.long < 1.8 ? BLANK : style;
    y.panes.band(here, [at(w.a, y0), at(w.b, y0)], [at(w.a, y1), at(w.b, y1)], f0, f1, own, seed, c);
  }
}

// --- Walls and windows ------------------------------------------------------------------------

/** One storey of a wall: what is left of it between the holes, and what is in those. */
function storey(s: Side, f: number, out: ReadonlyMap<number, Out>, bare: boolean): void {
  const { y, g, here, b, w, n, bay, stairs } = s;
  const { step, style } = b;
  const base = b.shop + f * step;
  const half = w.long / 2;
  const c = f ? b.wall : b.low;
  const end = f || b.floors === 1 ? 1 + b.floors : 2;
  const holes: Hole[] = [];
  const steps: Hole[] = [];
  const wide = halfOf(houseLuck(b.seed));
  for (let i = 0; i < n; i++) {
    const mid = (i + 0.5) * bay - half;
    const bars = style < 3 ? undefined : [mid - bay / 4, mid + bay / 4];
    if (stairs.has(i)) {
      const e = Math.min(0.8, bay * 0.3);
      // Without shops the way in is where the lowest of these would be.
      if (f || b.shop) steps.push({ u0: mid - e, u1: mid + e, y0: 0.3 * step, y1: 0.85 * step, panes: 4, i });
      continue;
    }
    const o = out.get(i);
    const small = style < 3 && !o && luckOf(i * 1.7, ownOf(b.seed) * 3.1) < 0.14;
    const e = small ? 0.11 * bay : style < 3 ? wide * bay : bay / 2;
    const [u0, u1] = [
      style < 3 ? mid - e : Math.max(mid - e, -half + 0.16),
      style < 3 ? mid + e : Math.min(mid + e, half - 0.16),
    ];
    const [y0, y1] = [(small ? HIGH_SILL : style < 3 ? SILL : 0.3) * step, (style < 3 ? HEAD : 0.84) * step];
    if (o?.door === i && f >= o.from) {
      // The door is at one end of the window, and reaches down to the floor.
      const d = u1 - u0 < 1.45 ? u1 : u0 + Math.min(0.92, (u1 - u0) * 0.6);
      holes.push({ u0, u1: d, y0: 0.03, y1, panes: 1, door: true, i });
      if (d < u1) holes.push({ u0: d, u1, y0, y1, panes: 1, i, bars: bars?.filter((u) => u > d + 0.3) });
    } else holes.push({ u0, u1, y0, y1, panes: small ? 1 : 2, i, bars });
  }
  // The wall, in rows from one sill or lintel to the next.
  const rows = [...new Set([0, ...holes.flatMap((o) => [o.y0, o.y1]), step])].sort((p, q) => p - q);
  const size = [bay, step, end] as const;
  const spot = (u: number, v: number): { p: P3; n: P3 } => ({ p: [u, v, 0], n: [0, 0, 1] });
  const columns = [...stairs].sort((p, q) => p - q);
  for (let r = 1; r < rows.length; r++) {
    const [lo, hi] = [rows[r - 1]!, rows[r]!];
    if (hi - lo < 0.005) continue;
    const gone: (readonly [number, number])[] = [
      ...holes.filter((o) => o.y0 < hi - 0.003 && o.y1 > lo + 0.003).map((o) => [o.u0, o.u1] as const),
      ...columns.map((i) => [i * bay - half, (i + 1) * bay - half] as const),
    ].sort((p, q) => p[0] - q[0]);
    let from = -half;
    for (const [a, e] of [...gone, [half, half] as const]) {
      if (a - from > 0.01) {
        const [v0, v1] = [f + 1 + lo / step, f + 1 + hi / step];
        // Beside a ribbon of windows the shader has nothing but more of them.
        if (style === 3 && lo >= 0.29 * step && hi <= 0.85 * step)
          block(g, from, base + lo, a, base + hi, -DEEP, 0, c);
        else
          y.panes.piece(
            here,
            [spot(from, base + lo), spot(a, base + lo)],
            base + hi,
            [from / bay + n / 2, a / bay + n / 2],
            [v0, v1],
            size,
            style,
            b.made,
            c,
          );
      }
      from = Math.max(from, e);
    }
  }
  for (const i of columns)
    well(
      s,
      f,
      i,
      steps.find((o) => o.i === i),
      base,
      c,
    );
  for (const o of holes) opening(s, f, o, holes, base, c, bare);
  for (const [i, o] of out) if (o.door === i && f >= o.from) balconyAt(s, f, o, base);
}

/** A lighter strip of wall, with blocks of glass before the stairs. */
function well(s: Side, f: number, i: number, o: Hole | undefined, base: number, wall: Rgb): void {
  const { y, g, here, b, bay, w, some } = s;
  const c = blend(wall, CREAM, 0.45);
  const [a, e] = [i * bay - w.long / 2, (i + 1) * bay - w.long / 2];
  const piece = (u0: number, y0: number, u1: number, y1: number): void =>
    sheet(y, here, u0, base + y0, u1, base + y1, b.seed, c, b.manner === 'bones');
  if (!o) {
    // Over the way in.
    const mid = (a + e) / 2;
    piece(a, 0, mid - GATE, b.step);
    piece(mid + GATE, 0, e, b.step);
    piece(mid - GATE, Math.min(b.step, LINTEL), mid + GATE, b.step);
    return;
  }
  piece(a, 0, o.u0, b.step);
  piece(o.u1, 0, e, b.step);
  piece(o.u0, 0, o.u1, o.y0);
  piece(o.u0, o.y1, o.u1, b.step);
  const [y0, y1, z] = [base + o.y0, base + o.y1, -DEEP];
  reveal(g, o.u0, y0, o.u1, y1, z, c, y1, y1);
  block(g, o.u0 - 0.06, y0 - 0.08, o.u1 + 0.06, y0, z, 0.08, CREAM);
  // Behind them the light on the stairs is on now and then.
  g.glow = some(f + 3, i + 61) < 0.45 ? 0.75 : 0.12;
  pane(g, o.u0, y0, o.u1, y1, z, rgb(0x7f959b));
  g.glow = 0;
  for (let q = 1; q < 8; q++) {
    const u = o.u0 + ((o.u1 - o.u0) * q) / 8;
    pane(g, u - 0.012, y0, u + 0.012, y1, z + 0.012, STONE);
  }
  for (let q = 1; q < 6; q++) {
    const v = y0 + ((y1 - y0) * q) / 6;
    pane(g, o.u0, v - 0.012, o.u1, v + 0.012, z + 0.014, STONE);
  }
}

/** The sides of a hole. `left` and `right` say from what height on up there is a wall beside it. */
function reveal(
  g: GeoBuilder,
  u0: number,
  y0: number,
  u1: number,
  y1: number,
  z: number,
  c: Rgb,
  left: number,
  right: number,
): void {
  const side = shade(c, 0.95);
  if (left > y0) g.quad([u0, y0, 0], [u0, y0, z], [u0, left, z], [u0, left, 0], side);
  if (right > y0) g.quad([u1, y0, z], [u1, y0, 0], [u1, right, 0], [u1, right, z], side);
  g.quad([u0, y1, z], [u1, y1, z], [u1, y1, 0], [u0, y1, 0], shade(c, 0.55), shade(c, 0.8));
}

const fract = (v: number): number => v - Math.floor(v);

/** What is in a hole: its sill, the frame with the glass in it, and a shutter that may be down. */
function opening(
  s: Side,
  f: number,
  o: Hole,
  all: readonly Hole[],
  base: number,
  wall: Rgb,
  bare: boolean,
): void {
  const { y, g, here, b, n, bay, some } = s;
  const { u0, u1, panes, i } = o;
  const [y0, y1, z] = [base + o.y0, base + o.y1, -DEEP];
  // Where a door and a window lie side by side there is only wall below the window.
  const ends = (at: number, side: 'u0' | 'u1'): number => {
    const next = all.find((a) => a !== o && Math.abs(a[side] - at) < 0.01);
    return next ? base + Math.max(o.y0, next.y0) : y1;
  };
  const [left, right] = [ends(u0, 'u1'), ends(u1, 'u0')];
  reveal(g, u0, y0, u1, y1, z, wall, left, right);

  // The same numbers as the shader draws for this window: what colour its frame has, and how far its shutter is down.
  const own = ownOf(b.seed);
  const house_ = houseLuck(b.seed);
  const [h, k] = [
    luckOf(i + own * 17.3, f + 1 + own * 17.3),
    luckOf((f + 1) * 1.7 + own * 5.1, i * 1.7 + own * 5.1),
  ];
  const other = luckOf(i * 2.3 + own, (f + 1) * 2.3 + own) < 0.22;
  const c = house_ < 0.6 ? (other ? WOOD : WHITE) : other ? WHITE : house_ < 0.82 ? WOOD : DARK;
  const boxed = fract(house_ * 7.7) >= 0.35 && u1 - u0 > 0.85;
  const lintel = boxed ? y1 - 0.15 : y1;

  const kick = o.door ? y0 + Math.max(0.6, 0.28 * b.step) : y0;
  const spot = (u: number): { p: P3; n: P3 } => ({ p: [u, kick, z], n: [0, 0, 1] });
  const at = (u: number): number => Math.min(i + 0.998, Math.max(i + 0.002, u / bay + n / 2));
  const up = (v: number): number => f + 1 + (v - base) / b.step;
  const size = [bay, b.step, 1 + b.floors] as const;
  y.panes.piece(
    here,
    [spot(u0), spot(u1)],
    lintel,
    [at(u0), at(u1)],
    [up(kick), up(lintel)],
    size,
    b.style,
    b.made + OPEN,
    wall,
  );
  const near = f < NEAR;
  const from = o.door ? y0 + 0.04 : y0;
  if (o.bars) {
    // It ends only where there is something else beside it.
    pane(g, u0, from, u1, from + 0.06, z + 0.03, c);
    pane(g, u0, lintel - 0.06, u1, lintel, z + 0.03, c);
    const ends = [...(left < y0 + 0.01 ? [] : [u0 + 0.03]), ...(right < y0 + 0.01 ? [] : [u1 - 0.03])];
    for (const u of [...o.bars, ...ends]) pane(g, u - 0.055, from, u + 0.055, lintel, z + 0.031, c);
  } else sash(g, u0, from, u1, lintel, z + 0.03, panes, c, near);
  if (o.door) {
    // Some houses have panels under their windows, which the door has to reach past.
    const front =
      b.manner === 'panels' || b.manner === 'slabs' ? 0.125 : b.manner === 'bones' ? 0.045 : z + 0.05;
    block(g, u0 + 0.02, y0, u1 - 0.02, kick, z, front, shade(c, 0.92));
    pane(g, u0 + 0.14, y0 + 0.12, u1 - 0.14, kick - 0.1, front + 0.005, shade(c, 0.8));
  } else if (b.manner !== 'framed' || b.style > 2) {
    const [a, e] = [left < y1 ? 0 : 0.05, right < y1 ? 0 : 0.05];
    ledge(g, u0 - a, y0 - 0.05, u1 + e, y0, z, 0.12, STONE, near);
  } else {
    ledge(g, u0 - 0.05, y0 - 0.05, u1 + 0.05, y0, z, 0.14, STONE, near);
    surround(g, u0, y0, u1, y1, blend(wall, CREAM, 0.72));
  }
  if (boxed) {
    const blind = shade(fract(house_ * 3.3) < 0.6 ? BLINDS[0]! : BLINDS[1]!, 0.95 + 0.12 * h);
    pane(g, u0, lintel, u1, y1, -0.03, blind);
    g.quad([u0, lintel, z], [u1, lintel, z], [u1, lintel, -0.03], [u0, lintel, -0.03], shade(blind, 0.6));
    const down = Math.min(1, (k - 0.6) * 2.4) * (o.y1 - SILL * b.step) - 0.15;
    if (k > 0.6 && down > 0.1)
      slats(
        g,
        u0 + 0.02,
        u1 - 0.02,
        Math.max(y0 + 0.02, lintel - down),
        lintel,
        z + 0.08,
        near ? 0.15 : 0.3,
        blind,
      );
  }
  if (bare || o.door) return;
  // What people have fixed below their windows.
  const luck = some(i + 9, f + 3);
  const wide = u1 - u0;
  if (all.some((a) => a.door && a.i === i) || wide < 0.9) return;
  // Not over the boards of the shops.
  if (!f && b.shop) return;
  if (luck < (s.h.kind === Kind.Flats ? 0.15 : 0.08))
    cooler(g, u0 + (wide - 0.82) * some(i, f + 40), y0 - 0.74, i + f);
  else if (s.h.kind !== Kind.Flats) return;
  else if (luck > 0.97) dish(g, u1 + 0.3, y0 + 0.9, 0, 0.36);
  else if (luck > 0.92 && near) trough(g, u0 + 0.1, u1 - 0.1, y0, 0, Math.round(luck * 9973));
  else if (luck > 0.89) washing(g, u0, u1, y0 - 0.06, 0.16, Math.round(luck * 9973));
}
const BLINDS: readonly Rgb[] = [
  [0.62, 0.61, 0.57],
  [0.5, 0.43, 0.32],
];

/** A ledge on a wall, of which one sees the front, the top and the underside. */
function ledge(
  g: GeoBuilder,
  u0: number,
  y0: number,
  u1: number,
  y1: number,
  z: number,
  d: number,
  c: Rgb,
  /** Whether it is low enough for its top and its ends to be missed. */
  near = true,
): void {
  pane(g, u0, y0, u1, y1, d, c);
  g.quad([u0, y0, 0], [u1, y0, 0], [u1, y0, d], [u0, y0, d], shade(c, 0.6));
  if (!near) return;
  g.quad([u0, y1, d], [u1, y1, d], [u1, y1, z], [u0, y1, z], c);
  g.quad([u0, y0, 0], [u0, y0, d], [u0, y1, d], [u0, y1, 0], c);
  g.quad([u1, y0, d], [u1, y0, 0], [u1, y1, 0], [u1, y1, d], c);
}

/** The frame of a window with the bars between its panes, and the handles of those that open. */
function sash(
  g: GeoBuilder,
  u0: number,
  y0: number,
  u1: number,
  y1: number,
  z: number,
  n: number,
  c: Rgb,
  near = true,
): void {
  const t = 0.06;
  pane(g, u0, y0, u1, y0 + t, z, c);
  pane(g, u0, y1 - t, u1, y1, z, c);
  for (let i = 0; i <= n; i++) {
    const u = u0 + ((u1 - u0) * i) / n;
    const [a, b] = i === 0 ? [u, u + t] : i === n ? [u - t, u] : [u - 0.055, u + 0.055];
    pane(g, a, y0 + t, b, y1 - t, z, c);
    if (near && i > 0 && i < n) {
      // The seam where one leaf shuts against the other.
      pane(g, u - 0.006, y0 + t, u + 0.006, y1 - t, z + 0.004, shade(c, 0.6));
      pane(g, u - 0.04, (y0 + y1) / 2 - 0.06, u - 0.02, (y0 + y1) / 2 + 0.06, z + 0.012, METAL);
    }
  }
}

/** Slats that lie over each other like tiles: shutters of windows, and gratings before shops. */
export function slats(
  g: GeoBuilder,
  u0: number,
  u1: number,
  y0: number,
  y1: number,
  z: number,
  high: number,
  c: Rgb,
): void {
  const n = Math.max(1, Math.round((y1 - y0) / high));
  // Seen from below there would be gaps between them.
  pane(g, u0, y0, u1, y1, z - 0.004, shade(c, 0.35));
  for (let i = 0; i < n; i++) {
    const [a, b] = [y0 + ((y1 - y0) * i) / n, y0 + ((y1 - y0) * (i + 1)) / n];
    g.quad([u0, a, z + 0.016], [u1, a, z + 0.016], [u1, b, z], [u0, b, z], c, shade(c, 0.66));
  }
  pane(g, u0, y0 - 0.03, u1, y0 + 0.015, z + 0.02, shade(c, 0.7));
}

// --- Balconies --------------------------------------------------------------------------------

/** A balcony before one bay or two, with the door in the first of them, from one of the floors on up. */
interface Out {
  door: number;
  span: number;
  from: number;
}

function balconies(s: Side): Map<number, Out> {
  const { h, w, n, bay, k, b, stairs } = s;
  const out = new Map<number, Out>();
  const luck = (a: number): number => hash2(h.seed * 7 + a, k * 13 + Math.round(w.long), 31);
  if (w.long < 8 || luck(40) < 0.25) return out;
  const way = hash2(h.seed, 12, 33);
  // Every other bay, two of four next to each other, one long one for two rooms, or one of three.
  const [each, first, span] =
    way < 0.35 ? [2, 1, 1] : way < 0.6 ? [4, 1, 1] : way < 0.8 && bay < 3.6 ? [3, 0, 2] : [3, 1, 1];
  const from = b.shop < 1 ? 1 : 0;
  for (let i = 0; i < n; i++) {
    const at = (i - (Math.floor((n - 1) / 2) % each) + each * 4) % each;
    const start = at === first % each || (each === 4 && at === 2);
    if (!start) continue;
    const bays = Array.from({ length: span }, (_, q) => i + q);
    if (bays.some((q) => q >= n || stairs.has(q) || out.has(q))) continue;
    for (const q of bays) out.set(q, { door: i, span, from });
  }
  return out;
}

function balconyAt(s: Side, f: number, o: Out, base: number): void {
  const { g, b, h, bay, w, k } = s;
  const { step } = b;
  const i = o.door;
  const start = i * bay - w.long / 2;
  const wide = Math.min(bay - 0.12, 3.3);
  const l = start + (bay - wide) / 2;
  const r = o.span > 1 ? start + o.span * bay - (bay - wide) / 2 : l + wide;
  const seed = h.seed * 5 + i * 31 + f * 7 + k;
  const luck = (a: number): number => hash2(seed, a, 19);
  const more = luck(1);
  // Glazed in to have a room more.
  const closed = more < 0.3 && o.span < 2;
  const some = (a: number): number => hash2(h.seed * 7, a, 31);
  const usual = railOf(some(13));
  const kind = closed ? 'wall' : more > 0.9 ? 'low' : usual;
  const rail =
    kind === 'bars'
      ? IRON
      : some(11) < 0.55
        ? blend(b.wall, CREAM, 0.6)
        : kind === 'sheets'
          ? shade(blend(b.wall, pick(AWNINGS, h.seed), 0.45), 0.8)
          : shade(b.wall, 0.85);
  const last = f === b.floors - 1;
  balcony(g, { l, r, y: base, d: OUT, rail, slab: shade(blend(b.wall, CREAM, 0.4), 0.9) }, kind, f < 2);
  if (closed) {
    veranda(s, l + 0.03, r - 0.03, base, i, f, last, luck);
    if (luck(2) < 0.35) trough(g, l + 0.4, r - 0.4, base + LEAN - 0.16, OUT + 0.02, seed);
    return;
  }
  if (more < 0.46 && !last) {
    const c = pick(AWNINGS, Math.floor(more * 997));
    awning(
      s.y,
      s.here,
      l + 0.08,
      r - 0.08,
      base + step - 0.18,
      base + step - 1.02,
      OUT + 0.28,
      c,
      more < 0.38 ? 7 : 1,
    );
  }
  const what = luck(3);
  if (what < 0.26) washing(g, l + 0.15, Math.min(r - 0.15, l + 3), base + LEAN - 0.06, OUT + 0.08, seed);
  else if (what < 0.48)
    trough(g, l + 0.2, what < 0.36 ? r - 0.2 : (l + r) / 2, base + LEAN - 0.16, OUT + 0.02, seed);
  else if (what < 0.56) dish(g, what < 0.52 ? l + 0.3 : r - 0.3, base + 1.25, OUT - 0.1);
  if (luck(4) < 0.2) cooler(g, r - 0.95, base + 0.12, i + f);
  else if (luck(4) < 0.65) {
    // A cupboard that found no room inside.
    const [u, high] = [r - 0.8, Math.min(step - 0.8, 0.8 + 0.8 * luck(5))];
    const c = pick(JUNK, seed);
    g.box(u, base, 0.08, u + 0.62, base + high, 0.5, c);
    pane(g, u + 0.3, base + 0.04, u + 0.32, base + high - 0.04, 0.505, shade(c, 0.6));
  }
}

/** Glass on three sides, from the rail to the next slab. */
function veranda(
  s: Side,
  l: number,
  r: number,
  y: number,
  i: number,
  f: number,
  last: boolean,
  luck: (a: number) => number,
): void {
  const { g, b, here } = s;
  const { step } = b;
  const c = luck(6) < 0.62 ? WHITE : luck(6) < 0.88 ? WOOD : DARK;
  const d = OUT - 0.05;
  const [y0, y1] = [y + LEAN, y + step - 0.14];
  const head = y1 - 0.2;
  const glass = (a: P3, e: P3, n: P3, bays: readonly [number, number]): void =>
    s.y.panes.piece(
      here,
      [
        { p: a, n },
        { p: e, n },
      ],
      head,
      [i + bays[0], i + bays[1]],
      [f + 1 + SILL, f + 1 + HEAD],
      [r - l, (head - y0) / 0.5, 1 + b.floors],
      b.style,
      b.made + OPEN,
      b.wall,
    );
  glass([l, y0, d], [r, y0, d], [0, 0, 1], [0.05, 0.95]);
  glass([r, y0, d], [r, y0, 0], [1, 0, 0], [0.6, 0.95]);
  glass([l, y0, 0], [l, y0, d], [-1, 0, 0], [0.05, 0.4]);
  sash(g, l, y0, r, head, d + 0.02, 4, c, f < NEAR);
  for (const [u, e] of [
    [r + 0.02, 1],
    [l - 0.02, -1],
  ] as const)
    for (const [z0, z1] of [
      [0, 0.06],
      [d / 2 - 0.03, d / 2 + 0.03],
      [d - 0.05, d + 0.02],
    ] as const) {
      const [a, q] = e > 0 ? [z1, z0] : [z0, z1];
      g.quad([u, y0, a], [u, y0, q], [u, head, q], [u, head, a], c);
    }
  // A panel over the glass, and a roof of tin where there is no slab above.
  block(g, l - 0.03, head, r + 0.03, y1, 0, d + 0.04, shade(c, 0.93));
  if (last) block(g, l - 0.1, y1, r + 0.1, y1 + 0.05, 0, d + 0.16, ZINC);
  if (luck(7) < 0.6) {
    const [q, at] = [Math.floor(luck(8) * 4), (r - l) / 4];
    slats(
      g,
      l + q * at + 0.06,
      l + (q + 1) * at - 0.06,
      head - 0.35 - 0.7 * luck(9),
      head,
      d + 0.03,
      0.14,
      pick(BLINDS, i),
    );
  }
}

// --- Cloth and flowers ------------------------------------------------------------------------

/** An awning on two arms, in stripes if there are more than one, with a hem that hangs down. */
export function awning(
  y: Yard,
  here: Frame,
  u0: number,
  u1: number,
  hi: number,
  lo: number,
  z1: number,
  c: Rgb,
  stripes: number,
  z0 = 0.06,
): void {
  const g = y.solid;
  const at = (i: number): number => u0 + ((u1 - u0) * i) / stripes;
  for (let i = 0; i < stripes; i++) {
    const tone = i % 2 ? CREAM : c;
    const [a, b] = [at(i), at(i + 1)];
    cloth(y, here, [a, lo, z1], [b, lo, z1], [b, hi, z0], [a, hi, z0], tone);
    pane(g, a, lo - 0.2, b, lo, z1 + 0.01, shade(tone, 0.92));
  }
  for (const u of [u0 + 0.03, u1 - 0.03]) g.beam([u, lo, z1], [u, lo - 0.05, 0.02], 0.015, METAL);
}

/** Something round and low, such as a bunch of leaves or an apple. */
export function tuft(g: GeoBuilder, x: number, y: number, z: number, r: number, high: number, c: Rgb): void {
  const n = 5;
  const at = (i: number, k: number, v: number): P3 => {
    const a = ((i + x * 7) / n) * Math.PI * 2;
    return [x + Math.cos(a) * r * k, y + v * high, z + Math.sin(a) * r * k];
  };
  for (let i = 0; i < n; i++) {
    g.quad(at(i + 1, 0.85, 0), at(i, 0.85, 0), at(i, 1, 0.5), at(i + 1, 1, 0.5), shade(c, 0.75), c);
    g.tri(at(i + 1, 1, 0.5), at(i, 1, 0.5), [x, y + high, z], c, shade(c, 1.12));
  }
}

/** A trough with flowers in it, that grow over its edge. */
function trough(g: GeoBuilder, u0: number, u1: number, at: number, z: number, seed: number): void {
  const luck = (a: number, b = 0): number => hash2(seed + a, b, 33);
  g.box(u0, at, z, u1, at + 0.17, z + 0.17, luck(0, 1) < 0.6 ? CLAY : rgb(0xd8d2c4), {
    bottom: true,
    top: rgb(0x3b2f26),
  });
  const n = Math.max(2, Math.round((u1 - u0) / 0.34));
  const bloom = pick(BLOOMS, Math.floor(luck(0, 2) * 97));
  for (let i = 0; i < n; i++) {
    const [a, b] = [luck(i, 3), luck(i, 4)];
    if (a < 0.1) continue;
    const u = u0 + ((i + 0.5) / n) * (u1 - u0);
    const r = 0.11 + 0.06 * a;
    tuft(g, u, at + 0.13, z + 0.1, r, r * (0.9 + b * 0.8), pick(LEAVES, i));
    for (let j = 0; j < 2; j++) {
      const [e, v] = [(j - 0.5) * 0.11 + (a - 0.5) * 0.04, at + 0.16 + r * (0.35 + luck(i, 5 + j) * 0.8)];
      pane(g, u + e - 0.024, v, u + e + 0.024, v + 0.046, z + 0.1 + r * 1.02, bloom);
    }
  }
}

/** Washing on a line: sheets, towels, shirts by their hems and trousers by their legs. */
function washing(g: GeoBuilder, u0: number, u1: number, y: number, z: number, seed: number): void {
  for (const u of [u0, u1]) g.beam([u, y, z - 0.14], [u, y, z + 0.32], 0.012, ZINC);
  for (const e of [0.06, 0.28]) pane(g, u0, y - 0.005, u1, y + 0.005, z + e, WHITE);
  let u = u0 + 0.1;
  for (let i = 0; u < u1 - 0.35; i++) {
    const [a, b] = [hash2(seed, i, 41), hash2(seed, i, 42)];
    const c = pick(CLOTHES, Math.floor(b * 7919));
    const e = z + (i % 2 ? 0.28 : 0.06);
    // Cloth never hangs quite straight.
    const hung = (l: number, r: number, hi: number, lo: number, tone: Rgb): void =>
      g.quad(
        [l, y - lo, e - 0.02],
        [r, y - lo, e + 0.04],
        [r, y - hi, e],
        [l, y - hi, e],
        shade(tone, 0.85),
        tone,
      );
    const wide = a < 0.25 ? 0.75 : a < 0.6 ? 0.44 : a < 0.8 ? 0.36 : 0.26;
    if (u + wide > u1 - 0.05) break;
    if (a < 0.25) hung(u, u + wide, 0, 0.75, blend(c, WHITE, 0.3));
    else if (a < 0.6) {
      hung(u + 0.1, u + wide - 0.1, 0, 0.58, c);
      hung(u, u + wide, 0.4, 0.58, shade(c, 0.9));
    } else if (a < 0.8) {
      hung(u, u + wide, 0, 0.22, shade(c, 0.8));
      hung(u, u + 0.16, 0.22, 0.88, shade(c, 0.8));
      hung(u + 0.2, u + wide, 0.22, 0.88, shade(c, 0.8));
    } else hung(u, u + wide, 0, 0.4 + b * 0.2, c);
    u += wide + 0.06 + 0.12 * b;
  }
}

// --- The way in -------------------------------------------------------------------------------

/** How high the wall over the way in begins. */
const LINTEL = 2.5;

/** Set back under a slab, with a lamp, bells, and a door of glass and metal. */
function entrance(s: Side, mid: number): void {
  const { y, g, here, b } = s;
  const wall = blend(b.low, CREAM, 0.45);
  const [half, z] = [0.98, -0.8];
  const [l, r] = [mid - half, mid + half];
  const top = b.shop ? b.shop : Math.min(LINTEL, b.step);
  const hi = Math.min(LINTEL, top) - (b.shop ? 0 : 0.02);
  const piece = (u0: number, y0: number, u1: number, y1: number): void =>
    sheet(y, here, u0, y0, u1, y1, b.seed, wall, b.manner === 'bones');
  piece(mid - GATE, 0, l, top);
  piece(r, 0, mid + GATE, top);
  piece(l, hi, r, top);
  reveal(g, l, 0, r, hi, z, shade(CREAM, 0.92), hi, hi);
  g.quad([l, 0.06, 0], [r, 0.06, 0], [r, 0.06, z], [l, 0.06, z], PAVING);
  block(g, l, -0.4, r, 0.06, 0, 0.32, STONE);
  g.glow = 1;
  under(g, mid, hi - 0.01, z / 2, 0.14, 0.14, LAMP);
  g.glow = 0.12;
  pane(g, l, 0.06, r, hi, z, rgb(0x47555a));
  g.glow = 0;
  // One leaf that opens, a pane beside it and another over both.
  const split = mid + 0.22;
  const bar = (u0: number, v0: number, u1: number, v1: number): void =>
    pane(g, u0, v0, u1, v1, z + 0.03, METAL);
  bar(l, 0.06, l + 0.07, hi);
  bar(split - 0.05, 0.06, split + 0.05, hi);
  bar(r - 0.07, 0.06, r, hi);
  bar(l, 0.06, split, 0.42);
  bar(split, 0.06, r, 0.13);
  bar(l, 2.04, r, 2.11);
  bar(l, hi - 0.07, r, hi);
  g.beam([split - 0.13, 0.95, z + 0.1], [split - 0.13, 1.5, z + 0.1], 0.017, BLACK);
  pane(g, l + 0.3, 1.35, l + 0.51, 1.64, z + 0.012, WHITE);
  // Letter boxes to the left of it, and the bells outside.
  for (let q = 0; q < 2; q++)
    block(g, l, 1.1 + q * 0.3, l + 0.05, 1.37 + q * 0.3, z + 0.12, z + 0.68, rgb(0x8d5f3c));
  if (GATE - half > 0.32) {
    block(g, r + 0.08, 1.2, r + 0.28, 1.7, 0, 0.03, METAL);
    for (let q = 0; q < 8; q++) {
      const [a, v] = [r + 0.12 + (q % 2) * 0.08, 1.25 + Math.floor(q / 2) * 0.08];
      pane(g, a, v, a + 0.045, v + 0.04, 0.034, BLACK);
    }
  }
  const e = GATE - 0.05;
  block(g, mid - e, 2.6, mid + e, 2.76, 0, 1.2, shade(CREAM, 0.95));
  block(g, mid - e - 0.03, 2.76, mid + e + 0.03, 2.79, 0, 1.23, ZINC);
}
