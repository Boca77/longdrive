/** What sets the cars apart beyond their shape: stripes, racks, wings, spare wheels and luggage. */
import { lerp } from '../../core/math';
import type { CarId } from '../../vehicle/specs';
import {
  add3,
  bar,
  ellipsoid,
  lathe,
  lens,
  lift,
  moulding,
  ribbon,
  roundBox,
  sheet,
  type Spot,
  steps,
  torus,
  unit3,
} from '../curves';
import { type GeoBuilder, type P3, rgb, shade } from '../geo';
import { type CarParts, type Count, gridded, pane, SIDES, stripe } from './body';
import { BLACK, CHROME, CREAM } from './design';
import { across, cabin, cabinAcross, cabinAlong, D, deck, flank, roof, skin, uAcross, uAt } from './shape';

const WOOD = rgb(0xb98253);
const LEATHER = rgb(0x9a5a3c);

/** Rails with feet along the roof, and slats across. Returns the height of the top at a point. */
function rack(
  g: GeoBuilder,
  x0: number,
  x1: number,
  half: number,
  lifted: number,
  slats: number,
  color = CHROME,
): (x: number) => number {
  const top = (x: number): number => roof(x, half * 0.8).p[1] + lifted;
  for (const s of SIDES) {
    bar(
      g,
      steps(x0, x1, 8).map((x) => [x, top(x), s * half]),
      0.013,
      color,
      6,
    );
    for (const x of steps(x0 + 0.06, x1 - 0.06, 3)) {
      const foot = roof(x, s * half * 0.97).p;
      bar(g, [foot, [x, top(x), s * half]], 0.011, color, 5);
    }
  }
  for (const x of steps(x0, x1, slats))
    bar(
      g,
      steps(-half, half, 4).map((z) => [x, top(x), z]),
      0.011,
      color,
      5,
    );
  return top;
}

/** A small suitcase lying on its side, with straps and corners. */
function suitcase(
  g: GeoBuilder,
  x: number,
  y: number,
  z: number,
  l: number,
  h: number,
  w: number,
  c = LEATHER,
): void {
  roundBox(g, x - l / 2, y, z - w / 2, x + l / 2, y + h, z + w / 2, Math.min(h, w) * 0.22, c, 2);
  for (const k of [-0.28, 0.28])
    roundBox(
      g,
      x + l * k - 0.02,
      y - 0.004,
      z - w / 2 - 0.005,
      x + l * k + 0.02,
      y + h + 0.006,
      z + w / 2 + 0.005,
      0.01,
      shade(c, 0.6),
    );
}

/** A round lamp in a black shell, for bars and racks. */
function spot({ trim, headLamps }: CarParts, at: P3, r: number, n: Count): void {
  lathe(
    trim,
    add3(at, [1, 0, 0], -0.055),
    [1, 0, 0],
    [
      [0, -0.01],
      [r * 0.8, 0.012],
      [r, 0.05],
      [r + 0.004, 0.066],
    ],
    n(20, 8),
    shade(BLACK, 1.35),
  );
  torus(trim, add3(at, [1, 0, 0], 0.012), [1, 0, 0], r, 0.007, CHROME, n(20, 8), 5);
  lens(headLamps, add3(at, [1, 0, 0], 0.008), [1, 0, 0], r - 0.004, 0.022, [1, 0.98, 0.94], n(20, 8), 4);
}

/** Folding cloth roof, suitcase on a little rack over the engine lid. */
function cicala({ trim }: CarParts, n: Count): void {
  const cloth = shade(CREAM, 0.93);
  sheet(
    trim,
    n(12, 6) + 1,
    n(12, 6) + 1,
    (i, j) => {
      const a = lerp(-1, 1, i / n(12, 6));
      const b = lerp(-1, 1, j / n(12, 6));
      const edge = (1 - a ** 8) * (1 - b ** 8);
      return roof(-0.42 + a * 0.44, b * 0.4, 0.002 + 0.016 * edge ** 0.5);
    },
    cloth,
  );
  // Folds at the back, held by a strap.
  for (const x of [-0.84, -0.8]) {
    bar(
      trim,
      steps(-0.38, 0.38, n(10, 5)).map((z) => roof(x, z, 0.014).p),
      0.02,
      shade(cloth, x < -0.82 ? 0.86 : 0.94),
      6,
    );
  }
  const top = rack(trim, -0.76, -0.1, 0.36, 0.075, 5);
  suitcase(trim, -0.4, top(-0.4) + 0.01, 0.1, 0.46, 0.15, 0.3);
  suitcase(trim, -0.44, top(-0.44) + 0.01, -0.2, 0.36, 0.11, 0.24, rgb(0x4f8f88));
  // Bright whiskers either side of the badge, and a cooling grille under the rear window.
  for (const s of SIDES) {
    bar(
      trim,
      steps(0.05, 0.25, 6).map((z) => across(s * z, 0.6 + 0.05 * z, true, 0.006).p),
      (t) => 0.009 - 0.005 * t,
      CHROME,
      6,
    );
  }
  for (let i = 0; i < 4; i++) {
    ribbon(
      trim,
      steps(-0.2, 0.2, 6).map((z) => across(z, 0.7 - i * 0.022, false)),
      0.01,
      shade(BLACK, 0.8),
      0.003,
    );
  }
}

/** Twin stripes from nose to tail, a scoop on the bonnet and slats over the rear window. */
function toro({ paint, trim }: CarParts, n: Count): void {
  const { nose, tail, cabin: c } = D;
  for (const s of SIDES) {
    const [a, b] = [s * 0.09, s * 0.3];
    stripe(trim, (x, z) => deck(x, z, 0.0035), c.front[0] + 0.1, nose - 0.1, a, b, n(28, 8));
    stripe(trim, (x, z) => roof(x, z, 0.004), c.rear[1] + 0.02, c.front[1] - 0.12, a, b, n(14, 6));
  }
  // Scoop, open to the front.
  const [x0, x1] = [1.02, 1.62];
  const point = (i: number, j: number): P3 => {
    const t = i / 8;
    const q = lerp(-1, 1, j / 12);
    const h = 0.085 * Math.sin((0.12 + 0.88 * t) * Math.PI * 0.5) * (1 - q ** 4) ** 0.6;
    const base = deck(lerp(x0, x1, t), q * lerp(0.2, 0.25, t));
    return [base.p[0], base.p[1] + h - 0.002, base.p[2]];
  };
  gridded(paint, 9, 13, point, [1, 1, 1]);
  sheet(
    trim,
    2,
    13,
    (i, j) => {
      const p = point(8, j);
      const floor = deck(p[0], p[2]).p[1];
      return { p: [p[0] - 0.012, i ? p[1] : floor, p[2]], n: [1, 0, 0] };
    },
    shade(BLACK, 0.5),
  );
  // Rear window slats.
  for (const t of steps(0.16, 0.86, 5)) {
    const edge = 0.74;
    sheet(
      trim,
      2,
      13,
      (i, j) => {
        const a = lerp(-edge, edge, j / 12);
        const at = cabin(
          cabinAcross(Math.abs(a), false),
          t + i * 0.1,
          a < 0 ? -1 : 1,
          0.016 + 0.022 * (1 - i),
        );
        return { p: at.p, n: unit3([at.n[0] * 0.4, 1, at.n[2]]) };
      },
      shade(BLACK, 1.15),
    );
  }
  // Stripe low on the flanks, kicking up at the rear.
  for (const s of SIDES) {
    const cols = n(30, 8);
    sheet(
      trim,
      3,
      cols + 1,
      (i, j) =>
        flank(lerp(D.axleR + D.archR + 0.08, D.axleF - D.archR - 0.08, j / cols), 0.4 + i * 0.03, s, 0.0045),
      CREAM,
    );
    const cap = flank(tail + 0.5, 0.86, s);
    lens(trim, cap.p, cap.n, 0.05, 0.012, CHROME, 18, 3);
  }
}

/** Wing on two posts, louvres over the engine, and air for it from the sides. */
function saetta({ paint, trim, brakeLamps }: CarParts, n: Count): void {
  const dark = shade(BLACK, 1.1);
  // Louvres down the engine cover.
  for (const x of steps(-1.3, -0.72, 6)) {
    const y = (z: number): number => {
      const t = Math.min(1, Math.max(0, (x - D.cabin.rear[0]) / (D.cabin.rear[1] - D.cabin.rear[0])));
      return lerp(D.cabin.y[0], D.cabin.y[1], t) + 0.055 - 0.06 * z * z;
    };
    sheet(
      trim,
      2,
      9,
      (i, j) => {
        const z = lerp(-0.36, 0.36, j / 8);
        return { p: [x + (i ? -0.05 : 0.045), y(z) + (i ? 0.012 : 0.03), z], n: unit3([-0.35, 1, 0]) };
      },
      dark,
    );
  }
  // Wing: a rounded plank with end plates.
  const [wx, wy, half] = [-1.8, 1.13, 0.84];
  const section = Array.from({ length: 15 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    const c = Math.cos(a);
    return [0.17 * c, 0.022 * Math.sin(a) * (1.15 + 0.55 * c) - 0.03 * c] as const;
  });
  sheet(
    paint,
    section.length,
    n(16, 6) + 1,
    (i, j) => {
      const z = lerp(-half, half, j / n(16, 6));
      const [x, y] = section[i]!;
      const [xa, ya] = section[(i + 13) % 14]!;
      const [xb, yb] = section[(i + 1) % 14]!;
      return { p: [wx + x, wy + y - 0.03 * (z / half) ** 2, z], n: unit3([yb - ya, xa - xb, 0]) };
    },
    [1, 1, 1],
  );
  for (const s of SIDES) {
    roundBox(
      trim,
      wx - 0.2,
      wy - 0.12,
      s * half - 0.011,
      wx + 0.19,
      wy + 0.055,
      s * half + 0.011,
      0.01,
      dark,
      2,
    );
    const foot = deck(-1.68, s * 0.42).p;
    bar(
      trim,
      [add3(foot, [0, -0.02, 0]), [-1.74, 1.02, s * 0.42], [wx, wy - 0.01, s * 0.42]],
      0.018,
      dark,
      7,
    );
    // Intake ahead of the rear wheel: a scooped, tapering mouth.
    pane(
      trim,
      (x, y) => flank(x + (y - 0.55) * 0.35, y, s, 0.004),
      (y) => [lerp(-0.72, -0.66, (y - 0.42) / 0.26), lerp(-0.34, -0.5, (y - 0.42) / 0.26)],
      0.42,
      0.68,
      0.05,
      shade(BLACK, 0.55),
      n(8, 4),
      n(5, 3),
    );
    for (const y of steps(0.47, 0.63, 3))
      bar(
        trim,
        steps(-0.7, -0.44, 5).map((x) => flank(x + (y - 0.55) * 0.35, y, s, 0.01).p),
        0.006,
        dark,
        5,
      );
    // One stripe low along the flank.
    ribbon(
      trim,
      steps(-0.7, 0.72, n(14, 6)).map((x) => flank(x, 0.3, s)),
      0.045,
      CREAM,
      0.004,
    );
  }
  // Third lamp in the wing, and fins under the tail.
  roundBox(brakeLamps, wx - 0.178, wy + 0.012, -0.2, wx - 0.166, wy + 0.03, 0.2, 0.005, [1, 1, 1]);
  for (const z of steps(-0.6, 0.6, 5))
    roundBox(trim, D.tail + 0.02, 0.17, z - 0.01, D.tail + 0.42, 0.33, z + 0.01, 0.008, shade(BLACK, 0.8), 1);
}

/** Bull bar, lamps and luggage on the roof, a snorkel and the spare wheel on the back door. */
function mulo(c: CarParts, n: Count): void {
  const { trim } = c;
  const dark = shade(BLACK, 1.3);
  const front = D.nose + 0.17;
  bar(
    trim,
    [
      [front - 0.06, 0.5, -0.36],
      [front, 0.62, -0.36],
      [front + 0.01, 0.9, -0.34],
      [front - 0.01, 0.985, -0.26],
      [front, 1.0, 0],
      [front - 0.01, 0.985, 0.26],
      [front + 0.01, 0.9, 0.34],
      [front, 0.62, 0.36],
      [front - 0.06, 0.5, 0.36],
    ],
    0.024,
    dark,
    8,
  );
  bar(
    trim,
    steps(-0.35, 0.35, 4).map((z) => [front, 0.8, z]),
    0.018,
    dark,
    7,
  );
  const top = rack(trim, -1.62, 0.28, 0.62, 0.1, 9, dark);
  for (const z of [-0.45, -0.15, 0.15, 0.45]) spot(c, [0.34, top(0.28) + 0.075, z], 0.075, n);
  suitcase(trim, -0.35, top(-0.35) + 0.012, -0.28, 0.7, 0.24, 0.5, rgb(0x7c8a5c));
  suitcase(trim, -1.12, top(-1.1) + 0.012, -0.3, 0.6, 0.18, 0.42);
  // Rolled canvas and a jerrycan.
  bar(
    trim,
    steps(-1.45, -0.1, 6).map((x) => [x, top(x) + 0.1, 0.36]),
    0.095,
    rgb(0xd8b98a),
    n(14, 8),
  );
  for (const x of [-1.15, -0.4])
    torus(trim, [x, top(x) + 0.1, 0.36], [1, 0, 0], 0.097, 0.009, LEATHER, n(16, 8), 5);
  roundBox(trim, -1.6, top(-1.6) + 0.01, -0.02, -1.44, top(-1.6) + 0.3, 0.2, 0.03, rgb(0xb5442f), 2);
  // Snorkel up the windscreen pillar.
  const start = flank(1.05, 0.98, 1, 0.02).p;
  bar(
    trim,
    [start, add3(start, [-0.1, 0.05, 0.03]), [0.76, 1.16, 0.835], [0.56, 1.62, 0.79], [0.55, 1.78, 0.785]],
    0.028,
    dark,
    n(9, 6),
  );
  roundBox(trim, 0.5, 1.76, 0.74, 0.62, 1.88, 0.83, 0.025, dark, 2);
  // Spare wheel.
  const at: P3 = [D.tail - 0.03, 1.02, 0.12];
  lathe(
    trim,
    at,
    [-1, 0, 0],
    [
      [0.2, 0],
      [0.36, 0.0],
      [0.385, 0.04],
      [0.385, 0.16],
      [0.36, 0.2],
      [0.27, 0.215],
      [0.24, 0.19],
      [0.22, 0.17],
      [0.1, 0.16],
      [0.09, 0.19],
      [0, 0.2],
    ],
    n(30, 12),
    [...Array.from({ length: 6 }, () => shade(BLACK, 1.15)), CREAM, CREAM, CREAM, CHROME, CHROME],
  );
  // Rubber lips over the wheels, steps under the doors.
  for (const s of SIDES) {
    for (const a of [D.axleF, D.axleR]) {
      moulding(
        trim,
        steps(-0.12, Math.PI + 0.12, n(22, 9)).map((t) => {
          const x = a + Math.cos(t) * (D.archR + 0.035);
          const y = D.archY + Math.sin(t) * (D.archR + 0.035);
          const e = flank(x, Math.max(D.sill[0], Math.min(y, 1.0)), s);
          return { p: [x, y, e.p[2]], n: [0, 0, s] } satisfies Spot;
        }),
        [
          [-0.02, -0.04],
          [0.045, -0.034],
          [0.055, 0],
          [0.04, 0.036],
          [-0.01, 0.045],
        ],
        dark,
        () => 1,
      );
    }
    roundBox(trim, -0.66, 0.38, s * 0.86 - 0.09, 0.66, 0.415, s * 0.86 + 0.09, 0.015, dark, 2);
  }
}

/** Two-tone front, roof rack with surfboards and bags, curtains drawn back. */
function nonna(c: CarParts, n: Count): void {
  const { trim } = c;
  // The cream of the roof sweeps down the nose to a point.
  const rows = n(12, 6);
  const cols = n(26, 12);
  sheet(
    trim,
    rows + 1,
    cols + 1,
    (i, j) => {
      const q = lerp(-1, 1, j / cols);
      const z = q * 0.8;
      const low = 0.5 + 0.44 * Math.abs(q) ** 1.35;
      return across(z || 1e-4, lerp(low, 0.972, i / rows), true, 0.004);
    },
    CREAM,
  );
  for (const s of SIDES) {
    bar(
      trim,
      steps(0, 1, n(14, 7)).map((q) => across(s * (q * 0.8 || 1e-4), 0.5 + 0.44 * q ** 1.35, true, 0.006).p),
      0.009,
      CHROME,
      6,
    );
    // Bright strip round the waist.
    bar(
      trim,
      steps(uAt(D.tail + 0.06), uAcross(0.8, 0.95, true), n(34, 12)).map((u) => skin(u, -0.03, s, 0.004).p),
      0.011,
      CHROME,
      6,
    );
    // Curtains gathered at the edges of the rear windows.
    const red = rgb(0xe2725b);
    for (const [r0, r1, f0, f1] of D.cabin.windows.slice(0, 3)) {
      for (const [low, high, d] of [
        [r0 + 0.03, r1 + 0.03, 1],
        [f0 - 0.03, f1 - 0.03, -1],
      ] as const) {
        sheet(
          trim,
          5,
          7,
          (i, j) => {
            const t = lerp(0.12, 0.88, i / 4);
            const k = j / 6;
            const e = cabin(
              cabinAlong(lerp(low, high, t) + d * k * 0.13 * (0.75 + 0.25 * Math.cos(t * 5)), t),
              t,
              s,
            );
            return lift({ p: e.p, n: e.n }, 0.001 + 0.004 * Math.sin(k * 14));
          },
          red,
        );
      }
    }
  }
  const crest = across(1e-4, 0.8, true, 0.006);
  torus(trim, crest.p, crest.n, 0.105, 0.01, CHROME, n(28, 12), 6);
  lens(trim, crest.p, crest.n, 0.085, 0.012, rgb(0xe2725b), n(24, 10), 3);
  // Roof: boards, bags and a rack to tie them to.
  const top = rack(trim, -1.7, 0.7, 0.56, 0.085, 7);
  const board = (x: number, z: number, length: number, y: number, tint: P3): void => {
    for (const side of SIDES)
      sheet(
        trim,
        n(18, 8) + 1,
        9,
        (i, j) => {
          const t = i / n(18, 8);
          const q = lerp(-1, 1, j / 8);
          const w = 0.24 * Math.sin(Math.PI * t) ** 0.55;
          const rocker = 0.13 * Math.max(0, 2 * t - 1) ** 3;
          return {
            p: [x + (t - 0.5) * length, y + rocker + side * 0.024 * Math.sqrt(1 - q * q * 0.98), z + q * w],
            n: unit3([0, side, q * 0.5]),
          };
        },
        (p) => (Math.abs(p[2] - z) < 0.018 ? WOOD : Math.abs(p[0] - x - 0.55) < 0.12 ? CREAM : tint),
      );
    lathe(
      trim,
      [x - length * 0.42, y + 0.08, z],
      [0, 1, 0],
      [
        [0.05, -0.03],
        [0.012, 0.09],
        [0, 0.1],
      ],
      8,
      dark,
    );
  };
  const dark = shade(BLACK, 1.3);
  board(-0.5, 0.27, 2.5, top(-0.5) + 0.045, rgb(0x5fb3ad));
  board(-0.62, 0.25, 2.2, top(-0.5) + 0.125, rgb(0xf0b44c));
  suitcase(trim, -0.2, top(-0.2) + 0.012, -0.28, 0.62, 0.22, 0.42);
  suitcase(trim, -0.95, top(-0.95) + 0.012, -0.27, 0.5, 0.17, 0.38, rgb(0x4f8f88));
  ellipsoid(trim, [-1.42, top(-1.42) + 0.12, -0.26], [0.22, 0.12, 0.2], rgb(0xd8b98a), n(14, 8), n(9, 5));
}

/** Flames down the sides, a hoop of lamps over the load bed, stacks, and all that holds up the body. */
function colosso(c: CarParts, n: Count): void {
  const { trim } = c;
  const dark = shade(BLACK, 1.25);
  const steel = rgb(0x8f8a92);
  const coil = rgb(0xf0b030);
  const { axleF, axleR, archY: hub } = D;

  // Frame rails under the body, with outriggers up to it.
  for (const s of SIDES) {
    bar(
      trim,
      [
        [-2.1, 1.05, s * 0.42],
        [-0.9, 0.98, s * 0.42],
        [0.9, 0.98, s * 0.42],
        [2.1, 1.05, s * 0.42],
      ],
      0.055,
      dark,
      n(9, 5),
    );
    for (const x of [-0.62, 0.62])
      bar(
        trim,
        [
          [x, 0.98, s * 0.42],
          [x, 1.12, s * 0.72],
        ],
        0.035,
        dark,
        6,
      );
  }
  for (const x of [-2.0, -0.7, 0.7, 2.0])
    bar(
      trim,
      [
        [x, 1.0, -0.42],
        [x, 1.0, 0.42],
      ],
      0.04,
      dark,
      6,
    );
  roundBox(trim, -0.42, 0.78, -0.26, 0.4, 1.08, 0.26, 0.08, shade(dark, 0.9), 2);

  for (const a of [axleF, axleR]) {
    const d = Math.sign(a);
    // Axle with its differential, and links back to the middle of the frame.
    bar(
      trim,
      [
        [a, hub, -0.98],
        [a, hub, 0.98],
      ],
      0.075,
      steel,
      n(10, 6),
    );
    ellipsoid(trim, [a, hub, 0.1], [0.2, 0.19, 0.17], steel, n(16, 8), n(10, 6));
    lens(trim, [a + d * 0.19, hub, 0.1], [d, 0, 0], 0.11, 0.02, coil, n(16, 8), 2);
    bar(
      trim,
      [
        [a - d * 0.1, hub, 0.1],
        [d * 0.36, 0.92, 0],
      ],
      0.04,
      CHROME,
      n(8, 5),
    );
    for (const s of SIDES) {
      bar(
        trim,
        [
          [a, hub - 0.06, s * 0.66],
          [d * 0.4, 0.93, s * 0.42],
        ],
        0.032,
        CHROME,
        n(8, 5),
      );
      // Coil over damper, leaning in at the top.
      const foot: P3 = [a - d * 0.1, hub + 0.02, s * 0.76];
      const head: P3 = [a - d * 0.2, 1.42, s * 0.56];
      bar(trim, [foot, head], 0.03, CHROME, n(8, 5));
      const along = (t: number): P3 => [
        lerp(foot[0], head[0], t),
        lerp(foot[1], head[1], t),
        lerp(foot[2], head[2], t),
      ];
      const turns = 7;
      bar(
        trim,
        steps(0, 1, n(turns * 10, turns * 5)).map((t) => {
          const p = along(0.12 + t * 0.8);
          const w = t * turns * Math.PI * 2;
          return [p[0] + Math.cos(w) * 0.078, p[1], p[2] + Math.sin(w) * 0.078];
        }),
        0.017,
        coil,
        n(6, 4),
      );
      // A second damper on the far side of the axle.
      bar(
        trim,
        [
          [a + d * 0.1, hub + 0.02, s * 0.7],
          [a + d * 0.24, 1.36, s * 0.58],
        ],
        0.036,
        rgb(0xd9543f),
        n(8, 5),
      );
    }
  }

  // Flames, licking back from the front wheels.
  const hot = rgb(0xffd45e);
  const warm = rgb(0xf0702c);
  const tongues = [
    // Root and tip along the car, height at each, thickness at the root.
    [2.12, 0.98, 1.6, 1.61, 0.075],
    [2.08, 0.36, 1.53, 1.53, 0.085],
    [0.95, -0.28, 1.45, 1.42, 0.08],
    [0.88, -0.02, 1.35, 1.3, 0.075],
    [0.82, 0.12, 1.25, 1.19, 0.065],
  ] as const;
  for (const s of SIDES)
    for (const [i, [x0, x1, y0, y1, thick]] of tongues.entries())
      for (const [k, tint, out] of [
        [1, warm, 0.004],
        [0.52, hot, 0.0065],
      ] as const) {
        const cols = n(26, 8);
        sheet(
          c.art ?? trim,
          3,
          cols + 1,
          (r, j) => {
            const t = j / cols;
            const x = lerp(x0, lerp(x0, x1, 0.55 + 0.45 * k), t);
            const mid = lerp(y0, y1, t) + 0.035 * Math.sin(t * 6.5 + i * 1.3) * t;
            const w = thick * k * (1 - t) ** 0.75 * (0.75 + 0.45 * Math.sin(Math.min(1, t * 2.2) * Math.PI));
            return flank(x, mid + (r - 1) * w, s, out);
          },
          tint,
        );
      }

  // Scoop through the bonnet, with the throats of the carburettors in it.
  roundBox(trim, 1.12, 1.76, -0.25, 1.78, 1.98, 0.25, 0.07, CHROME, 3);
  roundBox(trim, 1.74, 1.8, -0.21, 1.8, 1.95, 0.21, 0.025, shade(BLACK, 0.6), 2);
  for (const z of [-0.1, 0.1])
    lathe(
      trim,
      [1.4, 1.96, z],
      [0, 1, 0],
      [
        [0.06, 0],
        [0.06, 0.06],
        [0.085, 0.1],
        [0.075, 0.1],
        [0.03, 0.03],
      ],
      n(14, 8),
      coil,
    );

  // Load bed under a black cover, with rails along it.
  sheet(
    trim,
    n(10, 4) + 1,
    9,
    (i, j) => deck(lerp(-2.24, -0.86, i / n(10, 4)), lerp(-0.7, 0.7, j / 8), 0.012),
    dark,
  );
  for (const x of steps(-2.05, -1.05, 5))
    bar(
      trim,
      steps(-0.68, 0.68, 6).map((z) => deck(x, z, 0.016).p),
      0.012,
      shade(BLACK, 1.7),
      5,
    );

  // Hoop behind the cab with a row of lamps along the top, and stays down to the bed.
  const hoop = -0.98;
  for (const x of [hoop, hoop - 0.16])
    bar(
      trim,
      [
        [x, 1.7, -0.74],
        [x, 2.2, -0.7],
        [x, 2.42, -0.58],
        [x, 2.47, -0.4],
        [x, 2.48, 0],
        [x, 2.47, 0.4],
        [x, 2.42, 0.58],
        [x, 2.2, 0.7],
        [x, 1.7, 0.74],
      ],
      0.035,
      CHROME,
      n(9, 6),
    );
  for (const s of SIDES) {
    bar(
      trim,
      [
        [hoop - 0.16, 2.36, s * 0.62],
        [-1.98, 1.74, s * 0.66],
      ],
      0.03,
      CHROME,
      n(8, 5),
    );
    // Exhaust stacks up behind the cab, cut on the slant.
    bar(
      trim,
      [
        [-1.3, 1.7, s * 0.6],
        [-1.3, 2.5, s * 0.6],
        [-1.34, 2.64, s * 0.61],
        [-1.44, 2.74, s * 0.62],
      ],
      0.055,
      CHROME,
      n(12, 6),
    );
    lens(trim, [-1.44, 2.741, s * 0.62], unit3([-0.7, 0.7, 0]), 0.047, 0.001, shade(BLACK, 0.5), n(12, 6), 1);
    roundBox(trim, -1.38, 1.86, s * 0.6 - 0.08, -1.22, 2.34, s * 0.6 + 0.08, 0.05, shade(CHROME, 0.8), 2);
    // Steps below the doors.
    bar(
      trim,
      [
        [-0.5, 1.1, s * 0.86],
        [-0.46, 0.94, s * 1.0],
        [0.46, 0.94, s * 1.0],
        [0.5, 1.1, s * 0.86],
      ],
      0.03,
      CHROME,
      n(8, 5),
    );
  }
  for (const z of [-0.48, -0.16, 0.16, 0.48]) spot(c, [hoop + 0.04, 2.6, z], 0.1, n);
}

/** A wing on two thin legs, and round lamps with a ring about them. */
function skyline(c: CarParts, n: Count): void {
  for (const s of [-1, 1]) {
    c.trim.beam([-2.02, 0.93, s * 0.48], [-2.2, 1.2, s * 0.48], 0.014, BLACK);
    c.trim.beam([-2.12, 0.93, s * 0.48], [-2.2, 1.2, s * 0.48], 0.014, BLACK);
    c.paint.box(-2.38, 1.14, s * 0.86 - 0.012, -2.08, 1.28, s * 0.86 + 0.012, [1, 1, 1], { bottom: true });
  }
  c.trim.box(-2.34, 1.2, -0.86, -2.1, 1.225, 0.86, BLACK, { bottom: true });
  // One wide pipe.
  bar(
    c.trim,
    [
      [-2.0, 0.27, 0.52],
      [-2.32, 0.28, 0.52],
    ],
    0.055,
    CHROME,
    n(16, 8),
  );
}

const FITTINGS: Record<CarId, ((c: CarParts, n: Count) => void) | null> = {
  rondine: null,
  cicala,
  toro,
  saetta,
  mulo,
  colosso,
  nonna,
  skyline,
};

export function fit(c: CarParts, n: Count): void {
  FITTINGS[D.id]?.(c, n);
}
