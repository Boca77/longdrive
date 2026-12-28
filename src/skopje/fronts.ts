/**
 * The fronts of the houses in the middle of the city, out of what they are made of in Skopje: pilasters and
 * balustrades, long balconies, fins of concrete, and the white piers and bricks of the City Wall. Which house has
 * which is written down in `looks.ts`.
 */
import { hash2 } from '../core/math';
import { BAYS, BLANK, PANELS, PLAIN, SHOPS } from '../render/city/facade';
import { blend, frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { balcony } from './balcony';
import { DARK_GLASS } from './look';
import { FULL, halfOf, ledge as sill } from './fittings';
import type { Look } from './looks';
import { against, mannerOf, surround } from './relief';
import { type Plot, shelf, walls, type Yard } from './raise';
import { signOn } from './signs';
import type { House, Rings } from './tile';

type Wall = ReturnType<typeof walls>[number];
/** Walls that go on into each other without a corner, as round the bend of a street. */
interface Run {
  parts: Wall[];
  long: number;
}

/** Corners sharper than this are corners. */
const BEND = 0.82;

function runs(rings: Rings): Run[] {
  const out: Run[] = [];
  for (const [k, r] of rings.entries()) {
    let list = walls([r]);
    if (k) list = list.map((w) => ({ a: w.b, b: w.a, n: [-w.n[0], -w.n[1]], long: w.long }));
    if (list.length < 3) continue;
    const joined = (a: Wall, b: Wall): boolean => Math.hypot(a.b[0] - b.a[0], a.b[1] - b.a[1]) < 0.1;
    if (!joined(list[0]!, list[1]!)) list.reverse();
    const m = list.length;
    const soft = (i: number): boolean => {
      const [a, b] = [list[(i + m) % m]!, list[(i + 1) % m]!];
      return joined(a, b) && a.n[0] * b.n[0] + a.n[1] * b.n[1] > BEND;
    };
    let first = 0;
    while (first < m && soft(first - 1)) first++;
    let parts: Wall[] = [];
    for (let i = 0; i < m; i++) {
      const at = (first + i) % m;
      parts.push(list[at]!);
      if (i < m - 1 && soft(at)) continue;
      out.push({ parts, long: parts.reduce((s, w) => s + w.long, 0) });
      parts = [];
    }
  }
  return out;
}

const HERE = frame(0, 0, 0);

/** One pane of windows all along a run, however it bends. */
function pane(
  y: Yard,
  r: Run,
  y0: number,
  y1: number,
  floors: number,
  style: number,
  seed: number,
  c: Rgb,
): void {
  const face = style !== BLANK && r.long < 1.8 ? BLANK : style;
  const at = (x: number, h: number, z: number, n: readonly number[]): { p: P3; n: P3 } => ({
    p: [x, h, z],
    n: [n[0]!, 0, n[1]!],
  });
  const row = (h: number): { p: P3; n: P3 }[] =>
    [...r.parts, null].map((w, i) => {
      const was = r.parts[i - 1];
      if (!w) return at(was!.b[0], h, was!.b[1], was!.n);
      if (!was) return at(w.a[0], h, w.a[1], w.n);
      const n = [w.n[0] + was.n[0], w.n[1] + was.n[1]];
      const l = Math.hypot(n[0]!, n[1]!) || 1;
      return at(w.a[0], h, w.a[1], [n[0]! / l, n[1]! / l]);
    });
  y.panes.band(HERE, row(y0), row(y1), 1, 1 + floors, face, seed, c, c, baysOf(r, style));
}
const baysOf = (r: Run, style: number): number => Math.max(1, Math.round(r.long / BAYS[style]!));

/** Stands up what follows in front of a wall, so far along it and from that height. */
function before(g: GeoBuilder, r: Run, along: number, y: number): void {
  let left = Math.min(r.long - 1e-3, Math.max(0, along));
  let w = r.parts[0]!;
  for (w of r.parts) {
    if (left <= w.long) break;
    left -= w.long;
  }
  const t = left / w.long;
  const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
  g.at = frame(w.a[0] + (w.b[0] - w.a[0]) * t, y, w.a[1] + (w.b[1] - w.a[1]) * t, angle);
}

/** A ledge along the whole of a run, that meets those round the corner. */
function ledge(g: GeoBuilder, r: Run, y0: number, y1: number, d: number, c: Rgb, ends = d): void {
  r.parts.forEach((w, i) => {
    const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
    g.at = frame((w.a[0] + w.b[0]) / 2, 0, (w.a[1] + w.b[1]) / 2, angle);
    const [e0, e1] = [i ? d * 0.2 : ends, i < r.parts.length - 1 ? d * 0.2 : ends];
    shelf(g, -w.long / 2 - e0, y0, w.long / 2 + e1, y1, d, c);
  });
  g.reset();
}

const GLASS = rgb(0x4d6673);
const DARK = rgb(0x2f3a42);
const RAIL = rgb(0x5d5a5c);

/** A door or a window with a round head, as high as two storeys, and the stones round it. */
function archway(g: GeoBuilder, r: number, y0: number, y1: number, rim: Rgb): void {
  const spring = y1 - r;
  const n = 8;
  const at = (i: number, by: number, d: number): P3 => {
    const a = (i / n) * Math.PI;
    return [Math.cos(a) * (r + by), spring + Math.sin(a) * (r + by), d];
  };
  g.quad([-r, y0, 0.05], [r, y0, 0.05], [r, spring, 0.05], [-r, spring, 0.05], DARK, GLASS);
  for (let i = 0; i < n; i++) {
    g.tri([0, spring, 0.05], at(i, 0, 0.05), at(i + 1, 0, 0.05), GLASS);
    g.quad(at(i, 0, 0.1), at(i, 0.3, 0.1), at(i + 1, 0.3, 0.1), at(i + 1, 0, 0.1), rim);
  }
  for (const s of [-1, 1]) {
    const [u0, u1] = s > 0 ? [r, r + 0.3] : [-r - 0.3, -r];
    g.quad([u0, y0, 0.1], [u1, y0, 0.1], [u1, spring, 0.1], [u0, spring, 0.1], rim);
  }
  // The floor behind it, and the bars.
  shelf(g, -r, spring - 0.5, r, spring - 0.1, 0.09, shade(rim, 0.55));
  for (const u of [-r / 3, r / 3]) shelf(g, u - 0.04, y0, u + 0.04, y1 - 0.2, 0.08, shade(rim, 0.5));
}

/** How far apart the arches are. */
const ARCH = 4.3;

/** The walls and the roof of a house of the middle, as it looks from any distance. */
export function putSeen(y: Yard, h: House, p: Plot, look: Look, from: number): void {
  const g = y.solid;
  const { wall, second, base, order } = look;
  y.stop(p);
  if (p.high - p.low > 0.3) y.round(p.rings, p.low - 0.5, from, 0, 1, BLANK, h.seed, shade(base, 0.8));
  const y0 = from + look.high;
  const y1 = p.top;
  const step = (y1 - y0) / look.floors;
  for (const r of runs(p.rings)) {
    const seen = r.long > 3.4;
    // The ground floor.
    if (look.foot === 'arches' && r.long > ARCH) {
      pane(y, r, from, y0, 1, BLANK, h.seed, base);
      const n = Math.max(1, Math.floor(r.long / ARCH));
      for (let i = 0; i < n; i++) {
        before(g, r, ((i + 0.5) / n) * r.long, from);
        archway(g, 1.25, 0.15, look.high - 0.75, shade(base, 1.16));
      }
      g.reset();
    } else if (look.foot === 'shops') {
      const shop = Math.min(3.8, look.high);
      pane(y, r, from, from + shop, 1, SHOPS, h.seed, base);
      if (look.high > shop + 1) pane(y, r, from + shop, y0, 1, 3, h.seed, shade(second, 0.62));
    } else pane(y, r, from, y0, 1, look.foot === 'plain' ? look.style : BLANK, h.seed + PLAIN, base);
    // What is above it.
    const made = h.seed + (order === 'city' || order === 'stripes' || order === 'fins' ? PANELS : PLAIN);
    pane(y, r, y0, y1, look.floors, look.style, made, wall);
    if (!seen) continue;
    const bays = baysOf(r, look.style);
    const bay = r.long / bays;
    if (order === 'classical') classical(g, r, look, y0, y1, step, bays);
    else if (order === 'city') cityWall(g, r, look, y0, y1, step);
    else if (order === 'slabs')
      for (let f = 0; f < look.floors; f++) {
        ledge(g, r, y0 + f * step - 0.14, y0 + f * step, 1.25, shade(second, 0.85), -0.4);
        ledge(g, r, y0 + f * step, y0 + f * step + 0.95, 1.25, second, -0.4);
      }
    else if (order === 'fins')
      for (let i = 0; i <= bays; i++) {
        before(g, r, Math.min(r.long - 0.15, Math.max(0.15, i * bay)), 0);
        shelf(g, -0.14, y0 - 0.3, 0.14, y1 + 0.5, 0.6, second);
      }
    else if (order === 'bands')
      for (let f = 0; f <= look.floors; f++)
        ledge(g, r, y0 + f * step - 0.42, y0 + f * step + 0.62, look.style ? 0.16 : 0.1, second, 0.1);
    else if (order === 'school') {
      // The ground floor is like the others.
      const all = look.floors + 1;
      const each = (y1 - from) / all;
      for (let f = 0; f <= all; f++)
        ledge(
          g,
          r,
          from + f * each - (f ? 0.5 : 0),
          from + f * each + (f < all ? each * 0.27 : 0.2),
          0.07,
          second,
          0,
        );
      for (let i = 0; i <= bays; i++) {
        before(g, r, Math.min(r.long - 0.2, Math.max(0.2, i * bay)), 0);
        shelf(g, -0.2, from, 0.2, y1 + 0.2, 0.24, shade(wall, 1.06));
      }
    } else if (order === 'stripes')
      for (let i = 0; i <= bays; i++) {
        before(g, r, Math.min(r.long - 0.5, Math.max(0.5, i * bay)), 0);
        if (i % 3 === 1) shelf(g, -0.72, y0, 0.72, y1 + 0.3, 0.12, second);
        else shelf(g, -0.2, y0 - 0.2, 0.2, y1 + 0.3, 0.2, shade(wall, 1.05));
      }
    else if (order === 'frames')
      for (let i = 0; i + 1 < bays; i += 3)
        for (let f = 0; f < look.floors; f++) {
          before(g, r, (i + 1) * bay, y0 + f * step);
          const w = bay - 0.35;
          shelf(g, -w, 0.55, w, 0.75, 0.55, second);
          shelf(g, -w, step - 0.42, w, step - 0.22, 0.55, second);
          for (const u of [-w, w - 0.2]) shelf(g, u, 0.75, u + 0.2, step - 0.42, 0.55, second);
        }
    if (order === 'boxes')
      for (const [u, f, wide] of flatsOf(r, h, look, bays)) {
        before(g, r, u, y0 + f * step);
        balcony(g, { l: -wide / 2, r: wide / 2, y: 0, d: 1.2, rail: second, slab: second }, 'wall');
      }
    if (order === 'boxes' || order === 'bare') plainFront(g, r, h, look, from, y0, y1, step, bays);
    if (order === 'stripes')
      for (let f = 0; f < look.floors; f++)
        ledge(g, r, y0 + f * step - 0.12, y0 + f * step + 0.08, 0.1, shade(second, 0.95));
    if (order !== 'classical' && order !== 'city') {
      // A cornice in two steps, up to the rim of the roof.
      ledge(g, r, y1 - 0.12, y1 + 0.14, 0.22, shade(second, 0.88));
      ledge(g, r, y1 + 0.14, y1 + 0.52, 0.48, shade(second, 0.97));
    }
  }
  g.reset();
  if (look.mansard && y.sloped(p.rings, p.top, 1.1, look.mansard)) return;
  y.round(p.rings, y1, y1 + 0.5, 0, 1, BLANK, h.seed, shade(order === 'city' ? second : wall, 0.93));
  y.cap(p.rings, y1 + 0.5, shade(rgb(0x958a80), 0.9 + 0.2 * hash2(h.seed, 5, 3)));
}

/**
 * Depth for walls that were written down as having nothing but windows and balconies. Storeys and colours are as
 * they were seen; that the floors, the piers or the panels stand out, and which of them, is made up.
 */
function plainFront(
  g: GeoBuilder,
  r: Run,
  h: House,
  look: Look,
  from: number,
  y0: number,
  y1: number,
  step: number,
  bays: number,
): void {
  const { wall } = look;
  const bay = r.long / bays;
  const manner = mannerOf(h.seed);
  const pale = against(wall);
  const deep = shade(wall, 0.66);
  ledge(g, r, y0 - 0.16, y0 + 0.1, 0.2, pale);
  if (look.foot === 'plain') ledge(g, r, from, from + 0.6, 0.07, shade(look.base, 0.6));
  const upright = (every: number, half: number, d: number): void => {
    const n = Math.max(1, Math.round(bays / every));
    for (let i = 0; i <= n; i++) {
      const u = Math.round((i * bays) / n) * bay;
      before(g, r, Math.min(r.long - half, Math.max(half, u)), 0);
      shelf(g, -half, y0, half, y1, d, pale);
    }
  };
  if (manner === 'slabs' || manner === 'grid')
    for (let f = 1; f < look.floors; f++) ledge(g, r, y0 + f * step - 0.14, y0 + f * step + 0.08, 0.22, pale);
  if (manner === 'grid') upright(3, 0.16, 0.3);
  if (manner === 'framed') upright(4, 0.3, 0.2);
  if (manner === 'panels') {
    for (let f = 0; f < look.floors; f++)
      ledge(g, r, y0 + f * step + 0.1, y0 + (f + 0.27) * step, 0.09, deep, 0);
    upright(2, 0.17, 0.24);
  }
}

/** Balconies, one to a flat and one over the other: how far along, on which floor and how wide. */
function flatsOf(r: Run, h: House, look: Look, bays: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  const bay = r.long / bays;
  const every = 3;
  const first = hash2(h.seed, Math.round(r.long), 9) < 0.5 ? 0 : 1;
  for (let i = first; i < bays; i += every)
    for (let f = look.foot === 'plain' ? 1 : 0; f < look.floors; f++)
      out.push([(i + 0.5) * bay, f, bay * 0.94]);
  return out;
}

/** Pilasters, courses and a cornice, and balconies between every other pair. */
function classical(
  g: GeoBuilder,
  r: Run,
  look: Look,
  y0: number,
  y1: number,
  step: number,
  bays: number,
): void {
  const { second } = look;
  const bay = r.long / bays;
  ledge(g, r, y0 - 0.4, y0, 0.32, second);
  ledge(g, r, y0 - 0.55, y0 - 0.4, 0.18, shade(second, 0.9));
  if (look.floors > 3) ledge(g, r, y1 - step - 0.12, y1 - step + 0.12, 0.22, second);
  ledge(g, r, y1 - 0.75, y1 - 0.45, 0.25, shade(second, 0.93));
  ledge(g, r, y1 - 0.45, y1 - 0.12, 0.62, shade(second, 0.97));
  ledge(g, r, y1 - 0.12, y1 + 0.12, 0.8, second);
  for (let i = 0; i <= bays; i += 2) {
    before(g, r, Math.min(r.long - 0.35, Math.max(0.35, i * bay)), 0);
    shelf(g, -0.27, y0, 0.27, y1 - 0.75, 0.15, second);
    shelf(g, -0.38, y1 - 1.15, 0.38, y1 - 0.75, 0.24, second);
    shelf(g, -0.38, y0, 0.38, y0 + 0.4, 0.24, second);
  }
  for (const [u, f] of balustrades(r, look, bays)) {
    before(g, r, u, y0 + f * step);
    const w = bay * 0.92;
    shelf(g, -w, -0.22, w, 0, 1.05, second);
    shelf(g, -w, 0.78, w, 0.95, 1.05, second);
    g.quad([-w, 0, 0.98], [w, 0, 0.98], [w, 0.78, 0.98], [-w, 0.78, 0.98], shade(second, 0.62));
    for (const s of [-w, w - 0.22]) shelf(g, s, 0, s + 0.22, 0.78, 1.05, second);
  }
}

/** Where balconies with balustrades are: how far along, and on which floor. */
function balustrades(r: Run, look: Look, bays: number): [number, number][] {
  const out: [number, number][] = [];
  const bay = r.long / bays;
  for (let i = 0; i + 1 < bays; i += 2)
    if ((i / 2) % 2 === (bays > 3 ? 1 : 0))
      for (let f = 0; f < look.floors - 1; f++) out.push([(i + 1) * bay, f]);
  return out;
}

/** White piers with bricks and windows between them, and a storey on top that stands out over all of it. */
function cityWall(g: GeoBuilder, r: Run, look: Look, y0: number, y1: number, step: number): void {
  const { second, wall } = look;
  const y2 = y1 - step;
  const bay = 3;
  const bays = Math.max(1, Math.round(r.long / bay));
  const wide = r.long / bays;
  ledge(g, r, y0 - 0.35, y0 + 0.1, 0.45, shade(second, 0.9));
  for (let i = 0; i < bays; i++) {
    const u = (i + 0.5) * wide;
    const sort = i % 4;
    if (sort === 0) {
      before(g, r, u, 0);
      shelf(g, -wide * 0.5, y0, wide * 0.5, y2, 0.5, second);
    } else if (sort !== 2) {
      // White round the window on one side of it, and bricks on the other.
      before(g, r, u, 0);
      const [a, b] = sort === 1 ? [-0.5, -0.24] : [0.24, 0.5];
      shelf(g, wide * a, y0, wide * b, y2, 0.22, second);
    } else {
      // A bay that stands out of the wall, with its windows.
      for (let f = 0; f < look.floors - 1; f++) {
        before(g, r, u, y0 + f * step);
        const w = wide * 0.45;
        shelf(g, -w, 0.05, w, step - 0.15, 0.85, wall, shade(wall, 0.8));
        g.quad(
          [-w + 0.12, 1, 0.87],
          [w - 0.12, 1, 0.87],
          [w - 0.12, step - 0.4, 0.87],
          [-w + 0.12, step - 0.4, 0.87],
          DARK,
          GLASS,
        );
        for (const m of [-0.05, w - 0.17, -w + 0.07])
          shelf(g, m, 0.95, m + 0.1, step - 0.35, 0.89, rgb(0xefebe2));
      }
    }
  }
  for (let f = 1; f < look.floors - 1; f++)
    ledge(g, r, y0 + f * step - 0.12, y0 + f * step + 0.1, 0.12, shade(second, 0.88), 0);
  ledge(g, r, y2 - 0.1, y1 + 0.55, 1, second, 0.4);
  for (let i = 0; i < bays; i++) {
    before(g, r, (i + 0.5) * wide, y2);
    g.quad([-1, 1, 1.02], [1, 1, 1.02], [1, 2.2, 1.02], [-1, 2.2, 1.02], DARK, GLASS);
  }
  g.reset();
}

/** What only shows from close by: balusters, sills, blinds, boxes that cool rooms, and letters on roofs. */
export function trimSeen(g: GeoBuilder, h: House, p: Plot, look: Look, from: number): void {
  const { second, order } = look;
  const y0 = from + look.high;
  const step = (p.top - y0) / look.floors;
  const all = runs(p.rings);
  const luck = (a: number, b: number): number => hash2(h.seed * 13 + a, b * 7 + Math.round(p.x), 41);
  for (const [k, r] of all.entries()) {
    if (r.long < 3.4) continue;
    const bays = baysOf(r, look.style);
    const bay = r.long / bays;
    if (order === 'classical') {
      for (const [u, f] of balustrades(r, look, bays)) {
        before(g, r, u, y0 + f * step);
        const w = bay * 0.92 - 0.3;
        const n = Math.max(3, Math.round((w * 2) / 0.32));
        for (let i = 0; i < n; i++) {
          const at = -w + (w * 2 * (i + 0.5)) / n;
          shelf(g, at - 0.06, 0, at + 0.06, 0.78, 1.04, second);
        }
      }
      // Lintels over the windows, and little blocks under the cornice.
      for (let i = 0; i < bays; i++) {
        for (let f = 0; f < look.floors; f += 1) {
          before(g, r, (i + 0.5) * bay, y0 + f * step);
          shelf(g, -bay * 0.31, step * 0.84, bay * 0.31, step * 0.9, f ? 0.12 : 0.26, second);
          shelf(g, -bay * 0.29, step * 0.27, bay * 0.29, step * 0.31, 0.16, second);
        }
      }
      for (let u = 0.5; u < r.long - 0.3; u += 0.95) {
        before(g, r, u, p.top);
        shelf(g, -0.14, -0.72, 0.14, -0.45, 0.52, shade(second, 0.9));
      }
    }
    if (look.style === 2 && (order === 'boxes' || order === 'bare' || order === 'stripes')) {
      // A frame round each window, or a sill below it, as far up as one can tell.
      const framed = order !== 'stripes' && mannerOf(h.seed) === 'framed';
      const pale = against(look.wall);
      for (let i = 0; i < bays; i++) {
        const part = halfOf(h.seed, i);
        const [w, low] = [part * bay, part < FULL ? 0.52 : 0.32];
        for (let f = 0; f < Math.min(look.floors, 8); f++) {
          before(g, r, (i + 0.5) * bay, y0 + f * step);
          if (framed) surround(g, -w, low * step, w, 0.82 * step, pale);
          sill(g, -w - 0.05, low * step - 0.055, w + 0.05, low * step, 0.13, pale);
        }
      }
    }
    if (order === 'slabs' || order === 'boxes') {
      const spots: [number, number, number][] =
        order === 'boxes'
          ? flatsOf(r, h, look, bays)
          : Array.from(
              { length: Math.max(1, Math.floor(r.long / 6)) * look.floors },
              (_, i): [number, number, number] => {
                const n = Math.max(1, Math.floor(r.long / 6));
                return [((i % n) + 0.5) * (r.long / n), Math.floor(i / n), Math.min(5, r.long / n - 0.3)];
              },
            );
      for (const [i, [u, f, wide]] of spots.entries()) {
        before(g, r, u, y0 + f * step);
        const l = luck(i, k);
        const w = wide / 2 - 0.05;
        if (order === 'slabs') shelf(g, -wide / 2 - 0.12, 0, -wide / 2, step - 0.14, 1.2, shade(second, 0.9));
        else {
          g.quad([-w, 0.98, 1.16], [w, 0.98, 1.16], [w, 1.04, 1.16], [-w, 1.04, 1.16], RAIL);
        }
        if (l < 0.28 && order === 'boxes') {
          // Glazed in, to have a room more.
          shelf(g, -w, 0.95, w, step - 0.16, 1.14, DARK_GLASS);
          for (let q = 0; q <= 4; q++) {
            const at = -w + (w * 2 * q) / 4;
            shelf(g, at - 0.04, 0.95, at + 0.04, step - 0.16, 1.17, rgb(0xefebe2));
          }
        } else if (l > 0.8) {
          shelf(g, w - 0.95, 1.5, w - 0.15, 2.05, 0.35, rgb(0xe9e6df));
        }
      }
    }
    if (order === 'city')
      for (let i = 0; i < bays; i++) {
        if (luck(i, k) > 0.3) continue;
        before(g, r, (i + 0.5) * bay + 0.9, y0 + Math.floor(luck(i, k + 9) * (look.floors - 1)) * step);
        shelf(g, -0.4, 0.3, 0.4, 0.85, 0.62, rgb(0xe9e6df));
      }
    // The edge over the shops, with the lamps in it.
    if (look.foot === 'shops') {
      ledge(
        g,
        r,
        from + Math.min(3.8, look.high) - 0.12,
        from + Math.min(3.8, look.high) + 0.06,
        0.7,
        shade(blend(second, RAIL, 0.5), 0.9),
        0,
      );
    }
  }
  g.reset();
  if (!look.sign) return;
  const front = all.reduce((a, b) => (b.long > a.long ? b : a));
  const w = front.parts.reduce((a, b) => (b.long > a.long ? b : a));
  const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
  const [x, z] = [(w.a[0] + w.b[0]) / 2 - w.n[0] * 1.2, (w.a[1] + w.b[1]) / 2 - w.n[1] * 1.2];
  const y = p.top + (look.mansard ? 3.4 : 1.1);
  g.at = frame(x, y, z, angle);
  g.box(-2.6, 0, -0.12, 2.6, 2.2, 0.12, rgb(0xf4f2ec));
  for (const u of [-2, 2]) g.box(u - 0.06, -1.2, -0.06, u + 0.06, 0, 0.06, RAIL);
  g.reset();
  signOn(g, { x, y, z, angle, out: 0.14 }, look.sign, 4.4, 2.2, rgb(0x2b3a78), 2);
}
