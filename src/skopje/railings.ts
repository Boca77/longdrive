/** What keeps people from falling off the bridges of Skopje: yellow bars mostly, and here and there cast iron. */
import { type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { STEEL } from './look';

export type Railing = 'yellow' | 'rails' | 'gold' | 'black' | 'guard' | 'steel' | 'timber' | 'iron';

const YELLOW = rgb(0xe9c044);
const GOLD = rgb(0xcfab4a);
const BLACK = rgb(0x2b2e33);
const ZINC = rgb(0xaab0b2);
const GLOW = rgb(0xf4e9c8);
/** The wood of the footbridges in the park, painted, and the stone of the one by the pond. */
export const PAINTED = rgb(0xd9cf9e);
export const SANDSTONE = rgb(0xb98e60);

const up = (p: P3, h: number): P3 => [p[0], p[1] + h, p[2]];
const mix = (p: P3, q: P3, t: number): P3 => [
  p[0] + (q[0] - p[0]) * t,
  p[1] + (q[1] - p[1]) * t,
  p[2] + (q[2] - p[2]) * t,
];

/** How far apart the posts are, by the sort of railing. */
const POSTS: Record<Railing, number> = {
  yellow: 2.4,
  rails: 2.2,
  gold: 2.4,
  black: 3,
  guard: 2,
  steel: 2,
  timber: 1.7,
  iron: 3,
};

/**
 * A straight piece from `p` to `q`, which are on the deck. What is thin is left out if there is no `near`,
 * as nobody sees it from far away.
 */
export function railing(kind: Railing, p: P3, q: P3, g: GeoBuilder, near: GeoBuilder | null): void {
  const l = Math.hypot(q[0] - p[0], q[2] - p[2]);
  if (l < 0.05) return;
  const n = Math.max(1, Math.round(l / POSTS[kind]));
  const post = (half: number, high: number, c: Rgb): void => {
    for (let i = 0; i <= n; i++) g.beam(mix(p, q, i / n), up(mix(p, q, i / n), high), half, c);
  };
  const rail = (h: number, half: number, c: Rgb): void => g.beam(up(p, h), up(q, h), half, c);
  /** Upright bars, so many metres apart. */
  const bars = (step: number, lo: number, hi: number, half: number, c: Rgb): void => {
    if (!near) return;
    const m = Math.max(1, Math.round(l / step));
    for (let i = 0; i < m; i++) {
      const at = mix(p, q, (i + 0.5) / m);
      near.beam(up(at, lo), up(at, hi), half, c);
    }
  };
  if (kind === 'yellow') {
    post(0.04, 1.12, YELLOW);
    rail(1.12, 0.045, YELLOW);
    rail(0.2, 0.03, shade(YELLOW, 0.92));
    bars(0.17, 0.2, 1.1, 0.013, YELLOW);
  } else if (kind === 'rails') {
    post(0.05, 1.08, YELLOW);
    for (const h of [0.4, 0.74, 1.08]) rail(h, 0.055, YELLOW);
  } else if (kind === 'gold') {
    post(0.065, 1.24, GOLD);
    rail(1.12, 0.045, GOLD);
    rail(0.22, 0.035, GOLD);
    if (!near) return;
    bars(0.4, 0.22, 1.12, 0.012, GOLD);
    for (let i = 0; i < n; i++) {
      // A star in a ring between every two posts.
      const [a, b] = [mix(p, q, (i + 0.08) / n), mix(p, q, (i + 0.92) / n)];
      near.beam(up(a, 0.25), up(b, 1.08), 0.016, GOLD);
      near.beam(up(a, 1.08), up(b, 0.25), 0.016, GOLD);
      ring(near, p, q, (i + 0.5) / n, l, 0.67, 0.27, 0.018, GOLD);
    }
    for (let i = 0; i <= n; i++) {
      const at = mix(p, q, i / n);
      near.cylinder(at[0], at[1] + 1.24, at[2], 0.085, at[1] + 1.4, 0.03, 6, GOLD);
    }
  } else if (kind === 'black') {
    post(0.15, 1.2, BLACK);
    rail(1.12, 0.1, BLACK);
    rail(0.16, 0.09, BLACK);
    if (!near) return;
    const m = Math.max(1, Math.round(l / 0.86));
    for (let i = 0; i < m; i++) {
      ring(near, p, q, (i + 0.5) / m, l, 0.63, 0.34, 0.035, BLACK);
      ring(near, p, q, (i + 0.5) / m, l, 0.63, 0.14, 0.03, BLACK);
    }
    bars(0.86, 0.2, 1.1, 0.03, BLACK);
  } else if (kind === 'guard') {
    post(0.05, 0.75, shade(ZINC, 0.85));
    rail(0.68, 0.075, ZINC);
    rail(0.52, 0.06, shade(ZINC, 0.9));
  } else if (kind === 'timber') {
    post(0.07, 1.14, PAINTED);
    rail(1.1, 0.065, PAINTED);
    rail(0.12, 0.055, shade(PAINTED, 0.92));
    // A brace in every bay, by turns up and down.
    for (let i = 0; i < n; i++) {
      const [a, b] = [mix(p, q, i / n), mix(p, q, (i + 1) / n)];
      g.beam(up(a, i % 2 ? 1.08 : 0.14), up(b, i % 2 ? 0.14 : 1.08), 0.04, shade(PAINTED, 0.95));
    }
  } else if (kind === 'iron') {
    post(0.2, 1.05, SANDSTONE);
    rail(0.12, 0.14, SANDSTONE);
    rail(0.98, 0.13, shade(SANDSTONE, 1.1));
    bars(0.22, 0.2, 0.9, 0.018, BLACK);
  } else {
    post(0.03, 1.05, STEEL);
    for (const h of [0.35, 0.7, 1.05]) rail(h, 0.025, STEEL);
  }
}

/** A ring that stands in the plane of the railing. */
function ring(
  g: GeoBuilder,
  p: P3,
  q: P3,
  t: number,
  long: number,
  high: number,
  r: number,
  half: number,
  c: Rgb,
): void {
  const n = 8;
  const at = (k: number): P3 => {
    const a = (k / n) * Math.PI * 2;
    return up(mix(p, q, t + (Math.cos(a) * r) / long), high + Math.sin(a) * r);
  };
  for (let k = 0; k < n; k++) g.beam(at(k), at(k + 1), half, c);
}

/** Lanterns in a bunch on a post of cast iron, gold or black. */
export function lanterns(g: GeoBuilder, x: number, y: number, z: number, black: boolean): void {
  const c = black ? BLACK : GOLD;
  const high = black ? 3.1 : 4.6;
  if (black) g.box(x - 0.42, y, z - 0.42, x + 0.42, y + 1.45, z + 0.42, c);
  const foot = black ? y + 1.45 : y;
  g.cylinder(x, foot, z, 0.2, foot + 0.6, 0.1, 8, c, { cap: false });
  g.cylinder(x, foot + 0.6, z, 0.08, foot + high, 0.06, 7, c, { cap: false });
  const lamp = (u: number, h: number, v: number): void => {
    g.cylinder(u, h, v, 0.09, h + 0.42, 0.2, 6, GLOW, { cap: false });
    g.cylinder(u, h + 0.42, v, 0.24, h + 0.62, 0.03, 6, c, { cap: false });
  };
  lamp(x, foot + high, z);
  for (let i = 0; i < 4; i++) {
    const [a, b] = [Math.cos((i * Math.PI) / 2) * 0.62, Math.sin((i * Math.PI) / 2) * 0.62];
    g.beam([x, foot + high * 0.72, z], [x + a, foot + high * 0.8, z + b], 0.04, c);
    lamp(x + a, foot + high * 0.8, z + b);
  }
}

/** The plain grey lamp of the boulevards. It bends over the street, to the side `[tx, tz]`. */
export function mast(g: GeoBuilder, x: number, y: number, z: number, tx: number, tz: number): void {
  g.cylinder(x, y, z, 0.1, y + 8, 0.055, 7, ZINC, { cap: false });
  g.beam([x, y + 7.95, z], [x + tx * 0.8, y + 8.7, z + tz * 0.8], 0.045, ZINC);
  g.beam([x + tx * 0.8, y + 8.7, z + tz * 0.8], [x + tx * 2.1, y + 8.85, z + tz * 2.1], 0.045, ZINC);
  g.beam(
    [x + tx * 1.7, y + 8.8, z + tz * 1.7],
    [x + tx * 2.4, y + 8.83, z + tz * 2.4],
    0.1,
    shade(ZINC, 0.8),
  );
}
