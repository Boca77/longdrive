/**
 * Those that people in Skopje give directions by, and that were drawn like any other house before: the National Bank, the
 * television, the hotels Aleksandar Palace, Holiday Inn, Continental and Russia, the theatre Komedija, the hall Jane
 * Sandanski, the Alaca mosque with its tomb, and Saint Panteleimon at Nerezi. Outlines are from the map. What stands where in them, how
 * high it is and what it looks like was measured in photographs on Mapillary, but for Nerezi, where nobody took any.
 * Backs and roofs are likely ones.
 */
import { BLANK, PLAIN, SHOPS } from '../render/city/facade';
import { frame, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';
import { type Builder, columns, from, mass, onWalls, rect, shape, type Spot, stop } from './masonry';
import { LEAD, type Plot, shelf, STONE, walls, type Yard } from './raise';
import { signOn } from './signs';
import type { Rings } from './tile';

const PANE = rgb(0x5f7480);
const NIGHT = rgb(0x2f3439);
const WHITE = rgb(0xe9e7e0);
const DIM = rgb(0x23282c);

type At = readonly [number, number];

/** An outline out of places on the map. */
const ring = (...at: At[]): Rings => [new Float32Array(at.flat())];

/** The wall of an outline that looks the most towards a direction, `1, 0` being east and `0, 1` south. */
function facing(rings: Rings, nx: number, nz: number): Spot & { long: number } {
  const w = walls(rings).reduce((a, b) =>
    b.long * Math.max(0, b.n[0] * nx + b.n[1] * nz) ** 3 >
    a.long * Math.max(0, a.n[0] * nx + a.n[1] * nz) ** 3
      ? b
      : a,
  );
  return {
    x: (w.a[0] + w.b[0]) / 2,
    z: (w.a[1] + w.b[1]) / 2,
    angle: Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]),
    long: w.long,
  };
}

/** Draws on one wall: `u` to the right as seen from outside, out of the wall is up in `v`. */
function onWall(y: Yard, s: Spot, draw: (g: GeoBuilder) => void): void {
  y.solid.at = frame(s.x, 0, s.z, s.angle);
  draw(y.solid);
  y.solid.reset();
}

/** Glass from `a` to `b`, with a post every so many metres. */
function glazed(
  g: GeoBuilder,
  a: number,
  b: number,
  y0: number,
  y1: number,
  step: number,
  out = 0.05,
  pane: Rgb = PANE,
  post: Rgb = WHITE,
): void {
  shelf(g, a, y0, b, y1, out, pane);
  const n = Math.max(1, Math.round((b - a) / step));
  for (let i = 0; i <= n; i++) {
    const u = a + ((b - a) * i) / n;
    shelf(g, Math.max(a, u - 0.06), y0, Math.min(b, u + 0.06), y1, out + 0.05, post);
  }
}

/** A window or a niche with a round top. */
function arched(g: GeoBuilder, u: number, y0: number, wide: number, high: number, out: number, c: Rgb): void {
  const r = wide / 2;
  const s = y0 + high - r;
  g.quad([u - r, y0, out], [u + r, y0, out], [u + r, s, out], [u - r, s, out], c);
  for (let k = 0; k < 8; k++) {
    const at = (j: number): P3 => [
      u + Math.cos((j / 8) * Math.PI) * r,
      s + Math.sin((j / 8) * Math.PI) * r,
      out,
    ];
    g.tri(at(k), at(k + 1), [u, s, out], c);
  }
}

/** A square with its corners cut off. */
const cut = (p: Spot, u0: number, v0: number, u1: number, v1: number, c: number): Rings =>
  shape(p, [
    [u0 + c, v0],
    [u1 - c, v0],
    [u1, v0 + c],
    [u1, v1 - c],
    [u1 - c, v1],
    [u0 + c, v1],
    [u0, v1 - c],
    [u0, v0 + c],
  ]);

const RAW = rgb(0xcdc2a6);

/** The National Bank: twelve storeys of bare concrete and glass in bands, and two towers for stairs that stand free of them. */
const bank: Builder = (y, p) => {
  const ground = p.high + 0.05;
  // Along the front on the boulevard, from its western corner. The city side is to minus v.
  const o: Spot = { x: 722.5, z: 334.6, angle: 0.6807 };
  const [low, wing] = [ground + 5.6, ground + 9.6];
  y.stop(p, low);
  y.round(p.rings, p.low - 1, low - 1.3, 1, 2, 0, 5, shade(RAW, 0.8));
  mass(y, p.rings, low - 1.3, low, RAW, { rim: 0.5, roof: shade(RAW, 0.8) });
  // The low wing towards the parliament, with boxes of concrete on its roof.
  const w = rect(o, 0.6, -48, 50, -0.6);
  y.round(w, low, wing, 1, 2, BLANK, 5, RAW);
  mass(y, w, wing, wing + 1.4, RAW, { rim: 0.4, roof: shade(RAW, 0.78) });
  stop(y, o, 0.6, -48, 50, -0.6, low, wing + 1.4);
  onWalls(y, w, 8, (g, long) => {
    const n = Math.round(long / 8.4);
    for (let i = 0; i < n; i++) {
      const [a, b] = [-long / 2 + (i * long) / n, -long / 2 + ((i + 1) * long) / n];
      glazed(g, a + 0.9, b - 0.9, low + 0.7, wing - 0.1, 1.7, 0.05, shade(PANE, 0.7), shade(RAW, 0.7));
      g.box(a - 0.5, low, 0, a + 0.5, wing + 1.4, 0.55, RAW);
    }
    g.box(-long / 2, wing, 0, long / 2, wing + 1.5, 0.8, RAW, { bottom: true });
  });
  for (const [u, v] of [
    [6, -8],
    [26, -9],
    [16, -34],
  ] as const)
    mass(y, rect(o, u, v - 7, u + 9, v), wing + 1.4, wing + 3.6, shade(RAW, 0.92));
  // The tower.
  const [F, n] = [3.5, 12];
  const top = low + n * F;
  const body = cut(o, 60, -34, 93, -10, 3.2);
  y.round(body, low, top, 0, 1, BLANK, 5, RAW);
  stop(y, o, 60, -34, 93, -10, low, top + 3);
  onWalls(y, body, 1, (g, long) => {
    for (let f = 0; f < n; f++) {
      const h = low + f * F;
      if (long < 8) glazed(g, -long / 2 + 0.1, long / 2 - 0.1, h + 1.5, h + F - 0.15, 1.6);
      else
        for (const s of [-1, 1]) {
          const [a, b] = [Math.min(s * 1.6, (s * long) / 2), Math.max(s * 1.6, (s * long) / 2)];
          glazed(g, a + 0.12, b - 0.12, h + 1.5, h + F - 0.15, 1.75);
          // Every sill leans out a little.
          g.box(a, h - 0.05, 0, b, h + 1.4, 0.42, f % 2 ? RAW : shade(RAW, 0.97), { bottom: true });
        }
    }
    // Dark from top to bottom in the middle of each side, where the two halves meet.
    if (long >= 8) shelf(g, -1.5, low, 1.5, top, 0.05, shade(PANE, 0.45));
  });
  // The last storey leans in, under dark metal.
  const lid = cut(o, 59.4, -34.6, 93.6, -9.4, 3.3);
  const [r0, r1] = [lid[0]!, cut(o, 62, -32, 91, -12, 3)[0]!];
  y.round(lid, top, top + 0.8, 0, 1, BLANK, 5, shade(RAW, 0.7));
  const m = r0.length / 2;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    y.solid.quad(
      [r0[j * 2]!, top + 0.8, r0[j * 2 + 1]!],
      [r0[i * 2]!, top + 0.8, r0[i * 2 + 1]!],
      [r1[i * 2]!, top + 3.6, r1[i * 2 + 1]!],
      [r1[j * 2]!, top + 3.6, r1[j * 2 + 1]!],
      rgb(0x4c463d),
    );
  }
  y.cap([r1], top + 3.6, shade(RAW, 0.6));
  // The stairs: blank to the front, and a slit of dark panes on the narrow side.
  for (const [u, v, s] of [
    [53, -17, -1],
    [93, -34, 1],
  ] as const) {
    const t = rect(o, u, v, u + 7, v + 7);
    mass(y, t, low - 1, top + 5.4, shade(RAW, 1.02), { rim: 0.3 });
    stop(y, o, u, v, u + 7, v + 7, p.low - 2, top + 5);
    const e: Spot = { x: 0, z: 0, angle: o.angle + (s * Math.PI) / 2 };
    [e.x, e.z] = from(o, s < 0 ? u : u + 7, v + 3.5);
    e.angle = o.angle - (s * Math.PI) / 2;
    onWall(y, e, (g) => {
      for (let h = low + 0.6; h < top + 2; h += F)
        for (const k of [-0.75, 0.75]) shelf(g, k - 0.6, h, k + 0.6, h + F - 0.5, 0.06, DIM);
    });
  }
  // The roof over the way in goes all along the boulevard on piers.
  onWall(y, facing(p.rings, -0.63, 0.78), (g) => {
    g.box(-1, low - 1.4, 0, 51, low, 1.6, RAW, { bottom: true });
    for (let u = 2; u < 51; u += 6.8) g.box(u - 0.35, ground - 0.8, 0.2, u + 0.35, low - 1.4, 0.95, RAW);
  });
  const [fx, fz] = from(o, 70, -22);
  y.solid.cylinder(fx, top + 3.6, fz, 0.09, top + 11, 0.05, 6, WHITE);
};

const SOOT = rgb(0x34332f);
const ASH = rgb(0xc4bfb0);

/** The television: an office of five storeys in black and white bands before the studios. */
const television: Builder = (y, p) => {
  const ground = p.high + 0.05;
  // From the western end of the office; the boulevard is to minus v.
  const o: Spot = { x: 963.3, z: -65.4, angle: -0.0501 };
  const [hall, F, foot] = [ground + 11.4, 3.55, ground + 3.8];
  const top = foot + 4 * F + 1.7;
  y.stop(p, hall);
  mass(y, p.rings, p.low - 1, hall, ASH, { rim: 0.7, roof: shade(ASH, 0.72) });
  // The great studios stand higher.
  mass(y, rect(o, 22, 34, 64, 66), hall, hall + 4.2, shade(ASH, 0.95), { rim: 0.5 });
  mass(y, rect(o, 70, 24, 102, 62), hall, hall + 1.6, shade(ASH, 0.97), { rim: 0.5 });
  const office = rect(o, 0, 0, 59.9, 18);
  mass(y, office, p.low - 1, top, ASH, { rim: 0.6, roof: shade(ASH, 0.7) });
  stop(y, o, 0, 0, 59.9, 18, p.low - 2, top + 0.6);
  for (const [nx, nz] of [
    [0, -1],
    [0, 1],
  ] as const) {
    const s = facing(office, nx, nz);
    onWall(y, s, (g) => {
      const k = nz < 0 ? 1 : -1;
      const l = s.long / 2;
      // As seen from the boulevard, from the left: a blank end, bands, stairs, bands, a blank end.
      for (const [a, b] of [
        [7, 33],
        [37.5, 53.5],
      ] as const) {
        const [u0, u1] = [Math.min(k * (a - l), k * (b - l)), Math.max(k * (a - l), k * (b - l))];
        if (k > 0) glazed(g, u0, u1, ground + 0.4, foot - 0.3, 2.6, 0.06, shade(PANE, 0.55), SOOT);
        shelf(g, u0, k > 0 ? foot : hall + 1, u1, top - 0.2, 0.32, SOOT);
        for (let f = 0; f < 4; f++) {
          const h = foot + f * F + 1.45;
          if (h > hall || k > 0)
            glazed(g, u0 + 0.35, u1 - 0.35, h, h + 1.75, 1.3, 0.36, rgb(0x9fabad), shade(SOOT, 1.5));
        }
      }
      if (k < 0) return;
      for (let f = 0; f < 4; f++)
        for (const e of [34.3, 36.2])
          shelf(g, e - l - 0.45, foot + f * F + 0.9, e - l + 0.45, foot + f * F + 2.1, 0.08, PANE);
      for (const e of [-0.4, 1.4, 3.2])
        g.cylinder(22 + e * 3 - l, top + 0.6, -4, 0.1, top + 2.2, 1.1, 10, WHITE);
      g.box(-2.6, foot - 0.6, 0.3, 4, foot - 0.2, 4.4, ASH, { bottom: true });
    });
  }
  onWall(y, facing(office, 1, 0), (g) => {
    for (let f = 0; f < 5; f++)
      shelf(g, 4, ground + 1.2 + f * F, 4.9, ground + 2.9 + f * F, 0.07, shade(PANE, 0.6));
  });
  // Next to it, dark panes between piers, as tall as the hall.
  onWalls(y, p.rings, 30, (g, long) => {
    // One of them is the front of the office.
    if (Math.abs(long - 59.9) < 1) return;
    const n = Math.round(long / 6.4);
    for (let i = 0; i < n; i++) {
      const u = -long / 2 + ((i + 0.5) * long) / n;
      shelf(g, u - 2.4, ground + 3.4, u + 2.4, hall - 1.8, 0.06, shade(PANE, 0.5));
      shelf(g, u - 2.4, ground + 6.2, u + 2.4, ground + 6.5, 0.1, ASH);
    }
    g.box(-long / 2, hall - 1.4, 0, long / 2, hall + 0.7, 0.5, shade(ASH, 1.03), { bottom: true });
  });
  const s = facing(office, 0, -1);
  signOn(y.solid, { x: s.x, y: top - 1.5, z: s.z, angle: s.angle, out: 0.42 }, 'МРТ', 7, 1.2, WHITE);
};

const SAND = rgb(0xcdbd9f);
const TEAL = rgb(0x3a6664);

/** Aleksandar Palace: walls of sand full of arches, great bays of green glass at the corners, and its name on the roof. */
const palace: Builder = (y, p) => {
  const ground = p.high + 0.05;
  // From the corner on the boulevard: u to the west, v to the north.
  const o: Spot = { x: -2262.5, z: -1505.2, angle: -3.0746 };
  const [F, foot, hall] = [3.1, ground + 4.6, ground + 7.4];
  const top = foot + 6 * F;
  y.stop(p, hall);
  mass(y, p.rings, p.low - 1, hall, SAND, { rim: 0.6, roof: shade(SAND, 0.75) });
  onWalls(y, p.rings, 20, (g, long) => {
    const n = Math.round(long / 9);
    for (let i = 0; i < n; i++)
      arched(g, -long / 2 + ((i + 0.5) * long) / n, ground + 0.4, 4.4, 5.2, 0.07, shade(TEAL, 0.8));
  });
  const [W, c] = [34, 5.2];
  const house = shape(o, [
    [c, 0],
    [W, 0],
    [W, W],
    [0, W],
    [0, c],
  ]);
  mass(y, house, p.low - 1, top, SAND, { rim: 0.9, roof: shade(SAND, 0.75) });
  stop(y, o, 0, 0, W, W, p.low - 2, top + 0.9);
  onWalls(y, house, 3, (g, long) => {
    const l = long / 2;
    /** Two panes of green glass one over the other, each with a round top. */
    const bay = (u: number, wide: number): void => {
      shelf(g, u - wide / 2, ground, u + wide / 2, foot - 0.6, 0.08, shade(TEAL, 0.5));
      arched(g, u, foot + 0.3, wide, 2.2 * F, 0.09, TEAL);
      arched(g, u, foot + 2.7 * F, wide, 3.1 * F, 0.09, TEAL);
      for (let h = foot + F; h < top - 2; h += F)
        shelf(g, u - wide / 2, h - 0.07, u + wide / 2, h + 0.07, 0.13, shade(TEAL, 0.6));
    };
    if (long < 9) {
      bay(0, 4.2);
      return;
    }
    for (const s of [-1, 1]) bay(s * (l - 2.4), 2.9);
    // Between them the rooms stand out over what is below.
    const [a, b] = [-l + 4.6, l - 4.6];
    const south = long < W - 1;
    const first = south ? 2 : 3;
    g.box(a, foot + first * F - 0.1, 0, b, top + 0.4, 1.1, shade(SAND, 1.03), {
      bottom: true,
      top: shade(SAND, 0.8),
    });
    const n = Math.round((b - a) / (south ? 2.6 : 3.4));
    for (let f = first; f < 6; f++)
      for (let i = 0; i < n; i++) {
        const u = a + ((i + 0.5) * (b - a)) / n;
        arched(g, u, foot + f * F + 0.75, south ? 1.9 : 2.3, 1.75, 1.14, DIM);
        shelf(g, u - 0.9, foot + f * F + 0.75, u + 0.9, foot + f * F + 1.15, 1.18, shade(SAND, 0.86));
      }
    if (south) {
      glazed(g, a, b, foot + F + 0.3, foot + 2 * F - 0.4, 1.8, 0.08, shade(TEAL, 0.7), SAND);
      for (let i = 0; i < n; i++) arched(g, a + ((i + 0.5) * (b - a)) / n, foot + 0.6, 1.9, 1.9, 0.08, DIM);
    } else {
      glazed(g, -3.4, 3.4, foot + 0.4, foot + 3 * F - 0.2, 1.7, 0.1, shade(TEAL, 0.75), shade(TEAL, 0.4));
      for (const u of [-9, -5.6, 5.6, 9])
        shelf(g, u - 0.7, foot + F + 0.5, u + 0.7, foot + F + 1.9, 0.08, DIM);
    }
    glazed(g, a, b, ground + 0.2, foot - 0.7, 2.6, 0.08, DIM, SAND);
    g.box(a - 0.5, foot - 0.6, 0, b + 0.5, foot, 1.7, SAND, { bottom: true });
  });
  for (const [nx, nz] of [
    [1, 0],
    [0, 1],
  ] as const) {
    const s = facing(house, nx, nz);
    const name = 'HOTEL ALEKSANDAR PALACE';
    signOn(y.solid, { x: s.x, y: top + 1, z: s.z, angle: s.angle, out: 0.5 }, name, 22, 1.9, rgb(0x274a55));
  }
};

const YOLK = rgb(0xdca63c);
const ROSE = rgb(0xd9c3c0);
const GREEN = rgb(0x1f6b45);

/** Holiday Inn: ten storeys of yellow plaster, a strip of rose where the stairs are, and a roof on green posts at the door. */
const holiday: Builder = (y, p) => {
  const ground = p.high + 0.05;
  const slab = ring([252.1, 246.6], [271.9, 254.6], [250.6, 303], [232.1, 295.5]);
  const low = ring(
    [242.7, 270.3],
    [196.2, 251.5],
    [185.1, 278.7],
    [222.7, 293.8],
    [224.9, 288.4],
    [233.5, 291.9],
  );
  const [F, foot] = [3.02, ground + 4.3];
  const top = foot + 9 * F;
  y.round(low, p.low - 1, ground + 4.4, 1, 2, SHOPS, 4, WHITE);
  mass(y, low, ground + 4.4, ground + 8.2, shade(YOLK, 1.04), { style: 4, seed: PLAIN + 4 });
  for (const part of [low, slab])
    for (const w of walls(part)) {
      const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
      const [x, z] = [(w.a[0] + w.b[0]) / 2 - w.n[0] * 0.35, (w.a[1] + w.b[1]) / 2 - w.n[1] * 0.35];
      y.block(x, z, w.long / 2, 0.35, angle, p.low - 3, part === low ? ground + 8 : top);
    }
  y.round(slab, p.low - 1, foot, 0, 1, BLANK, 4, shade(WHITE, 0.92));
  y.round(slab, foot, top, 0, 1, BLANK, 4, YOLK);
  mass(y, slab, top, top + 0.3, WHITE, { rim: 0.2 });
  onWalls(y, slab, 5, (g, long) => {
    const l = long / 2;
    g.box(-l - 0.8, top, -0.2, l + 0.8, top + 0.45, 1.1, WHITE, { bottom: true });
    if (long < 30) {
      // The ends have hardly a window.
      for (let f = 0; f < 9; f++) shelf(g, -0.7, foot + f * F + 0.9, 0.7, foot + f * F + 2.3, 0.06, PANE);
      return;
    }
    const at = (px: number): number => -l + (px * long) / 610;
    glazed(g, -l + 1, l - 1, ground + 0.6, foot - 0.7, 3.4, 0.07, rgb(0x5c4a3c), WHITE);
    for (let f = 0; f < 9; f++) {
      const h = foot + f * F + 0.95;
      const window = (u: number): void => {
        shelf(g, u - 1.62, h - 0.14, u + 1.62, h + 1.62, 0.07, WHITE);
        glazed(g, u - 1.5, u + 1.5, h, h + 1.5, 1, 0.09, shade(PANE, 1.25));
      };
      window(at(66));
      shelf(g, at(92), h - 0.6, at(128), h + 1.7, 0.06, rgb(0x4a4038));
      shelf(g, at(92), h - 0.7, at(128), h + 0.2, 0.25, shade(YOLK, 0.9));
      for (let i = 0; i < 6; i++) window(at(153 + i * 41));
      for (let i = 0; i < 4; i++) window(at(445 + i * 43));
    }
    g.box(at(382), foot - 0.4, 0, at(418), top, 0.3, ROSE);
    for (let h = foot; h < top - 0.4; h += 0.62)
      shelf(g, at(385), h, at(415), h + 0.2, 0.36, shade(ROSE, 0.72));
  });
  // The green mark by the name in script, on the edge of the roof.
  const front = facing(slab, 0.92, 0.4);
  onWall(y, front, (g) => {
    const u = front.long * 0.18;
    g.box(u - 1.5, top + 0.6, 0.2, u + 1.5, top + 3.6, 0.5, rgb(0x3f9b45));
    for (const e of [-0.6, 0.4]) shelf(g, u + e, top + 1.1, u + e + 0.24, top + 3.1, 0.56, WHITE);
    shelf(g, u - 0.6, top + 1.95, u + 0.64, top + 2.2, 0.56, WHITE);
  });
  const [sx, sz] = from(front, front.long * 0.18 + 6.6, 0);
  const sign = { x: sx, y: top + 1, z: sz, angle: front.angle, out: 0.5 };
  signOn(y.solid, sign, 'HOLIDAY INN', 9.4, 1.9, rgb(0x4fae4c));
  // Stairs of green steel at the end by the river.
  const end = facing(slab, 0.38, -0.92);
  onWall(y, end, (g) => {
    for (const u of [-3, 3])
      for (const v of [0.4, 3]) g.box(u - 0.13, ground - 0.8, v - 0.13, u + 0.13, top, v + 0.13, GREEN);
    for (let f = 0; f < 10; f++) {
      const h = foot + (f - 0.02) * F;
      g.box(-3.1, h - 0.14, 0.2, 3.1, h, 3.15, GREEN, { bottom: true });
      if (f)
        g.beam([f % 2 ? -2.6 : 2.6, h - F, 1.7], [f % 2 ? 2.6 : -2.6, h - 0.1, 1.7], 0.14, shade(GREEN, 0.8));
    }
  });
  // The roof before the door, wide enough for a coach.
  const door = facing(ring([266.2, 268.6], [280.1, 274.1], [274.1, 288.8], [258.8, 282.6]), 0.92, 0.4);
  onWall(y, door, (g) => {
    // Low and wide by the wall, and higher where it reaches out to the street.
    const [low, h] = [ground + 4.1, ground + 5];
    g.box(-8.4, low, -15.6, 8.4, low + 0.5, 0.4, rgb(0xd5dad8), { bottom: true });
    for (const s of [-1, 1]) g.cylinder(s * 5.6, ground - 0.6, -1, 0.3, low, 0.3, 10, rgb(0xb9b6ae));
    g.box(-3.3, h, -4, 3.3, h + 0.35, 12, rgb(0xb7a98a), { bottom: true });
    g.box(-3.7, h + 0.35, -4, 3.7, h + 1, 12.4, rgb(0xd5dad8), { bottom: true });
    for (const s of [-1, 1]) g.cylinder(s * 2.9, ground - 0.6, 11, 0.3, h, 0.2, 10, GREEN);
    for (let i = 0; i < 6; i++)
      g.box(-4, ground - 0.8, -15, 4, ground + 0.2 + i * 0.18, -9 - i * 0.4, i % 2 ? rgb(0x7d3b34) : WHITE);
  });
  for (const [u, v] of [
    [-5.6, -1],
    [5.6, -1],
    [-2.9, 11],
    [2.9, 11],
  ] as const) {
    const [x, z] = from(door, u, v);
    y.block(x, z, 0.35, 0.35, 0, ground - 2, ground + 5);
  }
};

const BONE = rgb(0xd8cdb4);
const RED = rgb(0xc0282d);
const LEADEN = rgb(0x5a5e66);

/** The Continental: a tower like the sails of a mill as seen from above, blank slabs with strips of red between them. */
const continental: Builder = (y, p) => {
  const ground = p.high + 0.05;
  const plan = ring(
    [1622.7, -213.1],
    [1638.9, -212.4],
    [1638.5, -204],
    [1645.3, -203.7],
    [1644.8, -184.2],
    [1635.3, -184.7],
    [1634.5, -168.2],
    [1618.5, -168.9],
    [1618.8, -174.6],
    [1611.5, -174.9],
    [1612.4, -196.8],
    [1621.9, -196.3],
  );
  const [F, n, low, foot] = [3.05, 11, ground + 6.4, ground + 7.8];
  const top = foot + n * F;
  // Two storeys below, white slabs with glass behind them.
  y.stop(p, low);
  y.round(p.rings, p.low - 1, low - 0.9, 1, 3, 0, 5, shade(PANE, 0.9));
  mass(y, p.rings, low - 0.9, low, WHITE, { rim: 0.4, roof: shade(WHITE, 0.72) });
  onWalls(y, p.rings, 6, (g, long) => {
    g.box(-long / 2, ground + 3, 0, long / 2, ground + 3.8, 0.9, WHITE, { bottom: true });
    for (let u = -long / 2 + 0.3; u < long / 2; u += 5.6)
      g.box(u - 0.25, ground - 0.8, 0, u + 0.25, low, 0.5, WHITE);
  });
  for (const u of [1652, 1662, 1672]) {
    const box: Rings = ring([u, -206], [u + 6.4, -206.3], [u + 7.2, -190.3], [u + 0.8, -190]);
    y.round(box, low, low + 2.9, 1, 2, 0, 7, shade(PANE, 0.8));
    mass(y, box, low + 2.9, low + 3.9, WHITE, { rim: 0 });
  }
  y.round(plan, low, foot, 1, 2, 0, 5, shade(PANE, 0.8));
  y.round(plan, foot, top, 0, 1, BLANK, 5, BONE);
  mass(y, plan, top, top + 0.9, RED, { rim: 0.1, roof: shade(BONE, 0.7) });
  for (const w of walls(plan)) {
    const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
    const [x, z] = [(w.a[0] + w.b[0]) / 2 - w.n[0] * 0.35, (w.a[1] + w.b[1]) / 2 - w.n[1] * 0.35];
    y.block(x, z, w.long / 2, 0.35, angle, p.low - 3, top);
  }
  for (const w of walls(plan)) {
    const s: Spot = {
      x: (w.a[0] + w.b[0]) / 2,
      z: (w.a[1] + w.b[1]) / 2,
      angle: Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]),
    };
    onWall(y, s, (g) => {
      const l = w.long / 2;
      shelf(g, -l, foot - 0.2, l, foot + 1, 0.3, LEADEN);
      if (Math.abs(w.n[0]) > 0.7) {
        // To the west and the east: slab, window, red, window, slab.
        const k = Math.max(1, Math.round(w.long / 6.3));
        const each = w.long / k;
        for (let i = 0; i < k; i++) {
          const u = -l + (i + 0.5) * each;
          shelf(g, u - 1.62, foot + 0.9, u + 1.62, top, 0.06, LEADEN);
          shelf(g, u - 0.36, foot - 0.1, u + 0.36, top + 0.4, 0.4, RED);
          for (let f = 0; f < n; f++)
            for (const e of [-1, 1]) {
              const a = u + e * 1;
              shelf(g, a - 0.52, foot + f * F + 1.1, a + 0.52, foot + f * F + 2.8, 0.1, WHITE);
              shelf(g, a - 0.42, foot + f * F + 1.2, a + 0.42, foot + f * F + 2.7, 0.13, PANE);
            }
        }
        return;
      }
      if (w.long < 12) return;
      // To the north and the south: a row of balconies, and one of small windows in thick frames.
      shelf(g, -l, foot, -l + 0.5, top, 0.2, RED);
      shelf(g, l - 0.5, foot, l, top, 0.2, RED);
      for (let f = 0; f < n; f++) {
        const h = foot + f * F;
        const b = 0.6 - l / 4;
        shelf(g, b - 1.2, h + 0.1, b + 1.2, h + 2.7, 0.06, shade(PANE, 0.6));
        g.box(b - 1.4, h, 0, b + 1.4, h + 1.15, 1.2, LEADEN, { bottom: true });
        const c = l - 3.4;
        shelf(g, c - 1, h + 0.7, c + 1, h + 2.5, 0.3, LEADEN);
        shelf(g, c - 0.6, h + 1, c + 0.6, h + 2.2, 0.34, PANE);
      }
    });
  }
  const o: Spot = { x: 1628.6, z: -190.5, angle: 0.05 };
  mass(y, rect(o, -5.5, -7, 5.5, 5), top + 1, top + 4.2, LEADEN, { rim: 0.2 });
  for (const s of [-1, 1]) {
    const [x, z] = from(o, 0, s < 0 ? -7 : 5);
    const angle = o.angle + (s < 0 ? Math.PI : 0);
    signOn(y.solid, { x, y: top + 1.6, z, angle, out: 0.15 }, 'CONTINENTAL', 10, 1.7, WHITE);
  }
};

const CHALK = rgb(0xdfe3da);
const WINE = rgb(0x54161b);

/** The theatre Komedija: white sheets between ribs of dark red, and a taller part where the stage is. */
const komedija: Builder = (y, p) => {
  const ground = p.high + 0.05;
  const top = ground + 8.4;
  y.stop(p, top);
  mass(y, p.rings, p.low - 1, top, CHALK, { rim: 0.5, roof: rgb(0x8d8f8c), ledge: CHALK });
  const west = facing(p.rings, -1, 0);
  const skin = (g: GeoBuilder, long: number, y0: number, y1: number): void => {
    const n = Math.max(1, Math.round(long / 6.1));
    for (let i = 0; i <= n; i++) {
      const u = -long / 2 + (i * long) / n;
      g.box(Math.max(-long / 2, u - 0.17), y0, 0, Math.min(long / 2, u + 0.17), y1, 0.22, WINE);
      if (i < n)
        for (let k = 1; k < 5; k++) {
          const e = u + ((k * long) / n) * 0.2;
          shelf(g, e - 0.05, y0 + 1, e + 0.05, y1 - 0.5, 0.05, shade(CHALK, 0.72));
        }
    }
    g.box(-long / 2, y1 - 0.1, 0, long / 2, y1 + 0.35, 0.26, shade(WINE, 0.9), { bottom: true });
  };
  onWalls(y, p.rings, 5, (g, long) => {
    skin(g, long, ground - 0.4, top + 0.2);
    g.box(-long / 2, ground - 0.8, 0, long / 2, ground + 0.55, 0.3, WINE);
  });
  /** The foyer: glass in frames of red, two rows of it with pictures of plays under them. */
  const foyer = (g: GeoBuilder, a: number, b: number): void => {
    shelf(g, a, ground + 0.4, b, top - 1.5, 0.28, WINE);
    glazed(g, a + 0.3, b - 0.3, ground + 4.1, top - 2, 1.5, 0.32, shade(PANE, 0.8), WINE);
    glazed(g, a + 0.3, b - 0.3, ground + 1, ground + 3.5, 1.5, 0.32, rgb(0xcfb9b4), WINE);
  };
  onWall(y, west, (g) => {
    // As seen from the boulevard the northern end is on the left.
    const l = west.long / 2;
    foyer(g, l - 12, l - 0.2);
    for (const s of [26, 37])
      shelf(g, s - l - 1.3, ground - 0.2, s - l + 1.3, ground + 3.2, 0.3, shade(WINE, 0.85));
  });
  const south = facing(p.rings, 0.13, 1);
  onWall(y, south, (g) => foyer(g, -south.long / 2 + 0.2, south.long / 2 - 0.2));
  const name = { x: south.x, y: top - 1.3, z: south.z, angle: south.angle, out: 0.36 };
  signOn(y.solid, name, 'ТЕАТАР КОМЕДИЈА', 12, 1.1, WINE);
  const stage = rect(west, -west.long / 2 + 6.5, -15, -west.long / 2 + 22, 0.12);
  mass(y, stage, top - 0.5, top + 4.1, CHALK, { rim: 0.2, roof: rgb(0x8d8f8c) });
  onWalls(y, stage, 5, (g, long) => skin(g, long, top + 0.4, top + 4.2));
};

const SHINGLE = rgb(0x3b3a37);
const SKY = rgb(0x8fb9c9);

/** The hall Jane Sandanski: a low arch over a wall of glass, held at its foot by a white slab that leans. */
const sandanski: Builder = (y, p) => {
  const ground = p.high + 0.05;
  // From the western end of the front: u to the east, and the hall behind it to minus v.
  const o: Spot = { x: 2598.1, z: 448.1, angle: 0.1165 };
  const [W, D, n] = [68, 88.6, 16];
  const rise = (u: number): number => ground + 6.6 + 7.4 * Math.sin((Math.PI * (u + 4)) / (W + 8)) ** 0.8;
  y.stop(p, ground + 8);
  stop(y, o, 6, -D + 1, W - 6, -1, ground, ground + 12);
  y.round(p.rings, p.low - 1, ground + 4.2, 0, 1, BLANK, 6, shade(WHITE, 0.85));
  const g = y.solid;
  g.at = frame(o.x, 0, o.z, o.angle);
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i * W) / n, ((i + 1) * W) / n];
    const [ha, hb] = [rise(a), rise(b)];
    g.quad(
      [a, ha, 1.4],
      [b, hb, 1.4],
      [b, hb, -D - 0.6],
      [a, ha, -D - 0.6],
      i % 2 ? rgb(0x9da3a4) : rgb(0x979d9e),
    );
    for (const [v, s, pane] of [
      [0.02, 1, true],
      [-D - 0.02, -1, false],
    ] as const) {
      const face = (y0: number, y1: number, y2: number, y3: number, out: number, c: Rgb): void => {
        const q = v + out * s;
        if (s > 0) g.quad([a, y0, q], [b, y1, q], [b, y2, q], [a, y3, q], c);
        else g.quad([b, y1, q], [a, y0, q], [a, y3, q], [b, y2, q], c);
      };
      face(ground + 4.2, ground + 4.2, hb, ha, 0, pane ? SKY : shade(WHITE, 0.8));
      // Dark shingle along the edge.
      face(ha - 1.5, hb - 1.5, hb + 0.05, ha + 0.05, 1.4, SHINGLE);
      if (!pane) continue;
      g.quad(
        [b, hb - 1.5, 0],
        [a, ha - 1.5, 0],
        [a, ha - 1.5, 1.42],
        [b, hb - 1.5, 1.42],
        shade(SHINGLE, 0.7),
      );
      for (const k of [0, 0.5])
        shelf(
          g,
          a + (k * W) / n - 0.05,
          ground + 4.2,
          a + (k * W) / n + 0.05,
          ha - 1.5,
          0.1,
          shade(WHITE, 0.95),
        );
    }
  }
  for (let h = ground + 5.6; h < ground + 12; h += 1.5) {
    let [u0, u1] = [0, W];
    while (rise(u0) - 1.6 < h && u0 < W / 2) u0 += 1;
    while (rise(u1) - 1.6 < h && u1 > W / 2) u1 -= 1;
    if (u1 - u0 > 2) shelf(g, u0, h - 0.05, u1, h + 0.05, 0.1, shade(WHITE, 0.95));
  }
  // Both sides below the roof.
  g.box(-0.25, ground + 4.2, -D, 0, rise(0), 0, WHITE);
  g.box(W, ground + 4.2, -D, W + 0.25, rise(W), 0, WHITE);
  // Where one goes in: dark, with a board over it.
  g.box(9, ground - 0.6, 0, 46, ground + 4, 3.6, SHINGLE, { top: shade(SHINGLE, 1.2) });
  glazed(g, 11, 44, ground + 0.3, ground + 3.1, 2.2, 3.68, shade(PANE, 0.6), WHITE);
  shelf(g, 28, ground + 5.2, 36, ground + 10.6, 0.3, rgb(0x8d9798));
  // The slab that leans against the western end.
  const [t, e] = [rise(0) + 0.3, 11.5];
  for (const [u, s] of [
    [-3, -1],
    [5.5, 1],
  ] as const) {
    const q: P3[] = [
      [u, ground - 0.8, 0],
      [u, ground - 0.8, e],
      [u, ground + 1.4, e],
      [u, t, 0],
    ];
    if (s < 0) g.quad(q[0]!, q[1]!, q[2]!, q[3]!, WHITE);
    else g.quad(q[1]!, q[0]!, q[3]!, q[2]!, WHITE);
  }
  g.quad([-3, ground - 0.8, e], [5.5, ground - 0.8, e], [5.5, ground + 1.4, e], [-3, ground + 1.4, e], WHITE);
  g.quad([-3, ground + 1.4, e], [5.5, ground + 1.4, e], [5.5, t, 0], [-3, t, 0], shade(WHITE, 1.05));
  g.quad([5.5, ground - 0.8, 0], [-3, ground - 0.8, 0], [-3, t, 0], [5.5, t, 0], WHITE);
  g.reset();
  stop(y, o, -3, 0, 5.5, e, ground - 3, ground + 5);
  stop(y, o, 9, 0, 46, 3.6, ground - 3, ground + 4);
};

const SLATE = rgb(0x45474a);

/** Hotel Russia, by the hall: a tower of dark glass with a round front, and a black box before it. */
const russia: Builder = (y, p) => {
  const ground = p.high + 0.05;
  // From the north-western corner: u to the east, v to the south.
  const o: Spot = { x: 2647.1, z: 453.8, angle: 0.1212 };
  const [F, foot, deep] = [3.2, ground + 5.4, 18];
  const top = foot + 8 * F;
  y.stop(p, foot);
  mass(y, p.rings, p.low - 1, foot, SLATE, { rim: 0.4, roof: shade(SLATE, 1.3) });
  onWalls(y, p.rings, 10, (g, long) => {
    if (long > 25) glazed(g, -long / 2 + 3, long / 2 - 9, ground + 0.4, foot - 1.1, 2.4, 0.07, DIM, SLATE);
    g.box(-long / 2 - 0.5, foot - 0.7, 0, long / 2 + 0.5, foot + 0.4, 1, SLATE, { bottom: true });
  });
  const steps = 10;
  const tower: Rings = shape(o, [
    [4.2, 0.2],
    [19.6, 0.2],
    ...Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      return [19.6 - 15.4 * t, deep - 5 + 5 * Math.sin(Math.PI * t) ** 0.7] as const;
    }),
  ]);
  y.round(tower, foot, top, 0, 1, BLANK, 6, SLATE);
  mass(y, tower, top, top + 2.4, SLATE, { rim: 0.2 });
  stop(y, o, 0, 0, 19.8, deep - 2, p.low - 2, top + 2);
  onWalls(y, tower, 0.4, (g, long) => {
    const l = long / 2;
    const flat = long > 9;
    for (let f = 0; f < 8; f++) {
      const h = foot + f * F;
      if (flat) glazed(g, -l + 1.6, l - 1.6, h + 0.5, h + F - 0.3, 1.8, 0.07, shade(PANE, 0.75), SLATE);
      else {
        shelf(g, -l, h, l, h + F, 0.05, f % 2 ? rgb(0x3f5a6c) : rgb(0x496678));
        shelf(g, -l, h - 0.1, l, h + 0.1, 0.12, NIGHT);
        shelf(g, -l, h, -l + 0.12, h + F, 0.1, NIGHT);
      }
    }
    if (flat)
      for (const s of [-1, 1]) shelf(g, s * (l - 0.7) - 0.6, foot, s * (l - 0.7) + 0.6, top, 0.2, SLATE);
  });
  // Beside it the lifts, paler and a little lower, with a strip of glass.
  const lift = rect(o, 0.1, 1, 4.4, 11);
  mass(y, lift, foot, top - 1.6, rgb(0x8e9290), { rim: 0.4 });
  onWall(y, facing(lift, -0.1, 1), (g) => glazed(g, -1.1, 1.1, foot + 0.6, top - 3, 1.1, 0.07, SKY, WHITE));
  onWall(y, facing(lift, -1, 0), (g) => glazed(g, -3.6, 3.6, foot + 0.6, top - 3, 1.8, 0.07, SKY, WHITE));
  const [sx, sz] = from(o, 11.9, deep);
  signOn(y.solid, { x: sx, y: top + 0.6, z: sz, angle: o.angle, out: 0.3 }, 'HOTEL RUSSIA', 9, 1.4, WHITE);
  const s = facing(p.rings, 0, 1);
  signOn(y.solid, { ...s, y: ground + 1.6, out: 0.2 }, 'HOTEL RUSSIA', 6, 0.7, WHITE);
};

const TILE = rgb(0xa5553c);
const BRICK = rgb(0x9e7a60);
const ASHLAR = rgb(0xb7a283);

/** Stone and brick by turns, as they built in the time of the Comneni. */
function courses(y: Yard, rings: Rings, y0: number, y1: number, high = 0.3): void {
  const n = Math.max(2, Math.round((y1 - y0) / high));
  for (let i = 0; i < n; i++) {
    const at = (k: number): number => y0 + ((y1 - y0) * k) / n;
    const c = i % 3 === 2 ? BRICK : shade(ASHLAR, i % 3 ? 1 : 0.93);
    y.round(rings, at(i), at(i + 1), 0, 1, BLANK, 3, c);
  }
}

/**
 * Saint Panteleimon at Nerezi, of 1164: a cross in a square with five domes, the one in the middle on eight sides and those
 * at the corners on four. Nobody has photographed the outside for Mapillary; this is after what is written about it.
 */
const nerezi: Builder = (y, p) => {
  const ground = p.high + 0.05;
  const eave = ground + 5;
  y.stop(p, eave);
  courses(y, p.rings, p.low - 1, eave);
  // The altar is in the east.
  const o: Spot = { x: p.x, z: p.z, angle: Math.cos(p.angle) < 0 ? p.angle + Math.PI : p.angle };
  const [L, W] = [p.long, p.wide];
  if (!y.sloped(p.rings, eave, 0.25, TILE)) y.cap(p.rings, eave, TILE);
  const mid = L * 0.12;
  // The arms of the cross under roofs of their own.
  for (const [turn, half] of [
    [0, L - mid],
    [Math.PI / 2, W],
  ] as const) {
    const arm: Plot = { ...p, angle: o.angle + turn, long: half, wide: 2.3 };
    [arm.x, arm.z] = from(o, mid, 0);
    arm.rings = rect(arm, -half, -2.3, half, 2.3);
    courses(y, arm.rings, eave - 0.2, eave + 1.7);
    y.pitched(arm, eave + 1.7, 0.5, true, TILE, STONE, 0.3);
    onWalls(y, arm.rings, 4, (g, long) => {
      if (long > 5) return;
      arched(g, 0, eave - 1.6, 1.5, 3, 0.12, BRICK);
      arched(g, 0, eave - 1.6, 1.1, 2.75, 0.16, DIM);
    });
  }
  const dome = (u: number, v: number, r: number, y0: number, high: number, sides: number): void => {
    const [x, z] = from(o, u, v);
    const at: Spot = { x, z, angle: o.angle + Math.PI / sides };
    const drum = shape(
      at,
      Array.from({ length: sides }, (_, i) => {
        const a = (i / sides) * Math.PI * 2;
        return [Math.cos(a) * r, Math.sin(a) * r] as const;
      }),
    );
    courses(y, drum, y0, y0 + high);
    onWalls(y, drum, 0.5, (g, long) => {
      arched(g, 0, y0 + high * 0.3, Math.min(0.9, long * 0.5), high * 0.58, 0.07, BRICK);
      arched(g, 0, y0 + high * 0.33, Math.min(0.62, long * 0.34), high * 0.5, 0.1, DIM);
    });
    y.solid.cylinder(x, y0 + high, z, r * 1.12, y0 + high + 0.2, r * 1.12, sides * 2, BRICK);
    y.dome(x, y0 + high + 0.2, z, r * 1.08, TILE, 0.62, sides * 2);
    y.cross(x, y0 + high + 0.2 + r * 0.66, z, r * 0.42, o.angle, NIGHT);
  };
  dome(mid, 0, 2.4, eave + 2.2, 2.7, 8);
  for (const a of [-1, 1])
    for (const b of [-1, 1]) dome(mid + a * 4.1, b * (W - 1.9), 1.35, eave + 0.4, 1.9, 4);
  // The apse, and the door at the other end.
  const [ax, az] = from(o, L - 0.3, 0);
  y.solid.cylinder(ax, p.low - 1, az, 1.9, eave - 1.2, 1.9, 12, STONE, { cap: false });
  y.solid.cylinder(ax, eave - 1.2, az, 2.1, eave - 0.1, 0.2, 12, TILE, { cap: false });
  y.block(ax, az, 1.8, 1.8, o.angle, p.low - 2, eave);
  onWall(y, facing(p.rings, -Math.cos(o.angle), -Math.sin(o.angle)), (g) => {
    arched(g, 0, ground - 0.1, 1.9, 2.9, 0.08, BRICK);
    arched(g, 0, ground - 0.1, 1.4, 2.55, 0.12, rgb(0x4a3225));
  });
};

/**
 * The Alaca mosque of 1438: a square hall under a dome of lead, a porch of three smaller ones to the north, a minaret by its
 * western corner.
 */
const alaca: Builder = (y, p) => {
  const ground = p.high + 0.05;
  // The hall with rooms to both sides of it, as the map has it. The front is the side that looks to the north-west.
  const front = facing(p.rings, -0.6, -0.8);
  const o: Spot = { x: p.x, z: p.z, angle: front.angle };
  const wall = ground + 6.4;
  y.stop(p, wall);
  courses(y, p.rings, p.low - 1, wall, 0.34);
  y.cap(p.rings, wall, LEAD);
  onWalls(y, p.rings, 4, (g, long) => {
    g.box(-long / 2, wall - 0.35, 0, long / 2, wall + 0.1, 0.35, STONE, { bottom: true });
    const n = Math.max(1, Math.round(long / 4.4));
    for (let i = 0; i < n; i++) {
      const u = -long / 2 + ((i + 0.5) * long) / n;
      arched(g, u, ground + 1.1, 1.5, 2.8, 0.06, STONE);
      arched(g, u, ground + 1.2, 1.1, 2.4, 0.09, DIM);
    }
  });
  const R = 5.6;
  const [cx, cz] = from(o, 0, 1.2);
  const drum = shape(
    { x: cx, z: cz, angle: o.angle + Math.PI / 8 },
    Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2;
      return [Math.cos(a) * (R + 0.5), Math.sin(a) * (R + 0.5)] as const;
    }),
  );
  courses(y, drum, wall, wall + 2.8, 0.34);
  y.cap(drum, wall + 2.8, LEAD);
  y.dome(cx, wall + 2.8, cz, R, LEAD, 0.72, 24);
  y.solid.cylinder(cx, wall + 2.8 + R * 0.72, cz, 0.14, wall + 4.6 + R * 0.72, 0.03, 6, rgb(0xe0b652));
  // The porch goes along the front.
  for (let i = -1; i <= 1; i++) {
    const [x, z] = from(front, i * 3.9, 2);
    y.dome(x, wall - 1.6, z, 1.75, LEAD, 0.75, 14);
  }
  onWall(y, front, (g) => {
    g.box(-6, wall - 2.2, 0, 6, wall - 1.6, 4, STONE, { bottom: true, top: LEAD });
    columns(g, -5.6, 5.6, 3.6, 4, ground - 0.3, wall - 2.2, 0.24, STONE);
  });
  for (let i = 0; i < 4; i++) {
    const [x, z] = from(front, -5.6 + (i * 11.2) / 3, 3.6);
    y.block(x, z, 0.35, 0.35, front.angle, ground - 2, wall - 2);
  }
  const [mx, mz] = from(front, front.long / 2 + 1.4, -1.6);
  y.minaret(mx, y.lie.height(mx, mz), mz, 30);
};

/** The tomb beside it: eight walls, a drum, and a dome of lead that ends in a point. */
const tomb: Builder = (y, p) => {
  const ground = p.high + 0.05;
  const wall = ground + 5.2;
  const [r, sides] = [Math.min(p.long, p.wide), 8];
  y.stop(p, wall);
  courses(y, p.rings, p.low - 1, wall, 0.34);
  y.cap(p.rings, wall, LEAD);
  onWalls(y, p.rings, 1.6, (g, long) => {
    g.box(-long / 2, wall - 0.3, 0, long / 2, wall + 0.1, 0.3, STONE, { bottom: true });
    arched(g, 0, ground + 1, Math.min(1.5, long * 0.5), 2.7, 0.06, STONE);
    arched(g, 0, ground + 1.1, Math.min(1.1, long * 0.36), 2.35, 0.09, DIM);
  });
  y.solid.cylinder(p.x, wall, p.z, r * 0.86, wall + 1.5, r * 0.86, sides, ASHLAR, { capColor: LEAD });
  y.dome(p.x, wall + 1.5, p.z, r * 0.84, LEAD, 0.95, 16);
  y.solid.cylinder(p.x, wall + 1.4 + r * 0.8, p.z, 0.3, wall + 3.4 + r * 0.8, 0.03, 8, LEAD, { cap: false });
};

/** By the numbers that `tools/skopje/notable.py` gives them. */
export const NOTABLE: Partial<Record<number, Builder>> = {
  76: sandanski,
  77: television,
  81: bank,
  87: palace,
  129: holiday,
  130: continental,
  131: komedija,
  132: russia,
  133: nerezi,
  134: alaca,
  135: tomb,
};
