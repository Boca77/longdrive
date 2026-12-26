/**
 * Porta Vlae, where the road from the west comes into the city: a tower with a round corner at the roundabout, and four
 * long blocks that go down to both ends in steps, all in pale concrete, with arcades on a deck and shops under that.
 * And the Three Beauties beyond the river, white with steep red roofs.
 */
import { hash2 } from '../core/math';
import { BLANK, PLAIN, SHOPS } from '../render/city/facade';
import { frame, type P3, type Rgb, rgb, shade } from '../render/geo';
import { arcade, type Builder, from, mass, onWalls, rect, round, shape, type Spot } from './masonry';
import { shelf, type Yard } from './raise';
import { signOn } from './signs';

const WALL = rgb(0xd2d1c8);
const PALE = rgb(0xe9e8e2);
const SOFT = rgb(0xe2dcc9);
const DECK = rgb(0xb4b0a7);
const SLOT = rgb(0x4c5559);
const GLASS = rgb(0x6f828b);
const TAR = rgb(0xa8a196);
const SLATE = rgb(0x3a3d43);
const HEDGE = rgb(0x3f5a3c);
const BOARDS = [0xd9b63a, 0x3d4a5c, 0x9d2f3a, 0xd8d4c8, 0x6d9a3c, 0x54575c, 0xb7487c, 0x2f6b8f].map(rgb);

/** A storey, and the ground floor with the arches. */
const F = 2.95;
const ARCH = 4.6;

const at = (s: Spot, y = 0) => frame(s.x, y, s.z, s.angle);
/** The same place, looked at from so far along and out, and turned. */
const go = (s: Spot, u: number, v: number, turn = 0): Spot => {
  const [x, z] = from(s, u, v);
  return { x, z, angle: s.angle + turn };
};

/** A piece of wall with windows in it, in front of the one that is there. */
function panes(
  y: Yard,
  s: Spot,
  [u0, u1]: readonly [number, number],
  [y0, y1]: readonly [number, number],
  floors: number,
  style: number,
  n: number,
  seed: number,
  c: Rgb,
  out = 0.03,
): void {
  const [a, b] = [Math.min(u0, u1), Math.max(u0, u1)];
  const spot = (u: number, h: number): { p: P3; n: P3 } => ({ p: [u, h, out], n: [0, 0, 1] });
  const row = (h: number) => [spot(a, h), spot(b, h)];
  y.panes.band(at(s), row(y0), row(y1), 1, 1 + floors, style, seed + (style < 5 ? PLAIN : 0), c, c, n);
}

/** A balcony with a wall in front, and often enough with glass over that, to have a room more. */
function balcony(y: Yard, s: Spot, a: number, b: number, h: number, d: number, seed: number): void {
  const g = y.solid;
  const [u0, u1] = [Math.min(a, b), Math.max(a, b)];
  g.at = at(s, h);
  shelf(g, u0, -0.22, u1, 0.98, d, PALE, shade(PALE, 0.95), shade(PALE, 0.93));
  g.reset();
  const n = Math.max(1, Math.round((u1 - u0) / 4.4));
  for (let i = 0; i < n; i++) {
    const luck = hash2(seed + i * 7, Math.round(h * 10), 17);
    if (luck > 0.5) continue;
    const [p, q] = [u0 + ((u1 - u0) * i) / n + 0.08, u0 + ((u1 - u0) * (i + 1)) / n - 0.08];
    g.at = at(s, h);
    if (luck > 0.42) {
      // An awning.
      const c = luck > 0.46 ? rgb(0xc9b48a) : rgb(0x7f8f86);
      g.quad([p, F - 1.1, d + 0.5], [q, F - 1.1, d + 0.5], [q, F - 0.3, 0.05], [p, F - 0.3, 0.05], c);
    } else {
      shelf(g, p, 0.98, q, F - 0.26, d - 0.1, GLASS);
      const m = Math.max(2, Math.round((q - p) / 0.95));
      const bars = luck > 0.36 ? rgb(0x7a5a44) : rgb(0xf1efe8);
      for (let k = 0; k <= m; k++) {
        const u = p + ((q - p) * k) / m;
        shelf(g, u - 0.045, 0.98, u + 0.045, F - 0.26, d - 0.06, bars);
      }
      shelf(g, p, F - 0.36, q, F - 0.24, d - 0.05, bars);
    }
    g.reset();
  }
}

/** Balconies one over the other, with the rooms behind them. */
function stack(
  y: Yard,
  s: Spot,
  u: readonly [number, number],
  base: number,
  f0: number,
  f1: number,
  seed: number,
  d = 1.45,
): void {
  panes(y, s, u, [base + f0 * F, base + f1 * F], f1 - f0, 3, 2, seed, WALL);
  for (let f = f0; f < f1; f++) balcony(y, s, u[0], u[1], base + f * F, d, seed);
}

/** The end of a step: a box of concrete that is open at the front, a storey over the other. */
function loggias(y: Yard, s: Spot, half: number, base: number, f0: number, f1: number): void {
  const g = y.solid;
  for (let f = f0; f < f1; f++) {
    g.at = at(s, base + f * F);
    const w = half - 0.45;
    g.quad(
      [-w, 0.2, 0.03],
      [w, 0.2, 0.03],
      [w, F - 0.45, 0.03],
      [-w, F - 0.45, 0.03],
      GLASS,
      shade(SLOT, 0.7),
    );
    for (const u of [-w * 0.45, w * 0.2])
      shelf(g, u, 0.4, u + w * 0.42, F - 0.6, 0.05, shade(PALE, 0.8 + 0.1 * ((f + 1) % 2)));
    shelf(g, -w, 0.02, w, 0.95, 0.42, SOFT);
  }
  g.reset();
}

/**
 * What stands on one side of the stairs, from `u0` out to `end`: walls from one storey to another, with the end in two
 * parts of which one stands out more.
 */
function part(
  y: Yard,
  o: Spot,
  [u0, end]: readonly [number, number],
  [v0, v1]: readonly [number, number],
  base: number,
  f0: number,
  f1: number,
): void {
  const s = Math.sign(end - u0);
  const [y0, y1] = [base + f0 * F, base + f1 * F];
  const w = { roof: TAR, rim: 0.55 };
  mass(y, rect(o, u0, v0, end - 1.8 * s, v1), y0, y1, WALL, w);
  const mid = (v0 + v1) / 2;
  for (const [a, b, back] of [
    [mid + 0.8, v1, 0],
    [v0, mid - 0.8, 1],
  ] as const) {
    const e = end - back * s;
    mass(y, rect(o, end - 1.9 * s, a, e, b), y0, y1, WALL, w);
    loggias(y, go(o, e, (a + b) / 2, (-s * Math.PI) / 2), (b - a) / 2, base, f0, f1);
  }
}

/** The stairs: a slot between the two halves, and a round shaft in it with a dark line all the way up. */
function shaft(y: Yard, o: Spot, u: number, v: number, foot: number, top: number, r = 1.55): void {
  const [x, z] = from(o, u, v);
  const g = y.solid;
  g.cylinder(x, foot, z, r, top, r, 14, WALL, { capColor: TAR });
  g.at = at(go(o, u, v));
  g.box(-0.36, foot, r - 0.14, 0.36, top - 1.6, r + 0.05, SLOT);
  g.reset();
}

/** What everything stands on: shops half in the ground, and a deck over them. */
function deck(
  y: Yard,
  o: Spot,
  points: readonly (readonly [number, number])[],
  low: number,
  top: number,
): void {
  const rings = shape(o, points);
  y.round(rings, low - 1.2, top, 0, 1, BLANK, 3, DECK);
  y.cap(rings, top, shade(DECK, 1.05));
  onWalls(y, rings, 1, (g, long) => g.box(-long / 2, top, -0.28, long / 2, top + 0.42, 0.04, PALE));
}

/** The row of shops under the deck, each with a board of its own colour. */
function row(
  y: Yard,
  s: Spot,
  u0: number,
  u1: number,
  y0: number,
  y1: number,
  names: readonly string[] = [],
) {
  const n = Math.max(1, Math.round((u1 - u0) / 4.2));
  panes(y, s, [u0, u1], [y0, y1 - 0.62], 1, SHOPS, n, Math.round(s.x), DECK, 0.05);
  const g = y.solid;
  for (let i = 0; i < n; i++) {
    const [a, b] = [u0 + ((u1 - u0) * i) / n, u0 + ((u1 - u0) * (i + 1)) / n];
    const c = BOARDS[Math.floor(hash2(i, Math.round(s.x), 5) * BOARDS.length)]!;
    const name = names[i];
    g.at = at(s);
    shelf(g, a + 0.08, y1 - 0.72, b - 0.08, y1 - 0.06, 0.32, name ? BOARDS[0]! : c);
    g.reset();
    if (!name) continue;
    const [x, z] = from(s, (a + b) / 2, 0);
    signOn(g, { x, y: y1 - 0.72, z, angle: s.angle, out: 0.34 }, name, 3.4, 0.66, rgb(0x2b2c30));
  }
}

/** Steps up to the deck, `wide` to both sides. They go in under it. */
function steps(y: Yard, s: Spot, wide: number, deep: number, y0: number, y1: number): void {
  const n = Math.max(2, Math.round((y1 - y0) / 0.17));
  const g = y.solid;
  g.at = at(s);
  for (let i = 0; i < n; i++)
    g.box(
      -wide,
      y0 - 1,
      -deep,
      wide,
      y0 + ((i + 1) * (y1 - y0)) / n,
      (-deep * i) / n,
      shade(PALE, i % 2 ? 0.86 : 0.9),
    );
  g.reset();
}

/** Arches along a side that looks out, with shops behind them. */
function arches(y: Yard, s: Spot, u0: number, u1: number, y0: number, y1: number): void {
  const [a, b] = [Math.min(u0, u1), Math.max(u0, u1)];
  y.solid.at = at(s);
  arcade(y.solid, a, b, -0.5, 0, y0, y1, Math.max(1, Math.round((b - a) / 4.7)), WALL, {
    pier: 0.2,
    crown: 0.55,
  });
  y.solid.reset();
}

const angled = (o: Spot, to: readonly [number, number]): Spot => {
  const v = (to[0] - o.x) * -Math.sin(o.angle) + (to[1] - o.z) * Math.cos(o.angle);
  return { x: o.x, z: o.z, angle: o.angle + (v < 0 ? Math.PI : 0) };
};

/** One of the long blocks: nine storeys in the middle, five beside them, and two at the ends. */
const block =
  (street: readonly [number, number], rise: number): Builder =>
  (y, p) => {
    const o = angled(p, street);
    const [L, W] = [p.long, p.wide];
    const ground = p.high + 0.05;
    const floor = ground + rise;
    const base = floor + ARCH;
    const seed = p.house.seed;
    const [core, front, back, side] = [3.4, 6.5, 3, 2.5];
    const notch = 4;
    deck(
      y,
      o,
      [
        [-L - side, -W - back],
        [L + side, -W - back],
        [L + side, W + front],
        [core, W + front],
        [core, W + front - notch],
        [-core, W + front - notch],
        [-core, W + front],
        [-L - side, W + front],
      ],
      p.low,
      floor,
    );
    steps(y, go(o, 0, W + front), core, notch, ground, floor);
    const f = go(o, 0, W + front);
    if (rise > 1.9) {
      row(y, f, -L - side + 0.4, -core - 0.3, ground, floor);
      row(y, f, core + 0.3, L + side - 0.4, ground, floor);
    }
    y.block(p.x, p.z, L, W, p.angle, p.low - 3, base + 9 * F);
    const [dx, dz] = from(o, 0, (front - back) / 2);
    y.block(dx, dz, L + side, W + (front + back) / 2, o.angle, p.low - 3, floor + 0.4);

    // The ground floor stands back behind the arches.
    const inner = rect(o, -L + 1.7, -W + 1.8, L - 1.7, W - 1.8);
    y.round(inner, floor, base, 1, 2, SHOPS, seed, shade(WALL, 0.8));
    y.cap(rect(o, -L, -W, L, W), base, shade(WALL, 0.72), true);
    y.cap(rect(o, -L, -W, L, W), base, TAR);
    const ends = [L, L - 6.4, L - 12.8] as const;
    for (const s of [1, -1]) {
      part(y, o, [core * s, ends[0] * s], [-W, W], base, 0, 2);
      part(y, o, [core * s, ends[1] * s], [-W, W], base, 2, 5);
      part(y, o, [core * s, ends[2] * s], [-W, W], base, 5, 8);
      mass(y, rect(o, core * s, -W + 1.6, 13.5 * s, W - 1.6), base + 8 * F, base + 9 * F, WALL, {
        roof: TAR,
      });
      arches(y, go(o, L * s, 0, (-s * Math.PI) / 2), -W, W, floor, base);
    }
    mass(y, rect(o, -core, -W + 2.7, core, W - 2.7), floor, base + 9 * F + 0.9, shade(WALL, 0.94), {
      roof: TAR,
    });
    for (const look of [1, -1]) {
      const a = go(o, 0, W * look, look > 0 ? 0 : Math.PI);
      shaft(y, a, 0, -1.9, floor, base + 9 * F + 2.6);
      for (const u of [-2.6, 2.6])
        panes(y, go(a, 0, -2.7), [u - 0.8, u + 0.8], [base, base + 8 * F], 8, 1, 1, seed, WALL);
      for (const s of [1, -1]) {
        const k = seed + look * 3 + s;
        arches(y, a, core * s, L * s, floor, base);
        // Two storeys with balconies all along, and bays beside the stairs over them.
        const long = [core * s, (ends[1] - 0.6) * s] as const;
        stack(y, a, long, base, 0, 2, k, 1.3);
        stack(y, a, [(core + 0.3) * s, (core + 6.9) * s], base, 2, 8, k);
        const [far, near] = [ends[2], core + 7.7];
        panes(y, a, [near * s, (near + 5.4) * s], [base + 2 * F, base + 8 * F], 6, 1, 2, k, WALL);
        if (far - near > 9)
          panes(y, a, [(near + 6.2) * s, (near + 8.9) * s], [base + 2 * F, base + 5 * F], 3, 1, 1, k, WALL);
        panes(y, a, [(far + 1.2) * s, (far + 3.9) * s], [base + 2 * F, base + 5 * F], 3, 1, 1, k, WALL);
        panes(y, a, [(L - 4.6) * s, (L - 1.9) * s], [base, base + 2 * F], 2, 1, 1, k, WALL);
        panes(y, a, [near * s, (near + 2.7) * s], [base + 8 * F, base + 8.9 * F], 1, 1, 1, k, WALL, -1.57);
        const g = y.solid;
        g.at = at(a);
        for (let i = 0; i < 5; i++) {
          const h = base + (2 + Math.floor(hash2(k, i, 3) * 6)) * F;
          const u = (near + (i % 2 ? 2.7 : 5.5)) * s;
          shelf(g, u - 0.4, h + 0.3, u + 0.4, h + 0.85, 0.36, shade(PALE, 1.03));
        }
        g.reset();
      }
    }
  };

/** The corner of the tower at the roundabout, and the far ends of its two wings, on the street. */
const CORNER = [-5343, -1236] as const;
const WINGS = [
  { end: [-5292, -1218], dir: -1 },
  { end: [-5361, -1188], dir: 1 },
] as const;

/** Fourteen storeys at the corner and twelve in the wings, with round balconies on top of the corner. */
const tower: Builder = (y, p) => {
  const ground = p.high + 0.05;
  const floor = ground + 2.1;
  const base = floor + ARCH;
  const seed = p.house.seed;
  const [deep, near, core, step] = [21, 19.4, 25, 7];
  const g = y.solid;
  const wings = WINGS.map(({ end, dir }) => {
    const [dx, dz] = [(end[0] - CORNER[0]) * dir, (end[1] - CORNER[1]) * dir];
    const o: Spot = { x: CORNER[0], z: CORNER[1], angle: Math.atan2(dz, dx) };
    return { o, dir, long: Math.hypot(dx, dz) };
  });
  // Out of the corner, half way between the two streets.
  const [ax, az] = wings.reduce((a, { o }) => [a[0]! - Math.sin(o.angle), a[1]! + Math.cos(o.angle)], [0, 0]);
  const nose: Spot = { x: CORNER[0], z: CORNER[1], angle: Math.atan2(-ax!, az!) };
  const cut = 4;
  const square = (d: number, c: number) =>
    shape(wings[0]!.o, [
      [-near, -d],
      [-c - d, -d],
      [-d, -c - d],
      [-d, -near],
      [-near, -near],
    ]);
  // The corner itself.
  mass(y, square(0, cut), base, base + 14 * F, WALL, { roof: TAR });
  y.round(square(1.2, cut - 0.4), floor, base, 1, 2, SHOPS, seed, shade(WALL, 0.8));
  y.cap(square(0, cut), base, shade(WALL, 0.72), true);
  mass(y, rect(wings[0]!.o, -16, -16, -5, -5), base + 14 * F, base + 15.4 * F, WALL, { roof: TAR });
  const [cx, cz] = from(nose, 0, -4.4);
  g.cylinder(cx, base + 13 * F, cz, 0.85, base + 16.4 * F, 0.85, 12, WALL, { capColor: TAR });
  const middle = go(nose, 0, -3.1);
  const [mx, mz] = [middle.x, middle.z];
  const ring = (h: number, high: number, r: number): void => {
    g.cylinder(mx, h, mz, r, h + high, r, 22, PALE, { capColor: shade(PALE, 0.8) });
    y.cap(round(middle, 0, 0, r, 22), h, shade(PALE, 0.7), true);
  };
  g.cylinder(mx, base + 8 * F, mz, 3, base + 14 * F, 3, 16, GLASS, { cap: false });
  for (let f = 8; f < 14; f++) ring(base + f * F - 0.25, 1.3, 3.95);
  ring(base + 14 * F - 0.2, 0.5, 4.3);
  ring(base - 0.4, 1.2, 4.35);
  const face = go(nose, 0, -cut / Math.SQRT2);
  panes(y, face, [-2.4, 2.4], [base, base + 8 * F], 8, 1, 2, seed, WALL);

  const out = 6;
  for (const [i, { o, dir, long }] of wings.entries()) {
    const k = seed + i * 11;
    const R = (s0: number, z0: number, s1: number, z1: number) => rect(o, dir * s0, z0, dir * s1, z1);
    const turned = go(o, 0, -deep, Math.PI);
    // The wing, that ends in a step.
    y.round(R(core, -deep + 1.8, long - 1.7, -1.8), floor, base, 1, 2, SHOPS, k, shade(WALL, 0.8));
    y.cap(R(core, -deep, long, 0), base, shade(WALL, 0.72), true);
    part(y, o, [core * dir, long * dir], [-deep, 0], base, 0, 7);
    part(y, o, [core * dir, (long - step) * dir], [-deep, 0], base, 7, 12);
    arches(y, o, core * dir, long * dir, floor, base);
    arches(y, turned, -Math.max(core, deep) * dir, -long * dir, floor, base);
    arches(y, go(o, long * dir, -deep / 2, (-dir * Math.PI) / 2), -deep / 2, deep / 2, floor, base);
    // The stairs.
    mass(y, R(near - 0.2, -deep + 1, core + 0.2, -2.8), floor, base + 14 * F + 0.8, shade(WALL, 0.94), {
      roof: TAR,
    });
    shaft(y, o, 22.2 * dir, -2.3, floor, base + 15.6 * F, 1.9);
    for (const s of [near + 0.75, core - 0.75])
      panes(y, go(o, 0, -2.8), [(s - 0.7) * dir, (s + 0.7) * dir], [base, base + 13 * F], 13, 1, 1, k, WALL);
    // Fronts to the street.
    panes(y, o, [7.6 * dir, 12.6 * dir], [base, base + 14 * F], 14, 1, 2, k, WALL);
    stack(y, o, [13.2 * dir, 19 * dir], base, 0, 14, k);
    stack(y, o, [25.4 * dir, 31.4 * dir], base, 0, 12, k + 1);
    panes(y, o, [32 * dir, 37.4 * dir], [base, base + 12 * F], 12, 1, 2, k, WALL);
    panes(y, o, [38 * dir, 40.7 * dir], [base, base + 6 * F], 6, 1, 1, k, WALL);
    // Little round balconies one over the other, some of them closed.
    for (let f = 0; f < 14; f++) {
      const [x, z] = from(o, 6 * dir, 0);
      const h = base + f * F;
      g.cylinder(x, h - 0.2, z, 1.3, h + 1, 1.3, 12, PALE, { capColor: shade(PALE, 0.8) });
      y.cap(round({ x, z, angle: 0 }, 0, 0, 1.3, 12), h - 0.2, shade(PALE, 0.7), true);
      g.cylinder(x, h + 1, z, 1.05, h + F - 0.2, 1.05, 10, hash2(f, k, 8) < 0.5 ? GLASS : shade(SLOT, 0.9), {
        cap: false,
      });
    }
    // And the back, to the yard.
    const back = (s: number): number => -s * dir;
    stack(y, turned, [back(25.6), back(31.6)], base, 0, 12, k + 2);
    panes(y, turned, [back(32.2), back(37.6)], [base, base + 12 * F], 12, 1, 2, k, WALL);
    // Columns under the corner, and arches after them.
    g.at = at(o);
    for (let s = cut + 0.5; s < near; s += 4.6) {
      const u = s * dir;
      g.box(Math.min(u, u + 0.8 * dir), floor, -0.8, Math.max(u, u + 0.8 * dir), base, 0, WALL);
    }
    g.reset();
    // The deck, its shops and its stairs.
    const wide = 3;
    const s0 = 22.2;
    const notch = 3.6;
    deck(
      y,
      o,
      [
        [(long + 2.5) * dir, -deep - 2.5],
        [(long + 2.5) * dir, out],
        [(s0 + wide) * dir, out],
        [(s0 + wide) * dir, out - notch],
        [(s0 - wide) * dir, out - notch],
        [(s0 - wide) * dir, out],
        [0, out],
        [0, -deep - 2.5],
      ],
      p.low,
      floor,
    );
    const f = go(o, 0, out);
    steps(y, go(o, s0 * dir, out), wide, notch, ground, floor);
    if (i === 0) {
      row(y, f, -long - 2.1, -s0 - wide - 0.3, ground, floor, ['', '', '', '', '', 'ЃИЛДА']);
      row(y, f, -s0 + wide + 0.3, -1, ground, floor);
    }
    const [bx, bz] = from(o, (long / 2 + 1.2) * dir, (out - deep - 2.5) / 2);
    y.block(bx, bz, long / 2 + 1.3, (out + deep + 2.5) / 2, o.angle, p.low - 3, floor + 0.4);
    const [wx, wz] = from(o, (long / 2) * dir, -deep / 2);
    y.block(wx, wz, long / 2, deep / 2, o.angle, p.low - 3, base + 12 * F);
    // Little cypresses on the deck.
    for (const s of [34, 36.5, 39, 44.5]) {
      const [x, z] = from(o, s * dir, 3.4);
      g.cylinder(x, floor, z, 0.62, floor + 0.7, 0.72, 7, HEDGE, { cap: false });
      g.cylinder(x, floor + 0.7, z, 0.72, floor + 3, 0.04, 7, HEDGE, { cap: false });
    }
  }
  // The dark front at the very corner, half in the ground.
  const tip = shape(wings[0]!.o, [
    [0, out],
    [2, out],
    [out, 2],
    [out, 0],
    [0, 0],
  ]);
  y.round(tip, p.low - 1.2, floor, 0, 1, BLANK, 3, DECK);
  y.cap(tip, floor, shade(DECK, 1.05));
  const front = go(nose, 0, (out + 1) * Math.SQRT2 - 0.7);
  g.at = at(front);
  g.box(-6.2, ground - 1, -3.4, 6.2, floor + 1.3, 0, SLATE, { top: shade(SLATE, 1.2) });
  g.quad(
    [-2.6, ground, 0.03],
    [2.6, ground, 0.03],
    [2.6, ground + 1.9, 0.03],
    [-2.6, ground + 1.9, 0.03],
    GLASS,
  );
  g.reset();
  signOn(
    g,
    { x: front.x, y: ground + 2.05, z: front.z, angle: front.angle, out: 0.06 },
    'ROLOMATIK',
    9,
    1.15,
    PALE,
  );
  const [tx, tz] = from(front, 0, -3.4);
  y.block(tx, tz, 6.2, 3.4, front.angle, p.low - 3, floor + 1.3);
};

const RED = rgb(0x8f3a35);

/** One of the Three Beauties: white, twenty storeys, and the last of them in a steep red roof. */
const beauty: Builder = (y, p) => {
  const foot = p.low - 0.6;
  const floors = 18;
  const top = p.high + 5 + floors * 2.9;
  const first = p.high + 5;
  y.stop(p, top);
  y.round(p.rings, foot, first, 1, 2, SHOPS, 5, PALE);
  y.round(p.rings, first, top, 1, 1 + floors, 1, PLAIN + p.house.mark, PALE);
  onWalls(y, p.rings, 5, (g, long) => {
    for (const s of long > 11 ? [-1, 1] : [0]) {
      const [a, b] = [s * long * 0.27 - 1.9, s * long * 0.27 + 1.9];
      for (let f = 0; f < floors; f++) {
        const h = first + f * 2.9;
        g.quad([a, h + 0.2, 0.04], [b, h + 0.2, 0.04], [b, h + 2.6, 0.04], [a, h + 2.6, 0.04], SLOT, GLASS);
        shelf(g, a, h - 0.15, b, h + 0.95, 1.2, PALE, shade(PALE, 0.95), shade(PALE, 0.9));
      }
      // White fins on both sides of them.
      for (const u of [a - 0.3, b]) shelf(g, u, first - 0.3, u + 0.3, top + 0.8, 0.9, shade(PALE, 0.96));
      // A window in the roof, over each row.
      g.box(a + 0.6, top + 0.4, -2.4, b - 0.6, top + 3, -0.1, PALE, { top: RED });
      g.quad(
        [a + 0.9, top + 0.9, -0.08],
        [b - 0.9, top + 0.9, -0.08],
        [b - 0.9, top + 2.6, -0.08],
        [a + 0.9, top + 2.6, -0.08],
        GLASS,
      );
    }
  });
  if (!y.sloped(p.rings, top, 1.75, RED)) mass(y, p.rings, top, top + 5, RED, { roof: TAR });
  const g = y.solid;
  g.at = frame(p.x, top + 5.6, p.z, p.angle);
  g.box(-p.long * 0.32, 0, -p.wide * 0.3, p.long * 0.32, 2.2, p.wide * 0.3, PALE, { top: TAR });
  g.beam([1, 2.2, 0], [1, 7.5, 0], 0.07, SLOT);
  g.reset();
};

export const PORTA: Partial<Record<number, Builder>> = {
  78: beauty,
  79: beauty,
  80: beauty,
  93: block([-5440, -1150], 1.5),
  94: tower,
  95: block([-5215, -1290], 2.3),
  96: block([-5130, -1260], 2.3),
  97: block([-5045, -1230], 2.3),
};
