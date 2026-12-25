/** Where Skopje goes shopping, and the tall houses everybody finds their way by. */
import { hash2 } from '../core/math';
import { BLANK, PANELS } from '../render/city/facade';
import { frame, type P3, type Rgb, rgb, shade } from '../render/geo';
import { type Builder, CREAM, onWalls } from './masonry';
import { type Plot, walls, type Yard } from './raise';
import { signOn } from './signs';
import type { Rings } from './tile';

/** What covers the walls above the ground floor. */
type Skin = 'fins' | 'panels' | 'bands' | 'facets' | 'zebra' | 'plain';

interface Mall {
  skin: Rgb;
  more: Rgb;
  cover: Skin;
  sign: string;
  ink: Rgb;
  /** What the sign is written on. */
  board: Rgb;
  /** Places in front of the doors. */
  doors: readonly (readonly [number, number])[];
  /** The windows upstairs, if there are any, see `TowerStyle`. */
  style?: number;
  floors?: number;
  /** How wide the front with the doors is. */
  wide?: number;
}

const GLAZED = rgb(0x8fb0bd);
const ROOF = rgb(0xc9c8c3);
const UNIT = rgb(0xb3b8ba);
const WHITE = rgb(0xf2f1ec);
const SLATE = rgb(0x4a4f55);

const inside = ([r]: Rings, x: number, z: number): boolean => {
  let odd = false;
  const n = r!.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const [ax, az, bx, bz] = [r![i]!, r![i + 1]!, r![j]!, r![j + 1]!];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd;
  }
  return odd;
};

/** The wall that is nearest to a place, and how far along it that is. */
function wallAt(p: Plot, [x, z]: readonly [number, number], wide: number) {
  let best = { far: Infinity, u: 0, w: walls(p.rings)[0]! };
  for (const w of walls(p.rings)) {
    if (w.long < 7) continue;
    const [dx, dz] = [(w.b[0] - w.a[0]) / w.long, (w.b[1] - w.a[1]) / w.long];
    const room = Math.max(0, (w.long - wide) / 2);
    const s = (x - w.a[0]) * dx + (z - w.a[1]) * dz - w.long / 2;
    const u = Math.min(room, Math.max(-room, s));
    const far = Math.hypot(w.a[0] + dx * (u + w.long / 2) - x, w.a[1] + dz * (u + w.long / 2) - z);
    if (far < best.far) best = { far, u, w };
  }
  return best;
}

/** What stands about on a large level roof: machines that cool the halls below, and strips of glass. */
export function rooftop(y: Yard, p: Plot, top: number, light: boolean): void {
  const [cos, sin] = [Math.cos(p.angle), Math.sin(p.angle)];
  const on = (u: number, v: number): boolean =>
    inside(p.rings, p.x + u * cos - v * sin, p.z + u * sin + v * cos);
  const free = (u: number, v: number, a: number, b: number): boolean =>
    on(u - a, v - b) && on(u + a, v - b) && on(u + a, v + b) && on(u - a, v + b);
  const g = y.solid;
  g.at = frame(p.x, top, p.z, p.angle);
  let glass = 0;
  for (let u = -p.long + 9; u < p.long - 6; u += 15)
    for (let v = -p.wide + 8; v < p.wide - 5; v += 13) {
      const luck = hash2(Math.round(u + p.x), Math.round(v + p.z), 41);
      if (light && Math.abs(v) < 7 && free(u, v, 7.4, 4)) {
        // Daylight for the hall in the middle.
        glass++;
        g.box(u - 7, 0, v - 3.4, u + 7, 0.7, v + 3.4, WHITE);
        g.quad(
          [u - 6.8, 0.7, v + 3.2],
          [u + 6.8, 0.7, v + 3.2],
          [u + 6.8, 2.3, v],
          [u - 6.8, 2.3, v],
          GLAZED,
        );
        g.quad(
          [u + 6.8, 0.7, v - 3.2],
          [u - 6.8, 0.7, v - 3.2],
          [u - 6.8, 2.3, v],
          [u + 6.8, 2.3, v],
          GLAZED,
        );
        g.tri([u + 6.8, 0.7, v + 3.2], [u + 6.8, 0.7, v - 3.2], [u + 6.8, 2.3, v], GLAZED);
        g.tri([u - 6.8, 0.7, v - 3.2], [u - 6.8, 0.7, v + 3.2], [u - 6.8, 2.3, v], GLAZED);
      } else if (luck < 0.4 && free(u, v, 3.4, 2.6)) {
        const h = 1.3 + luck * 2;
        g.box(u - 2.4, 0.25, v - 1.3, u + 2.4, h, v + 1.3, UNIT, {
          top: shade(UNIT, 0.7),
          base: shade(UNIT, 0.8),
        });
        for (const s of [-1.2, 1.2]) g.cylinder(u + s, h, v, 0.8, h + 0.2, 0.8, 9, SLATE);
        if (luck < 0.15)
          g.box(u + 2.4, 0.4, v - 0.5, u + 6, 1.1, v + 0.5, shade(UNIT, 1.1), { bottom: true });
      }
    }
  g.reset();
  void glass;
}

/** Puts what is seen of the upper floors on the walls. */
function cover(y: Yard, p: Plot, m: Mall, lo: number, hi: number): void {
  const g = y.solid;
  onWalls(y, p.rings, 3, (_, long, k) => {
    const [a, b] = [-long / 2, long / 2];
    if (m.cover === 'fins') {
      const n = Math.max(2, Math.round(long / 1.7));
      for (let i = 0; i < n; i++) {
        const u = a + ((i + 0.5) * long) / n;
        // A wave runs along them.
        const d = 0.32 + 0.3 * (0.5 + 0.5 * Math.sin(u * 0.16 + k));
        g.box(u - 0.13, lo + 0.3, 0, u + 0.13, hi + 0.35, d, i % 7 === 3 ? m.more : shade(m.skin, 1.03), {
          bottom: true,
        });
      }
    } else if (m.cover === 'panels') {
      const [n, rows] = [Math.max(1, Math.round(long / 3.2)), Math.max(1, Math.round((hi - lo) / 1.7))];
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < n; i++) {
          const luck = hash2(i + k * 57, j, p.house.mark);
          if (luck > 0.3) continue;
          const [u0, u1] = [a + (i * long) / n, a + ((i + 1) * long) / n];
          const [y0, y1] = [lo + ((hi - lo) * j) / rows, lo + ((hi - lo) * (j + 1)) / rows];
          const c = luck < 0.13 ? m.more : shade(m.skin, luck < 0.2 ? 0.9 : 1.07);
          g.quad(
            [u0 + 0.04, y0 + 0.04, 0.05],
            [u1 - 0.04, y0 + 0.04, 0.05],
            [u1 - 0.04, y1 - 0.04, 0.05],
            [u0 + 0.04, y1 - 0.04, 0.05],
            c,
          );
        }
      for (let j = 1; j < rows; j++) {
        const h = lo + ((hi - lo) * j) / rows;
        g.quad(
          [a, h - 0.03, 0.06],
          [b, h - 0.03, 0.06],
          [b, h + 0.03, 0.06],
          [a, h + 0.03, 0.06],
          shade(m.skin, 0.72),
        );
      }
    } else if (m.cover === 'bands') {
      const rows = Math.max(1, m.floors ?? 1);
      for (let j = 0; j <= rows; j++) {
        const h = lo + ((hi - lo) * j) / rows;
        g.box(a - 0.35, h - 0.45, 0, b + 0.35, h + 0.5, 0.75, j === rows ? m.more : m.skin, {
          bottom: true,
          base: shade(m.skin, 0.86),
        });
      }
    } else if (m.cover === 'facets') {
      const n = Math.max(1, Math.round(long / 4.6));
      const rows = Math.max(1, Math.round((hi - lo) / 4.4));
      for (let i = 0; i < n; i++)
        for (let j = 0; j < rows; j++) {
          const [u0, u1] = [a + (i * long) / n, a + ((i + 1) * long) / n];
          const [y0, y1] = [lo + ((hi - lo) * j) / rows, lo + ((hi - lo) * (j + 1)) / rows];
          const tip: P3 = [(u0 + u1) / 2, (y0 + y1) / 2, 0.75];
          const at: P3[] = [
            [u0, y0, 0.04],
            [u1, y0, 0.04],
            [u1, y1, 0.04],
            [u0, y1, 0.04],
          ];
          at.forEach((q, s) => {
            const luck = hash2(i * 4 + s, j + k * 31, 8);
            g.tri(q, at[(s + 1) % 4]!, tip, shade(luck < 0.14 ? m.more : m.skin, 0.75 + 0.5 * luck));
          });
        }
    } else if (m.cover === 'zebra') {
      const n = Math.max(2, Math.round(long / 2.6));
      for (let i = 0; i < n; i += 2) {
        const [u0, u1] = [a + (i * long) / n, a + ((i + 1) * long) / n];
        const lean = 1.1;
        g.quad(
          [u0, lo, 0.06],
          [u1, lo, 0.06],
          [Math.min(b, u1 + lean), hi, 0.06],
          [Math.min(b, u0 + lean), hi, 0.06],
          m.more,
        );
      }
    }
  });
}

/** The front one comes in by: glass as high as the house, in a frame, with the name over it. */
function front(y: Yard, p: Plot, m: Mall, at: readonly [number, number], foot: number): void {
  const wide = m.wide ?? 20;
  const { w, u } = wallAt(p, at, wide);
  const half = Math.min(wide, w.long) / 2;
  const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
  const [mx, mz] = [(w.a[0] + w.b[0]) / 2 + Math.cos(angle) * u, (w.a[1] + w.b[1]) / 2 + Math.sin(angle) * u];
  const g = y.solid;
  const here = frame(mx, foot, mz, angle);
  const top = p.top - foot + 3.4;
  const letters = 3.6;
  g.at = here;
  for (const s of [-1, 1]) g.box(s * half - 0.45, -1, -2, s * half + 0.45, top, 1.9, m.more);
  g.box(-half, top - letters, -2, half, top, 1.9, m.board, { bottom: true });
  g.box(-half - 0.45, top, -2.1, half + 0.45, top + 0.45, 2.1, m.more);
  g.box(-half - 1, 4, 0.2, half + 1, 4.4, 5.2, WHITE, { bottom: true });
  for (const s of [-0.75, 0.75]) g.cylinder(s * half, -0.6, 4.6, 0.16, 4, 0.16, 8, SLATE, { cap: false });
  // The doors stand in a darker field.
  for (let i = -2; i < 2; i++)
    g.quad(
      [i * 1.8 + 0.1, 0.05, 1.62],
      [i * 1.8 + 1.7, 0.05, 1.62],
      [i * 1.8 + 1.7, 2.7, 1.62],
      [i * 1.8 + 0.1, 2.7, 1.62],
      SLATE,
    );
  g.box(-half, -1, 0, half, 0.04, 2.6, shade(ROOF, 0.9));
  g.reset();
  const spot = (a: number, b: number): { p: P3; n: P3 } => ({ p: [a, b, 1.55], n: [0, 0, 1] });
  y.panes.band(
    here,
    [spot(-half, 0), spot(half, 0)],
    [spot(-half, top - letters), spot(half, top - letters)],
    1,
    4,
    0,
    5,
    GLAZED,
  );
  signOn(g, { x: mx, y: foot + top - letters, z: mz, angle, out: 1.95 }, m.sign, half * 1.8, letters, m.ink);
}

const mall =
  (m: Mall): Builder =>
  (y, p) => {
    const foot = p.high + 0.1;
    const base = Math.min(5, (p.top - foot) * 0.45);
    y.stop(p);
    y.round(p.rings, p.low - 0.6, foot, 0, 1, BLANK, 3, SLATE);
    y.round(p.rings, foot, foot + base, 1, 2, 0, 5, GLAZED);
    y.round(p.rings, foot + base, p.top, 1, 1 + (m.floors ?? 1), m.style ?? BLANK, 5, m.skin);
    onWalls(y, p.rings, 1, (g, long) => {
      g.box(-long / 2, foot + base - 0.3, 0, long / 2, foot + base + 0.25, 0.4, shade(m.skin, 0.8), {
        bottom: true,
      });
      const n = Math.floor(long / 8.4);
      for (let i = 1; i < n; i++)
        g.box(
          -long / 2 + (i * long) / n - 0.3,
          foot - 0.5,
          0,
          -long / 2 + (i * long) / n + 0.3,
          foot + base,
          0.25,
          shade(m.skin, 0.92),
        );
    });
    cover(y, p, m, foot + base, p.top);
    y.round(p.rings, p.top, p.top + 1, 0, 1, BLANK, 3, m.cover === 'bands' ? m.more : shade(m.skin, 0.97));
    y.cap(p.rings, p.top + 0.35, ROOF);
    rooftop(y, p, p.top + 0.35, p.wide > 26);
    for (const d of m.doors) front(y, p, m, d, foot);
  };

/** The four towers by the bypass, higher than anything else in the country: white from the street to the crown. */
const cevahir: Builder = (y, p) => {
  const foot = p.high + 0.1;
  const c = rgb(0xeceae4);
  const dim = shade(c, 0.9);
  const glass = rgb(0x44596a);
  y.stop(p);
  y.round(p.rings, p.low - 0.6, foot, 0, 1, BLANK, 3, SLATE);
  y.round(p.rings, foot, foot + 9, 1, 3, 0, 4, GLAZED);
  y.round(p.rings, foot + 9, p.top, 3, 42, 2, p.house.mark + PANELS, c);
  onWalls(y, p.rings, 2.2, (g, long) => {
    const e = long / 2;
    g.box(-e, foot + 8.6, 0, e, foot + 9.6, 0.6, dim, { bottom: true });
    if (long < 11) return;
    const n = long > 30 ? 3 : long > 18 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n - 0.5) * long;
      const part = long / n / 2;
      // Each side comes forward in two steps, and dark glass runs up the middle.
      for (const s of [-1, 1]) {
        const [a, b, d] = [u + s * 1.5, u + s * Math.min(part - 0.6, 4.4), u + s * Math.min(part - 0.2, 5.2)];
        g.box(Math.min(a, b), foot + 9.6, 0, Math.max(a, b), p.top + 3.2, 1.3, c, { bottom: true });
        g.box(Math.min(b, d), foot + 9.6, 0, Math.max(b, d), p.top + 2, 0.6, dim, { bottom: true });
        for (let h = foot + 11; h < p.top; h += 3.05)
          g.box(Math.min(a, b) + 0.4, h, 1.2, Math.max(a, b) - 0.4, h + 1.35, 1.32, glass);
      }
      g.box(u - 1.5, foot + 9.6, 0, u + 1.5, p.top + 1.6, 0.8, glass, { bottom: true, top: c });
      for (let h = foot + 12.8; h < p.top; h += 3.05)
        g.box(u - 1.5, h - 0.1, 0.75, u + 1.5, h + 0.1, 0.9, dim, { bottom: true });
    }
  });
  y.round(p.rings, p.top, p.top + 1.4, 0, 1, BLANK, 3, c);
  y.cap(p.rings, p.top + 0.6, ROOF);
  // The crown: a white frame round what stands on the roof.
  const g = y.solid;
  g.at = frame(p.x, p.top, p.z, p.angle);
  const [l, w] = [p.long * 0.42, p.wide * 0.45];
  g.box(-l, 0, -w, l, 6, w, dim, { top: ROOF });
  g.box(-l - 1.2, 6, -w - 1.2, l + 1.2, 7.1, w + 1.2, c, { bottom: true });
  g.beam([0, 7.1, 0], [0, 17, 0], 0.18, rgb(0xd9d5cc));
  g.reset();
};

/** Porta Vlae: dark towers with white balconies that go right round them. */
const vlae: Builder = (y, p) => {
  const foot = p.high + 0.1;
  const dark = rgb(0x5d6166);
  const warm = rgb(0xb98a5e);
  y.stop(p);
  y.round(p.rings, p.low - 0.6, foot, 0, 1, BLANK, 3, SLATE);
  y.round(p.rings, foot, foot + 4.4, 1, 2, 0, 4, GLAZED);
  y.round(p.rings, foot + 4.4, p.top, 1, 20, 3, p.house.mark, dark);
  const step = (p.top - foot - 4.4) / 19;
  onWalls(y, p.rings, 3, (g, long, k) => {
    const e = long / 2;
    for (let f = 0; f <= 19; f++) {
      const h = foot + 4.4 + f * step;
      // Every few floors they change sides.
      const flip = (Math.floor(f / 3) + k) % 2 ? 1 : -1;
      const [u0, u1] = f === 19 ? [-e - 0.9, e + 0.9] : flip > 0 ? [-e * 0.3, e + 0.9] : [-e - 0.9, e * 0.3];
      g.box(u0, h - 0.28, 0, u1, h, 1.4, WHITE, { bottom: true });
      if (f === 19) continue;
      g.box(u0, h, 1.3, u1, h + 0.95, 1.4, (f + k) % 6 === 2 ? GLAZED : WHITE);
      for (const u of [u0 + 0.05, u1 - 0.05]) g.box(u - 0.05, h, 0, u + 0.05, h + 0.95, 1.35, WHITE);
      const s = flip > 0 ? -e * 0.65 : e * 0.65;
      g.box(s - e * 0.12, h, 0, s + e * 0.12, h + step - 0.28, 0.12, warm);
    }
  });
  y.cap(p.rings, p.top, ROOF);
  const g = y.solid;
  g.at = frame(p.x, p.top, p.z, p.angle);
  g.box(-p.long * 0.45, 0, -p.wide * 0.45, p.long * 0.45, 4, p.wide * 0.45, dark, { top: ROOF });
  g.reset();
  const { w } = walls(p.rings).reduce((a, w) => (w.long > a.w.long ? { w } : a), { w: walls(p.rings)[0]! });
  const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
  signOn(
    g,
    { x: (w.a[0] + w.b[0]) / 2, y: foot + 2.6, z: (w.a[1] + w.b[1]) / 2, angle, out: 0.12 },
    'ПОРТА ВЛАЕ',
    w.long * 0.8,
    1.8,
    WHITE,
  );
};

/** The green market: long roofs side by side, and all that grows in Skopje's fields under them. */
const market: Builder = (y, p) => {
  const g = y.solid;
  const [cos, sin] = [Math.cos(p.angle), Math.sin(p.angle)];
  const on = (u: number, v: number): boolean =>
    inside(p.rings, p.x + u * cos - v * sin, p.z + u * sin + v * cos);
  const FRUIT = [0xc8402f, 0xe0932e, 0x5f8f3a, 0xe3c33c, 0x7c3f5c, 0x86a94a].map(rgb);
  const green = rgb(0x4f8a63);
  g.at = frame(p.x, p.low, p.z, p.angle);
  for (let v = -p.wide + 5; v < p.wide - 3; v += 9.5)
    for (let u = -p.long + 4; u < p.long - 3; u += 7) {
      if (!on(u - 3.5, v - 4) || !on(u + 3.5, v - 4) || !on(u + 3.5, v + 4) || !on(u - 3.5, v + 4)) continue;
      const [a, b, lo, hi] = [u - 3.52, u + 3.52, 4.1, 5.7];
      for (const s of [1, -1]) {
        const q: P3[] = [
          [a, lo, s * 4.4 + v],
          [b, lo, s * 4.4 + v],
          [b, hi, v],
          [a, hi, v],
        ];
        const c = Math.round(u / 7) % 3 ? rgb(0xdfe4de) : green;
        if (s > 0) g.quad(q[0]!, q[1]!, q[2]!, q[3]!, c);
        else g.quad(q[1]!, q[0]!, q[3]!, q[2]!, c);
        if (s > 0) g.quad(q[1]!, q[0]!, q[3]!, q[2]!, shade(c, 0.6));
        else g.quad(q[0]!, q[1]!, q[2]!, q[3]!, shade(c, 0.6));
        g.cylinder(u - 3.3, -0.4, v + s * 4.1, 0.09, lo, 0.09, 6, green, { cap: false });
        // A table full of it on each side.
        g.box(u - 2.8, 0.55, v + s * 2 - 0.8, u + 2.8, 0.9, v + s * 2 + 0.8, rgb(0xa58a68), { bottom: true });
        for (let i = 0; i < 6; i++)
          g.box(
            u - 2.7 + i * 0.92,
            0.9,
            v + s * 2 - 0.65,
            u - 1.9 + i * 0.92,
            1.12,
            v + s * 2 + 0.65,
            FRUIT[((i * 5 + Math.round(u + v)) % 6) & 7] ?? FRUIT[0]!,
          );
      }
    }
  g.reset();
};

const RED = rgb(0xc62f2c);

/** By the number of the landmark, see `whole.py` of the tools. */
export const MALLS: Partial<Record<number, Builder>> = {
  19: cevahir,
  20: cevahir,
  21: cevahir,
  22: cevahir,
  63: mall({
    skin: rgb(0xefeee9),
    more: rgb(0xb28a52),
    cover: 'fins',
    sign: 'EAST GATE MALL',
    ink: rgb(0xf4e6c8),
    board: rgb(0x3b3f46),
    wide: 34,
    doors: [
      [1560, 30],
      [1450, -90],
      [1700, -160],
      [1722, -70],
    ],
  }),
  64: mall({
    skin: rgb(0xd9d8d3),
    more: rgb(0xc4502f),
    cover: 'panels',
    sign: 'SKOPJE CITY MALL',
    ink: WHITE,
    board: rgb(0xb8402c),
    wide: 34,
    doors: [
      [-3440, -750],
      [-3515, -830],
      [-3365, -800],
    ],
  }),
  65: mall({
    skin: rgb(0xe9e6de),
    more: rgb(0xd98a2b),
    cover: 'panels',
    sign: 'RAMSTORE',
    ink: WHITE,
    board: RED,
    wide: 26,
    doors: [
      [-560, 540],
      [-470, 560],
      [-420, 640],
    ],
  }),
  66: mall({
    skin: rgb(0xe8dfca),
    more: RED,
    cover: 'bands',
    style: 3,
    floors: 3,
    sign: 'VERO CENTER',
    ink: WHITE,
    board: RED,
    wide: 26,
    doors: [
      [660, 395],
      [760, 440],
      [640, 470],
    ],
  }),
  67: mall({
    skin: rgb(0x6f8fa2),
    more: rgb(0xc9dbe2),
    cover: 'facets',
    style: 0,
    floors: 4,
    sign: 'DIAMOND MALL',
    ink: WHITE,
    board: rgb(0x23303b),
    wide: 26,
    doors: [
      [-420, 660],
      [-250, 720],
      [-330, 700],
    ],
  }),
  68: mall({
    skin: rgb(0xeae4d8),
    more: rgb(0x8d5a44),
    cover: 'panels',
    sign: 'CEVAHIR MALL',
    ink: WHITE,
    board: rgb(0x9c2f2a),
    wide: 26,
    doors: [
      [2700, 1895],
      [2790, 1920],
      [2650, 1945],
    ],
  }),
  69: mall({
    skin: rgb(0xd6cfc0),
    more: rgb(0x4f7f9f),
    cover: 'bands',
    sign: 'ТЦ ЛИСИЧЕ',
    ink: WHITE,
    board: rgb(0x3f6d94),
    doors: [
      [3240, 2415],
      [3200, 2560],
      [3290, 2500],
    ],
  }),
  70: mall({
    skin: rgb(0xd8d5ce),
    more: rgb(0x8a3f38),
    cover: 'bands',
    style: 0,
    floors: 7,
    sign: 'CAPITOL MALL',
    ink: WHITE,
    board: rgb(0x7c2f2c),
    doors: [
      [2735, 1265],
      [2790, 1215],
    ],
  }),
  71: mall({
    skin: rgb(0xe3dccb),
    more: rgb(0xb5583a),
    cover: 'bands',
    style: 3,
    sign: 'ТЦ БИСЕР',
    ink: CREAM,
    board: rgb(0x9c4a33),
    wide: 16,
    doors: [
      [2650, 1370],
      [2720, 1320],
    ],
  }),
  72: mall({
    skin: rgb(0xb9b3a8),
    more: rgb(0x8f887d),
    cover: 'bands',
    style: 3,
    floors: 2,
    sign: 'ТЦ МАВРОВКА',
    ink: CREAM,
    board: rgb(0x5a5f63),
    wide: 18,
    doors: [
      [510, -215],
      [570, -260],
    ],
  }),
  73: mall({
    skin: rgb(0xe6e1d6),
    more: rgb(0x3f7d5c),
    cover: 'bands',
    style: 3,
    floors: 2,
    sign: 'БУЊАКОВЕЦ',
    ink: WHITE,
    board: rgb(0x2f6d50),
    wide: 18,
    doors: [
      [-1060, -215],
      [-1060, -180],
    ],
  }),
  74: mall({
    skin: WHITE,
    more: rgb(0x24262a),
    cover: 'zebra',
    sign: 'ZEBRA',
    ink: rgb(0x24262a),
    board: WHITE,
    wide: 16,
    doors: [
      [-1135, 495],
      [-1120, 445],
    ],
  }),
  75: market,
  78: vlae,
  79: vlae,
  80: vlae,
  83: mall({
    skin: rgb(0xcfc8ba),
    more: rgb(0xa5533c),
    cover: 'bands',
    style: 3,
    floors: 2,
    sign: 'ТЦ СКОПЈАНКА',
    ink: WHITE,
    board: rgb(0x9c4a33),
    wide: 18,
    doors: [
      [1420, 905],
      [1465, 860],
    ],
  }),
  84: mall({
    skin: rgb(0xe9e6de),
    more: rgb(0xd98a2b),
    cover: 'panels',
    sign: 'RAMSTORE',
    ink: WHITE,
    board: RED,
    doors: [
      [200, -2070],
      [230, -2110],
    ],
  }),
  85: mall({
    skin: rgb(0xe8dfca),
    more: RED,
    cover: 'panels',
    sign: 'VERO',
    ink: WHITE,
    board: RED,
    doors: [
      [-2350, 40],
      [-2310, 5],
    ],
  }),
  86: mall({
    skin: rgb(0xd9d2c4),
    more: rgb(0x6f8f9c),
    cover: 'bands',
    style: 0,
    floors: 2,
    sign: 'BEVERLY HILLS',
    ink: WHITE,
    board: rgb(0x3b4a55),
    wide: 18,
    doors: [
      [-1370, 385],
      [-1425, 370],
    ],
  }),
};
