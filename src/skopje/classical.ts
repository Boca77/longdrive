/** The white halls with columns that went up along the river about 2012. */
import { frame, rgb, shade, type P3, type Rgb } from '../render/geo';
import { figure } from './figures';
import {
  balusters,
  balustrade,
  columns,
  cornice,
  from,
  onWalls,
  pediment,
  pilasters,
  rect,
  round,
  stop,
  within,
  GOLD,
  WHITE,
  type Builder,
  type Spot,
} from './masonry';
import { LEAD, type Yard } from './raise';

export const DOME = rgb(0x4d4a4b);
export const SMOKED = rgb(0x39444c);
const SAND = rgb(0xdccbab);

/** Round, with a ring of pillars, a drum with a band of glass, and a dark dome on top. */
export function rotunda(
  y: Yard,
  p: Spot,
  u: number,
  v: number,
  r: number,
  y0: number,
  high: number,
  c: Rgb,
  { pairs = false, dome = DOME, glass = false }: { pairs?: boolean; dome?: Rgb; glass?: boolean } = {},
): void {
  const g = y.solid;
  const [x, z] = from(p, u, v);
  const deck = y0 + 1.2;
  const beam = y0 + high * 0.62;
  g.cylinder(x, y0 - 1, z, r + 0.5, deck, r + 0.3, 32, shade(c, 0.88));
  y.round(round(p, u, v, r * 0.8, 24), deck, beam, 0, 3, 0, 5, SMOKED);
  const n = pairs ? 12 : Math.round((r * Math.PI * 2) / 3.4);
  for (let i = 0; i < n; i++)
    for (const e of pairs ? [-0.075, 0.075] : [0]) {
      const a = p.angle + (i / n) * Math.PI * 2 + e;
      g.at = frame(x + Math.cos(a) * (r - 0.9), 0, z + Math.sin(a) * (r - 0.9), a);
      columns(g, 0, 0, 0, 1, deck, beam, Math.min(0.75, r * 0.07), c);
    }
  g.reset();
  g.cylinder(x, beam, z, r - 0.1, beam + high * 0.1, r - 0.1, 36, c, { cap: false });
  g.cylinder(x, beam - 0.02, z, r * 0.78, beam, r - 0.1, 36, shade(c, 0.7), { cap: false });
  g.cylinder(x, beam + high * 0.1, z, r, beam + high * 0.12, r + 0.8, 36, c, { cap: false });
  g.cylinder(x, beam + high * 0.12, z, r + 0.8, beam + high * 0.15, r + 0.8, 36, c);
  const d = r * (glass ? 0.92 : 0.74);
  const drum = beam + high * 0.15;
  const eaves = y0 + high;
  g.cylinder(x, drum, z, d, eaves, d, 32, c, { cap: false });
  for (let i = 0; i < 16; i++) {
    const a = p.angle + (i / 16) * Math.PI * 2;
    g.at = frame(x + Math.cos(a) * d, 0, z + Math.sin(a) * d, a);
    const w = (d * Math.PI) / 16;
    g.box(
      -0.2,
      drum + (eaves - drum) * 0.3,
      -w * 0.62,
      0.06,
      eaves - (eaves - drum) * 0.22,
      w * 0.62,
      SMOKED,
    );
  }
  g.reset();
  g.cylinder(x, eaves, z, d + 0.6, eaves + 0.6, d + 0.6, 32, c);
  if (glass) {
    // A crown of dark glass under the dome.
    g.cylinder(x, eaves + 0.6, z, d * 0.86, eaves + 4.6, d * 0.86, 28, SMOKED, { cap: false });
    g.cylinder(x, eaves + 4.6, z, d * 0.92, eaves + 5.1, d * 0.92, 28, DOME);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const [s, t] = [Math.cos(a) * d * 0.87, Math.sin(a) * d * 0.87];
      g.beam([x + s, eaves + 0.6, z + t], [x + s, eaves + 4.7, z + t], 0.12, DOME);
    }
    y.dome(x, eaves + 5.1, z, d * 0.8, dome, 0.45, 28);
    flag(y, x, eaves + 5 + d * 0.36, z, 7);
  } else {
    y.dome(x, eaves + 0.6, z, d * 0.96, dome, 0.78, 24);
    flag(y, x, eaves + 0.5 + d * 0.75, z, 6);
  }
  y.block(x, z, r * 0.72, r * 0.72, p.angle, y0 - 3, eaves);
  y.block(x, z, r * 0.72, r * 0.72, p.angle + Math.PI / 4, y0 - 3, eaves);
}

/** The sun of the flag is only a dot from down here. */
export function flag(y: Yard, x: number, h: number, z: number, high: number): void {
  const g = y.solid;
  g.cylinder(x, h - 0.4, z, 0.07, h + high, 0.045, 5, WHITE);
  const red = rgb(0xd32a1e);
  g.at = frame(x, h + high, z, 0.5);
  const wave = (k: number): P3 => [k * 0.72, -0.12 * k * 0.4, Math.sin(k * 1.7) * 0.16];
  for (let k = 0; k < 3; k++) {
    const [a, b] = [wave(k), wave(k + 1)];
    const low = (q: P3): P3 => [q[0], q[1] - 1.15, q[2]];
    g.quad(low(a), low(b), b, a, red);
    g.quad(low(b), low(a), a, b, red);
  }
  g.cylinder(1.05, -0.62, 0.12, 0.2, -0.55, 0.2, 7, GOLD);
  g.reset();
}

/** The museum by the bridge: pillars as high as the house, and a gable with a battle in it. */
export const archaeology =
  (gable: boolean, turret: 0 | 1 | -1, side: 1 | -1, c = rgb(0xefe6d6)): Builder =>
  (y, p) => {
    const y0 = p.low - 0.5;
    const { long: l, wide: w, top } = p;
    const foot = p.high + 1.1;
    const beam = top - 3;
    y.stop(p);
    y.round(p.rings, y0, foot, 0, 1, 6, 3, shade(c, 0.85));
    y.round(p.rings, foot, beam, 0, 3, 0, 5, SMOKED);
    y.round(p.rings, beam, top + 1, 0, 1, 6, 3, c);
    y.cap(p.rings, top + 0.6, rgb(0xa9a49b));
    cornice(y, p.rings, top + 0.4, 0.6, 1.5, c);
    cornice(y, p.rings, beam + 0.9, 0.35, 0.35, shade(c, 0.94));
    onWalls(y, p.rings, 5, (g, long) => {
      const n = Math.max(2, Math.round(long / 3.3));
      g.box(-long / 2 - 0.4, y0, 0, long / 2 + 0.4, foot, 1.7, shade(c, 0.88));
      columns(g, -long / 2 + 0.7, long / 2 - 0.7, 0.85, n, foot, beam, 0.62, c);
      g.box(-long / 2, beam, 0, long / 2, top + 0.4, 1.25, c, { bottom: true });
      for (let u = -long / 2 + 0.4; u < long / 2; u += 0.9)
        g.box(u, top + 0.02, 1.25, u + 0.4, top + 0.4, 1.45, shade(c, 0.9), { bottom: true });
    });
    if (gable)
      within(y, p, 0, (g) => {
        const front = (w + 1.7) * side;
        pediment(g, -l * 0.86, l * 0.86, -w * side, front, top + 1, l * 0.3, c, shade(LEAD, 0.7));
        for (let i = -3; i <= 3; i++)
          figure(
            g,
            i * l * 0.14,
            top + 1.5,
            front + 0.2 * side,
            1.4 + (3 - Math.abs(i)) * 0.7,
            (side * Math.PI) / 2,
            shade(c, 0.95),
            {
              arm: i % 2 ? 'up' : 'down',
            },
          );
      });
    if (turret) {
      const r = Math.min(w * 0.9, 9.5);
      rotunda(y, p, turret * (l - r * 0.35), (w - r * 0.55) * side, r, y0, top + 4 - y0, c, {
        dome: rgb(0x6d6c6e),
      });
    }
  };

/** The police that looks after money: one great drum on pairs of pillars. */
export const finance: Builder = (y, p) => {
  rotunda(y, p, 0, 0, p.wide * 0.97, p.low - 0.5, p.top - p.low - 4, SAND, { pairs: true, glass: true });
};

/** Foreign affairs: the colour of sand, dark windows as high as three floors, and gold on the ledge. */
export const foreign =
  (c: Rgb, side: 1 | -1, floors = 3, domed = true): Builder =>
  (y, p) => {
    const y0 = p.low - 0.5;
    const foot = p.high + 4.8;
    const { top } = p;
    y.stop(p);
    y.round(p.rings, y0, foot, 0, 1, 1, 3, shade(c, 0.94));
    cornice(y, p.rings, foot - 0.4, 0.5, 0.5, c);
    y.round(p.rings, foot, top - 1.6, 0, floors, 4, 6, shade(c, 0.9));
    y.round(p.rings, top - 1.6, top + 0.4, 0, 1, 6, 4, c);
    y.cap(p.rings, top + 0.3, rgb(0xa9a49b));
    pilasters(y, p.rings, foot, top - 1.6, 4.6, 0.85, 0.42, shade(c, 1.06));
    cornice(y, p.rings, top - 1.7, 0.35, 0.6, c);
    cornice(y, p.rings, top, 0.5, 1.15, shade(c, 1.05));
    balustrade(y, p.rings, top + 0.5, shade(c, 1.06));
    onWalls(y, p.rings, 8, (g, l) => {
      const n = Math.round(l / 4.6);
      for (let i = 0; i <= n; i++) {
        const u = -l / 2 + 0.4 + ((l - 0.8) * i) / n;
        // Urns by turns with eagles, or what looks like them from below.
        g.cylinder(u, top + 1.4, -0.2, 0.16, top + 1.75, 0.34, 7, GOLD, { cap: false });
        g.cylinder(u, top + 1.75, -0.2, 0.34, top + 2.3, 0.04, 7, GOLD, { cap: false });
        if (i < n) g.box(u + 1.9, top - 1.25, 0, u + 2.7, top - 0.35, 0.34, GOLD);
      }
      if (l > 26) {
        const pw = l * 0.17;
        columns(g, -pw, pw, 1.7, 6, y0 + 0.6, foot - 0.5, 0.42, shade(c, 1.06));
        g.box(-pw - 0.8, foot - 0.5, 0, pw + 0.8, foot, 2.5, c, { bottom: true });
        balusters(g, -pw - 0.7, pw + 0.7, 2.3, foot, shade(c, 1.06));
      }
    });
    if (!domed) return;
    const [x, z] = from(p, 0, p.wide * 0.1 * side);
    const r = Math.min(p.wide * 0.62, 6);
    y.solid.cylinder(x, top, z, r + 0.3, top + 3, r, 24, c, { cap: false });
    y.solid.cylinder(x, top + 3, z, r + 0.5, top + 3.5, r + 0.5, 24, shade(c, 1.05));
    y.dome(x, top + 3.5, z, r, DOME, 0.72, 24);
    flag(y, x, top + 3.4 + r * 0.72, z, 5);
  };

/** The national theatre as it was before the earthquake, or nearly: two towers under dark lids. */
export const theatre: Builder = (y, p) => {
  const c = rgb(0xcfc294);
  const white = rgb(0xf4f0e4);
  const y0 = p.low - 0.5;
  const { long: l, wide: w, top } = p;
  y.stop(p);
  const g = y.solid;
  const foot = p.high + 1.2;
  y.round(p.rings, y0, foot, 0, 1, 6, 3, rgb(0xb07f5c));
  y.round(p.rings, foot, top, 0, 3, 4, 9, c);
  y.cap(p.rings, top, rgb(0x8f8a84));
  // Joints as deep as in a wall of great stones.
  for (let h = foot + 0.6; h < top - 1; h += 1.15) cornice(y, p.rings, h, 0.1, 0.06, shade(c, 0.82));
  cornice(y, p.rings, foot + (top - foot) * 0.36, 0.45, 0.45, white);
  cornice(y, p.rings, top - 0.5, 0.6, 0.9, white);
  balustrade(y, p.rings, top + 0.1, white);
  /** A roof like a bell on a square foot. */
  const bell = (u: number, v: number, a: number, base: number, high: number): void => {
    const [x, z] = from(p, u, v);
    g.at = frame(x, 0, z, p.angle);
    const rows = 7;
    const at = (j: number): [number, number] => {
      const t = j / rows;
      return [a * Math.sqrt(1 - t ** 2.6) * 0.98 + 0.25, base + high * t];
    };
    for (let j = 0; j < rows; j++) {
      const [[r0, h0], [r1, h1]] = [at(j), at(j + 1)];
      for (let k = 0; k < 4; k++) {
        const s = (q: number, h: number, e: number): P3 => {
          const [m, n] = [q, e * q];
          return k === 0 ? [m, h, -n] : k === 1 ? [n, h, m] : k === 2 ? [-m, h, n] : [-n, h, -m];
        };
        g.quad(s(r0, h0, -1), s(r0, h0, 1), s(r1, h1, 1), s(r1, h1, -1), shade(DOME, 1 + j * 0.05));
      }
    }
    g.cylinder(0, base + high, 0, 0.8, base + high + 1.1, 0.7, 8, DOME);
    g.cylinder(0, base + high + 1.1, 0, 0.95, base + high + 2.4, 0.08, 8, DOME, { cap: false });
    g.beam([0, base + high + 2.3, 0], [0, base + high + 4, 0], 0.05, GOLD);
    for (let k = 0; k < 4; k++) {
      g.at = frame(x, 0, z, p.angle + (k * Math.PI) / 2);
      g.box(a - 0.9, base - 0.2, -1.1, a + 0.25, base + 1.7, 1.1, white, { top: DOME });
      g.box(a + 0.2, base + 0.2, -0.5, a + 0.3, base + 1.3, 0.5, GOLD);
    }
    g.reset();
  };
  for (const s of [-1, 1]) {
    const a = 4.6;
    const [u, v] = [s * (l - a * 0.8), w - a * 0.8];
    const tower = rect(p, u - a, v - a, u + a, v + a);
    y.round(tower, y0, top + 4.6, 0, 4, 1, 9, c);
    for (let h = foot + 0.6; h < top + 3.6; h += 1.15) cornice(y, tower, h, 0.1, 0.06, shade(c, 0.82));
    onWalls(y, tower, 3, (b) => b.box(-1.5, foot + 1, 0.1, 1.5, top + 3, 0.2, white));
    onWalls(y, tower, 3, (b) => {
      for (const h of [0.12, 0.42, 0.72]) {
        const at = foot + (top + 3 - foot) * h;
        b.box(-0.75, at, 0.2, 0.75, at + 2.5, 0.27, rgb(0x4b4038));
        b.box(-0.45, at + 2.75, 0.2, 0.45, at + 3.25, 0.34, GOLD);
      }
    });
    cornice(y, tower, top + 4, 0.7, 0.8, white);
    bell(u, v, a, top + 4.7, 5.2);
    stop(y, p, u - a, v - a, u + a, v + a, y0 - 3, top + 6);
  }
  within(y, p, 0, (b) => {
    const pw = l * 0.34;
    columns(b, -pw, pw, w + 3, 6, y0 + 0.6, foot + 4, 0.5, rgb(0xe8d9a4));
    b.box(-pw - 1, y0, w, pw + 1, y0 + 0.6, w + 4, shade(white, 0.9));
    b.box(-pw - 0.8, foot + 4, w, pw + 0.8, foot + 4.7, w + 3.8, white, { bottom: true });
    balusters(b, -pw - 0.7, pw + 0.7, w + 3.5, foot + 4.7, white);
    for (let i = -3; i <= 3; i++)
      figure(b, i * l * 0.17, top + 1, w - 0.2, 2.9, Math.PI / 2, rgb(0x8d7a4e), {
        robe: i % 2 === 0,
        arm: i % 3 ? 'down' : 'up',
      });
  });
};

/** The museum of the struggle: low, long and white, with rows of little arches. */
export const struggle: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const c = rgb(0xf6f3ec);
  const rose = rgb(0xd9c0aa);
  const { wide: w, top } = p;
  y.stop(p);
  y.round(p.rings, y0, top, 0, 3, 4, 9, c);
  y.round(p.rings, top, top + 1, 0, 1, 6, 9, c);
  y.cap(p.rings, top + 0.6, rgb(0xa9a49b));
  cornice(y, p.rings, top - 0.2, 0.5, 0.8, c);
  cornice(y, p.rings, y0 + (top - y0) * 0.68, 0.4, 0.3, c);
  onWalls(y, p.rings, 30, (g, long) => {
    // Tall blind arches in rose, by threes.
    const n = 10;
    for (let i = 0; i < n; i++) {
      if (i === 4 || i === 5) continue;
      const u = -long / 2 + ((i + 0.5) * long) / n;
      const r = 1.9;
      const [a, b] = [y0 + 2, y0 + (top - y0) * 0.5];
      g.box(u - r - 0.25, a, 0, u - r, b, 0.3, c);
      g.box(u + r, a, 0, u + r + 0.25, b, 0.3, c);
      g.box(u - r, a, 0, u + r, b, 0.1, rose);
      for (let k = 0; k < 10; k++) {
        const at = (j: number, q: number, v: number): P3 => [
          u - Math.cos((j / 10) * Math.PI) * q,
          b + Math.sin((j / 10) * Math.PI) * q,
          v,
        ];
        g.tri([u, b, 0.1], at(k + 1, r, 0.1), at(k, r, 0.1), rose);
        g.quad(at(k + 1, r, 0.3), at(k + 1, r + 0.25, 0.3), at(k, r + 0.25, 0.3), at(k, r, 0.3), c);
      }
      for (const e of [-0.9, 0.9]) g.box(u + e - 0.55, a + 0.6, 0.1, u + e + 0.55, b + 0.2, 0.16, SMOKED);
    }
  });
  const front = -w;
  const [x, z] = from(p, 0, front + 5.5);
  const g = y.solid;
  const drum = round(p, 0, front + 5.5, 9.2, 28);
  y.round(drum, y0, top + 1.6, 0, 3, 1, 9, c);
  cornice(y, drum, top - 0.2, 0.5, 0.7, c);
  g.cylinder(x, top + 1.6, z, 10, top + 2.2, 10, 28, c);
  g.cylinder(x, top + 2.2, z, 8.6, top + 3.6, 8.6, 24, SMOKED, { cap: false });
  y.dome(x, top + 3.6, z, 9, DOME, 0.42, 28);
  flag(y, x, top + 7.3, z, 4);
  y.block(x, z, 7, 7, p.angle, y0 - 2, top + 2);
};
