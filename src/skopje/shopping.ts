/** Two houses to go shopping in, side by side with photographs of them: City Mall and Vero. */
import { BLANK, SHOPS } from '../render/city/facade';
import { frame, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';
import { type Builder, from, onWalls, type Spot, stop } from './masonry';
import { type Plot, walls, type Yard } from './raise';
import { signOn } from './signs';

const PANEL = rgb(0xb4b8bc);
const SEAM = rgb(0xa9aaa8);
const RED = rgb(0xb3202c);
const DARK = rgb(0x2a2f34);
const WHITE = rgb(0xf2f1ec);
const GLASS = rgb(0x4d7590);
const OLIVE = rgb(0xa9bda0);
const LIME = rgb(0x59b53c);
const ROOF = rgb(0xc4c3be);
const STEEL = rgb(0x8c9296);
const LETTERS = rgb(0x7f8a92);
const STONE = rgb(0xb5b1a6);

type P2 = readonly [number, number];

/** One wall of a plot, with its frame: x along it, z out from it. */
export interface Side {
  g: GeoBuilder;
  long: number;
  /** Its middle. */
  x: number;
  z: number;
  angle: number;
}

export function sides(y: Yard, p: Plot, least: number, draw: (s: Side) => void): void {
  const all = walls(p.rings);
  onWalls(y, p.rings, least, (g, long, k) => {
    const { a, b } = all[k]!;
    draw({
      g,
      long,
      x: (a[0] + b[0]) / 2,
      z: (a[1] + b[1]) / 2,
      angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
    });
  });
}

/** Sheets of metal, with the lines between them. */
export function sheets(
  g: GeoBuilder,
  u0: number,
  u1: number,
  y0: number,
  y1: number,
  out: number,
  c: Rgb,
): void {
  const row = (y1 - y0) / Math.max(1, Math.round((y1 - y0) / 1.5));
  for (let h = y0 + row; h < y1 - 0.1; h += row)
    g.box(u0, h - 0.025, 0, u1, h + 0.025, out + 0.02, shade(c, 0.86));
  const n = Math.max(1, Math.round((u1 - u0) / 4));
  for (let i = 1; i < n; i++) {
    const u = u0 + ((u1 - u0) * i) / n;
    g.box(u - 0.025, y0, 0, u + 0.025, y1, out + 0.02, shade(c, 0.86));
  }
}

export const slab = (
  g: GeoBuilder,
  u0: number,
  u1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  c: Rgb,
): void => g.box(u0, y0, z0, u1, y1, z1, c, { bottom: true });

/** Glass with thin bars, from floor to roof. */
export function curtain(g: GeoBuilder, u0: number, u1: number, y0: number, y1: number, out: number): void {
  g.box(u0, y0, 0, u1, y1, out, GLASS, { base: shade(GLASS, 0.75) });
  const n = Math.max(1, Math.round((u1 - u0) / 1.7));
  for (let i = 0; i <= n; i++) {
    const u = u0 + ((u1 - u0) * i) / n;
    g.box(u - 0.05, y0, 0, u + 0.05, y1, out + 0.09, DARK);
  }
  for (let h = y0 + 1.9; h < y1; h += 1.9) g.box(u0, h - 0.04, 0, u1, h + 0.04, out + 0.07, DARK);
}

/** Boards with the names of shops, one under the other. */
function names(
  s: Side,
  u: number,
  top: number,
  out: number,
  wide: number,
  list: readonly (readonly [string, Rgb, Rgb])[],
): void {
  list.forEach(([text, board, ink], i) => {
    const y0 = top - (i + 1) * 2;
    slab(s.g, u - wide / 2, u + wide / 2, y0, y0 + 1.6, 0, out, board);
    write(s, u, y0 + 0.15, text, wide * 0.86, 1.3, ink, out + 0.04);
  });
}

/** Letters on a wall. It has to leave the frame of the wall for that, and comes back to it. */
export function write(
  s: Side,
  u: number,
  h: number,
  text: string,
  wide: number,
  high: number,
  c: Rgb,
  out: number,
): void {
  const was = s.g.at;
  signOn(
    s.g,
    { x: s.x + Math.cos(s.angle) * u, y: h, z: s.z + Math.sin(s.angle) * u, angle: s.angle, out },
    text,
    wide,
    high,
    c,
  );
  s.g.at = was;
}

/** Skopje City Mall. Every side of it is another house. */
export const cityMall: Builder = (y, p) => {
  const foot = p.high + 0.1;
  const top = p.top;
  y.stop(p);
  y.round(p.rings, p.low - 0.6, foot, 0, 1, BLANK, 3, DARK);
  y.round(p.rings, foot, foot + 4.4, 1, 2, SHOPS, 5, shade(PANEL, 0.8));
  y.round(p.rings, foot + 4.4, top + 1.1, 1, 2, BLANK, 5, PANEL);
  y.cap(p.rings, top + 0.4, ROOF);
  sides(y, p, 2, (s) => {
    const { g, long, x, z } = s;
    const e = long / 2;
    const by = (mx: number, mz: number): boolean => Math.hypot(x - mx, z - mz) < 2.5;
    if (x < -3495 && z > -790 && z < -765) {
      // The front towards the square: a frame of metal, and slots in it that are red below and dark above.
      slab(g, -e, e, top - 2.2, top + 1.6, 0, 1.6, PANEL);
      slab(g, -e, e, foot + 5, foot + 7.2, 0, 1.6, PANEL);
      for (const q of [-1, 1])
        slab(
          g,
          Math.min(q * e, q * (e - 2.4)),
          Math.max(q * e, q * (e - 2.4)),
          foot,
          top + 1.6,
          0,
          1.6,
          PANEL,
        );
      const [lo, hi] = [foot + 7.2, top - 2.2];
      const mid = lo + (hi - lo) * 0.58;
      g.box(-e + 2.4, lo, 0, e - 2.4, mid, 0.5, RED);
      g.box(-e + 2.4, mid, 0, e - 2.4, hi, 0.45, DARK);
      for (let i = 0; i < 7; i++) {
        const u = -e + 9.5 + (i * (long - 13)) / 7;
        slab(g, u, u + 1.05, lo, hi, 0, 1.6, PANEL);
      }
      g.box(-e, top + 1.6, -5, e, top + 1.75, 1.6, WHITE);
      crown(s, 0, long, top + 1.7);
    } else if (long > 60 && z > -800 && x < -3420) {
      // Along the street: a belly of green metal, louvres of glass above it, and red at the end by Ljubljanska.
      const [a, b] = [-e + 11, e - 0.4];
      const prof: readonly (readonly [number, number, Rgb])[] = [
        [4.6, 0.7, OLIVE],
        [5.6, 1.9, OLIVE],
        [7.2, 2.5, shade(OLIVE, 1.08)],
        [8.6, 2.4, shade(OLIVE, 1.12)],
        [9, 2.1, WHITE],
      ];
      const n = Math.round((b - a) / 3);
      // Bent a little, as the street is.
      const bow = (u: number): number => 1.8 * (1 - ((u - (a + b) / 2) / ((b - a) / 2)) ** 2);
      for (let i = 0; i < n; i++) {
        const [u0, u1] = [a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n];
        for (let k = 0; k + 1 < prof.length; k++) {
          const [h0, d0] = prof[k]!;
          const [h1, d1, c] = prof[k + 1]!;
          const t = shade(c, i % 2 ? 1 : 0.97);
          g.quad(
            [u0, foot + h0, d0 + bow(u0)],
            [u1, foot + h0, d0 + bow(u1)],
            [u1, foot + h1, d1 + bow(u1)],
            [u0, foot + h1, d1 + bow(u0)],
            t,
          );
        }
        g.quad(
          [u0, foot + 9, 1.6 + bow(u0)],
          [u1, foot + 9, 1.6 + bow(u1)],
          [u1, top - 1, 1 + bow(u1)],
          [u0, top - 1, 1 + bow(u0)],
          shade(GLASS, 0.8),
          shade(GLASS, 1.25),
        );
        g.quad(
          [u0, foot + 4.6, 0],
          [u1, foot + 4.6, 0],
          [u1, foot + 4.6, 0.7 + bow(u1)],
          [u0, foot + 4.6, 0.7 + bow(u0)],
          DARK,
        );
        for (let h = foot + 9.6; h < top - 1.2; h += 0.95) {
          const d = 2.05 - ((h - foot - 9) / (top - foot - 10)) * 0.6;
          g.beam([u0, h, d + bow(u0)], [u1, h, d + bow(u1)], 0.07, shade(OLIVE, 1.2));
        }
        // The white brim over it.
        g.quad(
          [u0, top - 1, 2.6 + bow(u0)],
          [u1, top - 1, 2.6 + bow(u1)],
          [u1, top + 1.4, 2.6 + bow(u1)],
          [u0, top + 1.4, 2.6 + bow(u0)],
          WHITE,
        );
        g.quad(
          [u0, top + 1.4, 2.6 + bow(u0)],
          [u1, top + 1.4, 2.6 + bow(u1)],
          [u1, top + 1.4, 0],
          [u0, top + 1.4, 0],
          WHITE,
        );
        g.quad(
          [u1, top - 1, 2.6 + bow(u1)],
          [u0, top - 1, 2.6 + bow(u0)],
          [u0, top - 1, 0],
          [u1, top - 1, 0],
          shade(WHITE, 0.75),
        );
      }
      for (const u of [a, b]) g.box(u - 0.2, foot + 4.6, 0, u + 0.2, top + 1.4, 2.9, PANEL);
      // By the corner: red, with the names of the shops on it, and an open floor under the roof.
      const [l, r] = [-e, a - 0.2];
      slab(g, l, r, foot, top - 4.8, 0, 1, RED);
      slab(g, l, r, top - 1.4, top + 1.6, 0, 1.6, PANEL);
      slab(g, l, l + 0.6, foot, top + 1.6, 0, 1.6, PANEL);
      curtain(g, l + 0.8, r - 0.8, top - 4.8, top - 1.4, 0.3);
      slab(g, l + 0.6, r, top - 3.7, top - 3.6, 0.3, 1.1, STEEL);
      names(s, (l + r) / 2, top - 5.6, 1.12, Math.min(4.6, r - l - 1.4), [
        ['NIKE', WHITE, DARK],
        ['H&M', RED, WHITE],
        ['KFC', RED, WHITE],
      ]);
      // Under the belly, one tall poster beside the other.
      const many = Math.round((b - a) / 6.4);
      for (let i = 0; i < many; i++) {
        const u = a + ((i + 0.5) * (b - a)) / many;
        const out = 0.3 + bow(u) * 0.9;
        const w = (b - a) / many / 2 - 0.35;
        slab(g, u - w - 0.2, u + w + 0.2, foot + 0.1, foot + 4.5, 0, out, DARK);
        poster(s, u, foot + 0.4, w, 3.9, out + 0.03, i);
      }
      const [ru, rz] = [-e * 0.3, 2.3 + bow(-e * 0.3)];
      write(s, ru, top + 1.5, 'RAMSTORE', 15, 2.6, rgb(0xd8322c), rz);
      for (let u = ru - 7; u < ru + 7.5; u += 2)
        g.beam([u, top + 1.4, rz - 0.2], [u, top + 3.8, rz - 0.2], 0.05, STEEL);
    } else if (x < -3493 && z > -822 && z < -790) curtain(g, -e, e, foot + 4.4, top - 1.2, 0.35);
    else if (x < -3480 && z > -848 && z < -838 && long > 15) {
      // Open floors one over the other, lime green inside.
      slab(g, -e, e, foot + 4.4, foot + 5.6, 0, 1.4, PANEL);
      slab(g, -e, e, top - 1.6, top + 1.4, 0, 1.4, PANEL);
      for (const q of [-1, 1])
        slab(
          g,
          Math.min(q * e, q * (e - 1.3)),
          Math.max(q * e, q * (e - 1.3)),
          foot,
          top + 1.4,
          0,
          1.4,
          PANEL,
        );
      g.box(-e + 1.3, foot + 5.6, 0, e - 1.3, top - 1.6, 0.12, shade(LIME, 0.75));
      for (const h of [foot + 9.3, foot + 13]) slab(g, -e + 1.3, e - 1.3, h, h + 0.5, 0, 1.3, LIME);
      for (const h of [foot + 5.6, foot + 9.8, foot + 13.5])
        g.box(-e + 1.3, h, 1.2, e - 1.3, h + 1.1, 1.27, shade(GLASS, 1.3));
    } else if (x > -3360 && z < -830 && long > 40) {
      // Behind, by the cinema: strips of green and of glass between the panels.
      sheets(g, -e, e, foot + 4.4, top, 0, PANEL);
      const n = Math.round(long / 1.75);
      for (let i = 0; i < n; i++) {
        const u = -e + ((i + 0.5) * long) / n;
        const luck = (i * 7) % 11;
        if (luck > 5) continue;
        g.box(u - 0.7, foot + 3, 0, u + 0.7, top - 1.6, 0.14, luck < 3 ? LIME : shade(GLASS, 0.7));
      }
      slab(g, -e * 0.62, e * 0.35, top + 0.4, top + 6, -9, -1.5, shade(PANEL, 0.75));
      write(s, -e * 0.13, top + 1.8, 'CINEPLEXX', 26, 3.4, rgb(0xd8322c), -1.4);
      write(s, -e * 0.13, top + 5.2, 'SKOPJE CITY MALL', 14, 0.7, WHITE, -1.4);
    } else if (by(-3409.4, -756.6)) redCorner(s, foot, top);
    else if (by(-3389.9, -761.5)) entrance(y, s, foot, top);
    else if (by(-3377.3, -771) || by(-3376.4, -777.5)) {
      curtain(g, -e, e, foot, top - 2.6, 0.2);
      slab(g, -e, e, foot + 4.6, foot + 5.2, 0, 2.2, PANEL);
      slab(g, -e, e, top - 2.6, top + 1.4, 0, 0.6, PANEL);
    } else if (by(-3371.2, -781.2)) {
      // The cinema: green metal, with everybody's name on it.
      metal(s, foot, top);
      slab(g, -e + 0.6, e - 0.6, top - 5.1, top - 1, 0, 0.5, rgb(0x7d1420));
      write(s, 0, top - 3.7, 'CINEPLEXX', long - 1.6, 2.6, rgb(0xff4a3c), 0.56);
      write(s, 0, top - 4.9, 'КИНО САЛИ', long * 0.5, 1.1, WHITE, 0.56);
      board(s, 0, top - 8.6, long * 0.62, 2.7, 'JYSK', rgb(0x1f3f8a), WHITE);
      write(s, 0, foot + 7, 'PANDORA', long * 0.7, 1.8, DARK, 0.3);
      board(s, 0, foot + 4.9, long * 0.72, 1.6, 'SPORT REALITY', rgb(0x1f6fc4), WHITE);
    } else if (by(-3361.8, -803.1)) {
      metal(s, foot, top);
      const shops = ['NEPTUN', 'TIMBERLAND', 'LC WAIKIKI', 'H&M', 'KOTON', 'MANGO'];
      shops.forEach((text, i) =>
        board(
          s,
          -e + 5 + (i % 3) * 6.6,
          top - 4.4 - Math.floor(i / 3) * 3,
          5.6,
          1.8,
          text,
          i % 2 ? DARK : WHITE,
          i % 2 ? WHITE : DARK,
        ),
      );
      curtain(g, e - 15, e - 3, foot + 6, top - 3, 0.3);
    } else if (by(-3408.2, -901.8)) {
      sheets(g, -e, e, foot + 4.4, top + 1, 0, PANEL);
      garage(y, s, p);
    } else if (by(-3512.4, -863.5)) {
      // The house over the cafes: stone, with one great window of blue glass.
      sheets(g, -e, e, foot + 4.4, top + 1, 0, STONE);
      slab(g, -e * 0.42, e * 0.18, foot + 6.6, top - 1.8, 0, 0.18, shade(STONE, 0.8));
      curtain(g, -e * 0.4, e * 0.16, foot + 6.9, top - 2.1, 0.22);
      slab(g, -e, e, foot + 4.2, foot + 4.8, 0, 2.6, DARK);
    } else if (long > 10) {
      sheets(g, -e, e, foot + 4.4, top + 1, 0, PANEL);
      if (long > 26 && x > -3420)
        names(s, 0, top - 2, 0.2, 7, [
          ['JYSK', rgb(0x2b4f8f), WHITE],
          ['SWAROVSKI', DARK, WHITE],
        ]);
    }
  });
  const g = y.solid;
  // The round corner tower, green as the belly is.
  const [tx, tz] = [-3491, -826];
  const bands = 3;
  g.cylinder(tx, foot, tz, 8.2, foot + 5.2, 8.2, 20, DARK, { cap: false });
  for (let k = 0; k < bands; k++) {
    const h = foot + 5.2 + k * 4.3;
    g.cylinder(tx, h, tz, 9.2, h + 1.5, 9.4, 20, OLIVE, { cap: true });
    g.cylinder(tx, h + 1.5, tz, 8.9, h + 4.3, 8.9, 20, k === 1 ? WHITE : shade(GLASS, 1.35), { cap: false });
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      g.beam(
        [tx + Math.cos(a) * 8.95, h + 1.5, tz + Math.sin(a) * 8.95],
        [tx + Math.cos(a) * 8.95, h + 4.3, tz + Math.sin(a) * 8.95],
        0.07,
        shade(OLIVE, 0.85),
      );
    }
  }
  g.cylinder(tx, foot + 5.2 + bands * 4.3, tz, 9.4, foot + 6.8 + bands * 4.3, 9, 20, shade(OLIVE, 1.05), {
    capColor: ROOF,
  });
  pylon(y, -3380, -750);
  climbing(y, -3527, -790);
};

/** The colours of the four leaves. */
const LEAVES = [0x2f5fa8, 0xd9822b, 0xc22c3a, 0x5aa83c].map(rgb);

/** The leaves, seen from both sides, `size` high. */
function leaves(g: GeoBuilder, u: number, y: number, z: number, size: number, thick = 0.05): void {
  LEAVES.forEach((c, i) => {
    const [l, h] = [u + i * size * 0.4, size * (i % 2 ? 0.86 : 1)];
    const at = (a: number, b: number, d: number): P3 => [l + a * size, y + b * h, z + d];
    for (const d of [thick, -thick]) {
      const s = [
        at(0.06, 0, d),
        at(0.3, 0, d),
        at(0.36, 0.45, d),
        at(0.08, 1, d),
        at(-0.02, 0.4, d),
      ] as const;
      if (d > 0) {
        g.quad(s[0], s[1], s[2], s[4], shade(c, 0.85), c);
        g.tri(s[4], s[2], s[3], c);
      } else {
        g.quad(s[1], s[0], s[4], s[2], shade(c, 0.85), c);
        g.tri(s[2], s[4], s[3], c);
      }
    }
  });
}

/** The name on the roof, on a rail, with the leaves before it. */
function crown(s: Side, u: number, long: number, y0: number): void {
  const wide = Math.min(long - 2, 21);
  const left = u - wide / 2;
  leaves(s.g, left, y0 + 0.3, 0.8, 3.4);
  write(s, left + 5.6 + (wide - 5.6) / 2, y0 + 0.2, 'SKOPJE CITY MALL', wide - 5.6, 2.6, LETTERS, 0.8);
  s.g.box(left, y0 + 0.1, 0.55, left + wide, y0 + 0.25, 0.7, STEEL, { bottom: true });
  for (let q = left + 0.4; q < left + wide; q += 2.4) s.g.beam([q, y0, 0.6], [q, y0 + 1.8, 0.6], 0.05, STEEL);
}

function board(
  s: Side,
  u: number,
  h: number,
  wide: number,
  high: number,
  text: string,
  c: Rgb,
  ink: Rgb,
  out = 0.26,
): void {
  slab(s.g, u - wide / 2, u + wide / 2, h, h + high, 0, out, c);
  write(s, u, h + high * 0.08, text, wide * 0.86, high * 0.84, ink, out + 0.04);
}

/** Green sheets, a brim of light metal over them, and glass at the foot. */
function metal(s: Side, foot: number, top: number): void {
  const e = s.long / 2;
  slab(s.g, -e, e, foot + 4.6, top + 0.4, 0, 0.15, OLIVE);
  sheets(s.g, -e, e, foot + 4.6, top + 0.4, 0.15, OLIVE);
  slab(s.g, -e, e, top + 0.4, top + 1.6, 0, 0.7, PANEL);
}

/** Somebody holding a bottle of something, as large as the window. */
function poster(s: Side, u: number, h: number, w: number, high: number, out: number, k: number): void {
  const { g } = s;
  const flat = (u0: number, u1: number, y0: number, y1: number, c: Rgb, d = 0): void =>
    g.quad([u0, y0, out + d], [u1, y0, out + d], [u1, y1, out + d], [u0, y1, out + d], c);
  const [red, black] = [rgb(0x7a1016), rgb(0x17120f)];
  g.quad([u - w, h, out], [u + w, h, out], [u + w, h + high, out], [u - w, h + high, out], black, red);
  if (k % 3 === 2) {
    flat(u - w * 0.5, u + w * 0.5, h + high * 0.2, h + high * 0.8, rgb(0x2a1210), 0.02);
    write(s, u, h + high * 0.4, 'GIVENCHY', w * 0.9, 0.8, rgb(0xc9a25e), out + 0.05);
    return;
  }
  const q = k % 2 ? 1 : -1;
  const m = u - q * w * 0.45;
  // Hair, face and shoulder, then the bottle and the name on the other half.
  flat(m - 0.62, m + 0.62, h + high * 0.42, h + high * 0.94, rgb(0x2b1a14), 0.02);
  flat(m - 0.36, m + 0.36, h + high * 0.5, h + high * 0.86, rgb(0xd9a98a), 0.03);
  flat(m - 0.95, m + 0.95, h, h + high * 0.38, rgb(0xcf9c7e), 0.03);
  flat(m - 0.16, m + 0.16, h + high * 0.36, h + high * 0.52, rgb(0xc08f72), 0.03);
  const v = u + q * w * 0.45;
  flat(v - 0.3, v + 0.3, h + high * 0.12, h + high * 0.4, rgb(0xe3c3b4), 0.02);
  flat(v - 0.14, v + 0.14, h + high * 0.4, h + high * 0.5, black, 0.03);
  write(s, v, h + high * 0.68, 'GIVENCHY', w * 0.9, 0.7, WHITE, out + 0.04);
}

/** The red wall where the street ends at the crossing, full of names. */
function redCorner(s: Side, foot: number, top: number): void {
  const { g, long } = s;
  const e = long / 2;
  slab(g, -e, e, foot, top - 2.4, 0, 0.5, RED);
  sheets(g, -e, e, foot + 4.6, top - 2.4, 0.5, RED);
  slab(g, -e, e, top - 2.4, top + 1.6, 0, 1.8, PANEL);
  sheets(g, -e, e, top - 2.4, top + 1.6, 1.8, PANEL);
  const put = (u: number, h: number, wide: number, high: number, text: string): void =>
    write(s, u, h, text, wide, high, WHITE, 0.58);
  put(-e * 0.42, top - 5, 7, 1.3, 'MASSIMO DUTTI');
  put(e * 0.62, top - 5, 4, 2, 'ZARA');
  put(-e * 0.42, top - 7.4, 7.4, 2.1, 'PULL&BEAR');
  put(e * 0.55, top - 7.6, 6, 1.9, 'BERSHKA');
  put(-e * 0.42, top - 9, 7, 1.3, 'STRADIVARIUS');
  put(e * 0.55, top - 9.8, 3, 1.9, 'H&M');
  board(s, -e * 0.45, foot + 5.2, 6.8, 2.2, 'NEW YORKER', rgb(0xe01f2b), WHITE, 0.7);
  board(s, e * 0.52, foot + 5.6, 6.6, 1.5, 'SPORT VISION', WHITE, DARK, 0.7);
  slab(g, -e * 0.86, e * 0.9, foot + 0.3, foot + 4.4, 0, 0.62, DARK);
  board(s, e * 0.42, foot + 3.5, 6.6, 0.8, 'TOM TAILOR', rgb(0x1d2c4d), WHITE, 0.7);
  for (let i = 0; i < 5; i++) {
    const u = -e * 0.7 + i * e * 0.36;
    slab(g, u - 1.3, u + 1.3, foot + 0.5, foot + 3.3, 0, 0.68, i % 2 ? rgb(0x9fb4c4) : rgb(0x6f8ba3));
    slab(g, u - 0.3, u + 0.3, foot + 0.5, foot + 2.3, 0, 0.71, i % 2 ? rgb(0x2c3a52) : rgb(0xd8cbb8));
  }
}

/** The way in from the crossing: a screen, slots with red behind them, the name on the roof and a cafe at the foot. */
function entrance(y: Yard, s: Side, foot: number, top: number): void {
  const { g, long } = s;
  const e = long / 2;
  slab(g, -e, e, top - 2.4, top + 1.6, 0, 1.8, PANEL);
  sheets(g, -e, e, top - 2.4, top + 1.6, 1.8, PANEL);
  slab(g, -e, e, foot + 4.6, foot + 6.2, 0, 1.4, PANEL);
  const [lo, hi] = [foot + 6.2, top - 2.4];
  g.box(-e, lo, 0, e, hi, 0.4, RED, { base: shade(RED, 0.85) });
  slab(g, -0.9, 0.3, lo, hi, 0, 1.4, PANEL);
  slab(g, e - 1.6, e, foot, hi, 0, 1.4, PANEL);
  for (let i = 0; i < 4; i++) {
    const u = 2 + (i * (e - 4)) / 4;
    slab(g, u, u + 1, lo, hi, 0, 1.4, PANEL);
  }
  // The screen shines day and night.
  const [l, r, b, t] = [-e + 1.2, -1.7, lo + 0.9, hi - 0.6];
  slab(g, l - 0.3, r + 0.3, b - 0.3, t + 0.3, 0, 0.8, DARK);
  g.glow = 0.7;
  g.quad([l, b, 0.84], [r, b, 0.84], [r, t, 0.84], [l, t, 0.84], rgb(0xb01238), rgb(0xe23a66));
  g.glow = 0;
  write(s, (l + r) / 2, (b + t) / 2, 'LACALUT', (r - l) * 0.66, 2.1, WHITE, 0.9);
  write(s, (l + r) / 2, b + 0.8, '100 ГОДИНИ', (r - l) * 0.4, 1.4, WHITE, 0.9);
  crown(s, 0, long, top + 1.7);
  // The cafe: a dark roof on thin posts, glass under it.
  const [c0, c1, deep] = [-e + 3, e - 7, 5];
  slab(g, c0 - 0.4, c1 + 0.4, foot + 3.5, foot + 3.9, 0, deep + 0.5, DARK);
  g.box(c0, foot - 0.4, 0, c1, foot + 0.35, deep, shade(PANEL, 0.7));
  g.box(c0 + 0.1, foot + 0.35, 0, c1 - 0.1, foot + 3.5, deep - 0.1, shade(GLASS, 0.75));
  const n = Math.round((c1 - c0) / 1.8);
  for (let i = 0; i <= n; i++) {
    const u = c0 + ((c1 - c0) * i) / n;
    g.box(u - 0.06, foot, deep - 0.1, u + 0.06, foot + 3.5, deep + 0.04, DARK);
  }
  g.box(c0, foot + 1.2, deep - 0.1, c1, foot + 1.28, deep + 0.03, DARK);
  stop(y, s, c0, 0, c1, deep, foot - 2, foot + 3.9);
}

/** Behind: the way down to the cars, two mouths side by side with bars before them, and a hut for whoever minds them. */
function garage(y: Yard, s: Side, p: Plot): void {
  const { g } = s;
  const spot: Spot = s;
  const [cos, sin] = [Math.cos(s.angle), Math.sin(s.angle)];
  for (const [i, [x, z]] of (
    [
      [-3411.5, -883.5],
      [-3412.8, -876],
    ] as const
  ).entries()) {
    const u = (x - s.x) * cos + (z - s.z) * sin;
    const [wx, wz] = from(spot, u, 2);
    const low = y.lie.height(wx, wz);
    slab(g, u - 3.4, u + 3.4, low - 0.5, low + 4.4, 0, 0.3, shade(PANEL, 0.7));
    slab(g, u - 2.9, u + 2.9, low - 0.5, low + 3.7, 0, 0.34, rgb(0x0f1113));
    slab(g, u - 3, u + 3, low + 3.1, low + 3.75, 0, 0.42, rgb(0xd9a520));
    write(s, u, low + 3.12, i ? 'ИЗЛЕЗ' : 'ВЛЕЗ П', 4, 0.6, DARK, 0.46);
    // A bar, striped, that is up where one may go.
    const v = 7;
    g.box(u + 2.9, low - 0.3, v - 0.2, u + 3.3, low + 1.1, v + 0.2, rgb(0xd9762b));
    for (let k = 0; k < 6; k++) {
      const at = (q: number): P3 =>
        i ? [u + 3 - q * 0.9, low + 1, v] : [u + 3 - q * 0.25, low + 1 + q * 0.86, v];
      g.beam(at(k), at(k + 1), 0.05, k % 2 ? WHITE : RED);
    }
    for (const d of [2, 3.6, 5.2])
      g.cylinder(u + 3.5, low - 0.2, d, 0.07, low + 0.85, 0.06, 6, rgb(0xe4662a), {});
  }
  const u = (-3412.2 - s.x) * cos + (-879.8 - s.z) * sin;
  const [hx, hz] = from(spot, u, 9);
  const low = y.lie.height(hx, hz);
  g.box(u - 0.9, low - 0.3, 8, u + 0.9, low + 0.95, 10, PANEL);
  g.box(u - 0.85, low + 0.95, 8.05, u + 0.85, low + 2.2, 9.95, shade(GLASS, 0.9));
  slab(g, u - 1.15, u + 1.15, low + 2.2, low + 2.4, 7.7, 10.3, PANEL);
  stop(y, s, u - 0.9, 8, u + 0.9, 10, low - 1, low + 2.4);
  // Machines for the air, on the roof over it.
  for (const q of [-9, 0, 8]) g.box(u + q, p.top + 0.4, -6, u + q + 4, p.top + 2.6, -3, shade(PANEL, 0.85));
}

/** Where children climb: a tower of yellow pipes with nets in it, and a slide of steel. */
function climbing(y: Yard, x: number, z: number): void {
  const g = y.solid;
  const low = y.lie.height(x, z);
  const YELLOW = rgb(0xe0b52a);
  g.at = frame(x, low, z, 0.3);
  const rings = [0, 2.3, 4.6, 6.9, 9];
  const at = (k: number, i: number): P3 => {
    const a = ((i + (k % 2) * 0.5) / 6) * Math.PI * 2;
    const r = [2, 1.75, 1.5, 1.75, 2.1][k]!;
    return [Math.cos(a) * r, rings[k]!, Math.sin(a) * r];
  };
  for (let k = 0; k < rings.length; k++)
    for (let i = 0; i < 6; i++) {
      if (k) g.beam(at(k, i), at(k, i + 1), 0.07, YELLOW);
      if (k + 1 === rings.length) continue;
      g.beam(at(k, i), at(k + 1, i), 0.08, YELLOW);
      g.beam(at(k, i), at(k + 1, k % 2 ? i + 1 : i + 5), 0.08, YELLOW);
      const [p, q] = [at(k, i), at(k, i + 3)];
      if (k && i < 3) g.beam(p, q, 0.025, DARK);
    }
  // The slide goes round a bend.
  const way = Array.from({ length: 9 }, (_, i): P3 => {
    const t = i / 8;
    return [1.4 + 6.4 * t, 6.4 - 5.7 * t ** 0.8, 2.6 * Math.sin(t * Math.PI * 0.9)];
  });
  for (let i = 0; i < 8; i++) g.beam(way[i]!, way[i + 1]!, 0.42, rgb(0xb9bfc4));
  for (const i of [3, 6]) g.beam(way[i]!, [way[i]![0], 0, way[i]![2]], 0.07, YELLOW);
  // Low arches with ropes, and bushes round it all.
  for (const [u, v] of [
    [-5, 3],
    [-6, -2],
    [-2, 6],
  ] as const) {
    let last: P3 = [u - 1.6, 0, v];
    for (let i = 1; i <= 8; i++) {
      const a = Math.PI * (1 - i / 8);
      const next: P3 = [u + Math.cos(a) * 1.6, Math.sin(a) * 2, v + i * 0.12];
      g.beam(last, next, 0.06, YELLOW);
      last = next;
    }
  }
  g.reset();
  y.block(x, z, 1.9, 1.9, 0.3, low - 1, low + 9);
}

/** The sign by the crossing: two leaning blades, with the leaves and the shops on them. */
function pylon(y: Yard, x: number, z: number): void {
  const g = y.solid;
  const low = y.lie.height(x, z);
  const angle = -1.3;
  g.at = frame(x, low, z, angle);
  /** Four corners, from the lower left one round to the upper left one, and how thick it is. */
  const blade = (c: readonly (readonly [number, number])[], z0: number, half: number, k: Rgb): void => {
    const at = (i: number, d: number): P3 => [c[i % 4]![0], c[i % 4]![1], z0 + d];
    g.quad(at(0, half), at(1, half), at(2, half), at(3, half), shade(k, 0.9), k);
    g.quad(at(1, -half), at(0, -half), at(3, -half), at(2, -half), shade(k, 0.9), k);
    for (let i = 0; i < 4; i++)
      g.quad(at(i, -half), at(i + 1, -half), at(i + 1, half), at(i, half), shade(k, 0.8));
    // Lines between the sheets.
    const [a, b, d, e] = c as readonly [P2, P2, P2, P2];
    for (let i = 1; i < 9; i++) {
      const t = i / 9;
      const l = [a[0] + (e[0] - a[0]) * t, a[1] + (e[1] - a[1]) * t] as const;
      const r = [b[0] + (d[0] - b[0]) * t, b[1] + (d[1] - b[1]) * t] as const;
      for (const q of [half, -half])
        g.beam([l[0], l[1], z0 + q], [r[0], r[1], z0 + q], 0.015, shade(k, 0.75));
    }
  };
  blade(
    [
      [-0.1, -0.5],
      [1.8, -0.5],
      [3.5, 13.8],
      [-0.7, 18],
    ],
    -0.35,
    0.3,
    PANEL,
  );
  blade(
    [
      [-2.1, -0.5],
      [0.3, -0.5],
      [0.8, 10.8],
      [-2.6, 13.6],
    ],
    0.35,
    0.28,
    rgb(0x4a5058),
  );
  leaves(g, 0.2, 12.6, -0.35, 2.2, 0.36);
  g.reset();
  const put = (u: number, d: number, h: number, wide: number, high: number, text: string, c: Rgb): void => {
    for (const q of [1, -1]) {
      const [px, pz] = from({ x, z, angle }, u, d);
      const face = { x: px, y: low + h, z: pz, angle: q > 0 ? angle : angle + Math.PI, out: 0.33 };
      signOn(g, face, text, wide, high, c);
    }
  };
  put(1.35, -0.35, 11.6, 3, 0.8, 'SKOPJE', DARK);
  put(1.35, -0.35, 10.9, 3, 0.8, 'CITY MALL', DARK);
  const INKS = [0xc22c3a, 0xc22c3a, 0x26282b, 0x1f3f8a, 0xe06a9a, 0x26282b, 0x26282b].map(rgb);
  ['RAMSTORE', 'CINEPLEXX', 'NEW YORKER', 'DM', 'OKAIDI', 'KOTON', 'BOSS'].forEach((text, i) =>
    put(1.45 - i * 0.07, -0.35, 9.7 - i * 0.95, 1.7, 0.7, text, INKS[i]!),
  );
  ['JYSK', 'KFC', 'MANGO', 'NEPTUN', 'LC WAIKIKI', 'TIMBERLAND', 'SPRINGFIELD', 'ISTYLE'].forEach((text, i) =>
    put(-0.95, 0.35, 9.8 - i * 1.05, 2, 0.75, text, WHITE),
  );
  y.block(x, z, 2.2, 0.7, angle, low - 1, low + 12);
}

/** Vero Center: white sheets below, dark glass above, and its name on a board that sticks out. */
export const vero: Builder = (y, p) => {
  const foot = p.high + 0.1;
  const top = p.top;
  const mid = foot + (top - foot) * 0.62;
  const pale = rgb(0xe9e7e1);
  const pane = rgb(0x3d4c5c);
  y.stop(p);
  y.round(p.rings, p.low - 0.6, foot + 3.4, 0, 1, SHOPS, 3, rgb(0x5b5752));
  y.round(p.rings, foot + 3.4, mid, 1, 2, BLANK, 5, pale);
  y.round(p.rings, mid, top + 0.6, 1, 4, 0, 5, pane);
  y.cap(p.rings, top + 0.2, ROOF);
  sides(y, p, 1.2, (s) => {
    const { g, long, x } = s;
    const e = long / 2;
    sheets(g, -e, e, foot + 3.4, mid, 0.02, pale);
    g.box(-e, foot + 3.1, 0, e, foot + 3.5, 0.35, shade(pale, 0.8), { bottom: true });
    if (x < 650) {
      // Round the corner it is all of dark glass.
      curtain(g, -e, e, foot + 3.4, top, 0.12);
    }
    slab(g, -e, e, top + 0.2, top + 1, -0.6, 0.7, x > 640 && x < 730 ? WHITE : shade(pane, 0.8));
  });
  const { w } = nearest(p, 700, 400);
  const a = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
  const g = y.solid;
  const s: Side = { g, long: 24, x: (w.a[0] + w.b[0]) / 2, z: (w.a[1] + w.b[1]) / 2, angle: a };
  g.at = frame(s.x, 0, s.z, a);
  slab(g, -10, 10, foot + 6, top - 2.4, 0.6, 1.4, WHITE);
  slab(g, -26, -11, mid + 0.4, top - 0.4, 0.5, 0.9, rgb(0xe9d63a));
  write(s, 0, foot + 8.2, 'VERO', 17, 4.4, RED, 1.46);
  write(s, 2, foot + 6.3, 'CENTER', 11, 1.5, RED, 1.46);
  write(s, -18.5, mid + 1.2, '650 ЦЕНИ', 13, 2.4, RED, 0.96);
  g.reset();
  // White pipes by the way in, each higher than the one before.
  const o = nearest(p, 752, 440).w;
  const b = Math.atan2(o.b[1] - o.a[1], o.b[0] - o.a[0]);
  g.at = frame((o.a[0] + o.b[0]) / 2, foot, (o.a[1] + o.b[1]) / 2, b);
  for (let i = 0; i < 8; i++) g.cylinder(-12 + i * 2.4, -0.6, 2.4, 0.75, 4.5 + i * 0.95, 0.75, 12, WHITE);
  g.reset();
  door(y, p, 640, 470, foot, pane, 'VERO');
};

function nearest(p: Plot, x: number, z: number): { w: ReturnType<typeof walls>[number]; far: number } {
  let best = { w: walls(p.rings)[0]!, far: Infinity };
  for (const w of walls(p.rings)) {
    if (w.long < 7) continue;
    const far = Math.hypot((w.a[0] + w.b[0]) / 2 - x, (w.a[1] + w.b[1]) / 2 - z);
    if (far < best.far) best = { w, far };
  }
  return best;
}

/** A way in: glass doors under a flat roof on two posts. */
export function door(y: Yard, p: Plot, x: number, z: number, foot: number, c: Rgb, text: string): void {
  const { w } = nearest(p, x, z);
  const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
  const g = y.solid;
  const s: Side = { g, long: w.long, x: (w.a[0] + w.b[0]) / 2, z: (w.a[1] + w.b[1]) / 2, angle };
  g.at = frame(s.x, foot, s.z, angle);
  const e = Math.min(7, w.long / 2 - 0.5);
  curtain(g, -e, e, 0, 4, 0.2);
  slab(g, -e - 1, e + 1, 4, 5.4, 0, 4.4, c);
  for (const u of [-e, e]) g.beam([u, -0.5, 4], [u, 4, 4], 0.14, shade(PANEL, 0.8));
  g.box(-e - 1, -0.6, 0, e + 1, 0.05, 4.6, SEAM);
  write(s, 0, foot + 4.15, text, e * 1.4, 1.1, WHITE, 4.45);
  g.reset();
}
