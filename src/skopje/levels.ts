/** What stands on more than the ground: houses above a lane, garages of several storeys, and seats round a pitch. */
import { BLANK, PANELS } from '../render/city/facade';
import { frame, type P3, rgb, type Rgb, shade } from '../render/geo';
import { type Plot, walls, type Yard } from './raise';
import { signOn } from './signs';
import type { Rings } from './tile';

const CONCRETE = rgb(0xb7b2a8);
const EDGE = rgb(0xc9c5bc);
const DARK = rgb(0x55534f);
const RAIL = rgb(0x8f979a);
const BLUE = rgb(0x2b6ca3);
const WHITE = rgb(0xf6f4ee);
const SEATS = [0xb8322c, 0xe0b43a].map(rgb);

/** Room for a bus below a house, and the least there is. */
const [CLEAR, LEAST] = [4.6, 3.4];

export interface Skin {
  storey: number;
  style: number;
  wall: Rgb;
  roof: Rgb;
}

/** Thin walls that stop what flies, from one height to another, and nobody who drives below. */
function stopRound(y: Yard, rings: Rings, y0: number, y1: number): void {
  for (const w of walls(rings)) {
    if (w.long < 0.4) continue;
    const [x, z] = [(w.a[0] + w.b[0]) / 2 - w.n[0] * 0.35, (w.a[1] + w.b[1]) / 2 - w.n[1] * 0.35];
    y.block(x, z, w.long / 2, 0.35, Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]), y0, y1);
  }
}

/** The floors of a house above a lane, with a ceiling over that. */
export function over(y: Yard, p: Plot, { storey, style, wall, roof }: Skin): void {
  const from = p.high + Math.min(CLEAR, Math.max(LEAST, p.top - p.high - 2.6));
  const top = Math.max(p.top, from + 0.8);
  const n = Math.max(1, Math.round((top - from) / storey));
  y.cap(p.rings, from, shade(wall, 0.62), true);
  y.round(p.rings, from, top, 1, 1 + n, top - from > 2 ? style : BLANK, p.house.seed + PANELS, wall);
  y.round(p.rings, top, top + 0.45, 0, 1, BLANK, p.house.seed, shade(wall, 0.93));
  y.cap(p.rings, top + 0.45, roof);
  stopRound(y, p.rings, from, top);
}

/** Whether a place is in an outline. */
function within([ring]: Rings, x: number, z: number): boolean {
  let odd = false;
  const r = ring!;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const [ax, az, bx, bz] = [r[i]!, r[i + 1]!, r[j]!, r[j + 1]!];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd;
  }
  return odd;
}

/**
 * Bare decks one above the other on columns, open at the sides. One can drive about below them, so columns only stand
 * at the rim, and never where a lane goes in.
 */
export function garage(y: Yard, p: Plot): void {
  const g = y.solid;
  const { rings } = p;
  const first = p.high + 3.5;
  const levels = Math.max(1, Math.round((p.top - first) / 3.05));
  const step = 3.05;
  for (let i = 0; i <= levels; i++) {
    const at = first + i * step;
    y.cap(rings, at, i ? DARK : CONCRETE, true);
    y.cap(rings, at + 0.35, shade(CONCRETE, i === levels ? 0.95 : 0.8));
    // The edge of the deck, a low wall on it, and a rail above that.
    y.round(rings, at, at + 1.15, 0, 1, BLANK, 3, EDGE);
    y.cap(rings, at + 0.36, shade(CONCRETE, 0.8));
  }
  const top = first + levels * step + 1.15;
  const sides = walls(rings);
  // Dark inside, so that nobody looks through all of it.
  const inner = sides.map((w) => ({ w, d: 5 }));
  for (const { w, d } of inner) {
    if (w.long < 12) continue;
    const [ux, uz] = [(w.b[0] - w.a[0]) / w.long, (w.b[1] - w.a[1]) / w.long];
    const at = (u: number, h: number): P3 => [w.a[0] + ux * u - w.n[0] * d, h, w.a[1] + uz * u - w.n[1] * d];
    const mid = at(w.long / 2, 0);
    if (!within(rings, mid[0], mid[2])) continue;
    for (let i = 0; i < levels; i++) {
      const [lo, hi] = [first + i * step + 0.36, first + (i + 1) * step];
      g.quad(at(d, lo), at(w.long - d, lo), at(w.long - d, hi), at(d, hi), DARK);
    }
  }
  const lanes = y.lie.edges.filter((e) => {
    if (e.way > 9) return false;
    const [x, z] = [e.line[0]! - p.x, e.line[1]! - p.z];
    return Math.hypot(x, z) < p.long + 260;
  });
  const free = (x: number, z: number): boolean =>
    !lanes.some(({ line: l, width }) => {
      for (let i = 0; i + 3 < l.length; i += 2) {
        const [dx, dz] = [l[i + 2]! - l[i]!, l[i + 3]! - l[i + 1]!];
        const t = Math.min(
          1,
          Math.max(0, ((x - l[i]!) * dx + (z - l[i + 1]!) * dz) / (dx * dx + dz * dz || 1)),
        );
        if (Math.hypot(x - l[i]! - t * dx, z - l[i + 1]! - t * dz) < width / 2 + 1.5) return true;
      }
      return false;
    });
  for (const w of sides) {
    if (w.long < 3) continue;
    const n = Math.max(1, Math.round(w.long / 7.5));
    const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.02) / n;
      const x = w.a[0] + (w.b[0] - w.a[0]) * u - w.n[0] * 0.4;
      const z = w.a[1] + (w.b[1] - w.a[1]) * u - w.n[1] * 0.4;
      const foot = y.lie.height(x, z) - 0.6;
      const lowest = free(x, z) ? foot : first;
      g.at = frame(x, 0, z, angle);
      g.box(-0.25, lowest, -0.25, 0.25, top - 1.15, 0.25, shade(EDGE, 0.9));
      if (lowest === foot) y.block(x, z, 0.25, 0.25, angle, foot - 1, first);
    }
    g.at = frame((w.a[0] + w.b[0]) / 2, 0, (w.a[1] + w.b[1]) / 2, angle);
    g.beam([-w.long / 2, top + 0.45, -0.15], [w.long / 2, top + 0.45, -0.15], 0.04, RAIL);
  }
  g.reset();
  stopRound(y, rings, first, top);
  // A blue board with a P, and the name if it has one.
  const front = sides.reduce((a, b) => (b.long > a.long ? b : a));
  const angle = Math.atan2(front.b[1] - front.a[1], front.b[0] - front.a[0]);
  const [x, z] = [(front.a[0] + front.b[0]) / 2, (front.a[1] + front.b[1]) / 2];
  const text = p.house.name || 'ПАРКИНГ';
  const wide = Math.min(front.long * 0.8, 2 + text.length * 0.85);
  g.at = frame(x, first, z, angle);
  g.box(-wide / 2, 0.02, 0.02, wide / 2, 1.13, 0.16, BLUE, { bottom: true });
  g.reset();
  signOn(g, { x, y: first + 0.1, z, angle, out: 0.2 }, text, wide * 0.92, 0.95, WHITE);
}

/** What of an outline lies between two lines across it. */
function between(r: Float32Array, ux: number, uz: number, lo: number, hi: number): Float32Array {
  let list: [number, number][] = Array.from({ length: r.length / 2 }, (_, i) => [r[i * 2]!, r[i * 2 + 1]!]);
  for (const [s, k] of [
    [1, lo],
    [-1, -hi],
  ] as const) {
    const out: [number, number][] = [];
    const off = ([x, z]: [number, number]): number => s * (x * ux + z * uz) - k;
    list.forEach((b, i) => {
      const a = list[(i + list.length - 1) % list.length]!;
      const [p, q] = [off(a), off(b)];
      if (p >= 0 !== q >= 0) {
        const t = p / (p - q);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      if (q >= 0) out.push(b);
    });
    list = out;
    if (!list.length) break;
  }
  return Float32Array.from(list.flat());
}

/** Rows of seats that climb away from the pitch, up to a wall at the back, with a roof held out over them. */
export function stand(y: Yard, p: Plot): void {
  const g = y.solid;
  const [ring] = p.rings as [Float32Array];
  const way = (p.house.seed / 256) * Math.PI * 2;
  const [ux, uz] = [Math.cos(way), Math.sin(way)];
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = 0; i < ring.length; i += 2) {
    const d = ring[i]! * ux + ring[i + 1]! * uz;
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  const rows = Math.max(3, Math.round((hi - lo) / 1.6));
  const step = (hi - lo) / rows;
  const [first, last] = [p.high + 1.4, Math.max(p.top - 3, p.high + 4)];
  for (let i = 0; i < rows; i++) {
    const part = between(ring, ux, uz, hi - (i + 1) * step, hi - i * step);
    if (part.length < 6) continue;
    const top = first + ((last - first) * i) / (rows - 1);
    const aisle = i === Math.floor(rows / 2);
    const c = aisle ? CONCRETE : SEATS[i % 9 === 4 ? 1 : 0]!;
    y.round([part], p.low - 0.5, top, 0, 1, BLANK, 5, i && !aisle ? shade(c, 0.8) : EDGE);
    y.cap([part], top, shade(c, 0.92 + 0.12 * (i % 2)));
  }
  // The roof over the upper half, on the wall behind.
  const deep = (hi - lo) * 0.55;
  const cover = between(ring, ux, uz, lo, lo + deep);
  const wall = between(ring, ux, uz, lo, lo + 0.8);
  if (cover.length >= 6 && wall.length >= 6) {
    y.round([wall], last, p.top, 0, 1, BLANK, 5, EDGE);
    y.cap([cover], p.top, DARK, true);
    y.round([cover], p.top, p.top + 0.5, 0, 1, BLANK, 5, WHITE);
    y.cap([cover], p.top + 0.5, shade(WHITE, 0.92));
  }
  g.reset();
  y.stop(p);
}
