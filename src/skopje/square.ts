/**
 * Macedonia Square as it is: white cobbles with ornaments of dark granite, the warrior over his basin, jets of water in
 * a carpet of scrolls, the riders with their backs to the bridge, the flag, and the stairs down to the Vardar. Where
 * everything stands was measured from OpenStreetMap and from photographs.
 */
import { ShapeUtils, Vector2 } from 'three';
import { ellipsoid } from '../render/curves';
import { type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { BRONZE, figure, lion, MARBLE, rider, throned } from './figures';
import { COBBLES, HERO } from './inlay';
import { candelabra, columns, DARK, type Spot, stop, within } from './masonry';
import type { Yard } from './raise';
import { BRICK, first, FIRST, foot, GAP, HEAD, ofSquare, RUN, second, SHORE, SQUARE } from './terrace';

const STEP = rgb(0xb5a48f);
const RISER = rgb(0x6f6256);
const BRICKS = [rgb(0xb58d80), rgb(0xc3a294), rgb(0xa97c70), rgb(0xbf9789)] as const;
const LEDGE = rgb(0xcfc8ba);
const LIMESTONE = rgb(0xc9c0ab);
const VAULT = rgb(0xa8604a);
const ORANGE = rgb(0xc08e69);
const RELIEF = rgb(0x3d3a36);
const WATER = rgb(0x6fc3c8);
const SPRAY = rgb(0xeef6f7);
const IRON = rgb(0x26332d);
const ZINC = rgb(0xaeb4b8);

const ANGLE = SQUARE.angle;
type Put = (y: Yard, p: Spot, h: number) => void;
export interface Piece extends Spot {
  clear?: readonly [number, number, number, number];
  build: Put;
}

const about = (r: number): Piece['clear'] => [-r, -r, r, r];
/** Something at a place of the square, turned from its length by so much. */
const piece = (a: number, v: number, turn: number, r: number, build: Put): Piece => {
  const [x, z] = ofSquare(a, v);
  return { x, z, angle: ANGLE + turn, clear: about(r), build };
};
const on = (x: number, z: number, angle: number, r: number, build: Put): Piece => ({
  x,
  z,
  angle,
  clear: about(r),
  build,
});

// ------------------------------------------------------------------------------------------------- the stairs

type Flat = readonly (readonly [number, number])[];

/** Both flights and what lies between them, all built in the lengths of the square with real heights. */
const stairs: Put = (y, p) => {
  const level = (g: GeoBuilder, ring: Flat, h: (v: number) => number, c: Rgb): void => {
    const points = ring.map(([a, v]) => new Vector2(a, v));
    for (const [i, j, k] of ShapeUtils.triangulateShape(points, []) as [number, number, number][]) {
      const [q, r, s] = [ring[i]!, ring[j]!, ring[k]!].map(([a, v]): P3 => [a, h(v), v]) as [P3, P3, P3];
      const up = (r[2] - q[2]) * (s[0] - q[0]) - (r[0] - q[0]) * (s[2] - q[2]);
      if (up > 0) g.tri(q, r, s, c);
      else g.tri(q, s, r, c);
    }
  };
  within(y, p, 0, (g) => {
    for (const side of [1, -1] as const) {
      const flight = (
        edge: typeof first,
        n: number,
        from: (v: number) => number,
        to: (v: number) => number,
      ): void => {
        for (let k = 0; k < n; k++) {
          const at = (i: number, v: number): number => from(v) + ((to(v) - from(v)) * i) / n;
          const [q, r] = [edge(side, (RUN * k) / n), edge(side, (RUN * (k + 1)) / n)];
          for (let i = 0; i + 1 < q.length; i++) {
            const wall = (e: Flat, lo: (v: number) => number, hi: (v: number) => number, c: Rgb): void => {
              const [s, t] = side > 0 ? [e[i]!, e[i + 1]!] : [e[i + 1]!, e[i]!];
              g.quad(
                [s[0], lo(s[1]), s[1]],
                [t[0], lo(t[1]), t[1]],
                [t[0], hi(t[1]), t[1]],
                [s[0], hi(s[1]), s[1]],
                c,
              );
            };
            wall(
              q,
              (v) => at(k + 1, v),
              (v) => at(k, v),
              RISER,
            );
            if (k < n - 1)
              level(
                g,
                [q[i]!, q[i + 1]!, r[i + 1]!, r[i]!],
                (v) => at(k + 1, v),
                shade(STEP, 0.94 + (k % 2) * 0.09),
              );
          }
          // What one sees of the steps from the quay.
          const [s, t] = [q[q.length - 1]!, r[r.length - 1]!];
          const [l, m] = side > 0 ? [t, s] : [s, t];
          const h = at(k + 1, s[1]);
          const low = foot(s[1]) - 0.4;
          g.quad([SHORE, low, l[1]], [SHORE, low, m[1]], [SHORE, h, m[1]], [SHORE, h, l[1]], STEP);
        }
      };
      flight(
        first,
        6,
        () => HEAD,
        () => BRICK,
      );
      flight(second, 6, () => BRICK, foot);
      // The last tread of each flight is the terrace below it.
      const last = (RUN * 5) / 6;
      const [top, low, end] = [first(side, last), second(side, 0), second(side, last)];
      bricks(g, side, top, low);
      level(g, [top[2]!, top[3]!, low[2]!, low[1]!], () => BRICK, BRICKS[0]);
      g.quad(
        ...((side > 0 ? [low[2]!, top[3]!] : [top[3]!, low[2]!]).map(([a, v]): P3 => [
          a,
          foot(v) - 0.4,
          v,
        ]) as [P3, P3]),
        ...((side > 0 ? [top[3]!, low[2]!] : [low[2]!, top[3]!]).map(([a, v]): P3 => [a, BRICK, v]) as [
          P3,
          P3,
        ]),
        STEP,
      );
      level(g, [end[0]!, end[1]!, end[2]!, [SHORE, end[0]![1]]], foot, COBBLES);
      // The paving of the square goes up to the edge, whatever the land does.
      const [rim, back] = [first(side, 0), first(side, -0.45)];
      for (let i = 0; i + 1 < rim.length; i++)
        level(g, [rim[i]!, rim[i + 1]!, back[i + 1]!, back[i]!], () => HEAD + 0.15, LEDGE);
    }
    flank(g);
    const [l, m] = GAP;
    level(
      g,
      [
        [-72.8, l],
        [-72.8, m],
        [SHORE, m],
        [SHORE, l],
      ],
      foot,
      shade(COBBLES, 0.8),
    );
  });
  // Nobody drives through the walls of the bridge.
  for (const v of [GAP[0] + 0.1, GAP[1] - 0.1])
    stop(y, p, -74.5, v - 0.2, FIRST + 0.6, v + 0.2, BRICK - 3, HEAD + 1.35);
};

/** The terrace of brick, in patches of slightly different red. */
function bricks(g: GeoBuilder, side: 1 | -1, top: Flat, low: Flat): void {
  const [a0, a1] = [top[0]![0], low[0]![0]];
  const inner = Math.abs(top[0]![1]);
  const n = 7;
  /** How far out the terrace goes there. */
  const reach = (a: number): number => {
    for (let i = 1; i + 1 < top.length; i++) {
      const [[p, u], [q, w]] = [top[i]!, top[i + 1]!];
      if (a <= p && a >= q && p > q) return Math.abs(u + ((w - u) * (p - a)) / (p - q));
    }
    return Math.abs(top[top.length - 1]![1]);
  };
  for (let i = 0; i < n; i++) {
    const [p, q] = [a0 + ((a1 - a0) * i) / n, a0 + ((a1 - a0) * (i + 1)) / n];
    const [far, on] = [reach(p), reach(q)];
    const m = Math.ceil(far / 2.6);
    for (let k = 0; k < m; k++) {
      const v = (t: number, e: number): number => side * (inner + ((e - inner) * t) / m);
      const luck = Math.abs(Math.sin(i * 12.9 + k * 78.2 + side) * 43758.5) % 1;
      const c = shade(BRICKS[Math.floor(luck * 4)]!, 0.96 + ((luck * 13) % 1) * 0.08);
      const ring: P3[] = [
        [p, BRICK, v(k, far)],
        [p, BRICK, v(k + 1, far)],
        [q, BRICK, v(k + 1, on)],
        [q, BRICK, v(k, on)],
      ];
      if (side > 0) ring.reverse();
      g.quad(ring[0]!, ring[1]!, ring[2]!, ring[3]!, c);
    }
  }
}

/** The end of the bridge between the stairs: walls of limestone, and arches lined with brick that nothing flows through. */
function flank(g: GeoBuilder): void {
  const [far, near] = [-73.4, FIRST + 0.8];
  const top = (a: number): number => HEAD + (0.67 * (FIRST - Math.min(a, FIRST))) / 28.1;
  for (const s of [-1, 1]) {
    const v = s > 0 ? GAP[1] : GAP[0];
    const [out, back] = [v + 0.02 * s, v - 0.34 * s];
    const n = 14;
    for (let i = 0; i < n; i++) {
      const [p, q] = [far + ((near - far) * i) / n, far + ((near - far) * (i + 1)) / n];
      const c = shade(LIMESTONE, 0.95 + (i % 3) * 0.04);
      const face = (w: number, lo: number, facing: number): void => {
        const [a, b] = facing > 0 ? [p, q] : [q, p];
        g.quad([a, lo, w], [b, lo, w], [b, top(b) + 0.92, w], [a, top(a) + 0.92, w], shade(c, 0.86), c);
      };
      face(out, foot(0) - 0.5, s);
      face(back, HEAD - 0.4, -s);
      const [l, m] = [Math.min(out, back), Math.max(out, back)];
      g.quad(
        [p, top(p) + 0.92, m],
        [q, top(q) + 0.92, m],
        [q, top(q) + 0.92, l],
        [p, top(p) + 0.92, l],
        shade(LIMESTONE, 1.1),
      );
    }
    const [l, m] = [Math.min(out, back), Math.max(out, back)];
    g.quad(
      [near, HEAD - 1, m],
      [near, HEAD - 1, l],
      [near, HEAD + 0.92, l],
      [near, HEAD + 0.92, m],
      LIMESTONE,
    );
    // The arch by the lower terrace: a ring of brick, and dark behind it.
    for (const [a, r] of [[-67.2, 1.75]] as const) {
      const w = out + 0.03 * s;
      const low = foot(0);
      const crown = top(a) - 0.4;
      const at = (t: number, k: number, d: number): P3 => [
        a - Math.cos(t) * r * k,
        low + Math.sin(t) * (crown - low) * (0.75 + 0.25 * k),
        w + d * s,
      ];
      for (let k = 0; k < 10; k++) {
        const [t, u] = [(k / 10) * Math.PI, ((k + 1) / 10) * Math.PI];
        const [e, f] = s > 0 ? [u, t] : [t, u];
        g.quad(
          at(f, 1, 0.02),
          at(f, 1.22, 0.02),
          at(e, 1.22, 0.02),
          at(e, 1, 0.02),
          k % 2 ? VAULT : shade(VAULT, 0.85),
        );
        g.tri([a, low, w], at(f, 1, 0), at(e, 1, 0), DARK);
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------- what stands there

/** Water thrown up, and falling back. */
function jet(g: GeoBuilder, x: number, y: number, z: number, high: number, r = 0.09): void {
  g.cylinder(x, y, z, r, y + high * 0.75, r * 1.5, 5, SPRAY, { cap: false });
  g.cylinder(x, y + high * 0.75, z, r * 1.5, y + high, 0.02, 5, SPRAY, { cap: false });
}

/** An arch of water from one place to another. */
function arc(g: GeoBuilder, p: P3, q: P3, rise: number): void {
  const n = 5;
  const at = (i: number): P3 => {
    const t = i / n;
    return [
      p[0] + (q[0] - p[0]) * t,
      p[1] + (q[1] - p[1]) * t + rise * 4 * t * (1 - t),
      p[2] + (q[2] - p[2]) * t,
    ];
  };
  for (let i = 0; i < n; i++) g.beam(at(i), at(i + 1), 0.05, SPRAY);
}

/** The warrior on his horse. Fourteen metres and a half of bronze, with a sword, on a column in a basin. */
const warrior: Put = (y, p, h) => {
  const white = shade(MARBLE, 1.02);
  const stone = shade(MARBLE, 0.86);
  within(y, p, h, (g) => {
    for (let k = 0; k < 4; k++)
      g.cylinder(
        0,
        k ? k * 0.2 - 0.02 : -1.2,
        0,
        16.5 - k * 0.55,
        (k + 1) * 0.2,
        16.5 - k * 0.55,
        56,
        shade(stone, 1 + k * 0.04),
      );
    // The rim, round on top, and the water in it.
    g.cylinder(0, 0.8, 0, 11.95, 1.5, 12.1, 48, white, { cap: false });
    for (let i = 0; i < 48; i++) {
      const [a, b] = [(i / 48) * Math.PI * 2, ((i + 1) / 48) * Math.PI * 2];
      const at = (t: number, r: number, u: number): P3 => [Math.cos(t) * r, u, Math.sin(t) * r];
      g.quad(at(b, 12.1, 1.5), at(a, 12.1, 1.5), at(a, 11, 1.58), at(b, 11, 1.58), shade(white, 1.05));
      g.quad(at(b, 11, 1.58), at(a, 11, 1.58), at(a, 10.8, 1), at(b, 10.8, 1), stone);
    }
    g.cylinder(0, 0.9, 0, 10.9, 1.22, 10.9, 40, WATER);
    g.cylinder(0, 1.1, 0, 6.6, 1.5, 6.4, 32, white, { capColor: shade(WATER, 1.08) });
    // The drum with the battles on it, and eight soldiers round its foot.
    g.cylinder(0, 1.2, 0, 4.3, 1.9, 4.1, 24, shade(BRONZE, 0.7));
    g.cylinder(0, 1.9, 0, 3.75, 3.8, 3.6, 24, shade(BRONZE, 0.62));
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const [c, s] = [Math.cos(a) * 3.72, Math.sin(a) * 3.72];
      g.beam(
        [c, 2, s],
        [c * 0.985, 3.5 - (i % 3) * 0.25, s * 0.985],
        0.2,
        shade(BRONZE, 0.74 + (i % 2) * 0.14),
      );
    }
    g.cylinder(0, 3.8, 0, 3.8, 4.05, 3.8, 24, shade(BRONZE, 0.8));
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      figure(g, Math.cos(a) * 3.02, 4.05, Math.sin(a) * 3.02, 3.7, a, BRONZE, { shield: true });
      const [c, s] = [Math.cos(a + 0.2) * 3.5, Math.sin(a + 0.2) * 3.5];
      g.beam([c, 4.05, s], [c * 0.97, 8.7, s * 0.97], 0.045, shade(BRONZE, 1.2));
    }
    g.cylinder(0, 4.05, 0, 2.3, 14, 2.18, 24, white, { cap: false });
    for (const [a, b] of [
      [4.05, 7],
      [8.6, 9.5],
      [11.1, 12],
    ] as const)
      g.cylinder(0, a, 0, 2.38, b, 2.36, 24, RELIEF, { cap: false });
    // Reliefs between the rings.
    for (let i = 0; i < 14; i++)
      for (const u of [7.2, 9.7, 12.2]) {
        const a = ((i + (u > 9 ? 0.5 : 0)) / 14) * Math.PI * 2;
        const [c, s] = [Math.cos(a) * 2.24, Math.sin(a) * 2.24];
        g.beam([c, u, s], [c, u + 1.1 + (i % 3) * 0.07, s], 0.12, shade(white, 0.88));
      }
    // The disc he stands on, fluted round its edge and dark below.
    g.cylinder(0, 13.2, 0, 2.3, 14, 4.9, 32, RELIEF, { cap: false });
    g.cylinder(0, 14, 0, 4.9, 14.25, 5.7, 32, stone, { cap: false });
    g.cylinder(0, 14.25, 0, 5.7, 15.25, 5.8, 32, white);
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const [c, s] = [Math.cos(a) * 5.76, Math.sin(a) * 5.76];
      g.beam([c, 14.35, s], [c, 15.1, s], 0.1, shade(white, 0.86));
    }
    rider(g, -0.8, 15.25, 0, 7, 0.55, 0, BRONZE);
    for (let i = 0; i < 4; i++) {
      // Lions that sit on the steps and look out, and lions on volutes that spit into the water.
      const a = ((i + 0.5) / 4) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const [x, z] = [c * 14.6, s * 14.6];
      g.box(x - 1.05, 0.2, z - 1.05, x + 1.05, 1.15, z + 1.05, stone);
      lion(g, x, 1.15, z, 1.75, a, BRONZE, true);
      const b = a + Math.PI / 4;
      const [e, f] = [Math.cos(b), Math.sin(b)];
      g.beam([e * 11.6, 0.9, f * 11.6], [e * 8.6, 1.9, f * 8.6], 0.75, white);
      g.cylinder(e * 8.5, 0.9, f * 8.5, 0.95, 2.4, 0.85, 12, white);
      lion(g, e * 9.6, 2.35, f * 9.6, 1.6, b + Math.PI, BRONZE);
      arc(g, [e * 8.2, 4, f * 8.2], [e * 5.6, 1.5, f * 5.6], 0.5);
    }
    for (let i = 0; i < 24; i++) {
      const a = ((i + 0.5) / 24) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      arc(g, [c * 10.6, 1.3, s * 10.6], [c * 7.2, 1.4, s * 7.2], 1.5);
    }
  });
  y.block(p.x, p.z, 11.7, 4.9, p.angle, h - 2, h + 1.6);
  y.block(p.x, p.z, 4.9, 11.7, p.angle, h - 2, h + 1.6);
  y.block(p.x, p.z, 8.5, 8.5, p.angle, h - 2, h + 1.6);
  y.block(p.x, p.z, 3.4, 3.4, p.angle, h, h + 14);
};

/** Jets straight out of the ground, in three rows. */
const jets: Put = (y, p) => {
  const [cos, sin] = [Math.cos(p.angle), Math.sin(p.angle)];
  const g = y.solid;
  for (let i = -3; i <= 3; i++)
    for (let k = -1; k <= 1; k++) {
      const [a, v] = [i * 2.6, k * 3];
      const [x, z] = [p.x + a * cos - v * sin, p.z + a * sin + v * cos];
      const h = y.lie.height(x, z) + 0.13;
      jet(g, x, h, z, 3.4 - Math.abs(i) * 0.4 - Math.abs(k) * 0.5);
      g.cylinder(x, h, z, 0.55, h + 0.03, 0.5, 9, shade(WATER, 1.15));
    }
};

const RED = rgb(0xd21f2b);
const YELLOW = rgb(0xf6cf1e);
/** What is sun on the flag and what is not, both counted from its middle, a half high. */
export function sun(u: number, v: number): boolean {
  const r = Math.hypot(u, v);
  if (r < 0.29) return true;
  if (r < 0.335) return false;
  // Eight rays that get wider towards the edge.
  const t = Math.atan2(v, u);
  const near = Math.abs(((t + Math.PI * 2 + Math.PI / 8) % (Math.PI / 4)) - Math.PI / 8);
  const slant = Math.round(t / (Math.PI / 4)) % 2;
  return near < (slant ? 0.1 : 0.075) + r * 0.05;
}

/** The flag on its mast, twenty-five metres up. */
const banner: Put = (y, p, h) => {
  within(y, p, h, (g) => {
    g.cylinder(0, -0.5, 0, 1.1, 0.45, 1.05, 12, shade(MARBLE, 0.9));
    g.cylinder(0, 0.45, 0, 0.24, 25.6, 0.1, 10, rgb(0xe4e6e6), { cap: false });
    ellipsoid(g, [0, 25.7, 0], [0.2, 0.2, 0.2], YELLOW, 8, 5);
    g.cylinder(0, 8.4, 0, 0.75, 8.55, 0.75, 10, ZINC);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const [c, s] = [Math.cos(a) * 0.7, Math.sin(a) * 0.7];
      g.box(c - 0.16, 8.55, s - 0.16, c + 0.16, 8.95, s + 0.16, rgb(0x4a4f55), { bottom: true });
    }
    const [m, n] = [32, 16];
    const [wide, high] = [8, 4];
    const at = (i: number, k: number): P3 => {
      const u = i / m;
      const wave = Math.sin(u * 8.5 + (k / n) * 1.2) * 0.42 * u;
      return [wave, 25 - (k / n) * high - u * 0.5 - 0.25 * Math.sin(u * 5) * u, 0.14 + u * wide];
    };
    for (let i = 0; i < m; i++)
      for (let k = 0; k < n; k++) {
        const lit = sun(((i + 0.5) / m) * 2 * (wide / high) - wide / high, ((k + 0.5) / n) * 2 - 1);
        const c = shade(lit ? YELLOW : RED, 0.94 + 0.12 * Math.sin((i / m) * 8.5));
        g.quad(at(i, k + 1), at(i + 1, k + 1), at(i + 1, k), at(i, k), c);
        g.quad(at(i + 1, k + 1), at(i, k + 1), at(i, k), at(i + 1, k), c);
      }
  });
  y.block(p.x, p.z, 0.6, 0.6, 0, h - 1, h + 25);
};

/** A round foot of orange marble with a band of bronze about it. */
function drum(g: GeoBuilder, high: number, r: number): void {
  g.cylinder(0, -0.8, 0, r + 0.55, 0.3, r + 0.55, 24, shade(ORANGE, 0.8));
  g.cylinder(0, 0.3, 0, r + 0.3, 0.55, r + 0.12, 24, ORANGE, { cap: false });
  g.cylinder(0, 0.55, 0, r, high * 0.3, r, 24, ORANGE, { cap: false });
  g.cylinder(0, high * 0.3, 0, r + 0.02, high * 0.64, r + 0.02, 24, RELIEF, { cap: false });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const [c, s] = [Math.cos(a) * r, Math.sin(a) * r];
    g.beam(
      [c, high * 0.33, s],
      [c, high * 0.6 - (i % 3) * 0.1, s],
      0.12,
      shade(BRONZE, 0.5 + (i % 2) * 0.15),
    );
  }
  g.cylinder(0, high * 0.62, 0, r + 0.12, high * 0.68, r + 0.12, 24, ORANGE, { cap: false });
  g.cylinder(0, high * 0.68, 0, r * 0.97, high - 0.45, r * 0.94, 24, shade(ORANGE, 1.05), { cap: false });
  g.cylinder(0, high - 0.45, 0, r * 0.94, high - 0.25, r + 0.22, 24, ORANGE, { cap: false });
  g.cylinder(0, high - 0.25, 0, r + 0.22, high, r + 0.22, 24, shade(ORANGE, 1.08));
}

/** Goce Delčev and Dame Gruev, on horseback. They look at the warrior. */
const revolutionary =
  (arm: 'up' | 'down'): Put =>
  (y, p, h) => {
    within(y, p, h, (g) => {
      drum(g, 3.7, 1.65);
      rider(g, -0.25, 3.7, 0, 2.75, 0, 0, shade(BRONZE, 0.86), arm === 'up');
    });
    y.block(p.x, p.z, 1.7, 1.7, p.angle, h - 1, h + 7);
  };

/** Somebody of bronze on the same sort of foot. */
const standing =
  (tall: number, high = 2.6): Put =>
  (y, p, h) => {
    within(y, p, h, (g) => {
      drum(g, high, 1.05);
      figure(g, 0, high, 0, tall, 0, shade(BRONZE, 0.86));
    });
    y.block(p.x, p.z, 1.2, 1.2, p.angle, h - 1, h + high + tall);
  };

/** An emperor of white marble on his throne. */
const emperor =
  (high: number, size: number): Put =>
  (y, p, h) => {
    const w = size * 0.62;
    within(y, p, h, (g) => {
      for (const [d, a, b] of [
        [0.9, -0.8, 0.25],
        [0.55, 0.25, 0.5],
      ] as const)
        g.box(-w - d, a, -w - d, w + d, b, w + d, shade(MARBLE, 0.9));
      g.box(-w, 0.5, -w, w, high - 0.3, w, MARBLE, { base: shade(MARBLE, 0.88) });
      g.box(w, high * 0.3, -w * 0.7, w + 0.04, high * 0.75, w * 0.7, shade(MARBLE, 0.8));
      g.box(-w - 0.2, high - 0.3, -w - 0.2, w + 0.2, high, w + 0.2, MARBLE, { bottom: true });
      throned(g, 0, high, 0, size, 0, shade(MARBLE, 1.02));
    });
    y.block(p.x, p.z, w + 0.3, w + 0.3, p.angle, h - 1, h + high + size);
  };

/** The boatmen of Salonica: young men with bombs under their coats, all in a knot. */
const boatmen: Put = (y, p, h) => {
  within(y, p, h, (g) => {
    g.cylinder(0, -0.6, 0, 3, 0.35, 2.9, 18, shade(MARBLE, 0.8));
    drum(g, 2.3, 1.9);
    const pose = ['up', 'point', 'down', 'fist', 'down', 'up'] as const;
    pose.forEach((arm, i) => {
      const a = (i / 6) * Math.PI * 2;
      figure(
        g,
        Math.cos(a) * 1.15,
        2.3 + (i % 3) * 0.3,
        Math.sin(a) * 1.15,
        3,
        a + 0.4 * ((i % 3) - 1),
        shade(BRONZE, 0.8),
        {
          arm,
          robe: i % 3 === 1,
        },
      );
    });
  });
  y.block(p.x, p.z, 2.1, 2.1, 0, h - 1, h + 5.5);
};

/** The little round temple of white columns by the officers' house. */
const rotunda: Put = (y, p, h) => {
  const white = shade(MARBLE, 1.02);
  within(y, p, h, (g) => {
    for (let k = 0; k < 3; k++)
      g.cylinder(
        0,
        k ? k * 0.18 - 0.02 : -1,
        0,
        4.9 - k * 0.35,
        (k + 1) * 0.18,
        4.9 - k * 0.35,
        28,
        shade(white, 0.9),
      );
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      columns(g, Math.cos(a) * 3.55, Math.cos(a) * 3.55, Math.sin(a) * 3.55, 1, 0.54, 4.5, 0.34, white);
    }
    g.cylinder(0, 4.5, 0, 4.05, 5.1, 4.05, 28, white);
    g.cylinder(0, 4.52, 0, 3.05, 4.5, 3.05, 20, shade(white, 0.7));
    g.cylinder(0, 5.1, 0, 4.15, 5.45, 4.5, 28, white);
    g.cylinder(0, 5.45, 0, 4.2, 5.75, 4.1, 28, white);
    const n = 6;
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n) * (Math.PI / 2), ((i + 1) / n) * (Math.PI / 2)];
      const top = i === n - 1;
      g.cylinder(
        0,
        5.7 + Math.sin(a) * 2.2,
        0,
        Math.cos(a) * 3.95,
        5.7 + Math.sin(b) * 2.2,
        Math.max(0.05, Math.cos(b) * 3.95),
        28,
        shade(white, 0.97),
        { cap: top },
      );
    }
    // Whoever stands in it.
    g.box(-0.55, 0.5, -0.55, 0.55, 1.7, 0.55, ORANGE);
    figure(g, 0, 1.7, 0, 1.9, 0, BRONZE);
  });
  y.block(p.x, p.z, 3.4, 3.4, p.angle, h - 1, h + 8);
};

const FLOWERS = [rgb(0xd0402c), rgb(0xe8b62c), rgb(0xc9322c), rgb(0xf0c94a)] as const;
/** A square of flowers on the lower terrace: a frame of stone, red outside and yellow within. */
const bed: Put = (y, p, h) => {
  within(y, p, h, (g) => {
    const r = 3.3;
    g.box(-r, -0.3, -r, r, 0.35, r, LEDGE, { top: rgb(0x5a6b34) });
    for (let i = 0; i < 9; i++)
      for (let k = 0; k < 9; k++) {
        const [u, v] = [(i - 4) * 0.68, (k - 4) * 0.68];
        const mid = Math.max(Math.abs(i - 4), Math.abs(k - 4));
        const c = mid === 4 ? rgb(0x6d8a3c) : FLOWERS[mid < 2 ? 1 : mid === 2 ? 3 : (i + k) % 2 ? 0 : 2]!;
        g.cylinder(u, 0.3, v, 0.33, 0.62 + ((i * 7 + k * 3) % 4) * 0.04, 0.14, 5, c);
      }
  });
  y.block(p.x, p.z, 3.2, 3.2, p.angle, h - 1, h + 0.5, false);
};

/** A tall grey mast with floodlights on top. */
const floodlight: Put = (y, p, h) => {
  within(y, p, h, (g) => {
    g.cylinder(0, -0.4, 0, 0.35, 0.3, 0.35, 10, shade(ZINC, 0.8));
    g.cylinder(0, 0.3, 0, 0.17, 14.4, 0.09, 9, ZINC, { cap: false });
    g.box(-1.3, 14.3, -0.08, 1.3, 14.46, 0.08, ZINC, { bottom: true });
    for (const u of [-1.15, -0.4, 0.4, 1.15])
      for (const s of [-1, 1])
        g.box(u - 0.24, 14, s > 0 ? 0.1 : -0.5, u + 0.24, 14.3, s > 0 ? 0.5 : -0.1, rgb(0x565b61), {
          bottom: true,
        });
  });
  y.block(p.x, p.z, 0.25, 0.25, 0, h - 1, h + 12);
};

/** Five lanterns on a post of dark iron. */
const lamp: Put = (y, p, h) => {
  candelabra(y.solid, p.x, h + 0.1, p.z, IRON, 4.9);
  y.block(p.x, p.z, 0.4, 0.4, 0, h - 1, h + 4, false);
};

const ball: Put = (y, p, h) => {
  const g = y.solid;
  g.cylinder(p.x, h, p.z, 0.3, h + 0.22, 0.22, 10, LEDGE);
  ellipsoid(g, [p.x, h + 0.6, p.z], [0.45, 0.45, 0.45], shade(MARBLE, 0.98), 12, 8);
  y.block(p.x, p.z, 0.35, 0.35, 0, h - 1, h + 1, false);
};

/** A box with a small red maple in it, or clipped green. */
const pot =
  (maple: boolean): Put =>
  (y, p, h) => {
    within(y, p, h, (g) => {
      g.box(-0.55, 0, -0.55, 0.55, 0.95, 0.55, rgb(0x5b4c42), { top: rgb(0x3b3028) });
      if (maple) {
        g.cylinder(0, 0.9, 0, 0.06, 1.7, 0.05, 5, rgb(0x5a4030), { cap: false });
        for (const [u, v, w, r] of [
          [0, 2.2, 0, 0.75],
          [0.45, 1.8, 0.2, 0.5],
          [-0.4, 1.85, -0.3, 0.52],
        ] as const)
          ellipsoid(g, [u, v, w], [r, r * 0.8, r], rgb(0x7c2330), 7, 5);
      } else ellipsoid(g, [0, 1.35, 0], [0.55, 0.6, 0.55], rgb(0x4d6b33), 8, 6);
    });
    y.block(p.x, p.z, 0.55, 0.55, p.angle, h - 1, h + 1.6, false);
  };

/** Fountains that swim in the river, on both sides of the bridge. */
const afloat: Put = (y, p) => {
  within(y, p, y.lie.level(p.x, p.z), (g) => {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      arc(g, [c * 8.6, 0, s * 8.6], [c * 3, 0, s * 3], 3.2);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      jet(g, Math.cos(a) * 1.3, 0, Math.sin(a) * 1.3, 6.5, 0.12);
    }
    jet(g, 0, 0, 0, 10, 0.18);
  });
};

/** A low pavilion of glass under a white cornice: a kiosk, or the way down to a garage. */
const pavilion =
  (long: number, wide: number): Put =>
  (y, p, h) => {
    within(y, p, h, (g) => {
      g.box(-long, -0.6, -wide, long, 0.3, wide, LEDGE);
      g.box(-long + 0.15, 0.3, -wide + 0.15, long - 0.15, 2.7, wide - 0.15, rgb(0x5f7680));
      const n = Math.round(long / 0.9);
      for (let i = 0; i <= n; i++)
        for (const s of [-1, 1]) {
          const u = -long + (2 * long * i) / n;
          g.box(u - 0.06, 0.3, s * wide - 0.12, u + 0.06, 2.7, s * wide + 0.12, MARBLE);
        }
      for (const s of [-1, 1])
        for (const e of [-1, 0, 1])
          g.box(
            s * long - 0.12,
            0.3,
            e * (wide - 0.1) - 0.1,
            s * long + 0.12,
            2.7,
            e * (wide - 0.1) + 0.1,
            MARBLE,
          );
      g.box(-long - 0.3, 2.7, -wide - 0.3, long + 0.3, 3.1, wide + 0.3, MARBLE, { bottom: true });
      g.box(-long - 0.55, 3.1, -wide - 0.55, long + 0.55, 3.35, wide + 0.55, MARBLE, { bottom: true });
    });
    stop(y, p, -long, -wide, long, wide, h - 1, h + 3.3);
  };

const IN_ROWS: readonly Piece[] = [
  ...[-20, -7.5, 6].flatMap((a) => [piece(a, -18.2, 0, 1, lamp), piece(a, 17.2, 0, 1, lamp)]),
  ...[-5.9, 4.4].map((v) => piece(-31.5, v, 0, 1, lamp)),
  ...[-5.6, 3.2].flatMap((v) => [piece(-43.6, v, 0, 1, lamp), piece(-39.6, v, 0, 1, lamp)]),
  ...[
    [-31.4, -22.4],
    [-31.4, 21.6],
    [12.5, -22.4],
    [12.5, 21.8],
    [62, -24],
    [68, 24],
    [-47.5, -44],
    [-47.5, 44],
  ].map(([a, v]) => piece(a!, v!, Math.PI / 2, 1, floodlight)),
  ...[-9.5, -6.4, 6, 9].map((v, i) => piece(-24.5, v, 0, 1, pot(i % 3 === 0))),
  ...[-8, 7.5].map((v) => piece(-26.8, v, 0, 1, pot(false))),
  ...[-4, -1.6, 0.8, 3.2].map((v) => piece(-25.6, v, 0, 1, ball)),
  ...[-9, -3, 3, 9].flatMap((v) => [piece(18.4, v, 0, 1, ball)]),
];

/** All of it, for `monuments.ts` to put up. */
export const PIECES: readonly Piece[] = [
  { x: SQUARE.x, z: SQUARE.z, angle: ANGLE, build: stairs },
  piece(...HERO, Math.PI, 17, warrior),
  { ...piece(0, 0, 0, 1, jets), clear: [-13, -9, 13, 9] },
  on(-84.3, 57.8, ANGLE + 0.5, 2, banner),
  on(-72.6, 78.5, ANGLE, 3, revolutionary('up')),
  on(-89, 60.6, ANGLE, 3, revolutionary('down')),
  on(-163.7, 187.4, -1.35, 4, emperor(3.4, 5.2)),
  on(-79.9, 20.3, -0.74, 4, emperor(4.6, 4.6)),
  on(-31.4, 73.4, -0.74, 4, boatmen),
  on(-66.5, 107.6, ANGLE + 1.6, 2, standing(3.3)),
  on(-184.7, 106.5, -0.6, 2, standing(3)),
  on(-47.5, 284.8, 1.2, 2, standing(2.6, 1.8)),
  on(-3.6, 117.6, -1.2, 2, standing(2.8, 2)),
  on(60.2, 77.6, -1.2, 2, standing(2.8, 2)),
  on(-132, 47, -0.74, 6, rotunda),
  ...(
    [
      [-72.5, 28],
      [-63.8, 37.6],
      [-46.5, 56.5],
      [-37.7, 66.4],
    ] as const
  ).map(([x, z]) => on(x, z, ANGLE, 4, bed)),
  { x: -49, z: -18.5, angle: 0, build: afloat },
  { x: 9.4, z: 49.5, angle: 0.3, build: afloat },
  on(49.7, -23.9, 0.81, 4, pavilion(3.5, 3.1)),
  on(108.8, -67.9, 1.54, 5, pavilion(4.4, 2.6)),
  ...IN_ROWS,
];
