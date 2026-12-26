/**
 * Three that everybody knows, away from the middle: the Catholic cathedral with its roof like a tent, the hotel by the
 * road in Aerodrom, and the tall house at the corner in Kisela Voda that is as pointed as a flat iron.
 */
import { BLANK, PLAIN, SHOPS } from '../render/city/facade';
import { frame, type P3, rgb, shade } from '../render/geo';
import { type Builder, from, mass, onWalls, rect, type Spot, stop } from './masonry';
import { shelf, walls } from './raise';
import { signOn } from './signs';

const WHITE = rgb(0xe6e4dc);
const SLIT = rgb(0x3d4549);
const COPPER = rgb(0x4d5a55);
const CREAM = rgb(0xe9e1c8);
const SLATE = rgb(0x6a6c69);
const AQUA = rgb(0x86aeb4);
const NIGHT = rgb(0x34383c);
const SAND = rgb(0xdccfb4);
const BROWN = rgb(0xa08a6a);
const PANE = rgb(0x5f7480);

/** The Cathedral of the Sacred Heart of Jesus. Its ridge hangs from a high end to a lower one, like a tent. */
const cathedral: Builder = (y, p) => {
  const g = y.solid;
  // Along the ridge, to where it is highest.
  const o: Spot = { x: p.x, z: p.z, angle: -0.351 };
  const ground = p.high + 0.05;
  const [L, W, eave] = [15.4, 14.6, 8.6];
  const ridge = (u: number): number => {
    const t = (u + 3.5) / (L + (u > -3.5 ? 3.5 : -3.5));
    return 11.2 + (u > -3.5 ? 8.2 : 3.4) * Math.abs(t) ** 1.7;
  };
  const roof = (u: number, v: number): P3 => [
    u,
    eave + (ridge(u) - eave) * Math.max(0, 1 - Math.abs(v) / W) ** 2.3,
    v,
  ];
  y.stop(p, ground + eave);
  y.round(p.rings, p.low - 1, ground + eave + 0.2, 0, 1, BLANK, 3, WHITE);
  onWalls(y, p.rings, 3, (s, long) => {
    // White slabs on end, with a slit of glass between every two.
    const n = Math.max(2, Math.round(long / 2.3));
    for (let i = 0; i < n; i++) {
      const u = -long / 2 + ((i + 0.5) * long) / n;
      const half = long / n / 2;
      s.quad(
        [u + half - 0.24, ground + 0.5, 0.03],
        [u + half + 0.02, ground + 0.5, 0.03],
        [u + half + 0.02, ground + eave - 0.5, 0.03],
        [u + half - 0.24, ground + eave - 0.5, 0.03],
        SLIT,
      );
      shelf(s, u - half + 0.04, ground - 0.6, u + half - 0.26, ground + eave - 0.2, 0.3, shade(WHITE, 1.03));
    }
  });
  g.at = frame(o.x, ground, o.z, o.angle);
  const [nu, nv] = [12, 14];
  const U = (i: number): number => -L + (i * 2 * L) / nu;
  const V = (j: number): number => -W + (j * 2 * W) / nv;
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const [a, b, c, d] = [
        roof(U(i), V(j + 1)),
        roof(U(i + 1), V(j + 1)),
        roof(U(i + 1), V(j)),
        roof(U(i), V(j)),
      ];
      g.quad(a, b, c, d, shade(COPPER, j % 2 ? 1 : 0.95));
      // The ceiling, where it stands out over the walls.
      if (i === 0 || i === nu - 1 || j === 0 || j === nv - 1) g.quad(d, c, b, a, shade(WHITE, 0.6));
    }
  // The ends are closed below the roof, and have a white edge that goes up with it.
  const lift = ([a, h, b]: P3, by: number): P3 => [a, h + by, b];
  for (const s of [1, -1]) {
    const e = s * (L - 0.5);
    for (let j = 0; j < nv; j++) {
      const [v0, v1] = s > 0 ? [V(j + 1), V(j)] : [V(j), V(j + 1)];
      const [a, b] = [roof(e, v0), roof(e, v1)];
      g.quad([e, eave - 0.4, v0], [e, eave - 0.4, v1], b, a, shade(WHITE, 0.92));
      const [c, d] = [roof(s * L, v0), roof(s * L, v1)];
      const out = ([, h, v]: P3): P3 => [s * (L + 0.05), h, v];
      g.quad(lift(out(c), -0.55), lift(out(d), -0.55), lift(out(d), 0.3), lift(out(c), 0.3), WHITE);
      g.quad(lift(out(c), 0.3), lift(out(d), 0.3), lift(d, 0.02), lift(c, 0.02), WHITE);
      const [q, r] = [roof(s * (L - 1), v0), roof(s * (L - 1), v1)];
      g.quad(lift(out(c), 0.3), lift(out(d), 0.3), lift(r, 0.05), lift(q, 0.05), shade(WHITE, 1.02));
    }
    // Two fins from the ground to the very top, and glass between them.
    const top = ridge(s * L) + 0.7;
    const [x0, x1] = [Math.min(e, e + s * 1.5), Math.max(e, e + s * 1.5)];
    for (const v of [-0.95, 0.45]) g.box(x0, -0.6, v, x1, top, v + 0.5, WHITE);
    g.box(x0, 3.4, -0.45, x1 - 0.5 * +(s > 0), top - 0.8, 0.45, SLIT);
    g.box(s * L - 0.2 * s, 3.1, -3.2, s * (L + 3.1), 3.45, 3.2, shade(WHITE, 0.95));
  }
  for (const s of [1, -1]) {
    const [a, b]: [P3, P3] = [
      [-L * s, eave, W * s],
      [L * s, eave, W * s],
    ];
    const out = (q: P3, by: number): P3 => [q[0], q[1] + by, q[2] + 0.12 * s];
    g.quad(out(a, -0.5), out(b, -0.5), out(b, 0.22), out(a, 0.22), WHITE);
    g.quad(
      out(a, 0.22),
      out(b, 0.22),
      [b[0], eave + 0.1, b[2] - 1.1 * s],
      [a[0], eave + 0.1, a[2] - 1.1 * s],
      WHITE,
    );
  }
  g.reset();
  const [hx, hz] = from(o, L + 0.6, 0);
  y.cross(hx, ground + ridge(L) + 0.6, hz, 2.2, o.angle + Math.PI / 2, NIGHT);

  // The tower for the bells stands by itself, on the side of the boulevard.
  const [tx, tz] = from(o, -15.5, 17.4);
  const t: Spot = { x: tx, z: tz, angle: o.angle };
  stop(y, t, -1.7, -1.3, 1.7, 1.3, p.low - 2, ground + 20);
  g.at = frame(tx, ground, tz, t.angle);
  const half = 1.15;
  for (const s of [1, -1]) {
    const [a, b] = [Math.min(s * 0.55, s * half), Math.max(s * 0.55, s * half)];
    g.box(a, -1, -half, b, s > 0 ? 25.6 : 22.8, half, WHITE);
    // The foot stands wide.
    const f = s * half;
    const w = s * (half + 0.75);
    for (const v of [half, -half]) {
      const q: P3[] = [
        [f, -0.6, v],
        [w, -0.6, v],
        [f, 4.6, v],
      ];
      g.tri(q[0]!, v > 0 === s > 0 ? q[1]! : q[2]!, v > 0 === s > 0 ? q[2]! : q[1]!, WHITE);
    }
    const out: P3[] = [
      [w, -0.6, half],
      [w, -0.6, -half],
      [f, 4.6, -half],
      [f, 4.6, half],
    ];
    if (s > 0) g.quad(out[0]!, out[1]!, out[2]!, out[3]!, WHITE);
    else g.quad(out[1]!, out[0]!, out[3]!, out[2]!, WHITE);
  }
  // Dark between the two halves, with a landing at every storey.
  g.box(-0.55, 3.2, -half + 0.35, 0.55, 18.4, half - 0.35, SLIT);
  for (let h = 3.2; h < 22.8; h += 2.6) g.box(-0.6, h, -half - 0.02, 0.6, h + 0.95, half + 0.02, WHITE);
  g.box(-half - 0.55, 20.9, -half - 0.1, -half, 23.2, half + 0.1, shade(WHITE, 0.97));
  g.box(half, 18.6, -half - 0.1, half + 0.55, 21.2, half + 0.1, shade(WHITE, 0.97));
  g.reset();
  const [cx, cz] = from(t, 0.85, 0);
  y.cross(cx, ground + 25.6, cz, 2.6, t.angle, NIGHT);
};

/** The hotel: two ends in cream with fine lines all the way down, glass between them, and a roof of grey metal. */
const hotel: Builder = (y, p) => {
  const ground = p.high + 0.05;
  const [F, n] = [3.25, 5];
  const first = ground + 4.7;
  const top = first + n * F;
  y.stop(p, top);
  y.round(p.rings, p.low - 1, first, 1, 2, SHOPS, 9, CREAM);
  y.round(p.rings, first, top, 1, 1 + n, 1, PLAIN + 4, CREAM);
  if (!y.sloped(p.rings, top, 1.35, SLATE)) mass(y, p.rings, top, top + 3, SLATE);
  onWalls(y, p.rings, 6, (g, long) => {
    g.box(-long / 2, top - 0.25, 0, long / 2, top + 0.15, 0.7, shade(CREAM, 0.98));
    if (long < 55) {
      shelf(g, -long / 2, first - 0.55, long / 2, first, 0.9, CREAM);
      for (let u = -long / 2 + 2; u < long / 2; u += 3.6)
        shelf(g, u - 0.22, ground - 0.6, u + 0.22, top - 0.3, 0.16, shade(CREAM, 0.97));
      return;
    }
    const end = long * 0.29;
    const deep = 2.2;
    for (const s of [1, -1]) {
      const [a, b] = [
        Math.min((s * long) / 2, s * (long / 2 - end)),
        Math.max((s * long) / 2, s * (long / 2 - end)),
      ];
      g.box(a, first, 0, b, top, deep, CREAM);
      for (let u = a + 0.45; u < b; u += 0.62)
        shelf(g, u - 0.05, first + 0.2, u + 0.05, top - 0.3, deep + 0.05, shade(CREAM, 0.9));
      // A row of windows up both edges, and none between them.
      for (const u of [a + 2.3, b - 2.3])
        for (let f = 0; f < n; f++) {
          const h = first + f * F;
          shelf(g, u - 0.9, h + 0.3, u + 0.9, h + F - 0.3, deep + 0.08, BROWN);
          shelf(g, u - 0.72, h + 0.75, u + 0.72, h + F - 0.55, deep + 0.11, AQUA);
        }
      g.box(a - 0.4, top - 0.25, 0, b + 0.4, top + 0.2, deep + 0.7, shade(CREAM, 0.98));
      // The roof of each end, steep, with two dormers, and the machines on it in a dark box.
      const [r0, r1] = [top + 0.2, top + 3.6];
      const [i, k] = [1.5, 1.6];
      g.quad([a, r0, deep + 0.3], [b, r0, deep + 0.3], [b - i, r1, deep - k], [a + i, r1, deep - k], SLATE);
      g.quad([b, r0, deep + 0.3], [b, r0, -4], [b - i, r1, -4], [b - i, r1, deep - k], SLATE);
      g.quad([a, r0, -4], [a, r0, deep + 0.3], [a + i, r1, deep - k], [a + i, r1, -4], SLATE);
      g.quad(
        [a + i, r1, deep - k],
        [b - i, r1, deep - k],
        [b - i, r1, -9],
        [a + i, r1, -9],
        shade(SLATE, 0.9),
      );
      for (const u of [a + 2.3, b - 2.3]) {
        g.box(u - 0.95, r0 + 0.2, -1, u + 0.95, r0 + 2.5, deep + 0.1, shade(SLATE, 0.8));
        shelf(g, u - 0.7, r0 + 0.5, u + 0.7, r0 + 2.2, deep + 0.13, CREAM, AQUA, AQUA);
      }
      g.box((a + b) / 2 - 5, r1, -8.5, (a + b) / 2 + 5, r1 + 2.3, -2, NIGHT);
    }
    const mid = long / 2 - end;
    for (let f = 0; f < n; f++) {
      const h = first + f * F;
      shelf(g, -mid, h + 0.75, mid, h + F - 0.35, 0.05, AQUA);
      const bays = 8;
      for (let i = 0; i <= bays; i++) {
        const u = -mid + (i * 2 * mid) / bays;
        shelf(g, u - 0.36, h, u + 0.36, h + F, 0.3, CREAM);
        if (i < bays)
          shelf(g, u + mid / bays - 0.06, h + 0.75, u + mid / bays + 0.06, h + F - 0.35, 0.1, CREAM);
      }
    }
    // Glass on the ground, behind pillars that carry a ledge all along.
    g.box(-long / 2 - 1.2, first - 0.75, 0, long / 2 + 5.5, first - 0.1, 3.4, CREAM);
    for (let i = 0; i <= 16; i++) {
      const u = -long / 2 + 0.4 + (i * (long - 0.8)) / 16;
      g.box(u - 0.4, ground - 0.8, 2.3, u + 0.4, first - 0.75, 3.1, CREAM);
    }
    g.box(-long / 2 + 1, first - 0.95, 3.4, -long / 2 + 14, first - 0.35, 9, CREAM);
    for (const u of [-long / 2 + 1.6, -long / 2 + 13.4])
      g.box(u - 0.5, ground - 0.8, 7.9, u + 0.5, first - 0.95, 8.7, CREAM);
  });
  // The name, over the way in.
  const w = walls(p.rings).find((q) => q.long > 55);
  if (!w) return;
  const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
  const front: Spot = { x: (w.a[0] + w.b[0]) / 2, z: (w.a[1] + w.b[1]) / 2, angle };
  const [x, z] = from(front, -w.long / 2 + 7.5, 9);
  signOn(y.solid, { x, y: first - 0.3, z, angle, out: 0.1 }, 'DOUBLETREE BY HILTON', 11, 0.9, NIGHT);
};

/** Eighteen storeys in sand and brown, round at the corners, on two of glass with a wide ledge between them. */
const iron: Builder = (y, p) => {
  const ground = p.high + 0.05;
  const [F, n] = [3.05, 15];
  const [shop, second] = [ground + 4.8, ground + 8.6];
  const top = second + n * F;
  y.stop(p, top);
  y.round(p.rings, p.low - 1, shop, 1, 2, SHOPS, 4, SAND);
  y.round(p.rings, shop, second, 1, 2, SHOPS, 12, BROWN);
  y.round(p.rings, second, top, 1, 1 + n, 2, PLAIN + 7, SAND);
  mass(y, p.rings, top, top + 1.1, SAND, { roof: shade(SAND, 0.8), rim: 0.6 });
  const ledges: readonly (readonly [number, number, number])[] = [
    [shop - 0.55, 0.75, 2.1],
    [second - 0.45, 0.5, 0.9],
    [second + 3 * F - 0.25, 0.4, 0.45],
    [second + 12 * F - 0.25, 0.5, 0.7],
    [top - 0.1, 0.55, 1],
  ];
  onWalls(y, p.rings, 1, (g, long) => {
    for (const [h, high, out] of ledges)
      g.box(-long / 2 - out * 0.35, h, 0, long / 2 + out * 0.35, h + high, out, BROWN, {
        bottom: true,
      });
    if (long < 10) {
      // At the corners is glass from side to side, and brown under it.
      const w = long / 2 - 0.3;
      for (let f = 0; f < n; f++) {
        const h = second + f * F;
        shelf(g, -w, h + 0.1, w, h + 0.85, 0.12, SAND);
        shelf(g, -w, h + 0.85, w, h + F - 0.35, 0.06, PANE);
      }
      for (const u of [-w - 0.2, w - 0.1]) shelf(g, u, second, u + 0.4, top, 0.34, SAND);
      return;
    }
    const bays = Math.round(long / 3.3);
    const wide = long / bays;
    for (let i = 0; i < bays; i++) {
      const a = -long / 2 + i * wide;
      shelf(g, a - 0.3, shop, a + 0.3, second, 0.35, BROWN);
      shelf(g, a - 0.34, ground - 0.6, a + 0.34, shop, 0.3, SAND);
      // Strips of brown up the wall, and between them windows and loggias by turns.
      shelf(g, a - 0.26, second, a + 0.26, top, 0.28, i % 2 ? SAND : BROWN);
      const [b, c] = [a + 0.42, a + wide - 0.42];
      for (let f = 0; f < n; f++) {
        const h = second + f * F;
        if (i % 2) {
          shelf(g, b, h + 0.15, c, h + F - 0.2, 0.05, shade(PANE, 0.55));
          shelf(g, b, h, c, h + 0.98, 0.42, SAND, shade(SAND, 0.95), shade(SAND, 0.92));
        } else {
          shelf(g, b + 0.15, h + 0.45, c - 0.15, h + F - 0.35, 0.06, PANE);
          shelf(g, b + 0.15, h + 0.35, c - 0.15, h + 0.5, 0.2, SAND);
        }
      }
    }
  });
  // The clock on its post, before the longest front.
  const g = y.solid;
  const [kx, kz] = [404, 1303];
  g.cylinder(kx, ground - 0.5, kz, 0.16, ground + 3.6, 0.1, 8, NIGHT, { cap: false });
  g.at = frame(kx, ground + 4.2, kz, 1.15);
  g.box(-0.62, -0.62, -0.16, 0.62, 0.62, 0.16, NIGHT);
  g.box(-0.48, -0.48, -0.18, 0.48, 0.48, 0.18, rgb(0xf4f1e6));
  g.reset();
  y.cap(rect({ x: p.x, z: p.z, angle: p.angle }, -5, -4, 5, 4), top + 4, shade(SAND, 0.8));
  y.round(rect({ x: p.x, z: p.z, angle: p.angle }, -5, -4, 5, 4), top + 1, top + 4, 0, 1, BLANK, 3, SAND);
};

export const AFAR: Partial<Record<number, Builder>> = { 98: cathedral, 99: hotel, 100: iron };
