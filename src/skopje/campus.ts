/**
 * The halls of residence "Goce Delčev" by Georgi Konstantinovski: four towers of ribbed concrete that stand like the
 * arms of a mill about a yard. Each has a round shaft with balconies at its far end, and a blade of a wall at the near.
 */
import { BLANK } from '../render/city/facade';
import { type GeoBuilder, type P3, rgb, shade } from '../render/geo';
import { type Builder, from, mass, onWalls, rect, round, type Spot, within } from './masonry';
import { type Plot, shelf, type Yard } from './raise';

const CONCRETE = rgb(0xb2a898);
const RIB = shade(CONCRETE, 0.9);
const DEEP = rgb(0x4a453d);
const PANE = rgb(0x6d8290);
const WHITE = rgb(0xd9d8d0);
const EAVE = rgb(0x6b3a2f);
const TAR = rgb(0x77736b);

const F = 2.85;
/** What the four stand about. */
const YARD = [-3565, -238] as const;

/** Window over window between strips of concrete that fold in and out, and dark slots between those. */
function bays(g: GeoBuilder, a: number, b: number, y0: number, floors: number): void {
  const n = Math.max(2, Math.round((b - a) / 4.1));
  const wide = (b - a) / n;
  const top = y0 + floors * F;
  for (let i = 0; i < n; i++) {
    const u = a + i * wide;
    const out = i % 2 ? 1.25 : 0.8;
    const [l, r] = [u + wide * 0.1, u + wide * 0.8];
    g.box(l, y0 - 1.2, 0, r, top, out, CONCRETE);
    for (let f = 0; f < floors; f++) {
      const h = y0 + f * F;
      shelf(g, l + 0.42, h + 0.92, r - 0.42, h + F - 0.32, out + 0.04, WHITE);
      shelf(g, l + 0.52, h + 1, r - 0.52, h + F - 0.4, out + 0.07, PANE);
      // The narrow window in the slot beside it.
      shelf(g, r + 0.12, h + 0.8, u + wide * 1.08 - 0.12, h + F - 0.35, 0.06, shade(PANE, 0.7));
      // Ribs under the window.
      for (let k = 0; k < 4; k++) {
        const x = l + 0.5 + (k * (r - l - 1.1)) / 3;
        shelf(g, x, h + 0.12, x + 0.1, h + 0.8, out + 0.05, RIB);
      }
    }
  }
}

/** Lines round a shaft where one storey was poured on the last. */
function joints(y: Yard, ring: Plot['rings'], y0: number, y1: number): void {
  for (let h = y0; h < y1; h += F) y.round(ring, h, h + 0.09, 0, 1, BLANK, 3, shade(CONCRETE, 0.78));
}

const tower: Builder = (y, p) => {
  const near = Math.cos(p.angle) * (YARD[0] - p.x) + Math.sin(p.angle) * (YARD[1] - p.z) > 0;
  const o: Spot = { x: p.x, z: p.z, angle: p.angle + (near ? 0 : Math.PI) };
  const [L, W] = [p.long, p.wide];
  const ground = p.high + 0.05;
  const n = 15;
  const first = ground + 0.9;
  const top = first + n * F;
  y.stop(p, top);
  mass(y, rect(o, -L + 0.8, -W + 1, L - 2.4, W - 1), p.low - 1, top, DEEP, { roof: TAR, rim: 0.3 });

  for (const s of [1, -1]) {
    const [x, z] = from(o, 0, s * (W - 1));
    within(y, { x, z, angle: o.angle + (s > 0 ? 0 : Math.PI) }, 0, (g) => {
      const ends = [s * (s > 0 ? -L + 8.4 : -L + 1.2), s * (L - 4.4)];
      const [a, b] = [Math.min(...ends), Math.max(...ends)];
      bays(g, a, b, first, n - 2);
      // The two storeys at the top go straight across.
      const h = first + (n - 2) * F;
      g.box(a, h, 0, b, top + 0.6, 1.3, CONCRETE, { bottom: true });
      const m = Math.round((b - a) / 2.05);
      for (let f = 0; f < 2; f++)
        for (let i = 0; i < m; i++) {
          const u = a + ((i + 0.5) * (b - a)) / m;
          const small = i % 3 === 2;
          const [q, lo, hi] = small ? [0.3, 1.35, 1.8] : [0.78, 0.95, F - 0.45];
          shelf(g, u - q, h + f * F + lo, u + q, h + f * F + hi, 1.34, small ? DEEP : PANE);
        }
      // Glass all the way up behind the blade, where the stairs are.
      const [c, d] = s > 0 ? [L - 4.2, L - 2.6] : [-L + 2.6, -L + 4.2];
      g.box(c, ground, 0, d, top + 3.4, 1.7, shade(PANE, 0.62), { top: CONCRETE });
      for (let f = 0; f < n + 1; f++) shelf(g, c, first + f * F - 0.1, d, first + f * F + 0.12, 1.78, WHITE);
    });
  }

  // The shaft, and beside it the end with a balcony on every floor.
  const shaft = round(o, -L + 4.4, W - 4.1, 5.1, 12, Math.PI / 12);
  mass(y, shaft, p.low - 1, top + 4.2, CONCRETE, { roof: TAR, rim: 0.2 });
  joints(y, round(o, -L + 4.4, W - 4.1, 5.15, 12, Math.PI / 12), first, top + 4);
  mass(y, rect(o, -L, -W + 0.2, -L + 3.4, 1), p.low - 1, top + 1.4, CONCRETE, { roof: TAR, rim: 0.2 });
  const [ex, ez] = from(o, -L, -W + 2.6);
  within(y, { x: ex, z: ez, angle: o.angle + Math.PI / 2 }, 0, (g) => {
    for (let f = 0; f < n; f++) {
      const h = first + f * F;
      shelf(g, -1.9, h, 1.9, h + F, 0.04, DEEP);
      shelf(g, -2.1, h - 0.1, 2.1, h + 1.15, f % 2 ? 1.5 : 1.9, CONCRETE, shade(CONCRETE, 0.8));
    }
  });

  // The blade, wider than the house and higher.
  const blade = rect(o, L - 2.6, -W - 1.4, L, W + 1.4);
  mass(y, blade, p.low - 1, top + 4.8, CONCRETE, { roof: TAR, rim: 0.2 });
  const [bx, bz] = from(o, L, 0);
  y.block(...from(o, L - 1.3, 0), 1.3, W + 1.4, o.angle, p.low - 3, top + 4.8);
  within(y, { x: bx, z: bz, angle: o.angle - Math.PI / 2 }, 0, (g) => {
    for (let f = 0; f <= n; f++)
      shelf(g, -W - 1.4, first + f * F, W + 1.4, first + f * F + 0.08, 0.03, shade(CONCRETE, 0.78));
    // A box with two long balconies near the top, and little windows by fours below it.
    const h = first + 11.6 * F;
    g.box(-2.6, h, 0, 2.6, h + 5.6, 1.5, CONCRETE, { bottom: true });
    for (const k of [0, 1]) shelf(g, -2.25, h + 1.1 + k * 2.6, 2.25, h + 2.3 + k * 2.6, 1.54, DEEP);
    for (let f = 5; f < 11; f++)
      for (const u of [-0.5, 0.5])
        for (const v of [0.5, 1.3])
          shelf(g, u - 0.26, first + f * F + v, u + 0.26, first + f * F + v + 0.55, 0.05, DEEP);
  });

  // Masts on the shaft and the blade.
  within(y, o, 0, (g) => {
    for (const [u, v, h] of [
      [-L + 3.4, W - 5, 5],
      [-L + 6, W - 3, 3.4],
      [L - 1.2, 1, 4.2],
    ] as const) {
      const a: P3 = [u, top + 4, v];
      g.beam(a, [u, top + 4.6 + h, v], 0.06, DEEP);
      for (const k of [-0.35, 0.35])
        g.box(u + k - 0.12, top + 3 + h, v - 0.1, u + k + 0.12, top + 4.6 + h, v + 0.1, WHITE);
    }
  });
};

/** The low houses between the towers, with their roof of red-brown metal, and the bridge up in the air. */
const link: Builder = (y, p) => {
  const ground = p.high + 0.05;
  const n = p.long > 12 ? 5 : 6;
  const top = ground + 0.9 + n * F;
  y.stop(p, top);
  mass(y, p.rings, p.low - 1, top, DEEP, { roof: EAVE, rim: 0.1 });
  onWalls(y, p.rings, 6, (g, long) => {
    if (long > 11) bays(g, -long / 2 + 0.3, long / 2 - 0.3, ground + 0.9, n);
    else shelf(g, -long / 2, p.low - 1, long / 2, top, 0.3, CONCRETE);
    g.box(-long / 2 - 1, top, -1, long / 2 + 1, top + 0.45, 1.7, EAVE, { bottom: true });
  });
  if (n > 5) return;
  // Over to the tower on the far side of the yard, with windows that lean.
  const [a, b] = [
    [-3561, -234],
    [-3563.6, -253.5],
  ] as const;
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const s: Spot = { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  within(y, s, ground + 10.6, (g) => {
    g.box(-long / 2, 0, -1.1, long / 2, 3, 1.1, CONCRETE, { bottom: true });
    for (let i = 0; i < 6; i++) {
      const u = -long / 2 + ((i + 0.5) * long) / 6;
      for (const v of [1, -1]) {
        g.box(u - 1.25, 0.9, v > 0 ? 1.1 : -1.5, u + 1.25, 2.7, v > 0 ? 1.5 : -1.1, CONCRETE, {
          bottom: true,
        });
        g.box(u - 1.05, 1.1, v > 0 ? 1.1 : -1.54, u + 1.05, 2.5, v > 0 ? 1.54 : -1.1, DEEP, { bottom: true });
      }
    }
  });
};

/** The hall with the canteen: one high storey of ribbed concrete, hardly any windows. */
const hall: Builder = (y, p) => {
  const top = p.high + 6;
  y.stop(p, top);
  mass(y, p.rings, p.low - 1, top, CONCRETE, { roof: TAR, rim: 0.6 });
  onWalls(y, p.rings, 2, (g, long, k) => {
    for (let u = -long / 2 + 0.3; u < long / 2; u += 0.75) shelf(g, u, p.low - 1, u + 0.13, top, 0.07, RIB);
    if (long > 9 && k % 2 === 0) {
      shelf(g, -2.2, p.high + 0.5, 2.2, p.high + 4.4, 0.12, DEEP);
      for (const u of [-0.8, 0.7]) shelf(g, u, p.high + 0.5, u + 0.1, p.high + 4.4, 0.16, WHITE);
    }
  });
};

/** The low wall of ribbed concrete along the boulevard, with a way in between. */
export function wall(y: Yard): void {
  for (const [ax, az, bx, bz] of [
    [-3637, -168.5, -3558, -154.6],
    [-3544, -152.2, -3488, -142],
  ] as const) {
    const long = Math.hypot(bx - ax, bz - az);
    const n = Math.round(long / 6);
    const angle = Math.atan2(bz - az, bx - ax);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const s: Spot = { x: ax + (bx - ax) * t, z: az + (bz - az) * t, angle };
      const h = y.lie.height(s.x, s.z);
      within(y, s, h, (g) => {
        const half = long / n / 2;
        g.box(-half, -1, -0.15, half, 1.25, 0.15, RIB);
        for (let u = -half; u < half; u += 0.5) g.box(u, -1, -0.21, u + 0.24, 1.25, 0.21, CONCRETE);
      });
      y.block(s.x, s.z, long / n / 2, 0.2, angle, h - 1, h + 1.25, false);
    }
  }
}

export const CAMPUS: Partial<Record<number, Builder>> = { 101: tower, 102: link, 103: hall };
