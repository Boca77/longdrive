/**
 * Third Macedonian Brigade boulevard in Aerodrom, round where it meets Serbia boulevard: the golden cross of 51 metres,
 * Pabau in its low brown house, the shelters of the buses before it, and the little engine by the old railway. All of
 * it after photographs taken from the street; what is only seen from there is measured by eye.
 */
import { type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { barrel, curb, disc, hedge, rod, set, soft } from './kit';
import { type Builder, from, mass, round, shape, type Spot, stop, within } from './masonry';
import type { Monument } from './monuments';
import { shelf, walls, type Yard } from './raise';
import { signOn } from './signs';

const deg = Math.PI / 180;

const GOLD = rgb(0xd6b04e);
const BRASS = rgb(0xbd9540);
const IVORY = rgb(0xe9dfc4);
const OCHRE = rgb(0xcf9c55);
const MAUVE = rgb(0x7d675f);
const TEAL = rgb(0x24393d);
const FRAME = rgb(0xd8d9d6);
const PILLAR = rgb(0xb9b2ab);
const SMOKE = rgb(0x4b4a4c);
const RIB = rgb(0xe6e6e2);
const IRON = rgb(0x26272a);
const CONCRETE = rgb(0xbdb5a6);

// --- The golden cross -----------------------------------------------------------------------

/** Half the width of its shaft and arms, which have eight sides, and where the arms leave the shaft. */
const [TUBE, ARMS, SPAN, HIGH, FOOT] = [2.9, 38, 15.5, 51, 5.7] as const;

/** Eight corners of a tube about its own middle, across and deep. */
const EIGHT = Array.from({ length: 8 }, (_, i): [number, number] => {
  const a = (i + 0.5) * 45 * deg;
  return [(Math.cos(a) * TUBE) / Math.cos(22.5 * deg), (Math.sin(a) * TUBE) / Math.cos(22.5 * deg)];
});

/** A lattice tube of eight sides: rails along it, hoops, and a cross of rods in every pane. */
function lattice(g: GeoBuilder, from: number, to: number, at: (s: number, a: number, b: number) => P3): void {
  const n = Math.round((to - from) / 2.15);
  EIGHT.forEach(([a, b], i) => {
    const [c, d] = EIGHT[(i + 1) % 8]!;
    rod(g, at(from, a, b), at(to, a, b), 0.16, GOLD);
    // And a thinner one in the middle of every side.
    rod(g, at(from, (a + c) / 2, (b + d) / 2), at(to, (a + c) / 2, (b + d) / 2), 0.09, BRASS);
    for (let k = 0; k <= n; k++) {
      const s = from + ((to - from) * k) / n;
      rod(g, at(s, a, b), at(s, c, d), 0.095, GOLD);
      if (k === n) continue;
      const s1 = from + ((to - from) * (k + 1)) / n;
      rod(g, at(s, a, b), at(s1, c, d), 0.075, k % 2 ? GOLD : BRASS);
      rod(g, at(s, c, d), at(s1, a, b), 0.075, k % 2 ? BRASS : GOLD);
    }
  });
}

/** A round cage of hoops at the end of an arm, as far as it is not inside the arm. */
function cage(
  g: GeoBuilder,
  u: number,
  y: number,
  r: number,
  inside: (u: number, y: number) => boolean,
): void {
  const [n, m] = [14, 6];
  // Flatter than a ball: a drum with rounded edges, as deep as the arm is.
  const at = (i: number, j: number): P3 => {
    const a = (i / n) * Math.PI * 2;
    const b = (j / m - 0.5) * Math.PI;
    const w = r * Math.sqrt(Math.max(0, Math.cos(b)));
    return [u + Math.cos(a) * w, y + Math.sin(a) * w, Math.sin(b) * TUBE];
  };
  const draw = (a: P3, b: P3): void => {
    if (!inside((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) rod(g, a, b, 0.075, GOLD);
  };
  for (let i = 0; i < n; i++)
    for (let j = 1; j < m; j++) {
      draw(at(i, j), at(i + 1, j));
      if (j < m - 1) draw(at(i, j), at(i, j + 1));
    }
}

/** On each face of the foot an icon under a round arch: somebody with a halo, on gold and dark blue. */
function icon(g: GeoBuilder, y: number, robe: Rgb, under: Rgb): void {
  const arch = (w: number, h: number, v: number, c: Rgb): void => {
    const p = (k: number): P3 => {
      const a = (k / 10) * Math.PI;
      return [Math.cos(a) * w, y + h - w + Math.sin(a) * w, v];
    };
    g.quad([-w, y, v], [w, y, v], [w, y + h - w, v], [-w, y + h - w, v], c);
    for (let k = 0; k < 10; k++) g.tri([0, y + h - w, v], p(k), p(k + 1), c);
  };
  arch(0.95, 2.9, 0.03, rgb(0x6a4a2c));
  arch(0.82, 2.72, 0.05, under);
  disc(g, 0, y + 1.75, 0.07, 0.44, rgb(0xe3b956), 16);
  g.tri([-0.62, y + 0.12, 0.09], [0.62, y + 0.12, 0.09], [0, y + 1.75, 0.09], robe);
  g.quad([-0.62, y + 0.12, 0.09], [0.62, y + 0.12, 0.09], [0.4, y + 1.2, 0.09], [-0.4, y + 1.2, 0.09], robe);
  disc(g, 0, y + 1.75, 0.1, 0.23, rgb(0xb98660), 12);
  g.quad(
    [-0.17, y + 1.38, 0.11],
    [0.17, y + 1.38, 0.11],
    [0.12, y + 1.68, 0.11],
    [-0.12, y + 1.68, 0.11],
    rgb(0x5a3b28),
  );
}

function golden(y: Yard, p: Spot, h: number): void {
  const ring = round(p, 0, 0, 4.7, 8, 22.5 * deg);
  mass(y, ring, h - 1.5, h + 5, IVORY, { rim: 0 });
  mass(y, round(p, 0, 0, 5.35, 8, 22.5 * deg), h + 5, h + FOOT, OCHRE, { rim: 0, roof: IVORY });
  y.cap(round(p, 0, 0, 5.35, 8, 22.5 * deg), h + 5, shade(IVORY, 0.6), true);
  const ROBES = [0x8a2f2a, 0x2f4d7c, 0x4d6a3a, 0x7a3c5c].map(rgb);
  walls(ring).forEach((w, k) => {
    const g = y.solid;
    set(g, (w.a[0] + w.b[0]) / 2, h, (w.a[1] + w.b[1]) / 2, Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]));
    const l = w.long / 2;
    for (const s of [-1, 1])
      g.box(Math.min(s * l, s * (l - 0.38)), -1, 0, Math.max(s * l, s * (l - 0.38)), 5, 0.12, OCHRE);
    g.box(-l, -1, 0, l, 0.5, 0.1, shade(OCHRE, 0.92));
    icon(g, 1.35, ROBES[k % 4]!, k % 2 ? rgb(0x2c3a56) : rgb(0xa87b35));
    g.reset();
  });
  within(y, p, h, (g) => {
    lattice(g, FOOT, HIGH - 0.6, (s, a, b) => [a, s, b]);
    for (const s of [1, -1]) lattice(g, TUBE, SPAN - 0.6, (t, a, b) => [t * s, ARMS + a, b * s]);
    const inside = (u: number, v: number): boolean =>
      (Math.abs(u) < TUBE && v < HIGH - 0.8) || (Math.abs(v - ARMS) < TUBE && Math.abs(u) < SPAN - 0.8);
    // A clover leaf at every end, and a small ball in every corner.
    cage(g, 0, HIGH - 2.6, 2.7, inside);
    for (const s of [1, -1]) {
      cage(g, s * 2.9, HIGH - 4, 2.1, inside);
      cage(g, s * (SPAN - 2.6), ARMS, 2.7, inside);
      for (const t of [1, -1]) {
        cage(g, s * (SPAN - 4), ARMS + t * 2.9, 2.1, inside);
        cage(g, s * 2.9, ARMS + t * 2.9, 1.5, inside);
      }
    }
  });
  y.block(p.x, p.z, 4.6, 4.6, p.angle, h - 2, h + FOOT);
  y.block(p.x, p.z, TUBE, TUBE, p.angle, h + FOOT, h + HIGH, false);
  // The hedges round it, and on both sides of the path that comes up from the crossing.
  const g = y.solid;
  const about = (r: number, a: number): [number, number] => [
    p.x + Math.cos(a * deg) * r,
    p.z + Math.sin(a * deg) * r,
  ];
  const bow = (a0: number, a1: number): [number, number][] =>
    Array.from({ length: 9 }, (_, i) => about(8.6, a0 + ((a1 - a0) * i) / 8));
  hedge(g, y.lie, bow(-75, 118), 1.15, 1.5);
  hedge(g, y.lie, bow(150, 262), 1.15, 1.5);
  hedge(
    g,
    y.lie,
    [
      [2587.4, 2150.6],
      [2574.4, 2167.6],
    ],
    0.95,
    1.3,
  );
  hedge(
    g,
    y.lie,
    [
      [2584.4, 2146.6],
      [2570.4, 2164.2],
    ],
    0.95,
    1.3,
  );
}

// --- Pabau ----------------------------------------------------------------------------------

/** From above, where the front goes: out in a slight bow in the middle, round at the ends. */
const [WEST, EAST] = [16, -16] as const;
const [JOINT_E, JOINT_W] = [-9.5, 9.1] as const;
const bow = (u: number): number => 8.25 + 1.05 * (1 - ((u - (JOINT_E + JOINT_W) / 2) / 9.3) ** 2);
const crown = (u: number): number => 7.62 + 0.98 * (1 - ((u - (JOINT_E + JOINT_W) / 2) / 9.3) ** 2);

/** The emblem: sixteen drops in a square that stands on its corner, linked down the slope two by two. */
function drops(g: GeoBuilder, u: number, y: number, v: number, d: number): void {
  const at = (i: number, j: number): [number, number] => [u + (i - j) * d, y + (i + j - 3) * d];
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      const [a, b] = at(i, j);
      const c = shade(rgb(0x46a2ec), 0.72 + 0.1 * (i + 3 - j) * 0.6);
      disc(g, a, b, v, d * 0.74, c, 12);
      disc(g, a, b, v - 0.06, d * 0.8, shade(c, 0.6), 12);
      // The neck of the drop reaches to the next one up.
      if (i < 3 && (i + j) % 2 === 0) {
        const [e, f] = at(i + 1, j);
        const n = d * 0.26;
        g.quad([a + n, b - n, v], [e + n, f - n, v], [e - n, f + n, v], [a - n, b + n, v], c);
      }
    }
}

const pabau: Builder = (y, p) => {
  const h = p.high + 0.08;
  const o: Spot = { x: 2268.1, z: 2059, angle: 212.2 * deg };
  const [first, eaves] = [h + 3, h + 5.6];
  const body = (u0: number, u1: number, v1: number) =>
    shape(o, [
      [u0, -7.2],
      [u1, -7.2],
      [u1, v1],
      [u0, v1],
    ]);
  // The ground floor, and the rooms over it, which leave the corner free for a terrace.
  mass(y, body(-15.4, 15.2, 6.3), p.low - 1, first, rgb(0xcdc5b7), { rim: 0, roof: rgb(0xa9a49c) });
  mass(y, body(-10.2, 15.2, 6.1), first, eaves, rgb(0xb7ada5), { rim: 0 });
  mass(y, body(-15.4, -10.2, 0.5), first, eaves, rgb(0xb7ada5), { rim: 0 });
  within(y, o, 0, (g) => {
    // Glass from pillar to pillar: five panes in each of the three bays of the middle, four in the wing.
    const bay = (
      u0: number,
      u1: number,
      n: number,
      y0: number,
      y1: number,
      v: number,
      head: number,
    ): void => {
      shelf(g, u0, y0, u1, y1, v, TEAL);
      // The sky and the trees across the road in it.
      for (let i = 0; i < n; i++) {
        const [a, b] = [u0 + ((u1 - u0) * i) / n, u0 + ((u1 - u0) * (i + 1)) / n];
        shelf(
          g,
          a,
          y0 + (y1 - y0) * (0.3 + 0.22 * ((i * 7) % 3)),
          b,
          y1 - head,
          v + 0.01,
          rgb(i % 2 ? 0x35545a : 0x2c484d),
        );
      }
      if (head) shelf(g, u0, y1 - head, u1, y1, v + 0.05, rgb(0xa9aaa8));
      for (let i = 0; i <= n; i++) {
        const u = u0 + ((u1 - u0) * i) / n;
        g.box(u - 0.045, y0, v, u + 0.045, y1, v + 0.12, FRAME);
      }
      g.box(u0, y0 + 0.62, v, u1, y0 + 0.7, v + 0.1, FRAME, { bottom: true });
      g.box(u0, y1 - head - 0.05, v, u1, y1 - head + 0.03, v + 0.1, FRAME, { bottom: true });
    };
    for (const [u0, u1] of [
      [-9, -3.4],
      [-2.7, 2.6],
      [3.2, 8.5],
    ] as const) {
      bay(u0, u1, 5, first + 0.15, eaves, 6.12, 0.52);
      bay(u0, u1, 5, h + 0.2, first - 0.25, 6.32, 0);
    }
    bay(9.3, 15, 4, first + 0.15, eaves, 6.12, 0);
    bay(9.3, 14.8, 4, h + 0.2, first - 0.25, 6.32, 0);
    for (const u of [-9.3, -3.05, 2.9, 8.9]) {
      g.box(u - 0.28, h - 1, 6, u + 0.28, eaves, 6.75, PILLAR);
      g.box(u - 0.04, h, 6.75, u + 0.04, eaves, 6.8, shade(PILLAR, 0.75));
    }
    g.cylinder(15.2, h - 1, 6.6, 0.32, eaves, 0.32, 14, MAUVE, { cap: false });
    // The terrace at the corner: a round column, a rail of steel, and a door of glass behind.
    g.box(-15.9, first - 0.28, 0.5, -10.2, first + 0.02, 7.5, rgb(0xc6bfb3), { bottom: true });
    g.cylinder(-14.4, h - 1, 6.7, 0.34, eaves, 0.34, 14, MAUVE, { cap: false });
    bay(-14.9, -10.5, 4, first + 0.05, eaves, 0.55, 0);
    for (const k of [0.4, 0.72, 1.05]) {
      g.beam([-15.8, first + k, 7.4], [-10.3, first + k, 7.4], 0.028, FRAME);
      g.beam([-15.8, first + k, 0.6], [-15.8, first + k, 7.4], 0.028, FRAME);
    }
    for (let i = 0; i <= 4; i++)
      g.beam([-15.8 + i * 1.37, first, 7.4], [-15.8 + i * 1.37, first + 1.05, 7.4], 0.03, FRAME);
    for (let i = 0; i < 4; i++)
      g.beam([-15.8, first, 0.6 + i * 1.7], [-15.8, first + 1.05, 0.6 + i * 1.7], 0.03, FRAME);
    // The door in the middle of the ground floor, with a step.
    g.box(-1.4, h, 6.3, 1.5, h + 2.5, 6.42, IRON);
    shelf(g, -1.25, h + 0.05, 0, h + 2.4, 6.45, rgb(0x31484d));
    shelf(g, 0.1, h + 0.05, 1.35, h + 2.4, 6.45, rgb(0x31484d));
    g.box(-2, h - 0.6, 6.3, 2.1, h + 0.04, 8, CONCRETE);
  });
  // The brown band that goes all the way round, lower over the wings and arched in the middle.
  const rim: { u: number; v: number; top: number }[] = [];
  const corner = (cu: number, cv: number, r: number, a0: number, top: number): void => {
    for (let i = 0; i <= 6; i++) {
      const a = (a0 + (i / 6) * 90) * deg;
      rim.push({ u: cu + Math.cos(a) * r, v: cv + Math.sin(a) * r, top });
    }
  };
  const LOW = 7.42;
  corner(WEST - 2.2, 7.8 - 2.2, 2.2, 0, LOW);
  rim.push({ u: JOINT_W, v: 7.8, top: LOW });
  for (let i = 0; i <= 14; i++) {
    const u = JOINT_W + ((JOINT_E - JOINT_W) * i) / 14;
    rim.push({ u, v: bow(u), top: crown(u) });
  }
  rim.push({ u: JOINT_E, v: 7.8, top: LOW });
  corner(EAST + 2.2, 7.8 - 2.2, 2.2, 90, LOW);
  corner(EAST + 1.2, -7.8 + 1.2, 1.2, 180, LOW);
  corner(WEST - 1.2, -7.8 + 1.2, 1.2, 270, LOW);
  const outline = shape(
    o,
    rim.map(({ u, v }) => [u, v] as const),
  );
  y.cap(outline, eaves, shade(MAUVE, 0.55), true);
  y.cap(outline, h + 7.15, rgb(0xb5b3ae));
  within(y, o, 0, (g) => {
    const n = rim.length;
    rim.forEach((a, i) => {
      const b = rim[(i + 1) % n]!;
      const [ya, yb] = [h + a.top, h + b.top];
      if (Math.hypot(a.u - b.u, a.v - b.v) < 0.01) return;
      const step = a.top !== b.top && Math.abs(a.u - b.u) < 0.01;
      const side = step ? shade(MAUVE, 0.8) : MAUVE;
      const top = Math.max(ya, yb);
      const [ta, tb] = step ? [top, top] : [ya, yb];
      g.quad([b.u, eaves, b.v], [a.u, eaves, a.v], [a.u, ta, a.v], [b.u, tb, b.v], shade(side, 0.92), side);
      // Its inner side over the roof, and a dark sheet along the top that stands out a little.
      const [ia, ib] = [0.94, 0.94];
      g.quad(
        [a.u * ia, h + 7.1, a.v * ia],
        [b.u * ib, h + 7.1, b.v * ib],
        [b.u * ib, tb, b.v * ib],
        [a.u * ia, ta, a.v * ia],
        shade(MAUVE, 0.85),
      );
      const [oa, ob] = [1.006, 1.006];
      g.quad(
        [b.u * ob, tb + 0.07, b.v * ob],
        [b.u * ib, tb + 0.07, b.v * ib],
        [a.u * ia, ta + 0.07, a.v * ia],
        [a.u * oa, ta + 0.07, a.v * oa],
        IRON,
      );
      g.quad(
        [b.u * ob, tb - 0.05, b.v * ob],
        [a.u * oa, ta - 0.05, a.v * oa],
        [a.u * oa, ta + 0.07, a.v * oa],
        [b.u * ob, tb + 0.07, b.v * ob],
        IRON,
      );
    });
    // The name, a little right of the middle, with its emblem before it.
    const v = bow(0) + 0.22;
    drops(g, -3.35, h + 7.02, v, 0.27);
    soft(g, 'Pabau', -1.62, h + 6.42, v, 1.12, 0.095, rgb(0xe9e9e6));
    for (const u of [-3.3, -1.3, 0.4, 2.4])
      g.beam([u, h + 6.8, bow(u) - 0.1], [u, h + 6.8, v - 0.05], 0.03, IRON);
    // What stands on the roof.
    g.cylinder(-0.6, h + 7.1, -1, 0.03, h + 10.4, 0.02, 5, FRAME);
    for (const [u, w] of [
      [-7, -4],
      [-4.6, -4.2],
      [6, -4],
      [10.5, -3.5],
    ] as const) {
      g.box(u - 0.8, h + 7.1, w - 0.5, u + 0.8, h + 8.05, w + 0.5, rgb(0xd5d6d2));
      disc(g, u, h + 7.6, w + 0.51, 0.36, SMOKE, 12);
    }
  });
  stop(y, o, -15.6, -7.4, 15.6, 6.8, p.low - 3, h + 5.4);
  stop(y, o, -16, -7.8, 16, 9, h + 5.6, h + 8.2);
};

// --- The boulevard --------------------------------------------------------------------------

/** A shelter of the new sort: posts and a round roof of smoked sheet between white ribs, its open side to +v. */
const shelter =
  (name: string) =>
  (y: Yard, p: Spot, h: number): void => {
    within(y, p, h, (g) => {
      const L = 2.65;
      const ribs = [-L, -L / 3, L / 3, L];
      const bent = (t: number): [number, number] => {
        const a = t * 88 * deg;
        return [2.42 + Math.sin(a) * 0.62, 0.9 - (1 - Math.cos(a)) * 1.55];
      };
      const n = 7;
      for (let i = 0; i < n; i++) {
        const [[y0, v0], [y1, v1]] = [bent(i / n), bent((i + 1) / n)];
        const c = shade(SMOKE, 1.05 + i * 0.05);
        g.quad([-L, y0, v0], [L, y0, v0], [L, y1, v1], [-L, y1, v1], c);
        g.quad([L, y0, v0], [-L, y0, v0], [-L, y1, v1], [L, y1, v1], shade(SMOKE, 0.7));
        for (const u of ribs) g.beam([u, y0 + 0.02, v0 + 0.02], [u, y1 + 0.02, v1 + 0.02], 0.045, RIB);
      }
      g.box(-L - 0.05, 2.24, 0.84, L + 0.05, 2.44, 0.94, IRON, { bottom: true });
      g.box(-L, 2.92, -0.72, L, 3.04, -0.62, IRON, { bottom: true });
      for (const u of [-L + 0.1, L - 0.1]) {
        g.box(u - 0.06, -0.3, 0.78, u + 0.06, 2.3, 0.9, IRON);
        g.beam([u, 2.3, 0.84], [u, 2.95, -0.62], 0.04, IRON);
      }
      for (const u of [-L + 0.1, -0.75, L - 0.1]) g.box(u - 0.05, -0.3, -0.7, u + 0.05, 3, -0.6, IRON);
      // One pane is left in the back, and the bench.
      g.quad(
        [-L + 0.2, 0.75, -0.65],
        [-0.85, 0.75, -0.65],
        [-0.85, 2.2, -0.65],
        [-L + 0.2, 2.2, -0.65],
        rgb(0x8ea6a4),
      );
      g.quad(
        [-0.85, 0.75, -0.66],
        [-L + 0.2, 0.75, -0.66],
        [-L + 0.2, 2.2, -0.66],
        [-0.85, 2.2, -0.66],
        rgb(0x7d9492),
      );
      g.box(-0.75, 0.42, -0.45, 1.25, 0.5, 0, IRON, { bottom: true });
      g.box(-0.75, 0.62, -0.5, 1.25, 0.92, -0.44, IRON, { bottom: true });
      for (const u of [-0.6, 1.1]) g.box(u - 0.05, -0.2, -0.45, u + 0.05, 0.9, -0.05, IRON);
    });
    const [x, z] = from(p, 0, 0.94);
    signOn(y.solid, { x, y: h + 2.25, z, angle: p.angle, out: 0.03 }, name, 4.4, 0.18, RIB);
    for (const u of [-2.55, 2.55]) stop(y, p, u - 0.1, -0.7, u + 0.1, 0.9, h - 1, h + 2.3);
    stop(y, p, -0.7, -0.5, 1.2, 0, h - 1, h + 0.9);
  };

/** The rim of the strip of grass in the middle: a low wall of concrete on both sides, round at its ends. */
const MEDIANS: readonly (readonly [number, number])[][] = [
  [
    [2084, 1887.8],
    [2141.9, 1925.4],
    [2219.5, 1973.4],
  ],
  [
    [2249.8, 1992.8],
    [2312.9, 2032.3],
    [2358.6, 2060.2],
  ],
  [
    [2381, 2074.4],
    [2440.2, 2112.1],
  ],
  [
    [2464.5, 2127.3],
    [2523.4, 2163.4],
  ],
];
/** How wide that strip is between the inner edges of both roads. */
const APART = 4.6;

function rims(y: Yard): void {
  for (const south of MEDIANS) {
    const [a, b] = [south[0]!, south.at(-1)!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // To the north, left of the way the line runs.
    const n = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] as const;
    const north = south.map(([x, z]) => [x + n[0] * APART, z + n[1] * APART] as [number, number]);
    const nose = (p: readonly [number, number], s: number): [number, number][] =>
      Array.from({ length: 5 }, (_, i) => {
        const t = ((i + 1) / 6) * Math.PI;
        const [m, out] = [(1 - Math.cos(t)) / 2, Math.sin(t) * 1.6 * s];
        return [
          p[0] + n[0] * APART * m + ((b[0] - a[0]) / l) * out,
          p[1] + n[1] * APART * m + ((b[1] - a[1]) / l) * out,
        ];
      });
    const line = [...south, ...nose(b, 1), ...north.reverse(), ...nose(a, -1).reverse(), a];
    curb(y.solid, y.lie, line, 0.3, 0.34, CONCRETE);
  }
}

// --- By the old railway ---------------------------------------------------------------------

/** Engine 83-064 of the narrow gauge, on a piece of track of its own. */
function engine(y: Yard, p: Spot, h: number): void {
  const [RED, BLACK] = [rgb(0xa5302a), rgb(0x2b2c2e)];
  within(y, p, h, (g) => {
    g.box(-7.2, -0.3, -1.6, 7.2, 0.1, 1.6, rgb(0xa39a8b));
    for (let u = -6.9; u < 7; u += 0.75) g.box(u, 0.05, -0.85, u + 0.24, 0.22, 0.85, rgb(0x5a4636));
    for (const v of [-0.4, 0.4]) g.box(-7.1, 0.2, v - 0.035, 7.1, 0.34, v + 0.035, rgb(0x7b6a5d));
    // Its frame, four pairs of driving wheels and a small one at either end.
    g.box(-4.1, 0.85, -0.55, 4.1, 1.15, 0.55, RED, { bottom: true });
    for (const s of [1, -1]) {
      const v = s * 0.5;
      const wheel = (u: number, r: number): void => {
        const face = v + s * 0.09;
        for (let k = 0; k < 14; k++) {
          const [a, b] = [(k / 14) * Math.PI * 2, ((k + 1) / 14) * Math.PI * 2];
          const q = (t: number, w: number, m = 1): P3 => [
            u + Math.cos(t) * r * m,
            0.34 + r + Math.sin(t) * r * m,
            w,
          ];
          const [c, d] = s > 0 ? [a, b] : [b, a];
          g.tri([u, 0.34 + r, face], q(c, face), q(d, face), k % 2 ? RED : shade(RED, 0.72));
          g.quad(q(a, v - 0.05), q(a, v + 0.1), q(b, v + 0.1), q(b, v - 0.05), RIB);
          g.quad(q(b, v - 0.1), q(b, v + 0.1), q(a, v + 0.1), q(a, v - 0.1), RIB);
        }
      };
      for (const u of [-1.8, -0.75, 0.3, 1.35]) wheel(u, 0.45);
      wheel(2.75, 0.3);
      wheel(-3.1, 0.3);
      g.box(-1.9, 0.72, v + s * 0.12 - 0.03, 1.5, 0.82, v + s * 0.12 + 0.03, RIB, { bottom: true });
      g.beam([1.3, 0.8, v + s * 0.18], [2.6, 0.95, v + s * 0.18], 0.035, RIB);
      g.box(2.35, 0.75, Math.min(v, v + s * 0.35), 3.35, 1.25, Math.max(v, v + s * 0.35), BLACK, {
        bottom: true,
      });
      // Tanks along the boiler, and the plate along the edge.
      g.box(-0.9, 1.2, s > 0 ? 0.55 : -1, 2.3, 2, s > 0 ? 1 : -0.55, BLACK, { bottom: true });
      g.box(-4.1, 1.15, s > 0 ? 0.5 : -1.05, 4.1, 1.22, s > 0 ? 1.05 : -0.5, RED, { bottom: true });
    }
    barrel(g, -1.2, 3.7, 2, 0, 0.62, BLACK, 16);
    barrel(g, 3.7, 3.82, 2, 0, 0.5, RIB, 16, BLACK);
    g.cylinder(3.15, 2.5, 0, 0.2, 3.35, 0.24, 10, BLACK);
    g.cylinder(1.7, 2.5, 0, 0.3, 2.95, 0.24, 10, BLACK);
    g.cylinder(0.4, 2.5, 0, 0.26, 2.9, 0.2, 10, rgb(0x9a7b35));
    // The cab with its windows, and the bunker behind.
    g.box(-3, 1.2, -1.05, -1.1, 3.1, 1.05, BLACK);
    g.box(-3.25, 3.1, -1.2, -0.85, 3.22, 1.2, shade(BLACK, 1.3), { bottom: true });
    for (const v of [-1.06, 1.06]) g.box(-2.5, 2.1, v - 0.01, -1.5, 2.8, v + 0.01, rgb(0x8aa3a8));
    g.box(-4.1, 1.2, -0.95, -3, 2.3, 0.95, BLACK);
    for (const u of [-4.2, 4.1]) g.box(u, 0.8, -0.95, u + 0.12, 1.15, 0.95, RED, { bottom: true });
    for (const u of [-4.45, 4.22])
      for (const v of [-0.65, 0.65]) barrel(g, u, u + 0.25, 0.98, v, 0.14, BLACK, 8);
    g.cylinder(3.75, 2.72, 0, 0.13, 2.95, 0.13, 8, RIB);
  });
  // Its number on the cab.
  for (const s of [0, 1]) {
    const [x, z] = from(p, -2, s ? -1.05 : 1.05);
    signOn(y.solid, { x, y: h + 1.6, z, angle: p.angle + s * Math.PI, out: 0.03 }, '83-064', 1.3, 0.34, RIB);
  }
  stop(y, p, -4.3, -1.1, 4.3, 1.1, h - 1, h + 3.2);
}

/** What stands by its number in the data, as a house. */
export const BRIGADE: Partial<Record<number, Builder>> = { 106: pabau };

/** Where the boulevard goes: down and to the right on the map. */
const WAY = 32 * deg;

export const AERODROM: readonly Monument[] = [
  {
    ...{ x: 2596.4, z: 2155.3, angle: 50 * deg },
    clear: [-11, -11, 11, 11],
    build: golden,
  },
  {
    ...{ x: 2290.6, z: 2028.2, angle: WAY + Math.PI },
    clear: [-3.4, -1.6, 3.4, 2.4],
    build: shelter('СРЕДНО УЧИЛИШТЕ ВЛАДО ТАСЕВСКИ'),
  },
  {
    ...{ x: 2338.9, z: 2028.4, angle: WAY },
    clear: [-3.4, -1.6, 3.4, 2.4],
    build: shelter('СРЕДНО УЧИЛИШТЕ МАРИЈА КИРИ СКЛОДОВСКА'),
  },
  { x: 2369.5, z: 2112.3, angle: 29 * deg, clear: [-7.5, -2.4, 7.5, 2.4], build: engine },
  { x: 2282, z: 2010, angle: 0, build: rims },
  {
    ...{ x: 2268.1, z: 2059, angle: 212.2 * deg },
    clear: [-16.5, -8, 16.5, 9.5],
    bare: true,
    build: (): void => {},
  },
  {
    ...{ x: 2282.7, z: 2042, angle: 0 },
    build: (y: Yard): void =>
      hedge(
        y.solid,
        y.lie,
        [
          [2266.7, 2033],
          [2283, 2042.4],
          [2298.7, 2051],
        ],
        2.25,
        1.7,
        0.2,
      ),
  },
];
