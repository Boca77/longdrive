/** What stands about the main square and beyond, each after its photographs. */
import { BLANK, SHOPS } from '../render/city/facade';
import { frame, rgb, shade, type P3, type Rgb } from '../render/geo';
import { DOME, foreign, SMOKED } from './classical';
import { figure } from './figures';
import {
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
  CREAM,
  GLASS,
  DARK,
  type Builder,
  type Spot,
} from './masonry';
import { signOn } from './signs';
import { LEAD, STONE, type Yard, type Plot } from './raise';

/** Which corner of a plot is closest to a place, as signs of u and v. */
function corner(p: Plot, x: number, z: number): [1 | -1, 1 | -1] {
  const [c, s] = [Math.cos(p.angle), Math.sin(p.angle)];
  const [dx, dz] = [x - p.x, z - p.z];
  return [dx * c + dz * s > 0 ? 1 : -1, dz * c - dx * s > 0 ? 1 : -1];
}

/** Of the square before the bridge. */
const SQUARE = [-105, 100] as const;

/** A roof that leans in steeply from every wall, with windows in it, up to a level part. */
function mansard(y: Yard, p: Plot, y0: number, high: number, c: Rgb): void {
  const deep = high * 0.42;
  const at = (k: number): Plot['rings'] =>
    p.square
      ? rect(p, -p.long + deep * k, -p.wide + deep * k, p.long - deep * k, p.wide - deep * k)
      : p.rings;
  if (!p.square) {
    if (!y.sloped(p.rings, y0, 1.5, c)) y.cap(p.rings, y0 + 0.4, c);
    return;
  }
  const [a, b] = [at(0)[0]!, at(1)[0]!];
  const n = a.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const f = (r: Float32Array, k: number, h: number): P3 => [r[k * 2]!, h, r[k * 2 + 1]!];
    y.solid.quad(f(a, j, y0), f(a, i, y0), f(b, i, y0 + high), f(b, j, y0 + high), c, shade(c, 1.1));
  }
  y.cap(at(1), y0 + high, shade(c, 1.15));
  onWalls(y, p.rings, 6, (g, l) => {
    const n = Math.floor((l - 2) / 4.2);
    for (let i = 0; i < n; i++) {
      const u = (i - (n - 1) / 2) * 4.2;
      g.box(u - 0.85, y0 + 0.4, -deep * 0.8, u + 0.85, y0 + high * 0.68, -0.15, WHITE, { top: c });
      g.box(u - 0.6, y0 + 0.65, -0.15, u + 0.6, y0 + high * 0.6, -0.08, SMOKED);
    }
  });
}

/** The hotel on the square: white, with a round corner that wears a cap of dark ribs. */
export const marriott: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const foot = p.high + 5;
  const { top } = p;
  y.stop(p);
  y.round(p.rings, y0, foot, 0, 1, SHOPS, 3, WHITE);
  cornice(y, p.rings, foot - 0.3, 0.6, 0.6, WHITE);
  const attic = top - 4.4;
  y.round(p.rings, foot, attic, 0, Math.round((attic - foot) / 3.5), 4, 6, WHITE);
  pilasters(y, p.rings, foot, foot + (attic - foot) * 0.72, 5.2, 0.8, 0.36, shade(WHITE, 1.03));
  cornice(y, p.rings, foot + (attic - foot) * 0.72, 0.5, 0.75, WHITE);
  cornice(y, p.rings, attic - 0.2, 0.6, 1.1, WHITE);
  balustrade(y, p.rings, attic + 0.4, WHITE);
  mansard(y, p, attic + 0.2, 4.2, DOME);
  const [a, b] = corner(p, ...SQUARE);
  const r = Math.min(p.wide * 0.5, 9.5);
  const [u, v] = [a * (p.long - r * 0.75), b * (p.wide - r * 0.75)];
  const [x, z] = from(p, u, v);
  const drum = round(p, u, v, r, 28);
  y.round(drum, y0, foot, 0, 1, SHOPS, 3, WHITE);
  y.round(drum, foot, top - 1, 0, Math.round((top - 1 - foot) / 3.5), 4, 6, WHITE);
  const g = y.solid;
  for (let i = 0; i < 14; i++) {
    const t = (i / 14) * Math.PI * 2;
    g.at = frame(x + Math.cos(t) * (r + 0.1), 0, z + Math.sin(t) * (r + 0.1), t);
    columns(g, 0, 0, 0.2, 1, foot + 0.4, foot + (attic - foot) * 0.72, 0.42, WHITE);
  }
  g.reset();
  for (const [h, out] of [
    [foot - 0.3, 0.7],
    [foot + (attic - foot) * 0.72, 1],
    [top - 1.2, 1.2],
  ] as const)
    g.cylinder(x, h, z, r + out, h + 0.7, r + out, 30, WHITE);
  // The cap: glass that bulges behind dark ribs.
  y.dome(x, top - 0.5, z, r + 0.4, shade(GLASS, 0.5), 0.72, 28);
  for (let i = 0; i < 28; i++) {
    const t = (i / 28) * Math.PI * 2;
    for (let k = 0; k < 6; k++) {
      const at = (j: number): P3 => {
        const e = (j / 6) * 1.42;
        const q = (r + 0.62) * Math.cos(e);
        return [x + Math.cos(t) * q, top - 0.5 + Math.sin(e) * (r + 0.6) * 0.72, z + Math.sin(t) * q];
      };
      g.beam(at(k), at(k + 1), 0.13, DOME);
    }
  }
  g.cylinder(x, top + r * 0.7 - 0.4, z, 1.5, top + r * 0.7 + 0.5, 1.2, 14, DOME);
  y.block(x, z, r * 0.75, r * 0.75, p.angle, y0 - 2, top);
  // Its name in red on the round front.
  const t = Math.atan2(SQUARE[1] - z, SQUARE[0] - x);
  for (let i = 0; i < 8; i++) {
    const e = t + (i - 3.5) * 0.085;
    g.at = frame(x + Math.cos(e) * (r + 1.05), top - 2.7, z + Math.sin(e) * (r + 1.05), e);
    g.box(-0.05, 0, -0.3, 0.12, i % 3 ? 1 : 1.25, 0.3, rgb(0xc4262e), { bottom: true });
  }
  g.reset();
};

/** From before the earthquake, or made to look like it: yellow plaster, white frames, a round corner. */
export const ristic: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const c = p.house.mark === 52 ? rgb(0xe2c58c) : rgb(0xd9b98a);
  const foot = p.high + 4.4;
  const { top } = p;
  y.stop(p);
  y.round(p.rings, y0, foot, 0, 1, SHOPS, 5, shade(WHITE, 0.92));
  y.round(p.rings, foot, top, 0, Math.max(2, Math.round((top - foot) / 3.7)), 4, 9, c);
  y.round(p.rings, top, top + 0.8, 0, 1, BLANK, 3, WHITE);
  y.cap(p.rings, top + 0.5, rgb(0x9c8a7c));
  cornice(y, p.rings, foot - 0.2, 0.45, 0.5, WHITE);
  cornice(y, p.rings, top - 0.3, 0.55, 0.95, WHITE);
  pilasters(y, p.rings, foot + 0.3, top - 0.4, 4.4, 0.55, 0.22, WHITE);
  const [a, b] = corner(p, ...SQUARE);
  const r = 3.4;
  const [u, v] = [a * (p.long - r * 0.7), b * (p.wide - r * 0.7)];
  const [x, z] = from(p, u, v);
  const bay = round(p, u, v, r, 9);
  y.round(bay, foot, top + 2.4, 0, Math.max(3, Math.round((top + 2.4 - foot) / 3.7)), 4, 9, c);
  const g = y.solid;
  g.cylinder(x, foot - 0.3, z, r + 0.35, foot + 0.25, r + 0.35, 20, WHITE);
  g.cylinder(x, top + 2.3, z, r + 0.7, top + 2.9, r + 0.7, 20, WHITE);
  if (p.house.mark === 52) {
    // No dome on this one, but the two boards that are in every picture of the square.
    balustrade(y, p.rings, top + 0.8, WHITE);
    const turn = Math.atan2(SQUARE[1] - p.z, SQUARE[0] - p.x) - Math.PI / 2;
    const [bx, bz] = [x - Math.cos(turn + Math.PI / 2) * 4, z - Math.sin(turn + Math.PI / 2) * 4];
    for (const [off, wide, high, text, board, ink] of [
      [0, 11, 3.4, 'СКОПСКО', rgb(0x2f7a55), WHITE],
      [-9.5, 6, 3, 'EVN', rgb(0xe9ecec), rgb(0xc62f35)],
    ] as const) {
      const at = { x: bx + Math.cos(turn) * off, z: bz + Math.sin(turn) * off, angle: turn };
      within(y, at, top + 0.8, (g) => {
        for (const u of [-0.35, 0, 0.35]) g.box(u * wide - 0.08, 0, -0.1, u * wide + 0.08, 3, 0.1, DARK);
        g.box(-wide / 2, 3, -0.2, wide / 2, 3 + high, 0.2, board, { bottom: true });
      });
      signOn(g, { ...at, y: top + 4.2, out: 0.27 }, text, wide * 0.84, high - 0.8, ink);
    }
  } else {
    y.dome(x, top + 2.9, z, r + 0.2, DOME, 1.05, 18);
    g.cylinder(x, top + 6.2, z, 0.35, top + 8.2, 0.03, 8, GOLD, { cap: false });
  }
  // A little gable over the middle, and balconies of wrought iron.
  onWalls(y, p.rings, 11, (g, l) => {
    g.box(-2.6, top + 0.6, -0.4, 2.6, top + 2.2, 0.2, c);
    pediment(g, -2.9, 2.9, -0.5, 0.3, top + 2.2, 1.3, WHITE, DOME);
    for (let h = foot + 0.1; h < top - 4; h += 3.7)
      for (const e of [-l * 0.27, l * 0.27]) {
        g.box(e - 1.5, h - 0.15, 0, e + 1.5, h, 0.95, WHITE, { bottom: true });
        for (const k of [0.45, 0.95])
          g.box(e - 1.5, h + k, 0.88, e + 1.5, h + k + 0.06, 0.94, DARK, { bottom: true });
        for (let q = -1.5; q <= 1.45; q += 0.3)
          g.quad(
            [e + q, h, 0.92],
            [e + q + 0.05, h, 0.92],
            [e + q + 0.05, h + 0.95, 0.92],
            [e + q, h + 0.95, 0.92],
            DARK,
          );
      }
  });
};

/** Cream, five floors, with white pillars from the second one up. */
export const gallery: Builder = (y, p) => {
  foreign(rgb(0xead9bd), 1, 4)(y, p);
};

/** The concert hall: white slabs like the lids of grand pianos, one over the other, on glass. */
export const philharmonic: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const base = p.high + 4.2;
  const { long: l, wide: w, top } = p;
  const white = rgb(0xf5f4f0);
  y.stop(p, base);
  y.round(p.rings, y0, base, 0, 1, 0, 4, shade(GLASS, 0.6));
  y.cap(p.rings, base, shade(white, 0.92));
  cornice(y, p.rings, base - 0.6, 1.2, 1.4, white);
  const lid = (
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    h: readonly [number, number, number, number],
  ): void => {
    within(y, p, 0, (g) => {
      const c: P3[] = [
        [u0, h[0], v0],
        [u1, h[1], v0],
        [u1, h[2], v1],
        [u0, h[3], v1],
      ];
      for (let i = 0; i < 4; i++) {
        const [a, b] = [c[i]!, c[(i + 1) % 4]!];
        const tone = shade(white, [0.9, 0.97, 1, 0.94][i]!);
        g.quad([b[0], base - 0.2, b[2]], [a[0], base - 0.2, a[2]], a, b, shade(tone, 0.93), tone);
        // Folds in the walls, so that they are not just white.
        for (let k = 1; k < 7; k++) {
          const t = k / 7;
          const at = (e: number): P3 => [a[0] + (b[0] - a[0]) * t, e, a[2] + (b[2] - a[2]) * t];
          g.beam(at(base), at(a[1] + (b[1] - a[1]) * t), 0.09, shade(white, 0.72));
        }
      }
      g.quad(c[3]!, c[2]!, c[1]!, c[0]!, shade(white, 1.03));
    });
    // They stand out over the lane at the corner, higher than any car.
    stop(y, p, u0, v0, u1, v1, base - 0.3, Math.min(...h));
  };
  const h = top + 3 - base;
  lid(-l * 0.92, -w * 0.9, -l * 0.02, w * 0.86, [
    base + h * 0.45,
    base + h * 1.15,
    base + h * 0.95,
    base + h * 0.3,
  ]);
  lid(l * 0.04, -w * 0.72, l * 0.9, w * 0.92, [base + h * 0.8, base + h * 0.25, base + h * 0.45, base + h]);
};

/**
 * The house of Mother Teresa: walls of rough stone below, a hall of glass and white bars above, and a
 * white roof that rests on it like a scarf.
 */
export const teresa: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const { long: l, wide: w, top } = p;
  const mid = p.high + 4;
  y.stop(p);
  const g = y.solid;
  const lower = rect(p, -l, -w, l, w);
  y.round(lower, y0, mid, 0, 1, 1, 9, STONE);
  y.cap(lower, mid, shade(STONE, 0.9));
  // Stones of three colours.
  onWalls(y, lower, 4, (b, long) => {
    for (let i = 0; i < long * 3; i++) {
      const [e, f] = [((i * 0.618) % 1) * long - long / 2, ((i * 0.414) % 1) * (mid - y0 - 1)];
      b.box(
        e,
        y0 + 0.4 + f,
        0,
        Math.min(long / 2, e + 0.75),
        y0 + 0.75 + f,
        0.05,
        shade(STONE, 0.72 + ((i * 7) % 5) * 0.09),
        { bottom: true },
      );
    }
  });
  const hall = rect(p, -l * 0.86, -w * 0.9, l * 0.7, w * 0.9);
  y.round(hall, mid, top, 0, 1, 0, 4, shade(GLASS, 0.75));
  onWalls(y, hall, 4, (b, long) => {
    // A lattice, as on the windows of old houses.
    const n = Math.round(long / 1.5);
    for (let i = 0; i < n; i++) {
      const [e, f] = [-long / 2 + (i * long) / n, -long / 2 + ((i + 1) * long) / n];
      b.beam([e, mid, 0.12], [f, top, 0.12], 0.07, WHITE);
      b.beam([f, mid, 0.12], [e, top, 0.12], 0.07, WHITE);
    }
  });
  g.at = frame(p.x, 0, p.z, p.angle);
  const n = 10;
  for (let i = 0; i < n; i++) {
    const at = (k: number): number => -l * 1.02 + (l * 1.9 * k) / n;
    const h = (k: number): number => top + 0.5 + Math.sin((k / n) * Math.PI * 1.35) * 1.7;
    const [a, b] = [at(i), at(i + 1)];
    const v = w * 1.04;
    g.quad([a, h(i), v], [b, h(i + 1), v], [b, h(i + 1) + 1.1, 0], [a, h(i) + 1.1, 0], WHITE);
    g.quad([b, h(i + 1), -v], [a, h(i), -v], [a, h(i) + 1.1, 0], [b, h(i + 1) + 1.1, 0], shade(WHITE, 0.96));
    g.quad(
      [a, h(i) - 0.35, -v],
      [b, h(i + 1) - 0.35, -v],
      [b, h(i + 1) - 0.35, v],
      [a, h(i) - 0.35, v],
      shade(WHITE, 0.75),
    );
    g.quad([a, h(i) - 0.35, v], [b, h(i + 1) - 0.35, v], [b, h(i + 1), v], [a, h(i), v], WHITE);
    g.quad([b, h(i + 1) - 0.35, -v], [a, h(i) - 0.35, -v], [a, h(i), -v], [b, h(i + 1), -v], WHITE);
  }
  g.reset();
  y.cross(p.x, top + 3.2, p.z, 2.4, p.angle, WHITE);
  // She stands before the door herself, in her sari.
  const [x, z] = from(p, l + 3.2, 0);
  const h = y.lie.height(x, z);
  g.cylinder(x, h - 0.5, z, 0.8, h + 0.5, 0.7, 10, STONE);
  figure(g, x, h + 0.5, z, 1.9, p.angle, rgb(0x5d5347), { robe: true });
};

const BRICKS = rgb(0xc58562);

/** A church as they are built again now, after those of the Middle Ages: bands of brick, many domes. */
export const constantine: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const { long: l, wide: w, top } = p;
  const roof = rgb(0x8b5a45);
  y.stop(p, p.high + 6);
  const nave = rect(p, -l * 0.9, -w * 0.72, l * 0.66, w * 0.72);
  const bands = (r: Plot['rings'], a: number, b: number, floors = 1): void => {
    y.round(r, a, b, 0, floors, 4, 9, rgb(0xeadcc2));
    for (let h = a + 1; h < b - 0.4; h += 1.1) cornice(y, r, h, 0.32, 0.07, BRICKS);
  };
  bands(nave, y0, top - 2, 2);
  cornice(y, nave, top - 2.2, 0.4, 0.5, shade(BRICKS, 0.9));
  if (!y.sloped(nave, top - 2, 0.45, roof)) y.cap(nave, top - 2, roof);
  const bar = rect(p, -w * 0.45, -w * 0.96, w * 0.45, w * 0.96);
  bands(bar, y0, top - 1, 2);
  y.sloped(bar, top - 1, 0.6, roof);
  // The apse at the end that looks east.
  const apse = round(p, l * 0.64, 0, w * 0.46, 16);
  bands(apse, y0, top - 3.4);
  const [ax, az] = from(p, l * 0.64, 0);
  y.dome(ax, top - 3.4, az, w * 0.5, roof, 0.6, 16);
  const drum = (u: number, v: number, r: number, a: number, b: number): void => {
    const [x, z] = from(p, u, v);
    bands(round(p, u, v, r, 12), a, b);
    y.solid.cylinder(x, b, z, r + 0.3, b + 0.3, r + 0.3, 14, BRICKS);
    y.dome(x, b + 0.3, z, r + 0.15, roof, 0.85, 14);
    y.cross(x, b + r * 0.85, z, 1.7, p.angle);
  };
  drum(0, 0, w * 0.36, top - 1.5, top + 3.2);
  for (const [a, b] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as const)
    drum(a * l * 0.5 - l * 0.08, b * w * 0.5, w * 0.15, top - 2, top + 0.6);
  // The tower for the bells, apart from it and much higher.
  const [x, z] = from(p, -l - 5, w * 0.5);
  const h = y.lie.height(x, z);
  const tower: Spot = { x, z, angle: p.angle };
  bands(rect(tower, -2.6, -2.6, 2.6, 2.6), h - 0.6, h + 20, 4);
  y.block(x, z, 2.6, 2.6, p.angle, h - 2, h + 28);
  within(y, tower, h, (g) => {
    for (const a of [-2.2, 2.2])
      for (const b of [-2.2, 2.2]) g.box(a - 0.4, 20, b - 0.4, a + 0.4, 25, b + 0.4, rgb(0xeadcc2));
    g.box(-3, 19.8, -3, 3, 20.3, 3, BRICKS, { bottom: true });
    g.box(-3, 25, -3, 3, 25.5, 3, BRICKS, { bottom: true });
    g.cylinder(0, 22, 0, 0.8, 23.4, 0.35, 10, GOLD);
  });
  y.dome(x, h + 25.5, z, 2.7, roof, 1, 14);
  y.cross(x, h + 28, z, 2.2, p.angle);
};

/** St Demetrius below the fortress: low, white, with a belfry over the gate. */
export const demetrius: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const { long: l, wide: w, top } = p;
  y.stop(p);
  const nave = rect(p, -l, -w, l, w);
  y.round(nave, y0, top, 0, 2, 4, 9, CREAM);
  cornice(y, nave, top - 0.3, 0.35, 0.35, shade(CREAM, 0.9));
  const ridge = y.pitched({ ...p, square: true }, top, 0.42, false, rgb(0xb0573b), CREAM);
  y.cross(p.x, ridge - 0.2, p.z, 1.5, p.angle);
  const tower: Spot = { x: 0, z: 0, angle: p.angle };
  [tower.x, tower.z] = from(p, -l - 2.4, 0);
  const h = y.lie.height(tower.x, tower.z);
  y.round(rect(tower, -2.3, -2.3, 2.3, 2.3), h - 0.5, h + 11, 0, 3, 4, 9, CREAM);
  y.block(tower.x, tower.z, 2.3, 2.3, p.angle, h - 2, h + 17);
  within(y, tower, h, (g) => {
    g.box(-2.6, 10.8, -2.6, 2.6, 11.2, 2.6, WHITE, { bottom: true });
    for (let k = 0; k < 8; k++) {
      const a = ((k + 0.5) / 8) * Math.PI * 2;
      columns(g, Math.cos(a) * 1.8, 0, Math.sin(a) * 1.8, 1, 11.2, 14.4, 0.2, WHITE);
      g.cylinder(Math.cos(a) * 1.8, 11.2, Math.sin(a) * 1.8, 0.2, 14.4, 0.2, 7, WHITE);
    }
    g.cylinder(0, 14.4, 0, 2.3, 14.9, 2.3, 16, WHITE);
  });
  y.dome(tower.x, h + 14.9, tower.z, 2.2, LEAD, 0.9, 14);
  y.cross(tower.x, h + 16.8, tower.z, 1.6, p.angle);
};

/** Radio and television: black towers of all heights pushed together, with a look-out on top. */
export const television: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const { long: l, wide: w, top } = p;
  const black = rgb(0x474b51);
  const pale = rgb(0xd8d4ca);
  y.stop(p, p.high + 7);
  const foot = p.high + 7;
  y.round(p.rings, y0, foot, 0, 2, 3, 4, pale);
  y.cap(p.rings, foot, shade(pale, 0.85));
  const all = top - foot;
  const block = (u0: number, v0: number, u1: number, v1: number, t: number): void => {
    const [a, b, c, d] = [u0 * l, v0 * w, u1 * l, v1 * w];
    const r = rect(p, a, b, c, d);
    const h = foot + all * t;
    y.round(r, foot, h, 0, Math.round((all * t) / 3.5), 3, 4, black);
    y.round(r, h, h + 0.9, 0, 1, BLANK, 3, pale);
    y.cap(r, h + 0.6, shade(black, 1.5));
    // White lines at each floor and dark ribs from top to bottom.
    onWalls(y, r, 3, (g, long) => {
      const n = Math.max(2, Math.round(long / 1.8));
      for (let i = 0; i <= n; i++) {
        const u = -long / 2 + (long * i) / n;
        g.quad(
          [u - 0.09, foot, 0.14],
          [u + 0.09, foot, 0.14],
          [u + 0.09, h, 0.14],
          [u - 0.09, h, 0.14],
          shade(black, 0.55),
        );
      }
      for (let q = foot + 3.5; q < h - 1; q += 3.5)
        g.box(-long / 2, q - 0.1, 0, long / 2, q + 0.1, 0.1, pale, { bottom: true });
    });
    stop(y, p, a, b, c, d, y0, h);
  };
  block(-0.4, -0.4, 0.35, 0.42, 1);
  block(-0.95, -0.55, -0.38, 0.1, 0.72);
  block(-0.75, 0.1, -0.35, 0.75, 0.9);
  block(0.35, -0.75, 0.92, -0.05, 0.92);
  block(0.3, -0.05, 0.75, 0.62, 0.78);
  block(-0.35, 0.4, 0.3, 0.92, 0.55);
  block(-0.3, -0.88, 0.36, -0.38, 0.66);
  block(0.7, 0, 0.96, 0.5, 0.6);
  // Bare concrete where the lifts are.
  const lift = rect(p, -0.55 * l, -0.42 * w, -0.4 * l, 0.1 * w);
  y.round(lift, foot, top - 3, 0, 1, BLANK, 3, pale);
  y.cap(lift, top - 3, pale);
  within(y, p, top, (g) => {
    g.box(-l * 0.22, 0, -w * 0.24, l * 0.2, 3, w * 0.26, black);
    for (const [k, h] of [
      [0.34, 3],
      [0.28, 6.2],
    ] as const) {
      g.box(-l * k, h, -w * k, l * k, h + 0.7, w * k, pale, { bottom: true });
      g.box(-l * k * 0.8, h + 0.7, -w * k * 0.8, l * k * 0.8, h + 3.2, w * k * 0.8, SMOKED);
    }
    g.box(-l * 0.25, 9.4, -w * 0.25, l * 0.25, 10, w * 0.25, pale, { bottom: true });
    g.beam([0, 10, 0], [0, 22, 0], 0.18, rgb(0xb8433a));
    g.beam([l * 0.2, 10, 3], [l * 0.2, 16, 3], 0.1, DARK);
    for (const [u, v] of [
      [-l * 0.2, 2],
      [l * 0.1, -4],
    ] as const)
      g.cylinder(u, 10, v, 0.4, 11.6, 1.4, 12, WHITE);
  });
};
