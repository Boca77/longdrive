/** Three houses to go shopping in, side by side with photographs of them: City Mall, Ramstore and Vero. */
import { BLANK, SHOPS } from '../render/city/facade';
import { frame, type GeoBuilder, type Rgb, rgb, shade } from '../render/geo';
import { type Builder, onWalls } from './masonry';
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

/** One wall of a plot, with its frame: x along it, z out from it. */
interface Side {
  g: GeoBuilder;
  long: number;
  /** Its middle. */
  x: number;
  z: number;
  angle: number;
}

function sides(y: Yard, p: Plot, least: number, draw: (s: Side) => void): void {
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
function sheets(g: GeoBuilder, u0: number, u1: number, y0: number, y1: number, out: number, c: Rgb): void {
  const row = (y1 - y0) / Math.max(1, Math.round((y1 - y0) / 1.5));
  for (let h = y0 + row; h < y1 - 0.1; h += row)
    g.box(u0, h - 0.025, 0, u1, h + 0.025, out + 0.02, shade(c, 0.86));
  const n = Math.max(1, Math.round((u1 - u0) / 4));
  for (let i = 1; i < n; i++) {
    const u = u0 + ((u1 - u0) * i) / n;
    g.box(u - 0.025, y0, 0, u + 0.025, y1, out + 0.02, shade(c, 0.86));
  }
}

const slab = (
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
function curtain(g: GeoBuilder, u0: number, u1: number, y0: number, y1: number, out: number): void {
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
function write(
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
      // On the roof, the name and three leaves.
      write(s, e * 0.2, top + 2.2, 'SKOPJE CITY MALL', long * 0.72, 2.5, WHITE, 0.4);
      ([0x2f5fa8, 0xd9822b, 0xc22c3a, 0x5aa83c] as const).forEach((c, i) => {
        const u = -e + 1.4 + i * 1.25;
        g.quad(
          [u, top + 1.7, 0.6],
          [u + 1, top + 1.7, 0.6],
          [u + 0.95, top + 4.2 - (i % 2) * 0.4, 0.6],
          [u + 0.25, top + 4.9 - (i % 2) * 0.5, 0.6],
          rgb(c),
        );
        g.quad(
          [u + 1, top + 1.7, 0.55],
          [u, top + 1.7, 0.55],
          [u + 0.25, top + 4.9 - (i % 2) * 0.5, 0.55],
          [u + 0.95, top + 4.2 - (i % 2) * 0.4, 0.55],
          rgb(c),
        );
      });
    } else if (long > 60 && z > -800 && x < -3420) {
      // Along the street: a belly of green metal, louvres of glass above it, and red at either end.
      const [a, b] = [-e + 11, e - 7];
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
      // By the corner: red, with the names of the shops on it.
      const corner = -e;
      const [l, r] = corner > 0 ? [b + 0.2, corner] : [corner, a - 0.2];
      slab(g, l, r, foot, top - 4.8, 0, 1, RED);
      slab(g, l, r, top - 1.4, top + 1.6, 0, 1.6, PANEL);
      const m = corner > 0 ? corner - 0.6 : corner + 0.6;
      slab(g, Math.min(m, corner), Math.max(m, corner), foot, top + 1.6, 0, 1.6, PANEL);
      curtain(g, l + 0.8, r - 0.8, top - 4.8, top - 1.4, 0.3);
      names(s, (l + r) / 2, top - 5.6, 1.12, Math.min(4.6, r - l - 1.4), [
        ['NIKE', WHITE, DARK],
        ['KIGILI', DARK, WHITE],
        ['KFC', RED, WHITE],
      ]);
      const [l2, r2] = corner > 0 ? [-e, a - 0.2] : [b + 0.2, e];
      slab(g, l2, r2, foot, top - 1.4, 0, 1, RED);
      names(s, (l2 + r2) / 2, top - 3, 1.12, Math.min(6, r2 - l2 - 1.4), [
        ['RAMSTORE', WHITE, RED],
        ['PANDORA', DARK, WHITE],
        ['SPORT REALITY', WHITE, DARK],
      ]);
      write(s, 0, top + 1.9, 'RAMSTORE', 22, 2.6, rgb(0xd8322c), 0.4);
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
    } else if (long > 10) {
      sheets(g, -e, e, foot + 4.4, top + 1, 0, PANEL);
      if (x < -3500) curtain(g, -e * 0.45, e * 0.05, foot + 8, top - 2, 0.12);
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
  pylon(y, -3513, -763);
};

/** The sign by the crossing: two leaning blades, with the leaves and the shops on them. */
function pylon(y: Yard, x: number, z: number): void {
  const g = y.solid;
  const low = y.lie.height(x, z);
  const angle = -2.2;
  g.at = frame(x, low, z, angle);
  const blade = (u0: number, u1: number, lean: number, high: number, z0: number, c: Rgb): void => {
    const [a, b] = [u0 + lean, u1 + lean * 0.7];
    for (const q of [-1, 1]) {
      const w = z0 + q * 0.22;
      const f = (l: number, h: number, m: number): [number, number, number] => [
        l + (m - l) * (h / high),
        h,
        w,
      ];
      const pts = [f(u0, -0.5, a), f(u1, -0.5, b), f(u1, high - 1.2, b), f(u0, high, a)] as const;
      if (q > 0) g.quad(pts[0], pts[1], pts[2], pts[3], shade(c, 0.9), c);
      else g.quad(pts[1], pts[0], pts[3], pts[2], shade(c, 0.9), c);
    }
    g.beam([u0, -0.5, z0], [a, high, z0], 0.2, shade(c, 0.8));
    g.beam([u1, -0.5, z0], [b, high - 1.2, z0], 0.2, shade(c, 0.8));
    g.beam([a, high, z0], [b, high - 1.2, z0], 0.2, shade(c, 0.8));
  };
  blade(-1.9, 1.5, -0.7, 14, 0, DARK);
  blade(0.9, 2.6, 0.9, 11.5, -0.6, PANEL);
  ([0x2f5fa8, 0xd9822b, 0xc22c3a, 0x5aa83c] as const).forEach((c, i) => {
    for (const q of [-1, 1]) {
      const u = -2 + i * 0.75;
      const w = q * 0.26;
      const s = [
        [u, 11.2, w],
        [u + 0.6, 11.2, w],
        [u + 0.5, 12.4, w],
        [u + 0.1, 12.7, w],
      ] as [number, number, number][];
      if (q > 0) g.quad(s[0]!, s[1]!, s[2]!, s[3]!, rgb(c));
      else g.quad(s[1]!, s[0]!, s[3]!, s[2]!, rgb(c));
    }
  });
  g.reset();
  const list = ['NIKE', 'KIGILI', 'KFC', 'CINEPLEXX', 'JYSK', 'PANDORA', 'SWAROVSKI'];
  for (const q of [0, Math.PI])
    list.forEach((text, i) =>
      signOn(g, { x, y: low + 9.6 - i * 1.15, z, angle: angle + q, out: 0.27 }, text, 2.5, 0.75, WHITE),
    );
  y.block(x, z, 2, 0.4, angle, low - 1, low + 12);
}

const COAL = rgb(0x3c4046);
const ROSE = rgb(0xc42a6b);

/** Ramstore Mall: dark planks under a brim that comes forward, and a heart in four colours. */
export const ramstore: Builder = (y, p) => {
  const foot = p.high + 0.1;
  const top = p.top;
  y.stop(p);
  y.round(p.rings, p.low - 0.6, foot + 0.9, 0, 1, BLANK, 3, rgb(0x9a9894));
  y.round(p.rings, foot + 0.9, top, 1, 2, BLANK, 5, COAL);
  y.cap(p.rings, top, ROOF);
  sides(y, p, 1, (s) => {
    const { g, long, x, z } = s;
    const e = long / 2;
    for (let h = foot + 1.7; h < top - 0.4; h += 0.8)
      g.box(-e, h - 0.04, 0, e, h + 0.04, 0.07, shade(COAL, 0.72));
    // The brim, and what holds it.
    g.quad(
      [-e, top - 0.7, 0],
      [e, top - 0.7, 0],
      [e, top + 0.4, 1.9],
      [-e, top + 0.4, 1.9],
      shade(COAL, 0.6),
    );
    g.quad(
      [-e, top + 0.4, 1.9],
      [e, top + 0.4, 1.9],
      [e, top + 0.9, 1.9],
      [-e, top + 0.9, 1.9],
      shade(COAL, 1.2),
    );
    g.quad([-e, top + 0.9, 1.9], [e, top + 0.9, 1.9], [e, top + 0.9, -1], [-e, top + 0.9, -1], ROOF);
    if (long < 14) return;
    const street = x + z > 60 - 5 && Math.sin(s.angle + Math.PI / 2) < 0;
    if (!street || long < 60) return;
    // Heart, name, and all who have a shop inside.
    const u = -e * 0.35;
    const mid = foot + 8.6;
    // Two loops that lean against each other.
    for (const [q, near, far] of [
      [-1, rgb(0xd8568f), rgb(0xe58a3c)],
      [1, rgb(0x56b0a0), rgb(0x8f3f97)],
    ] as const) {
      const at = (k: number): [number, number, number] => {
        const a = (k / 18) * Math.PI * 2;
        const [m, h] = [Math.cos(a) * 1.15, Math.sin(a) * 2.2];
        const lean = q * 0.5;
        return [
          u + q * 0.95 + m * Math.cos(lean) + h * Math.sin(lean),
          mid + h * Math.cos(lean) - m * Math.sin(lean),
          0.3,
        ];
      };
      for (let k = 0; k < 18; k++) g.beam(at(k), at(k + 1), 0.24, (k + 4) % 18 < 9 ? near : far);
    }
    write(s, u, foot + 3.9, 'RAMSTORE MALL', 13, 1.7, ROSE, 0.16);
    const list = ['LC WAIKIKI', 'COMODITA', 'KOTON', 'LACOSTE', 'WEEKEND', 'KFC'];
    list.forEach((text, i) => {
      const a = e * 0.35 + (i % 3) * 3.1;
      const h = foot + 8.8 - Math.floor(i / 3) * 1.3;
      if (a + 3 > e) return;
      slab(g, a, a + 2.8, h, h + 1, 0, 0.2, i % 4 === 1 ? RED : i % 4 === 2 ? DARK : WHITE);
      write(s, a + 1.4, h + 0.1, text, 2.5, 0.8, i % 4 === 1 || i % 4 === 2 ? WHITE : DARK, 0.24);
    });
  });
  for (const [x, z] of [
    [-560, 530],
    [-425, 590],
  ] as const)
    door(y, p, x, z, foot, COAL, 'RAMSTORE');
};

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
function door(y: Yard, p: Plot, x: number, z: number, foot: number, c: Rgb, text: string): void {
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
