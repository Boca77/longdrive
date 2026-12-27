/**
 * The great bridges of San Francisco: their towers, cables and trusses. They are seen from all over the city, so
 * they are always there and not only with the squares they stand in. Where they stand and how high the road runs is in
 * the file of the city, which `bay.py` reads as well. Lengths and heights are the published ones; how the steel is
 * put together in detail is simplified.
 */
import { frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { rod } from './kit';
import { TILE } from './lie';
import type { Yard } from './raise';
import type { Tile } from './tile';
import { CITY } from './where';

export interface Span {
  /** Two of its towers: metres are counted from the first towards the second. */
  a: readonly number[];
  b: readonly number[];
  /** How high the road runs, in metres over the sea, at so many metres from the first tower. */
  road: readonly (readonly number[])[];
}

/** International Orange, as it looks in the sun. */
const ORANGE = rgb(0xb5432c);
const GREY = rgb(0x9aa1a3);
const CONCRETE = rgb(0xb9b2a4);

/** A bridge as a line: places along it and beside it, and how high its road is there. Heights are over the sea. */
class Line {
  readonly long: number;
  readonly ux: number;
  readonly uz: number;

  constructor(readonly span: Span) {
    const [dx, dz] = [span.b[0]! - span.a[0]!, span.b[1]! - span.a[1]!];
    this.long = Math.hypot(dx, dz);
    this.ux = dx / this.long;
    this.uz = dz / this.long;
  }

  at(s: number, side: number, high: number): P3 {
    const [x, z] = [this.span.a[0]!, this.span.a[1]!];
    return [x + this.ux * s - this.uz * side, high - CITY.floor, z + this.uz * s + this.ux * side];
  }

  road(s: number): number {
    const r = this.span.road;
    let i = 0;
    while (i < r.length - 2 && s > r[i + 1]![0]!) i++;
    const [p, q] = [r[i]!, r[i + 1]!];
    const t = Math.min(1, Math.max(0, (s - p[0]!) / (q[0]! - p[0]!)));
    // Even slopes, rounded where they meet.
    return p[1]! + (q[1]! - p[1]!) * t;
  }

  /** Stands a builder at a place: u runs along the bridge, v across it, and y is over the sea. */
  frame(s: number, side = 0): ReturnType<typeof frame> {
    const [x, y, z] = this.at(s, side, 0);
    return frame(x, y, z, Math.atan2(this.uz, this.ux));
  }
}

const golden = (): Line | null => (CITY.spans ? new Line(CITY.spans.golden) : null);
const bay = (): Line | null => (CITY.spans ? new Line(CITY.spans.bay) : null);
const eastern = (): Line | null => (CITY.spans ? new Line(CITY.spans.east) : null);

/** A cable as it hangs between two saddles, lowest somewhere between them. */
const hang =
  (s0: number, h0: number, s1: number, h1: number, sag: number) =>
  (s: number): number => {
    const t = (s - s0) / (s1 - s0);
    return h0 + (h1 - h0) * t - 4 * sag * t * (1 - t);
  };

interface Hung {
  line: Line;
  /** From where to where, and how high the cable is there. */
  s0: number;
  s1: number;
  high: (s: number) => number;
  /** How far the cables are from the middle, how thick, and how far apart the ropes. */
  side: number;
  thick: number;
  step: number;
  /** Whether ropes hold the road, or the cable only runs down to where it is held. */
  ropes: boolean;
  c: Rgb;
}

function cable(g: GeoBuilder, h: Hung): void {
  const n = Math.max(1, Math.round((h.s1 - h.s0) / h.step));
  const step = (h.s1 - h.s0) / n;
  for (const side of [-h.side, h.side])
    for (let k = 0; k < n; k++) {
      const s = h.s0 + k * step;
      g.beam(h.line.at(s, side, h.high(s)), h.line.at(s + step, side, h.high(s + step)), h.thick, h.c);
      const road = h.line.road(s);
      if (h.ropes && k && h.high(s) > road + 1)
        for (const d of [-0.25, 0.25])
          rod(g, h.line.at(s + d, side, h.high(s)), h.line.at(s + d, side, road - 0.6), 0.05, h.c);
    }
}

/** The trusses on both sides that keep the road stiff. */
function truss(
  g: GeoBuilder,
  l: Line,
  from: number,
  to: number,
  side: number,
  deep: number,
  down: number,
  c: Rgb,
): void {
  const n = Math.round((to - from) / 7.62);
  const step = (to - from) / n;
  const dark = shade(c, 0.8);
  for (let k = 0; k < n; k++) {
    const [p, q] = [from + k * step, from + (k + 1) * step];
    const [hp, hq] = [l.road(p) - down, l.road(q) - down];
    for (const e of [-side, side]) {
      g.beam(l.at(p, e, hp), l.at(q, e, hq), 0.38, c);
      g.beam(l.at(p, e, hp - deep), l.at(q, e, hq - deep), 0.38, c);
      g.beam(l.at(p, e, hp - deep), l.at(p, e, hp), 0.22, c);
      if (k % 2) g.beam(l.at(p, e, hp), l.at(q, e, hq - deep), 0.24, c);
      else g.beam(l.at(p, e, hp - deep), l.at(q, e, hq), 0.24, c);
    }
    // What runs across below the road, seen from the water.
    if (k % 2) continue;
    g.beam(l.at(p, -side, hp - deep), l.at(p, side, hp - deep), 0.3, dark);
    g.beam(l.at(p, -side, hp - deep), l.at(q, side, hq - deep), 0.18, dark);
  }
}

/**
 * How the legs of the towers grow slimmer: up to what height, how long along the bridge and how wide across. The
 * outlines are those of OpenStreetMap, which has each step.
 */
const STEPS = [
  [68, 15.8, 7.6],
  [113, 11.6, 6.6],
  [148, 10.6, 6],
  [181, 9.6, 5.5],
  [211, 8.4, 4.9],
  [227.4, 7, 4.2],
] as const;
const CABLES = 13.7;

function tower(g: GeoBuilder, l: Line, s: number): void {
  const at = l.frame(s);
  g.at = at;
  // The pier of concrete in the water.
  const foot = rgb(0xa9a294);
  g.box(-10.5, -16, -21, 10.5, 12.5, 21, foot);
  g.box(-9, 12.5, -20, 9, 13.6, 20, shade(foot, 1.05));
  for (const side of [-CABLES, CABLES]) {
    let low = 13;
    for (const [top, long, wide] of STEPS) {
      const [u, w] = [long / 2, wide / 2];
      // Each leg is a bundle of cells, so its corners are cut in and its faces are fluted.
      g.box(-u, low, side - w * 0.72, u, top, side + w * 0.72, ORANGE);
      g.box(-u * 0.78, low, side - w, u * 0.78, top + 0.6, side + w, shade(ORANGE, 0.96));
      const flute = shade(ORANGE, 0.8);
      for (const e of [-1, 1])
        for (const q of [-0.4, 0.4]) {
          const z = side + e * (w + 0.04);
          const [a, b] = [q * u - 0.28, q * u + 0.28];
          const face: P3[] = [
            [a, low + 1, z],
            [b, low + 1, z],
            [b, top - 1.5, z],
            [a, top - 1.5, z],
          ];
          if (e > 0) g.quad(face[0]!, face[1]!, face[2]!, face[3]!, flute);
          else g.quad(face[1]!, face[0]!, face[3]!, face[2]!, flute);
        }
      low = top;
    }
    // The saddle on which the cable lies.
    g.box(-2.6, 227.4, side - 1.5, 2.6, 229.4, side + 1.5, shade(ORANGE, 0.9));
  }
  // The four portals over the road, smaller and smaller, each with brackets in its corners.
  for (const [y, high, inner] of [
    [111, 11, 3.2],
    [146.5, 9.4, 2.9],
    [180, 8, 2.6],
    [215, 9.5, 2.3],
  ] as const) {
    const e = CABLES - inner;
    const deep = 2.6;
    g.box(-deep, y, -e, deep, y + high, e, ORANGE, { bottom: true });
    for (const f of [-1, 1]) {
      const u = f * (deep + 0.05);
      // Upright ribs, as on every front of those years.
      for (let k = -4; k <= 4; k++) {
        const v = (k * e) / 5;
        g.box(
          Math.min(u, u - f * 0.02) - 0.12,
          y + 0.9,
          v - 0.35,
          Math.max(u, u - f * 0.02) + 0.12,
          y + high - 0.9,
          v + 0.35,
          shade(ORANGE, 0.86),
        );
      }
      for (const d of [-1, 1]) {
        const [p, q, r]: P3[] = [
          [f * deep, y, d * e],
          [f * deep, y - 5, d * e],
          [f * deep, y, d * (e - 4)],
        ];
        if (f * d > 0) g.tri(p!, r!, q!, ORANGE);
        else g.tri(p!, q!, r!, ORANGE);
      }
    }
  }
  // Below the road the legs are braced by crosses.
  for (const [lo, hi] of [
    [15, 38],
    [38, 61],
  ] as const)
    for (const u of [-5, 5]) {
      const e = CABLES - 3.6;
      g.beam([u, lo, -e], [u, hi, e], 0.75, ORANGE);
      g.beam([u, lo, e], [u, hi, -e], 0.75, ORANGE);
      g.beam([u, hi, -e], [u, hi, e], 0.9, ORANGE);
    }
  g.reset();
}

/** Where the main cables of the Golden Gate Bridge lie: over the towers, then down past the pylons. */
const SIDE_SPAN = 343;
const SADDLE = 228;

function goldenGate(g: GeoBuilder, l: Line): void {
  const main = l.long;
  tower(g, l, 0);
  tower(g, l, main);
  const low = l.road(main / 2) + 3;
  const base = { line: l, side: CABLES, c: ORANGE };
  cable(g, {
    ...base,
    s0: 0,
    s1: main,
    high: hang(0, SADDLE, main, SADDLE, SADDLE - low),
    thick: 0.46,
    step: 15.24,
    ropes: true,
  });
  for (const [t, d] of [
    [0, -1],
    [main, 1],
  ] as const) {
    const end = t + d * SIDE_SPAN;
    const [s0, s1] = d < 0 ? [end, t] : [t, end];
    const foot = l.road(end) + 3.5;
    const high = d < 0 ? hang(s0, foot, s1, SADDLE, 10) : hang(s0, SADDLE, s1, foot, 10);
    cable(g, { ...base, s0, s1, high, thick: 0.46, step: 15.24, ropes: true });
    truss(g, l, s0, s1, CABLES, 7.6, 1.2, ORANGE);
    // Beyond the pylons they go down into the blocks that hold them.
    const [p, q] = d < 0 ? [end - 113, end] : [end, end + 113];
    truss(g, l, p, q, CABLES, 7.6, 1.2, ORANGE);
  }
  truss(g, l, 0, main, CABLES, 7.6, 1.2, ORANGE);
  // The arch over Fort Point, between the two southern pylons.
  const [w0, w1] = [-SIDE_SPAN - 105, -SIDE_SPAN - 8];
  const rise = (s: number): number => {
    const t = (s - w0) / (w1 - w0);
    return 18 + 38 * 4 * t * (1 - t);
  };
  for (const side of [-CABLES, CABLES])
    for (let k = 0; k < 12; k++) {
      const [p, q] = [w0 + ((w1 - w0) * k) / 12, w0 + ((w1 - w0) * (k + 1)) / 12];
      g.beam(l.at(p, side, rise(p)), l.at(q, side, rise(q)), 0.8, ORANGE);
      g.beam(l.at(p, side, rise(p) + 4.5), l.at(q, side, rise(q) + 4.5), 0.5, ORANGE);
      g.beam(l.at(p, side, rise(p)), l.at(q, side, rise(q) + 4.5), 0.25, ORANGE);
      if (k) g.beam(l.at(p, side, rise(p)), l.at(p, side, l.road(p) - 8.8), 0.35, ORANGE);
      if (side > 0 && k) g.beam(l.at(p, -side, rise(p)), l.at(p, side, rise(p)), 0.35, ORANGE);
    }
  // The rails between road and pavement, and lamps like those of 1937.
  for (let s = -SIDE_SPAN - 100; s < main + SIDE_SPAN + 90; s += 45.7)
    for (const side of [-9.9, 9.9]) {
      if (Math.abs(s) < 9 || Math.abs(s - main) < 9) continue;
      const [y, d] = [l.road(s), Math.sign(side)];
      g.beam(l.at(s, side, y), l.at(s, side, y + 7.6), 0.13, ORANGE);
      g.beam(l.at(s, side, y + 7.6), l.at(s, side - d * 2.2, y + 8.3), 0.09, ORANGE);
      g.beam(l.at(s, side - d * 1.7, y + 8.1), l.at(s, side - d * 2.6, y + 8.1), 0.22, rgb(0xe9c987));
    }
}

/** From the first tower: the others, and the anchorage in the middle that both halves share. */
const BAY = { first: -356, towers: [0, 704.6, 1464, 2166.8], middle: 1084, last: 2522 } as const;
const BAY_SADDLE = 158;

function bayBridge(g: GeoBuilder, l: Line): void {
  const [t1, t2, t3, t4] = BAY.towers;
  const base = { line: l, side: 10.5, c: GREY, thick: 0.42, step: 9.2 };
  const mid = l.road(BAY.middle) - 2;
  const span = (s0: number, h0: number, s1: number, h1: number, sag: number): void =>
    cable(g, { ...base, s0, s1, high: hang(s0, h0, s1, h1, sag), ropes: true });
  span(BAY.first, l.road(BAY.first) + 3, t1, BAY_SADDLE, 11);
  for (const [a, b] of [
    [t1, t2],
    [t3, t4],
  ] as const)
    span(a, BAY_SADDLE, b, BAY_SADDLE, BAY_SADDLE - l.road((a + b) / 2) - 5);
  span(t2, BAY_SADDLE, BAY.middle, mid, 12);
  span(BAY.middle, mid, t3, BAY_SADDLE, 12);
  span(t4, BAY_SADDLE, BAY.last, l.road(BAY.last) + 3, 11);
  // Between the two decks are trusses of steel.
  truss(g, l, BAY.first - 165, BAY.last, 9.5, 6.6, 0.4, GREY);
  // The legs of the towers hold on to each other, below the road and over it.
  for (const s of BAY.towers) {
    const leg = (e: number, h: number): P3 => l.at(s, e * 11.6, h);
    for (const e of [-1, 1]) {
      g.at = l.frame(s, e * 11.6);
      g.box(-3.4, -14, -1.7, 3.4, 160, 1.7, GREY);
      g.box(-2.2, -14, -2.3, 2.2, 160.8, 2.3, shade(GREY, 0.95));
      g.reset();
    }
    g.at = l.frame(s);
    g.box(-9, -16, -17, 9, 5.5, 17, CONCRETE);
    g.reset();
    for (const [lo, hi] of [
      [7, 30],
      [30, 55],
      [78, 104],
      [104, 130],
      [130, 156],
    ] as const) {
      g.beam(leg(-1, lo), leg(1, hi), 0.8, GREY);
      g.beam(leg(1, lo), leg(-1, hi), 0.8, GREY);
      g.beam(leg(-1, hi), leg(1, hi), 0.9, GREY);
    }
  }
  // The block in the middle of the bay, as high as a house of twenty storeys.
  g.at = l.frame(BAY.middle);
  const top = l.road(BAY.middle) - 8.2;
  g.box(-28, -16, -16.5, 28, 9, 16.5, shade(CONCRETE, 0.92));
  g.box(-22, 9, -12.5, 22, top, 12.5, CONCRETE);
  for (const v of [-12.5, 12.5]) g.box(-7, top, v - 1.2, 7, top + 11, v + 1.2, CONCRETE);
  g.reset();
}

/** How far the eastern span hangs from its cable, east of its only tower. */
const EAST_END = 385;

/** The eastern span of 2013: one white tower between two decks, and one cable that goes round under their ends. */
function easternSpan(g: GeoBuilder, l: Line): void {
  const white = rgb(0xe9ebe8);
  for (const u of [-2.6, 2.6])
    for (const v of [-2.6, 2.6]) {
      const leg = (h: number, k: number): P3 => {
        const [x, y, z] = l.at(u * k, v * k, h);
        return [x, y, z];
      };
      g.beam(leg(-14, 1.6), leg(80, 1.3), 1.7, white);
      g.beam(leg(80, 1.3), leg(160, 0.9), 1.4, white);
    }
  for (let h = 62; h < 158; h += 9) {
    g.at = l.frame(0);
    const k = 3.4 - (h - 62) * 0.012;
    g.box(-k, h, -k, k, h + 2.4, k, shade(white, 0.86));
    g.reset();
  }
  for (const side of [-1, 1])
    for (const [end, sag] of [
      [-180, 8],
      [EAST_END, 26],
    ] as const) {
      const n = Math.round(Math.abs(end) / 10);
      const at = (k: number): P3 => {
        const t = k / n;
        const s = end * t;
        const low = l.road(end) + 1;
        return l.at(s, side * 36 * Math.sqrt(t), 158 + (low - 158) * t - 4 * sag * t * (1 - t));
      };
      for (let k = 0; k < n; k++) {
        g.beam(at(k), at(k + 1), 0.4, white);
        const s = (end * k) / n;
        if (k > 1) rod(g, at(k), l.at(s, side * 36, l.road(s)), 0.07, white);
      }
    }
}

/** Whether a road at a place is on one of them, so that it needs no pillars of its own. */
export function hangs(x: number, z: number, y: number): boolean {
  if (!LINES.length) for (const l of [golden(), bay(), eastern()]) if (l) LINES.push(l);
  return LINES.some((l, k) => {
    const [dx, dz] = [x - l.span.a[0]!, z - l.span.a[1]!];
    const s = dx * l.ux + dz * l.uz;
    const [from, to, wide] = [
      [-SIDE_SPAN - 110, l.long + SIDE_SPAN + 100, 16],
      [BAY.first - 165, 2900, 16],
      [-180, EAST_END, 45],
    ][k]! as [number, number, number];
    return (
      s > from &&
      s < to &&
      Math.abs(dz * l.ux - dx * l.uz) < wide &&
      Math.abs(l.road(s) - CITY.floor - y) < 12
    );
  });
}
const LINES: Line[] = [];

/** All that is seen of both from anywhere, at once. */
export function spans(g: GeoBuilder): void {
  const [north, east] = [golden(), bay()];
  if (north) goldenGate(g, north);
  if (east) bayBridge(g, east);
  const last = eastern();
  if (last) easternSpan(g, last);
}

/** What of them a car can run into, in one square: the legs of the towers, on both sides of the road. */
export function stopSpans(tile: Tile, y: Yard): void {
  const put = (l: Line, s: number, side: number, hx: number, hz: number, top: number): void => {
    const [x, , z] = l.at(s, side, 0);
    if (x < tile.x0 || x >= tile.x0 + TILE || z < tile.z0 || z >= tile.z0 + TILE) return;
    y.block(x, z, hx, hz, Math.atan2(l.uz, l.ux), -12 - CITY.floor, top - CITY.floor);
  };
  const [north, east] = [golden(), bay()];
  if (north)
    for (const s of [0, north.long]) for (const e of [-CABLES, CABLES]) put(north, s, e, 5.8, 3.3, 228);
  if (east) for (const s of BAY.towers) for (const e of [-11.6, 11.6]) put(east, s, e, 3.4, 2.3, 160);
}
