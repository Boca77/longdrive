/** The galleons on piles in the Vardar: restaurants that have never sailed anywhere. */
import { frame, type P3, rgb, type Rgb, shade } from '../render/geo';
import { type Builder, columns } from './masonry';

const PLANK = rgb(0x6b3f2c);
const TIMBER = rgb(0x33292a);
const SAIL = rgb(0xe9e2d2);
const PANE = rgb(0x2c3338);

export const galleon: Builder = (y, p) => {
  const g = y.solid;
  const { long: l, wide: w } = p;
  const water = y.lie.level(p.x, p.z);
  const deck = water + 5.6;
  g.at = frame(p.x, 0, p.z, p.angle);
  /** Half the beam at a place along the ship and a height from 0 to 1. */
  const beam = (t: number, up: number): number => {
    const bow = t > 0.35 ? 1 - ((t - 0.35) / 0.65) ** 2 * 0.93 : 1;
    const aft = t < -0.7 ? 1 - ((-0.7 - t) / 0.3) ** 2 * 0.3 : 1;
    return w * bow * aft * (0.72 + 0.28 * Math.sin((up * Math.PI) / 2));
  };
  const rail = (t: number): number => deck + 1.1 + (t > 0.4 ? (t - 0.4) * 3 : 0);
  const [n, rows] = [16, 5];
  for (const s of [1, -1])
    for (let i = 0; i < n; i++)
      for (let j = 0; j < rows; j++) {
        const at = (a: number, b: number): P3 => {
          const [t, up] = [-1 + (2 * a) / n, b / rows];
          return [t * l, water + 0.5 + (rail(t) - water - 0.5) * up, s * beam(t, up)];
        };
        const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        const tone = shade(PLANK, 0.86 + ((j * 7 + i * 3) % 5) * 0.06);
        if (s > 0) g.quad(a, b, c, d, tone);
        else g.quad(b, a, d, c, tone);
        // Wales, and ports between them.
        if (j % 2) {
          const [e, f]: [P3, P3] = [
            [c[0], c[1], c[2] + 0.06 * s],
            [d[0], d[1], d[2] + 0.06 * s],
          ];
          g.beam(e, f, 0.09, TIMBER);
        }
        if (j === 2 && i > 1 && i < n - 4 && i % 2) {
          const [x, z] = [(a[0] + b[0]) / 2, (a[2] + d[2]) / 2 + 0.12 * s];
          g.box(x - 0.42, a[1] + 0.25, z - 0.1, x + 0.42, a[1] + 1.05, z + 0.1, PANE, { bottom: true });
        }
      }
  // The bottom, the deck and the flat stern.
  for (let i = 0; i < n; i++) {
    const [t, u] = [-1 + (2 * i) / n, -1 + (2 * (i + 1)) / n];
    g.quad(
      [t * l, deck, beam(t, 0.8)],
      [u * l, deck, beam(u, 0.8)],
      [u * l, deck, -beam(u, 0.8)],
      [t * l, deck, -beam(t, 0.8)],
      shade(PLANK, 1.35),
    );
    g.quad(
      [t * l, water + 0.5, -beam(t, 0)],
      [u * l, water + 0.5, -beam(u, 0)],
      [u * l, water + 0.5, beam(u, 0)],
      [t * l, water + 0.5, beam(t, 0)],
      TIMBER,
    );
  }
  // A castle aft, one floor higher than looks safe, and bulging.
  const levels = 3;
  for (let k = 0; k < levels; k++) {
    const [h0, h1] = [deck + k * 2.5 - (k ? 0 : 3.6), deck + (k + 1) * 2.5];
    const end = -l * (0.42 + k * 0.07);
    const b = beam(-0.6, 1) + 0.12 + k * 0.12;
    const back = -l - 0.5 - k * 0.35;
    const sides = 7;
    const ring: [number, number][] = [
      [end, b],
      [-l * 0.86, b],
    ];
    for (let i = 1; i < sides; i++) {
      const a = (i / sides) * Math.PI;
      ring.push([-l * 0.86 - Math.sin(a) * (-l * 0.86 - back), Math.cos(a) * b]);
    }
    ring.push([-l * 0.86, -b], [end, -b]);
    ring.forEach(([u, v], i) => {
      const [q, r] = ring[(i + 1) % ring.length]!;
      const tone: Rgb = shade(PLANK, 1.02 + (i % 2) * 0.05);
      g.quad([q, h0, r], [u, h0, v], [u, h1, v], [q, h1, r], tone);
      const far = Math.hypot(q - u, r - v);
      const m = Math.max(1, Math.floor(far / 2));
      const [nx, nz] = [-(r - v) / far, (q - u) / far];
      for (let e = 0; e < m; e++) {
        const f = (e + 0.5) / m;
        const at = (o: number, h: number): P3 => [
          u + (q - u) * f + ((q - u) / far) * o - nx * 0.05,
          h,
          v + (r - v) * f + ((r - v) / far) * o - nz * 0.05,
        ];
        g.quad(at(0.42, h1 - 1.75), at(-0.42, h1 - 1.75), at(-0.42, h1 - 0.7), at(0.42, h1 - 0.7), PANE);
      }
      g.beam([u - nx * 0.05, h1, v - nz * 0.05], [q - nx * 0.05, h1, r - nz * 0.05], 0.13, TIMBER);
    });
    for (let i = 1; i < ring.length - 1; i++)
      g.tri(
        [ring[0]![0], h1, ring[0]![1]],
        [ring[i + 1]![0], h1, ring[i + 1]![1]],
        [ring[i]![0], h1, ring[i]![1]],
        shade(PLANK, 1.3),
      );
  }
  // The bowsprit, masts, yards with sails rolled up, and ropes.
  const nose: P3 = [l + 4.4, rail(1) + 2, 0];
  g.beam([l * 0.82, rail(1) - 0.4, 0], nose, 0.16, TIMBER);
  const masts = [
    [0.5, 11.5],
    [0.04, 15],
    [-0.52, 16.5],
  ] as const;
  masts.forEach(([t, high], k) => {
    const x = t * l;
    const foot = k === 2 ? deck + 7.4 : deck;
    const top = deck + high;
    g.cylinder(x, foot, 0, 0.22, top, 0.1, 8, TIMBER, { cap: false });
    for (const [h, r] of [
      [0.58, 3.6],
      [0.82, 2.4],
    ] as const) {
      const at = deck + high * h;
      if (at < foot + 1.5) continue;
      g.beam([x + 0.2, at, -r], [x + 0.2, at, r], 0.09, TIMBER);
      for (let e = -4; e < 4; e++)
        g.beam(
          [x + 0.24, at - 0.2 - (e % 2 ? 0.05 : 0), (e * r) / 4.4],
          [x + 0.24, at - 0.2 - (e % 2 ? 0 : 0.05), ((e + 1) * r) / 4.4],
          0.17,
          SAIL,
        );
    }
    g.cylinder(x, deck + high * 0.7, 0, 0.35, deck + high * 0.74, 0.55, 8, TIMBER);
    const next = masts[k + 1];
    g.beam([x, top, 0], next ? [next[0] * l, deck + next[1], 0] : [-l, deck + 7.6, 0], 0.03, TIMBER);
    for (const s of [1, -1])
      for (const o of [-1.3, 0, 1.3])
        g.beam([x, deck + high * 0.7, 0], [x + o, rail(t), beam(t, 1) * s], 0.025, TIMBER);
  });
  g.beam([masts[0][0] * l, deck + masts[0][1], 0], nose, 0.03, TIMBER);
  // On the side of the bank a flight of steps under a roof.
  const [c, s] = [Math.cos(p.angle), Math.sin(p.angle)];
  const land = (v: number): number => y.lie.height(p.x - v * s, p.z + v * c);
  const side = land(w + 9) > land(-w - 9) ? 1 : -1;
  const quay = Math.max(land((w + 9) * side), water + 2);
  const steps = 10;
  for (let i = 0; i < steps; i++) {
    const [v, h] = [side * (w * 0.8 + (i * 8) / steps), deck + ((quay - deck) * i) / steps];
    g.box(
      -1.3,
      h - 0.3,
      Math.min(v, v + side * 0.85),
      1.3,
      h,
      Math.max(v, v + side * 0.85),
      shade(PLANK, 1.2),
      { bottom: true },
    );
  }
  for (const u of [-1.4, 1.4]) {
    g.beam([u, deck + 1, side * w * 0.8], [u, quay + 1, side * (w * 0.8 + 8)], 0.07, TIMBER);
    for (const v of [w * 0.9, w * 0.8 + 7.6]) columns(g, u, u, side * v, 1, water, deck + 3.4, 0.16, TIMBER);
  }
  g.box(
    -1.9,
    deck + 3.4,
    Math.min(side * w * 0.8, side * (w * 0.8 + 8)),
    1.9,
    deck + 3.7,
    Math.max(side * w * 0.8, side * (w * 0.8 + 8)),
    TIMBER,
    { bottom: true },
  );
  // What it really stands on.
  for (const t of [-0.6, 0, 0.55])
    g.box(t * l - 0.6, water - 4, -w * 0.45, t * l + 0.6, water + 0.7, w * 0.45, rgb(0xb0a89c));
  g.reset();
  y.block(p.x, p.z, l, w, p.angle, water - 4, deck + 1);
  y.block(p.x - c * l * 0.72, p.z - s * l * 0.72, l * 0.3, w, p.angle, water, deck + 7.5);
};
