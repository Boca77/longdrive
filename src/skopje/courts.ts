/** Courts to play on, between the blocks and behind the schools: their ground, lines, goals, hoops and nets. */
import { hash2 } from '../core/math';
import { type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import type { Lie } from './lie';
import type { Yard } from './raise';
import { type Tile, Sport } from './tile';

type Court = Tile['courts'][number];

const WHITE = rgb(0xf4f2ea);
const STEEL = rgb(0x8c9296);
const RING = rgb(0xd9541f);
const NET = rgb(0xdedcd4);
/** By the sort of ground: asphalt and what is painted on it, grass, clay, and sand. */
const HARD = [0x6f7f86, 0x4f7d68, 0x9a5a48, 0x7d8286, 0x4f6f94].map(rgb);
const GRASS = rgb(0x6f9a45);
const CLAY = rgb(0xb8633f);
const SAND = rgb(0xe3cf9c);
const LIFTED = 0.17;

/** From a place on the court to one in the city, at some height over the ground. */
type At = (u: number, v: number, up?: number) => P3;

const placed =
  (lie: Lie, c: Court): At =>
  (u, v, up = 0) => {
    const [cos, sin] = [Math.cos(c.angle), Math.sin(c.angle)];
    const [x, z] = [c.x + u * cos - v * sin, c.z + u * sin + v * cos];
    return [x, lie.height(x, z) + LIFTED + up, z];
  };

/** A piece of ground that follows the land. */
function sheet(g: GeoBuilder, at: At, u0: number, v0: number, u1: number, v1: number, up: number, c: Rgb) {
  const [n, m] = [Math.max(1, Math.ceil((u1 - u0) / 5)), Math.max(1, Math.ceil((v1 - v0) / 5))];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const [a, b] = [u0 + ((u1 - u0) * i) / n, u0 + ((u1 - u0) * (i + 1)) / n];
      const [d, e] = [v0 + ((v1 - v0) * j) / m, v0 + ((v1 - v0) * (j + 1)) / m];
      g.quad(at(a, e, up), at(b, e, up), at(b, d, up), at(a, d, up), c);
    }
}

export function putCourts(lie: Lie, tile: Tile, g: GeoBuilder): void {
  for (const c of tile.courts) {
    const luck = hash2(Math.round(c.x), Math.round(c.z), 51);
    const tone = [HARD[Math.floor(luck * HARD.length)]!, GRASS, CLAY, SAND][c.ground]!;
    const at = placed(lie, c);
    if (c.ground === 1) {
      // Mown in strips.
      const n = Math.max(4, Math.round(c.long / 3));
      for (let i = 0; i < n; i++) {
        const [a, b] = [-c.long + (2 * c.long * i) / n, -c.long + (2 * c.long * (i + 1)) / n];
        sheet(g, at, a, -c.wide, b, c.wide, 0, shade(tone, i % 2 ? 1.06 : 0.95));
      }
    } else sheet(g, at, -c.long, -c.wide, c.long, c.wide, 0, tone);
  }
}

class Painter {
  constructor(
    private readonly g: GeoBuilder,
    private readonly at: At,
    private readonly half: number,
    private readonly c: Rgb,
  ) {}

  line(u0: number, v0: number, u1: number, v1: number): void {
    const l = Math.hypot(u1 - u0, v1 - v0);
    const n = Math.max(1, Math.ceil(l / 5));
    const [p, q] = [(-(v1 - v0) / l) * this.half, ((u1 - u0) / l) * this.half];
    for (let i = 0; i < n; i++) {
      const m = (t: number, s: number): P3 =>
        this.at(u0 + ((u1 - u0) * t) / n + p * s, v0 + ((v1 - v0) * t) / n + q * s, 0.03);
      this.g.quad(m(i, 1), m(i + 1, 1), m(i + 1, -1), m(i, -1), this.c);
    }
  }

  box(u0: number, v0: number, u1: number, v1: number): void {
    this.line(u0, v0, u1, v0);
    this.line(u1, v0, u1, v1);
    this.line(u1, v1, u0, v1);
    this.line(u0, v1, u0, v0);
  }

  arc(u: number, v: number, r: number, from = 0, to = Math.PI * 2): void {
    const n = Math.max(6, Math.round((Math.abs(to - from) * Math.sqrt(r)) / 0.32));
    const a = (k: number): number => from + ((to - from) * k) / n;
    for (let k = 0; k < n; k++)
      this.line(
        u + Math.cos(a(k)) * r,
        v + Math.sin(a(k)) * r,
        u + Math.cos(a(k + 1)) * r,
        v + Math.sin(a(k + 1)) * r,
      );
  }
}

/** Two posts and a bar, with a net behind them. `s` is the end of the court it stands at. */
function goal(y: Yard, at: At, u: number, s: number, half: number, high: number): void {
  const g = y.solid;
  const [a, b] = [at(u, -half), at(u, half)];
  const up = (p: P3, h: number): P3 => [p[0], p[1] + h, p[2]];
  g.beam(a, up(a, high), 0.055, WHITE);
  g.beam(b, up(b, high), 0.055, WHITE);
  g.beam(up(a, high), up(b, high), 0.055, WHITE);
  const deep = high * 0.5 * s;
  const [c, d] = [at(u + deep, -half), at(u + deep, half)];
  for (const [p, q] of [
    [a, c],
    [b, d],
  ] as const) {
    g.beam(up(p, high), q, 0.02, STEEL);
    g.beam(p, q, 0.02, STEEL);
  }
  const mix = (p: P3, q: P3, t: number): P3 => [
    p[0] + (q[0] - p[0]) * t,
    p[1] + (q[1] - p[1]) * t,
    p[2] + (q[2] - p[2]) * t,
  ];
  // Few threads, but enough to see that there is a net.
  const n = Math.max(4, Math.round(half * 2.2));
  for (let i = 0; i <= n; i++) g.beam(mix(up(a, high), up(b, high), i / n), mix(c, d, i / n), 0.008, NET);
  for (let i = 1; i < 4; i++) g.beam(mix(up(a, high), c, i / 4), mix(up(b, high), d, i / 4), 0.008, NET);
  for (const p of [a, b]) y.block(p[0], p[2], 0.08, 0.08, 0, p[1] - 1, p[1] + high, false);
}

/** A hoop on its board, on a bent post behind the line. */
function hoop(y: Yard, c: Court, at: At, u: number, v: number, s: number): void {
  const g = y.solid;
  const foot = at(u + s * 0.9, v, -0.4);
  const neck = at(u + s * 0.9, v, 2.7);
  const head = at(u - s * 0.25, v, 3.35);
  g.beam(foot, neck, 0.09, STEEL);
  g.beam(neck, head, 0.06, STEEL);
  const board = (a: number, h0: number, b: number, h1: number, out: number, tone: Rgb): void => {
    const p = (k: number, h: number, o: number): P3 => at(u - s * (0.3 + o), v + k, h);
    g.quad(p(a, h0, out), p(b, h0, out), p(b, h1, out), p(a, h1, out), tone);
    g.quad(p(b, h0, out - 0.03), p(a, h0, out - 0.03), p(a, h1, out - 0.03), p(b, h1, out - 0.03), tone);
  };
  board(-0.9 * s, 2.9, 0.9 * s, 3.95, 0, WHITE);
  board(-0.92 * s, 2.87, 0.92 * s, 2.95, 0.02, RING);
  board(-0.92 * s, 3.9, 0.92 * s, 3.98, 0.02, RING);
  const n = 10;
  const ring = (k: number, r: number, h: number): P3 => {
    const a = (k / n) * Math.PI * 2;
    return at(u - s * 0.62 + Math.cos(a) * r, v + Math.sin(a) * r, h);
  };
  for (let k = 0; k < n; k++) {
    g.beam(ring(k, 0.23, 3.05), ring(k + 1, 0.23, 3.05), 0.014, RING);
    g.beam(ring(k, 0.23, 3.05), ring(k + 0.5, 0.13, 2.65), 0.007, NET);
  }
  y.block(foot[0], foot[2], 0.12, 0.12, c.angle, foot[1] - 1, foot[1] + 3, false);
}

function net(y: Yard, at: At, half: number, high: number, low: number): void {
  const g = y.solid;
  const [a, b] = [at(0, -half, 0), at(0, half, 0)];
  const up = (p: P3, h: number): P3 => [p[0], p[1] + h, p[2]];
  for (const p of [a, b]) {
    g.beam(up(p, -0.3), up(p, high + 0.05), 0.045, STEEL);
    y.block(p[0], p[2], 0.08, 0.08, 0, p[1] - 1, p[1] + high, false);
  }
  g.beam(up(a, high), up(b, high), 0.035, WHITE);
  const mix = (t: number, h: number): P3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t + h,
    a[2] + (b[2] - a[2]) * t,
  ];
  const n = Math.round(half * 3);
  for (let i = 1; i < n; i++) g.beam(mix(i / n, low), mix(i / n, high), 0.006, INKY);
  for (let h = low; h < high; h += 0.22) g.beam(mix(0, h), mix(1, h), 0.006, INKY);
}
const INKY = rgb(0x4c5256);

/** What only shows from close by. */
export function trimCourts(lie: Lie, tile: Tile, near: (x: number, z: number) => Yard): void {
  for (const c of tile.courts) {
    const y = near(c.x, c.z);
    const at = placed(lie, c);
    const { long: l, wide: w } = c;
    const e = 0.35;
    const paint = new Painter(
      y.solid,
      at,
      c.long > 30 ? 0.06 : 0.035,
      c.sport === Sport.Many ? WHITE : WHITE,
    );
    const many = c.sport === Sport.Many;
    if (c.sport === Sport.Tennis) {
      // As the rules have it, if there is room for that.
      const [a, b, s] = [Math.min(11.89, l - e), Math.min(5.49, w - e), Math.min(4.12, w - 1)];
      paint.box(-a, -b, a, b);
      if (b > s + 0.5) {
        paint.line(-a, -s, a, -s);
        paint.line(-a, s, a, s);
      }
      const serve = Math.min(6.4, a * 0.54);
      paint.line(-serve, -s, -serve, s);
      paint.line(serve, -s, serve, s);
      paint.line(-serve, 0, serve, 0);
      net(y, at, b + 0.4, 1.02, 0.05);
      continue;
    }
    if (c.sport === Sport.Volleyball) {
      const [a, b] = [Math.min(9, l - e), Math.min(4.5, w - e)];
      if (c.ground !== 3) paint.line(-3, -b, -3, b);
      if (c.ground !== 3) paint.line(3, -b, 3, b);
      paint.box(-a, -b, a, b);
      net(y, at, b + 0.4, 2.35, 1.4);
      continue;
    }
    if (c.sport === Sport.Other) {
      paint.box(-l + e, -w + e, l - e, w - e);
      continue;
    }
    const [a, b] = [l - e - 0.4, w - e];
    paint.box(-a, -b, a, b);
    paint.line(0, -b, 0, b);
    paint.arc(0, 0, Math.min(b * 0.45, l > 40 ? 9.15 : l > 17 ? 3 : 1.8));
    const kicks = c.sport !== Sport.Basketball;
    if (kicks) {
      const full = l > 38;
      const area = full ? 16.5 : Math.min(6, a * 0.35);
      for (const s of [-1, 1]) {
        if (full) {
          paint.box(s * a, -Math.min(20.1, b * 0.8), s * (a - area), Math.min(20.1, b * 0.8));
          paint.box(s * a, -9.1, s * (a - 5.5), 9.1);
        } else
          paint.arc(s * a, 0, area, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? 1.5 * Math.PI : Math.PI / 2);
        goal(y, at, s * a, s, full ? 3.66 : 1.5, full ? 2.44 : 2);
      }
    }
    if (many || !kicks) {
      // One hoop alone where the court is but half of one.
      const ends = l > 9.5 ? [-1, 1] : [1];
      for (const s of ends) {
        const far = Math.min(6.4, b - 0.3);
        paint.box(s * a, -1.8, s * (a - 4.6), 1.8);
        paint.arc(s * (a - 4.6), 0, 1.8);
        if (a > 8) paint.arc(s * (a - 1.5), 0, far, s > 0 ? 1.6 : -1.54, s > 0 ? 4.68 : 1.54);
        hoop(y, c, at, s * (a - 0.75 + (many ? 0.9 : 0)), 0, s);
      }
    }
  }
}
