/** The smaller things that everybody has a picture of: the carousel, and bronzes that sit in the street. */
import { type GeoBuilder, type P3, rgb, shade } from '../render/geo';
import { BRONZE, figure, MARBLE } from './figures';
import { type Builder, CREAM, GOLD, mass, onWalls, type Spot, within, WHITE } from './masonry';
import type { Yard } from './raise';

type Put = (y: Yard, p: Spot, h: number) => void;

const PINK = rgb(0xc9505a);
const TILES = rgb(0xb4553a);

/** A carousel as in the old days, by the river. */
export const carousel: Put = (y, p, h) => {
  within(y, p, h, (g) => {
    const [r, n] = [5.6, 16];
    g.cylinder(0, -0.6, 0, r + 0.5, 0.3, r + 0.5, 24, shade(MARBLE, 0.85));
    g.cylinder(0, 0.3, 0, r, 0.55, r, 24, rgb(0x9a5a3c));
    g.cylinder(0, 0.55, 0, 1.5, 4.6, 1.3, 12, CREAM);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beam(
        [Math.cos(a) * 1.56, 0.9, Math.sin(a) * 1.56],
        [Math.cos(a) * 1.4, 4.4, Math.sin(a) * 1.4],
        0.09,
        GOLD,
      );
    }
    // A roof of stripes with a rim of boards and lights.
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
      const at = (t: number, rad: number, up: number): P3 => [Math.cos(t) * rad, up, Math.sin(t) * rad];
      const c = i % 2 ? CREAM : PINK;
      g.tri(at(b, r + 0.35, 4.7), at(a, r + 0.35, 4.7), [0, 7.2, 0], c);
      g.tri(at(a, r + 0.35, 4.7), at(b, r + 0.35, 4.7), [0, 4.72, 0], shade(CREAM, 0.7));
      g.quad(
        at(b, r + 0.4, 4.05),
        at(a, r + 0.4, 4.05),
        at(a, r + 0.4, 4.85),
        at(b, r + 0.4, 4.85),
        i % 2 ? PINK : CREAM,
      );
      g.quad(
        at(a, r + 0.34, 4.05),
        at(b, r + 0.34, 4.05),
        at(b, r + 0.34, 4.85),
        at(a, r + 0.34, 4.85),
        shade(CREAM, 0.8),
      );
      const [x, , z] = at(a, r + 0.42, 0);
      g.box(x - 0.1, 4.38, z - 0.1, x + 0.1, 4.58, z + 0.1, rgb(0xfff0b8), { bottom: true });
    }
    g.cylinder(0, 7, 0, 0.35, 7.7, 0.2, 10, GOLD);
    g.cylinder(0, 7.7, 0, 0.08, 9, 0.03, 6, GOLD);
    // Horses on poles, in two rows.
    for (const [rad, k] of [
      [4.6, 10],
      [3, 7],
    ] as const)
      for (let i = 0; i < k; i++) {
        const a = ((i + (rad > 4 ? 0 : 0.5)) / k) * Math.PI * 2;
        const [x, z] = [Math.cos(a) * rad, Math.sin(a) * rad];
        g.beam([x, 0.55, z], [x, 4.6, z], 0.035, GOLD);
        horse(g, x, 1 + 0.45 * ((i * 5) % 3) * 0.6, z, a + Math.PI / 2, i % 3 ? WHITE : rgb(0x7b4a33));
      }
  });
  y.block(p.x, p.z, 4.9, 4.9, 0, h - 1, h + 5);
};

/** A small horse at the gallop. */
function horse(g: GeoBuilder, x: number, y: number, z: number, turn: number, c = WHITE): void {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const at = (u: number, up: number, v: number): P3 => [x + u * cos - v * sin, y + up, z + u * sin + v * cos];
  g.beam(at(-0.5, 0.62, 0), at(0.45, 0.68, 0), 0.23, c);
  g.beam(at(0.4, 0.72, 0), at(0.75, 1.25, 0), 0.14, c);
  g.beam(at(0.72, 1.24, 0), at(1.05, 1.08, 0), 0.1, c);
  g.beam(at(-0.52, 0.72, 0), at(-0.85, 0.3, 0), 0.06, shade(c, 0.6));
  for (const v of [-0.13, 0.13]) {
    g.beam(at(0.38, 0.55, v), at(0.72, 0.22, v), 0.055, c);
    g.beam(at(-0.42, 0.55, v), at(-0.72, 0.1, v), 0.055, c);
  }
  g.beam(at(-0.18, 0.86, 0), at(0.2, 0.86, 0), 0.15, PINK);
}

/** The bull on Macedonia Street, rubbed bright by everyone who sat on it. */
export const bull: Put = (y, p, h) => {
  within(y, p, h, (g) => {
    const c = BRONZE;
    g.box(-1.7, -0.5, -0.8, 1.7, 0.12, 0.8, shade(MARBLE, 0.8));
    g.beam([-1.05, 1.1, 0], [0.2, 1.18, 0], 0.46, c);
    g.beam([0.05, 1.22, 0], [0.95, 1.3, 0], 0.54, c);
    g.beam([0.85, 1.3, 0], [1.42, 0.98, 0], 0.32, c);
    g.beam([1.35, 1.02, 0], [1.68, 0.72, 0], 0.21, shade(c, 1.15));
    for (const s of [-1, 1]) {
      g.beam([1.3, 1.2, 0.2 * s], [1.42, 1.32, 0.55 * s], 0.075, shade(c, 1.35));
      g.beam([1.42, 1.32, 0.55 * s], [1.62, 1.62, 0.56 * s], 0.045, shade(c, 1.45));
      g.beam([0.75, 0.95, 0.3 * s], [0.9 + 0.12 * s, 0.1, 0.34 * s], 0.14, c);
      g.beam([-0.95, 0.95, 0.27 * s], [-1.1 - 0.12 * s, 0.1, 0.32 * s], 0.14, c);
    }
    g.beam([-1.45, 1.25, 0], [-1.72, 0.55, 0.15], 0.05, c);
  });
  y.block(p.x, p.z, 1.6, 0.7, p.angle, h - 1, h + 1.7, false);
};

/** Somebody sitting on something low, with hands to the front. */
function seated(g: GeoBuilder, x: number, z: number, turn: number, low: number): void {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const at = (u: number, up: number, v: number): P3 => [x + u * cos - v * sin, up, z + u * sin + v * cos];
  const c = BRONZE;
  g.beam(at(0, low, 0), at(0.1, low + 0.62, 0), 0.19, c);
  g.beam(at(0.13, low + 0.68, 0), at(0.17, low + 0.92, 0), 0.12, c);
  for (const s of [-1, 1]) {
    g.beam(at(0, low + 0.05, 0.12 * s), at(0.46, low + 0.12, 0.17 * s), 0.095, c);
    g.beam(at(0.46, low + 0.12, 0.17 * s), at(0.42, 0.05, 0.17 * s), 0.075, c);
    g.beam(at(0.1, low + 0.55, 0.2 * s), at(0.52, low + 0.32, 0.12 * s), 0.055, c);
  }
}

/** The shoe-cleaner behind his box. */
export const cleaner: Put = (y, p, h) => {
  within(y, p, h, (g) => {
    g.box(-0.9, -0.4, -0.7, 1.1, 0.03, 0.7, shade(MARBLE, 0.75));
    g.box(-0.25, 0, -0.2, 0.2, 0.3, 0.2, shade(BRONZE, 0.8));
    seated(g, 0, 0, 0, 0.32);
    g.box(0.55, 0, -0.18, 0.95, 0.34, 0.18, shade(BRONZE, 1.2));
    g.box(0.62, 0.34, -0.06, 0.92, 0.42, 0.06, BRONZE);
  });
  y.block(p.x, p.z, 0.9, 0.5, p.angle, h - 1, h + 1.2, false);
};

/** The beggar, close to the ground. */
export const beggar: Put = (y, p, h) => {
  within(y, p, h, (g) => {
    g.box(-0.7, -0.4, -0.7, 0.9, 0.03, 0.7, shade(MARBLE, 0.75));
    seated(g, 0, 0, 0, 0.18);
    g.cylinder(0.75, 0.03, 0, 0.1, 0.14, 0.16, 8, shade(BRONZE, 1.3));
  });
  y.block(p.x, p.z, 0.7, 0.5, p.angle, h - 1, h + 1, false);
};

/** Girls out shopping, with bags. */
export const shoppers: Put = (y, p, h) => {
  within(y, p, h, (g) => {
    for (const s of [-1, 1]) {
      figure(g, 0, 0, 0.42 * s, 1.75, 0.15 * s, BRONZE, { robe: s > 0 });
      g.box(-0.12, 0.3, 0.72 * s - 0.08, 0.14, 0.68, 0.72 * s + 0.08, shade(BRONZE, 1.3));
    }
  });
  y.block(p.x, p.z, 0.4, 0.9, p.angle, h - 1, h + 1.7, false);
};

/** Whoever dived off the Stone Bridge is still at it: there are only the legs. */
export const diver: Put = (y, p) => {
  const water = y.lie.level(p.x, p.z);
  within(y, p, water, (g) => {
    for (const s of [-1, 1]) {
      g.beam([0, -1, 0.22 * s], [0.16 * s, 1.25, 0.26 * s], 0.21, BRONZE);
      g.beam([0.16 * s, 1.25, 0.26 * s], [0.42 * s, 2.5, 0.24 * s], 0.15, BRONZE);
      g.beam([0.42 * s, 2.5, 0.24 * s], [0.62 * s, 2.92, 0.24 * s], 0.09, BRONZE);
    }
  });
};

/** The covered market: a long low hall of stone with a gate in every side, and a garden in the middle. */
export const bezisten: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const wall = p.top - 1.4;
  y.stop(p, wall);
  mass(y, p.rings, y0, wall, rgb(0xcdbb9e));
  onWalls(y, p.rings, 6, (g, l) => {
    const foot = p.high;
    const bays = Math.max(1, Math.round(l / 4.6));
    for (let i = 0; i < bays; i++) {
      const u = -l / 2 + ((i + 0.5) * l) / bays;
      const gate = i === bays >> 1;
      const [w, h] = gate ? [1.5, 3.4] : [0.55, 1.5];
      const low = gate ? foot : foot + 1.7;
      // An arch of two colours, dark inside.
      g.box(u - w - 0.3, low, 0, u + w + 0.3, low + h, 0.12, rgb(0xe6d8bd), { bottom: true });
      g.box(u - w, low, 0, u + w, low + h - 0.3, 0.16, rgb(0x3b2f2a), { bottom: true });
      for (let k = 0; k < 7; k++) {
        const [a, b] = [(k / 7) * Math.PI, ((k + 1) / 7) * Math.PI];
        const at = (t: number, r: number, d: number): P3 => [
          u + Math.cos(t) * r,
          low + h - 0.3 + Math.sin(t) * r * 0.8,
          d,
        ];
        g.quad(
          at(a, w, 0.17),
          at(a, w + 0.34, 0.17),
          at(b, w + 0.34, 0.17),
          at(b, w, 0.17),
          k % 2 ? TILES : CREAM,
        );
        g.tri(at(a, w, 0.16), at(b, w, 0.16), [u, low + h - 0.3, 0.16], rgb(0x3b2f2a));
      }
    }
  });
  y.sloped(p.rings, wall, 0.55, TILES);
};
