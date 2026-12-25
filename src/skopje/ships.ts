/** The galleons on piles in the Vardar: restaurants that have never sailed anywhere. */
import { frame, type P3, rgb, type Rgb, shade } from '../render/geo';
import { type Builder, columns } from './masonry';

const TIMBER = rgb(0x33292a);
const PANE = rgb(0x2c3338);

interface Look {
  plank: Rgb;
  band: Rgb;
  trim: Rgb;
  mast: Rgb;
  /** How far the stern rises over the deck. */
  stern: number;
  striped?: boolean;
  roof?: boolean;
  head?: boolean;
}

/** From west to east: the one by the post office, the one before the shopping centre, and the last. */
const LOOKS: readonly Look[] = [
  {
    plank: rgb(0x4a2c20),
    band: rgb(0x9c2a22),
    trim: rgb(0xd9a63a),
    mast: rgb(0x3a2a24),
    stern: 3.6,
    striped: true,
    roof: true,
    head: true,
  },
  { plank: rgb(0x7d4630), band: rgb(0x5e3022), trim: rgb(0x3a2620), mast: rgb(0x4d342a), stern: 4.2 },
  { plank: rgb(0x8e4433), band: rgb(0x7a3529), trim: rgb(0x55322a), mast: rgb(0xb99a72), stern: 3.4 },
];

export const galleon: Builder = (y, p) => {
  const look = LOOKS[p.x < 0 ? 0 : p.x < 200 ? 1 : 2]!;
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
  const [n, rows] = [22, 9];
  for (const s of [1, -1])
    for (let i = 0; i < n; i++)
      for (let j = 0; j < rows; j++) {
        const at = (a: number, b: number): P3 => {
          const [t, up] = [-1 + (2 * a) / n, b / rows];
          return [t * l, water + 0.5 + (rail(t) - water - 0.5) * up, s * beam(t, up)];
        };
        const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        const tone =
          j === 5 && look.striped ? look.band : shade(look.plank, 0.84 + ((j * 7 + i * 3) % 5) * 0.06);
        if (s > 0) g.quad(a, b, c, d, tone);
        else g.quad(b, a, d, c, tone);
        // Wales, and ports between them.
        if (j === 4 || j === 7) {
          const [e, f]: [P3, P3] = [
            [c[0], c[1], c[2] + 0.06 * s],
            [d[0], d[1], d[2] + 0.06 * s],
          ];
          g.beam(e, f, 0.08, look.striped ? look.trim : TIMBER);
        }
        if (j === 5 && i > 8 && i < n - 6 && i % 2) {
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
      shade(look.plank, 1.35),
    );
    g.quad(
      [t * l, water + 0.5, -beam(t, 0)],
      [u * l, water + 0.5, -beam(u, 0)],
      [u * l, water + 0.5, beam(u, 0)],
      [t * l, water + 0.5, beam(t, 0)],
      TIMBER,
    );
  }
  // The stern bulges like a barrel, with two rows of small windows round it and a gallery on top.
  const stern = look.stern;
  const rounds = 20;
  const bands = 10;
  const [foot0, head] = [water + 1.4, deck + stern];
  const front = -l * 0.44;
  /** Half its width at a height from 0 to 1: narrow below, widest in the middle, drawn in towards the top. */
  const belly = (h: number): number => beam(-0.6, 1) * (0.78 + 0.36 * Math.sin((0.12 + h * 0.76) * Math.PI));
  const skin = (e: number, h: number): P3 => {
    const b = belly(h);
    const y0 = foot0 + (head - foot0) * h;
    if (e <= 0) return [front + (e + 1) * (-l * 0.8 - front), y0, b];
    if (e >= 1) return [-l * 0.8 + (e - 1) * (front + l * 0.8), y0, -b];
    const a = e * Math.PI;
    return [-l * 0.8 - Math.sin(a) * (l * 0.2 + 0.5 + h * 1.3), y0, Math.cos(a) * b];
  };
  for (let i = -4; i < rounds + 4; i++) {
    const at = (k: number): number => (k <= 0 ? k / 4 : k >= rounds ? 1 + (k - rounds) / 4 : k / rounds);
    const [p0, p1] = [at(i), at(i + 1)];
    for (let j = 0; j < bands; j++) {
      const [h0, h1] = [j / bands, (j + 1) / bands];
      const tone =
        j === 4 || j === 9 ? look.band : shade(look.plank, 0.84 + ((j * 7 + i * 5 + 40) % 6) * 0.055);
      g.quad(skin(p1, h0), skin(p0, h0), skin(p0, h1), skin(p1, h1), tone);
    }
    for (const h of [0.4, 0.5, 0.9]) {
      const [q, r] = [skin(p0, h), skin(p1, h)];
      g.beam(q, r, 0.06, look.trim);
    }
    // Windows between the planks, small ones with a frame.
    if (i % 2 === 0)
      for (const h of [0.62, 0.22]) {
        const lerp3 = (f: number, k: number): P3 => {
          const [u, v] = [skin(p0, k), skin(p1, k)];
          const [mx, mz] = [(u[0] + v[0]) / 2 + l * 0.6, (u[2] + v[2]) / 2];
          const far = Math.hypot(mx, mz) || 1;
          return [
            u[0] + (v[0] - u[0]) * f + (mx / far) * 0.05,
            u[1],
            u[2] + (v[2] - u[2]) * f + (mz / far) * 0.05,
          ];
        };
        g.quad(lerp3(0.85, h), lerp3(0.15, h), lerp3(0.15, h + 0.19), lerp3(0.85, h + 0.19), look.trim);
        const more = (p: P3): P3 => [p[0] * 1.004, p[1], p[2] * 1.012];
        g.quad(
          more(lerp3(0.75, h + 0.02)),
          more(lerp3(0.25, h + 0.02)),
          more(lerp3(0.25, h + 0.17)),
          more(lerp3(0.75, h + 0.17)),
          PANE,
        );
      }
    const [q, r] = [skin(p0, 1), skin(p1, 1)];
    g.tri([-l * 0.6, head, 0], q, r, shade(look.plank, 1.3));
    g.tri([-l * 0.6, head, 0], r, q, shade(look.plank, 1.3));
    // A rail round the top.
    g.beam([q[0], q[1] + 0.95, q[2]], [r[0], r[1] + 0.95, r[2]], 0.07, look.trim);
    g.beam(q, [q[0], q[1] + 0.95, q[2]], 0.05, TIMBER);
  }
  g.quad(
    [front, foot0, belly(0)],
    [front, foot0, -belly(0)],
    [front, head, -belly(1)],
    [front, head, belly(1)],
    shade(look.plank, 0.9),
  );
  if (look.roof) {
    // The upper deck is roofed over, for those who eat there.
    const [u0, u1, up] = [front, l * 0.44, deck + 3.1];
    for (let i = 0; i <= 5; i++)
      for (const s of [1, -1]) {
        const u = u0 + ((u1 - u0) * i) / 5;
        g.beam([u, deck, s * w * 0.8], [u, up, s * w * 0.8], 0.08, look.trim);
      }
    g.quad([u0, up, w * 0.95], [u1, up, w * 0.95], [u1, up + 0.9, 0], [u0, up + 0.9, 0], look.band);
    g.quad([u1, up, -w * 0.95], [u0, up, -w * 0.95], [u0, up + 0.9, 0], [u1, up + 0.9, 0], look.band);
    g.quad([u1, up, w * 0.95], [u0, up, w * 0.95], [u0, up, -w * 0.95], [u1, up, -w * 0.95], TIMBER);
    g.tri([u1, up, w * 0.95], [u1, up, -w * 0.95], [u1, up + 0.9, 0], look.plank);
  }
  // The bow sweeps up into a horn.
  let from: P3 = [l * 0.9, rail(0.9) - 0.6, 0];
  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    const to: P3 = [l * 0.9 + t * 4.2, rail(0.9) - 0.6 + t * t * 3.4, 0];
    g.beam(from, to, 0.34 - t * 0.2, i % 2 ? look.plank : shade(look.plank, 1.12));
    from = to;
  }
  if (look.head) {
    g.cylinder(from[0], from[1] - 0.2, 0, 0.3, from[1] + 0.8, 0.2, 8, look.trim);
    g.cylinder(from[0], from[1] + 0.8, 0, 0.24, from[1] + 1.25, 0.1, 8, look.trim);
  }
  // Bare masts with yards and crow's nests, and ropes. Nobody has ever set a sail here.
  const masts = [
    [0.5, 10.5],
    [0.04, 14],
    [-0.52, 13],
  ] as const;
  masts.forEach(([t, high], k) => {
    const x = t * l;
    const foot = k === 2 ? head : deck;
    const top = deck + high;
    g.cylinder(x, foot, 0, 0.2, top, 0.08, 8, look.mast, { cap: false });
    for (const [h, r] of [
      [0.6, 3.2],
      [0.84, 2],
    ] as const) {
      const at = deck + high * h;
      if (at > foot + 1.5) g.beam([x + 0.2, at, -r], [x + 0.2, at, r], 0.08, look.mast);
    }
    g.cylinder(x, deck + high * 0.72, 0, 0.4, deck + high * 0.77, 0.62, 10, look.plank);
    const next = masts[k + 1];
    g.beam([x, top, 0], next ? [next[0] * l, deck + next[1], 0] : [-l, head + 0.9, 0], 0.025, TIMBER);
    for (const s of [1, -1])
      for (const o of [-1.3, 0, 1.3])
        g.beam([x, deck + high * 0.72, 0], [x + o, rail(t), beam(t, 1) * s], 0.022, TIMBER);
  });
  g.beam([masts[0][0] * l, deck + masts[0][1], 0], from, 0.025, TIMBER);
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
      shade(look.plank, 1.2),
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
  y.block(p.x - c * l * 0.72, p.z - s * l * 0.72, l * 0.3, w, p.angle, water, deck + look.stern);
};
