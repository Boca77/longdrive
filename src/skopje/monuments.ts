/** What stands in Skopje that is not a house on a plot: statues, arches, the cross, and the GTC. */
import { SKOPJE } from './where';
import { BLANK, SHOPS } from '../render/city/facade';
import { type GeoBuilder, type P3, rgb, shade } from '../render/geo';
import { AERODROM } from './aerodrom';
import { BRONZE, figure, lion, MARBLE, rider } from './figures';
import { AREA, type Edge, type Lie, TILE } from './lie';
import {
  arcade,
  columns,
  DARK,
  from,
  mass,
  rect,
  round,
  shape,
  type Spot,
  stop,
  within,
  candelabra,
} from './masonry';
import { pedestal, relief } from './plinths';
import { STONE, type Yard } from './raise';
import { signOn } from './signs';
import { beggar, bull, cleaner, diver, shoppers } from './sights';
import { wall } from './campus';
import { OUTSIDE } from './outings';
import { STATUES } from './statues';
import { OUTSKIRTS } from './outskirts';
import { EZERCE, PARK } from './park';
import { PARTIZANSKA } from './partizanska';
import { AIRFIELD } from './airport';
import { LUKA_GEROV } from './gerov';
import { PIECES } from './square';
import type { Tile } from './tile';
import { ZOO } from './zoo';

/** From here, as the pieces need one another in this order. */
export { furnishLotos } from './lotos';
export { furnishZoo } from './zoo';

const deg = Math.PI / 180;

export interface Monument extends Spot {
  /** What has to go for it: a rectangle about it, `u` and `v` from its middle. */
  clear?: readonly [number, number, number, number];
  /** Whether signs of shops and pumps go as well, for it has its own. */
  bare?: boolean;
  build: (y: Yard, p: Spot, h: number) => void;
  /** What of it only shows from close by. */
  detail?: (g: GeoBuilder, p: Spot, h: number, lie: Lie) => void;
}

/** His father, over on the other bank with his fist in the air. */
function philip(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    g.cylinder(0, -1, 0, 6, 0.9, 5.8, 12, shade(MARBLE, 0.94));
    g.cylinder(0, 0.9, 0, 2.7, 1.5, 2.65, 32, shade(MARBLE, 0.92));
    g.cylinder(0, 1.5, 0, 2.5, 2.2, 2.05, 32, shade(MARBLE, 0.95));
    g.cylinder(0, 2.2, 0, 2, 12, 1.8, 32, MARBLE, { cap: false });
    // Fluted above and below a band of bronze that is all soldiers.
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      g.beam([c * 1.97, 2.4, s * 1.97], [c * 1.89, 5.9, s * 1.89], 0.07, shade(MARBLE, 1.03));
      g.beam([c * 1.84, 8.3, s * 1.84], [c * 1.78, 11.8, s * 1.78], 0.07, shade(MARBLE, 1.03));
    }
    g.cylinder(0, 6.1, 0, 2.02, 8.1, 2, 32, shade(BRONZE, 0.42));
    g.cylinder(0, 6, 0, 2.15, 6.2, 2.15, 32, MARBLE, { cap: true });
    g.cylinder(0, 8, 0, 2.12, 8.2, 2.12, 32, MARBLE);
    relief(g, 1.98, 6.2, 1.85, 18, shade(BRONZE, 0.85));
    g.cylinder(0, 12, 0, 1.85, 12.35, 2.5, 32, MARBLE, { cap: false });
    g.cylinder(0, 12.35, 0, 2.5, 12.6, 2.6, 32, MARBLE);
    g.cylinder(0, 12.6, 0, 2.9, 13, 3, 32, MARBLE);
    figure(g, 0, 13, 0, 13, 0, BRONZE, { arm: 'fist', shield: true });
    for (let i = 0; i < 4; i++) {
      const a = ((i + 0.5) / 4) * Math.PI * 2;
      figure(g, Math.cos(a) * 4.2, 0.9, Math.sin(a) * 4.2, 2.8, a, BRONZE, { robe: i % 2 > 0 });
    }
  });
  y.block(p.x, p.z, 4.8, 4.8, 0, h - 2, h + 14);
}

/** A few people, or one, on a plinth of stone. */
const plinth =
  (high: number, wide: number, draw: (g: GeoBuilder, y: number) => void, reach = 0): Monument['build'] =>
  (y, p, h) => {
    const long = wide + reach;
    within(y, p, h, (g) => {
      pedestal(g, long, wide, high, shade(MARBLE, 0.97));
      draw(g, high);
    });
    y.block(p.x, p.z, long + 0.3, wide + 0.3, p.angle, h - 2, h + high);
  };

const horseman = (high = 4, size = 3.2, tip = 0): Monument['build'] =>
  plinth(high, 1.3, (g, y) => rider(g, size * (tip ? 0.1 : -0.1), y, 0, size, tip, 0, BRONZE), 1.8);

/** Porta Macedonia. The street to the parliament goes through it. */
function porta(y: Yard, p: Spot, h: number): void {
  const [l, w] = [10.6, 5.2];
  const c = MARBLE;
  within(y, p, h, (g) => {
    arcade(g, -l, l, -w, w, -1, 15.6, 1, c, { pier: 0.56, spring: 6.4, sides: 14 });
    // The same again across, only as a niche.
    for (const s of [-1, 1]) {
      const v = s * (w + 0.1);
      const outer = s * (w + 1.1);
      columns(g, -l + 1.1, -l + 4.6, outer, 2, 0.9, 11.6, 0.55, c);
      columns(g, l - 4.6, l - 1.1, outer, 2, 0.9, 11.6, 0.55, c);
      for (const e of [-1, 1]) {
        const [a, b] = [e * l, e * (l - 5.7)];
        g.box(
          Math.min(a, b),
          -1,
          Math.min(v, s * (w + 2)),
          Math.max(a, b),
          0.9,
          Math.max(v, s * (w + 2)),
          shade(c, 0.9),
        );
        g.box(
          Math.min(a, b),
          11.6,
          Math.min(v, s * (w + 2)),
          Math.max(a, b),
          12.6,
          Math.max(v, s * (w + 2)),
          c,
          {
            bottom: true,
          },
        );
        // Carved panels between the columns.
        g.box(
          Math.min(e * (l - 1.8), e * (l - 3.9)),
          4,
          Math.min(v, s * (w + 0.3)),
          Math.max(e * (l - 1.8), e * (l - 3.9)),
          9.4,
          Math.max(v, s * (w + 0.3)),
          shade(c, 0.8),
        );
      }
      g.box(-3.4, 12.9, Math.min(v, s * (w + 0.35)), 3.4, 14.8, Math.max(v, s * (w + 0.35)), shade(c, 0.82));
    }
    g.box(-l - 0.7, 15.6, -w - 0.7, l + 0.7, 16.5, w + 0.7, c, { bottom: true });
    g.box(-l + 0.4, 16.5, -w + 0.4, l - 0.4, 20.2, w - 0.4, c);
    g.box(-l, 20.2, -w, l, 21, w, c, { bottom: true, top: shade(c, 0.85) });
    for (const s of [-1, 1])
      for (const u of [-8, -5, 5, 8])
        figure(g, u, 16.5, s * (w + 0.1), 2.6, (s * Math.PI) / 2, MARBLE, { robe: true });
  });
  stop(y, p, -l, -w - 1.8, -4.7, w + 1.8, h - 2, h + 21);
  stop(y, p, 4.7, -w - 1.8, l, w + 1.8, h - 2, h + 21);
  stop(y, p, -l, -w, l, w, h + 11, h + 21);
}

/**
 * The city trade centre, over the streets that run beneath it: terraces of concrete on posts, with
 * shops wherever there is room.
 */
function trade(y: Yard, p: Spot, h: number): void {
  const c = rgb(0xcabfb0);
  const dark = rgb(0x8f7f72);
  const glass = rgb(0x7f97a0);
  const deck = 5;
  const outline = [
    [-88, -51],
    [64, -51],
    [64, -87],
    [84, -87],
    [84, -29],
    [145, -29],
    [145, 7],
    [84, 7],
    [84, 42],
    [71, 42],
    [71, 60],
    [-76, 60],
    [-76, 44],
    [-127, 44],
    [-127, -20],
    [-88, -20],
  ] as const;
  // Down on the street. Two streets are left free, along v = 8 and v = 52.
  for (const [u0, v0, u1, v1] of [
    [-86, -48, -4, 0],
    [4, -48, 62, 0],
    [66, -84, 82, -32],
    [88, -27, 142, 0],
    [-73, 16, -4, 44],
    [4, 16, 69, 40],
    [-124, -17, -98, 1],
    [-124, 16, -98, 41],
  ] as const) {
    y.round(rect(p, u0, v0, u1, v1), h - 3, h + deck, 0, 1, SHOPS, 4, c);
    stop(y, p, u0, v0, u1, v1, h - 4, h + deck);
  }
  within(y, p, h, (g) => {
    for (let u = -124; u < 145; u += 9)
      for (const v of [-49, -18.5, 2.4, 13.6, 45.8, 58.4]) {
        const inIt =
          u > 85 ? v > -28 && v < 7 : u < -76 ? v > (u < -88 ? -20 : -50) && v < 44 : v < (u > 71 ? 42 : 60);
        if (inIt) g.box(u - 0.35, -2, v - 0.35, u + 0.35, deck, v + 0.35, dark);
      }
  });
  /** A storey as wide as the outline less `d`, with a terrace in front of it. */
  const level = (
    rings: ReturnType<typeof shape>,
    inner: ReturnType<typeof shape>,
    y0: number,
    y1: number,
  ): void => {
    y.round(rings, y0 - 0.5, y0 + 0.95, 0, 1, 6, 4, c);
    y.cap(rings, y0 + 0.95 - 0.7, shade(c, 0.86));
    y.cap(rings, y0 - 0.5, shade(c, 0.6), true);
    y.round(inner, y0, y1, 1, 2, 3, 6, shade(c, 0.94));
  };
  const all = shape(p, outline);
  const ring = (d: number): ReturnType<typeof shape> => {
    const n = outline.length;
    return shape(
      p,
      outline.map((q, i) => {
        const [a, b] = [outline[(i + n - 1) % n]!, outline[(i + 1) % n]!];
        const side = (s: readonly [number, number], t: readonly [number, number]): [number, number] => {
          const l = Math.hypot(t[0] - s[0], t[1] - s[1]);
          return [-(t[1] - s[1]) / l, (t[0] - s[0]) / l];
        };
        const [m, k] = [side(a, q), side(q, b)];
        return [q[0] + (m[0] + k[0]) * d, q[1] + (m[1] + k[1]) * d] as const;
      }),
    );
  };
  level(all, ring(3.4), h + deck, h + deck + 3.7);
  level(ring(2.2), ring(6.5), h + deck + 4, h + deck + 7.7);
  const top = ring(5.2);
  y.round(top, h + deck + 7.6, h + deck + 9, 0, 1, 6, 4, c);
  y.cap(top, h + deck + 8.4, shade(c, 0.88));
  y.cap(top, h + deck + 7.6, shade(c, 0.6), true);
  for (const [u0, v0, u1, v1] of [
    [-88, -51, 84, 42],
    [84, -29, 145, 7],
    [-127, -20, -88, 44],
    [64, -87, 84, -51],
    [-76, 42, 71, 60],
  ] as const)
    stop(y, p, u0, v0, u1, v1, h + deck - 0.5, h + deck + 8.5);
  // What everybody calls it, on the sides towards the square, the river and the street.
  for (const [u, v, turn, wide] of [
    [-127, 12, Math.PI / 2, 40],
    [-10, 60, 0, 70],
    [-12, -51, Math.PI, 70],
    [145, -11, -Math.PI / 2, 26],
  ] as const) {
    const [x, z] = from(p, u, v);
    signOn(
      y.solid,
      { x, y: h + deck + 0.95, z, angle: p.angle + turn, out: 0.3 },
      'ГТЦ',
      wide,
      4.4,
      rgb(0xb3362c),
    );
  }
  // Light for the arcades within.
  within(y, p, h + deck + 8.4, (g) => {
    for (const u of [-52, 4, 60]) {
      g.box(u - 9, 0, -14, u + 9, 0.7, 14, c);
      g.quad([u + 9, 0.7, 14], [u + 9, 0.7, -14], [u, 4.2, -14], [u, 4.2, 14], glass);
      g.quad([u - 9, 0.7, -14], [u - 9, 0.7, 14], [u, 4.2, 14], [u, 4.2, -14], glass);
      g.tri([u - 9, 0.7, 14], [u + 9, 0.7, 14], [u, 4.2, 14], glass);
      g.tri([u + 9, 0.7, -14], [u - 9, 0.7, -14], [u, 4.2, -14], glass);
    }
    for (const [u, v] of [
      [-20, 30],
      [32, 34],
      [-104, 10],
      [112, -12],
    ] as const)
      g.box(u - 4, 0, v - 3, u + 4, 2.8, v + 3, shade(c, 0.9), { top: dark });
  });
}

/** Sixty-six metres of steel on the summit of Vodno. */
export const CROSS = { x: -3210, z: 3561.7, angle: 34 * deg } as const;

export function cross(g: GeoBuilder): void {
  const c = rgb(0xf4f2ec);
  const legs = [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ] as const;
  /** A lattice of four posts from one end to the other. */
  const lattice = (at: (t: number, a: number, b: number) => P3, n: number, thick: number): void => {
    for (let i = 0; i <= n; i++) {
      for (let k = 0; k < 4; k++) {
        const [a, b] = legs[k]!;
        const [d, e] = legs[(k + 1) % 4]!;
        g.beam(at(i / n, a, b), at(i / n, d, e), thick * 0.55, c);
        if (i === n) continue;
        g.beam(at(i / n, a, b), at((i + 1) / n, a, b), thick, c);
        g.beam(at(i / n, a, b), at((i + 1) / n, d, e), thick * 0.42, c);
        g.beam(at(i / n, d, e), at((i + 1) / n, a, b), thick * 0.42, c);
      }
    }
  };
  lattice((t, a, b) => [a * 2.9, 6 + t * 60, b * 2.9], 11, 0.46);
  for (const s of [-1, 1]) lattice((t, a, b) => [s * (2.9 + t * 18), 44.4 + a * 2.9, b * 2.9], 4, 0.44);
}

function platform(y: Yard, p: Spot, h: number): void {
  const white = rgb(0xefebe2);
  mass(y, round(p, 0, 0, 12, 12), h - 3, h + 3.4, white, { style: BLANK, rim: 0.9, ledge: white });
  within(y, p, h, (g) => {
    // Doors all round, tall and dark, with arches over them.
    for (let i = 0; i < 12; i++) {
      const a = ((i + 0.5) / 12) * Math.PI * 2;
      const at = (r: number, s: number, v: number): P3 => [
        Math.cos(a) * r - Math.sin(a) * s,
        v,
        Math.sin(a) * r + Math.cos(a) * s,
      ];
      g.quad(at(12, 0.8, 0), at(12, -0.8, 0), at(12, -0.8, 2.5), at(12, 0.8, 2.5), DARK);
    }
  });
  within(y, p, h + 3.4, (g) => {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      columns(g, Math.cos(a) * 7, Math.cos(a) * 7, Math.sin(a) * 7, 1, 0.4, 5, 0.4, white);
    }
    g.cylinder(0, 5, 0, 7.8, 5.8, 7.8, 24, white);
  });
  y.block(p.x, p.z, 10, 10, p.angle, h - 4, h + 9);
  y.block(p.x, p.z, 3, 3, p.angle, h, h + 66);
}

/** Where the old waterworks bend, how high their ground is, and how many arches lie between. */
const WATERWORKS = [
  [-1104, -2646, 25],
  [-1177.5, -2800, 5],
  [-1193.5, -2829, 15],
  [-1199.5, -2934, 6],
  [-1185.5, -2973.5, 0],
] as const;

function aqueduct(y: Yard, tile: Tile): void {
  const top = 91.4;
  for (let i = 0; i + 1 < WATERWORKS.length; i++) {
    const [ax, az, n] = WATERWORKS[i]!;
    const [bx, bz] = WATERWORKS[i + 1]!;
    const long = Math.hypot(bx - ax, bz - az);
    const w = long / n;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const p = { x: ax + (bx - ax) * t, z: az + (bz - az) * t, angle: Math.atan2(bz - az, bx - ax) };
      if (!here(tile, p)) continue;
      const h = y.lie.height(p.x, p.z);
      const c = shade(k % 2 ? rgb(0xc99a78) : rgb(0xd0b08c), 1);
      within(y, p, 0, (g) => {
        arcade(g, -w / 2, w / 2, -1.1, 1.1, h - 2, top, 1, c, { pier: 0.3, crown: 2.2, sides: 7 });
        // A smaller arch over each pier lets floods and winds through.
        for (const s of [-1, 1])
          g.box(
            -w / 2,
            top - 3.4,
            s > 0 ? 1.1 : -1.16,
            -w / 2 + 0.42,
            top - 1.6,
            s > 0 ? 1.16 : -1.1,
            shade(c, 0.45),
          );
        g.box(-w / 2, top - 0.3, -1.3, w / 2, top + 0.1, 1.3, STONE, { bottom: true });
      });
      const pier = w * 0.15;
      stop(y, p, -w / 2, -1.1, -w / 2 + pier, 1.1, h - 3, top);
      stop(y, p, w / 2 - pier, -1.1, w / 2, 1.1, h - 3, top);
    }
  }
}

/** Rows of bronze along both sides of the two footbridges. */
function crowds(y: Yard, tile: Tile): void {
  for (const e of y.lie.edges) {
    if (!e.deck || !/^Мост на (уметноста|цивилизациите)/.test(e.name)) continue;
    const art = e.width > 4;
    along(e, art ? 5.2 : 6.5, (x, z, h, turn, i) => {
      if (Math.floor((x - AREA.x0) / TILE) !== tile.tx || Math.floor((z - AREA.z0) / TILE) !== tile.tz)
        return;
      const off = e.width / 2 + 0.55;
      if (i % 3 === 0)
        for (const s of [-1, 1]) {
          const [dx, dz] = [Math.cos(turn) * (art ? 2.6 : 3.2), Math.sin(turn) * (art ? 2.6 : 3.2)];
          candelabra(
            y.solid,
            x + dx - Math.sin(turn) * off * s,
            h - 0.2,
            z + dz + Math.cos(turn) * off * s,
            MARBLE,
            4.8,
          );
        }
      for (const s of art ? [-1, 1] : [i % 2 ? 1 : -1]) {
        const p = { x: x - Math.sin(turn) * off * s, z: z + Math.cos(turn) * off * s, angle: turn };
        within(y, p, h, (g) => {
          g.box(-0.5, -0.7, -0.5, 0.5, 1.15, 0.5, MARBLE, { bottom: true });
          figure(g, 0, 1.15, 0, 2.1, (-s * Math.PI) / 2, BRONZE, {
            robe: (i + s) % 3 === 0,
            arm: i % 4 === 1 ? 'point' : 'down',
          });
        });
      }
    });
  }
}

function along(
  e: Edge,
  step: number,
  put: (x: number, z: number, h: number, turn: number, i: number) => void,
): void {
  let next = step / 2;
  let i = 0;
  for (let k = 0, s = 0; k + 3 < e.line.length; k += 2) {
    const [ax, az, bx, bz] = [e.line[k]!, e.line[k + 1]!, e.line[k + 2]!, e.line[k + 3]!];
    const l = Math.hypot(bx - ax, bz - az);
    const [ha, hb] = [e.deck![k / 2]!, e.deck![k / 2 + 1]!];
    for (; next < s + l; next += step) {
      const t = (next - s) / l;
      const h = ha + (hb - ha) * t;
      if (!Number.isNaN(h)) put(ax + (bx - ax) * t, az + (bz - az) * t, h, Math.atan2(bz - az, bx - ax), i++);
    }
    s += l;
  }
}

const hero = (tall: number, pose = {}): Monument['build'] =>
  plinth(1.9, 1, (g, y) => figure(g, 0, y, 0, tall, 0, BRONZE, pose));
const beast: Monument['build'] = plinth(3.4, 1.5, (g, y) => lion(g, 0, y, 0, 3.1, 0, BRONZE), 1.4);
const pair = (tall: number): Monument['build'] =>
  plinth(2.4, 1.2, (g, y) => {
    figure(g, 0, y, -0.75, tall, 0, BRONZE, { robe: true });
    figure(g, 0, y, 0.75, tall, 0, BRONZE, { robe: true, arm: 'point' });
  });

const about = (r: number): Monument['clear'] => [-r, -r, r, r];

const ALL: readonly Monument[] = [
  ...PIECES,
  { x: 144.5, z: -152.5, angle: 2.3, clear: about(7), build: philip },
  { x: -65.1, z: 291, angle: -25 * deg, clear: [-12, -8, 12, 8], build: porta },
  { x: 95, z: 276, angle: 22 * deg, clear: [-128, -52, 146, 61], build: trade },
  { x: CROSS.x, z: CROSS.z, angle: CROSS.angle, clear: about(13), build: platform },
  { x: -585, z: 206, angle: 1.1, clear: about(2), build: hero(3.4) },
  { x: 44, z: -17, angle: 2.4, clear: about(3), build: horseman(4.4, 3, 0.35) },
  { x: 326, z: -250, angle: 2.2, clear: about(3), build: horseman(5, 3.6) },
  { x: 63, z: -75, angle: 2.4, clear: about(3), build: pair(4.6) },
  { x: 77, z: -58, angle: 2.4, clear: about(3), build: pair(4.6) },
  { x: 96.5, z: -94.5, angle: 2.4, clear: about(3), build: hero(5, { robe: true }) },
  { x: 24, z: -49, angle: 2.4, clear: about(2), build: hero(3.6, { arm: 'point' }) },
  { x: -216, z: 150, angle: -0.3, clear: about(2), build: hero(4.4) },
  {
    x: -17,
    z: 318,
    angle: -0.6,
    clear: about(2),
    build: plinth(2, 1.7, (g, y) => {
      for (let i = 0; i < 4; i++)
        figure(g, (i % 2) * 1.3 - 0.6, y, i * 0.8 - 1.2, 3, 0, BRONZE, {
          arm: i === 1 ? 'up' : 'down',
          sword: i === 2,
        });
    }),
  },
  // Vasil Čakalarov, on the roundabout by the church of Saint Clement.
  { x: -1220.8, z: 303.2, angle: -1.3, clear: about(4), build: horseman(2.4, 5.6, 0.5) },
  { x: -7, z: 43, angle: 0.8, build: diver },
  { x: -188, z: 214, angle: 1.9, clear: about(2), build: bull },
  { x: -176, z: 189, angle: 0.6, clear: about(2), build: beggar },
  { x: -169, z: 199, angle: -2.4, clear: about(2), build: cleaner },
  { x: -204, z: 262, angle: 1.2, clear: about(2), build: shoppers },
  { x: 68, z: 382, angle: 2, clear: about(2), build: hero(3.6, { arm: 'up' }) },
  { x: -268, z: -200, angle: Math.PI, clear: about(4), build: beast },
  { x: -273, z: -243, angle: Math.PI, clear: about(4), build: beast },
  { x: -104, z: -224, angle: 0, clear: about(4), build: beast },
  { x: -100, z: -255, angle: 0, clear: about(4), build: beast },
  { x: -3590, z: -160, angle: 0, build: wall },
  ...STATUES,
  ...OUTSIDE,
  ...OUTSKIRTS,
  ...AERODROM,
  ...PARTIZANSKA,
  ...LUKA_GEROV,
  ...ZOO,
  ...PARK,
  ...AIRFIELD,
];

const here = (tile: Tile, p: Spot): boolean =>
  Math.floor((p.x - AREA.x0) / TILE) === tile.tx && Math.floor((p.z - AREA.z0) / TILE) === tile.tz;

/** Makes room for the monuments in a square. */
export function clearMonuments(tile: Tile): void {
  if (!SKOPJE) return;
  const [mx, mz] = [tile.x0 + TILE / 2, tile.z0 + TILE / 2];
  for (const m of ALL) {
    if (!m.clear) continue;
    const [u0, v0, u1, v1] = m.clear;
    const far = Math.hypot(Math.max(-u0, u1), Math.max(-v0, v1)) + 4;
    if (Math.abs(m.x - mx) > TILE / 2 + far || Math.abs(m.z - mz) > TILE / 2 + far) continue;
    const { x, z, angle } = m;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const inside = (px: number, pz: number, pad: number): boolean => {
      const u = (px - x) * cos + (pz - z) * sin;
      const v = (pz - z) * cos - (px - x) * sin;
      return u > u0 - pad && u < u1 + pad && v > v0 - pad && v < v1 + pad;
    };
    clear(tile, inside);
    if (!m.bare) continue;
    tile.boards = tile.boards.filter((b) => !inside(b.x, b.z, 1));
    tile.pumps = tile.pumps.filter((q) => !inside(q.x, q.z, 1));
  }
  // The waterworks are in the data as a house, and an odd one, and so is the round pavilion by the pond in the park.
  tile.houses = tile.houses.filter(({ rings: [r] }) => {
    for (const [x, z] of [...WATERWORKS, EZERCE])
      for (let i = 0; i < r!.length; i += 2) if (Math.hypot(r![i]! - x, r![i + 1]! - z) < 6) return false;
    return true;
  });
}

/** Takes away all that may stand about where `inside` says so. */
export function clear(tile: Tile, inside: (x: number, z: number, pad: number) => boolean): void {
  const free = <T extends { x: number; z: number }>(list: T[], pad: number): T[] =>
    list.filter((t) => !inside(t.x, t.z, pad));
  tile.trees = free(tile.trees, 2);
  tile.cars = free(tile.cars, 2.5);
  tile.lamps = free(tile.lamps, 0.5);
  tile.things = free(tile.things, 1);
  tile.fences = tile.fences.filter(({ line }) => {
    for (let i = 0; i < line.length; i += 2) if (inside(line[i]!, line[i + 1]!, 1)) return false;
    return true;
  });
}

/** The small things about them. */
export function detailMonuments(lie: Lie, tile: Tile, near: (x: number, z: number) => GeoBuilder): void {
  if (!SKOPJE) return;
  for (const m of ALL)
    if (m.detail && here(tile, m)) {
      const g = near(m.x, m.z);
      m.detail(g, m, lie.height(m.x, m.z), lie);
      g.reset();
    }
}

/** Puts up the monuments whose middle lies in a square. */
export function putMonuments(lie: Lie, tile: Tile, y: Yard): void {
  if (!SKOPJE) return;
  for (const m of ALL) if (here(tile, m)) m.build(y, m, lie.height(m.x, m.z));
  aqueduct(y, tile);
  crowds(y, tile);
}
