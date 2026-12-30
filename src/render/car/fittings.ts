/** What sets the cars apart beyond their shape: stripes, racks, wings, spare wheels and luggage. */
import { lerp } from '../../core/math';
import type { CarId } from '../../vehicle/specs';
import {
  add3,
  bar,
  lathe,
  lens,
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
import { across, cabin, cabinAcross, D, deck, flank, roof, skin } from './shape';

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
function rondine({ paint, trim }: CarParts, n: Count): void {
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

/** The great flat tail of a turbo, with a rubber edge and a grille in it. */
function falco({ paint, trim }: CarParts, n: Count): void {
  const dark = shade(BLACK, 1.1);
  const [front, back, half] = [-1.32, -2.06, 0.66];
  const cols = n(20, 8);
  /** The top of it: narrower where it leaves the body, and turned up all round the edge. */
  const at = (i: number, j: number, under: number): P3 => {
    const t = i / 6;
    const q = lerp(-1, 1, j / cols);
    const x = lerp(front, back + 0.1 * q * q, t);
    const y = lerp(0.925, 0.945, t) + 0.05 * Math.max(0, t - 0.55) ** 2 * 5 + 0.03 * q ** 6;
    return [x, y - under * Math.min(1, t * 3), q * lerp(half * 0.86, half, t)];
  };
  gridded(paint, 7, cols + 1, (i, j) => at(i, j, 0), [1, 1, 1]);
  gridded(paint, 7, cols + 1, (i, j) => at(6 - i, j, 0.035), [1, 1, 1]);
  bar(
    trim,
    [
      ...steps(0, 6, 5).map((i) => at(i, 0, 0.016)),
      ...steps(1, cols - 1, cols - 2).map((j) => at(6, j, 0.016)),
      ...steps(6, 0, 5).map((i) => at(i, cols, 0.016)),
    ],
    0.026,
    dark,
    n(8, 5),
  );
  // It stands on a pedestal over the engine.
  roundBox(paint, -1.86, 0.72, -0.44, -1.36, 0.92, 0.44, 0.05, [1, 1, 1], 2);
  roundBox(trim, -1.78, 0.928, -0.4, -1.42, 0.944, 0.4, 0.006, shade(BLACK, 0.8), 1);
  for (const x of steps(-1.75, -1.45, 7))
    roundBox(trim, x - 0.008, 0.94, -0.39, x + 0.008, 0.952, 0.39, 0.003, dark, 1);
  for (const s of SIDES) {
    // Its name in a band along the sills, and stone guards ahead of the hips.
    ribbon(
      trim,
      steps(D.axleR + D.archR + 0.1, D.axleF - D.archR - 0.1, n(16, 6)).map((x) => flank(x, 0.3, s)),
      0.05,
      dark,
      0.004,
    );
    pane(
      trim,
      (x, y) => flank(x, y, s, 0.004),
      () => [D.axleR + D.archR + 0.015, D.axleR + D.archR + 0.1],
      0.38,
      0.62,
      0.03,
      dark,
      n(4, 2),
      n(5, 3),
    );
  }
}

/** Lamps for the night stage, a wing over the back window, and air for the turbo. */
function lupo(c: CarParts, n: Count): void {
  const { paint, trim } = c;
  const dark = shade(BLACK, 1.1);
  // Four lamps on a bar before the grille.
  const x = D.nose + 0.1;
  bar(
    trim,
    steps(-0.56, 0.56, 8).map((z) => [x - 0.05 - 0.05 * z * z, 0.525, z]),
    0.014,
    dark,
    6,
  );
  for (const z of [-0.45, -0.16, 0.16, 0.45]) spot(c, [x + 0.02 - 0.05 * z * z, 0.615, z], 0.088, n);
  // Louvres either side of the bulge in the bonnet.
  for (const s of SIDES)
    for (const at of steps(1.15, 1.5, 6))
      ribbon(
        trim,
        steps(0.3, 0.5, 4).map((z) => deck(at, s * z)),
        0.026,
        shade(BLACK, 0.7),
        0.003,
      );
  // A wing over the back window, standing up a little.
  const cols = n(16, 6);
  const wing = (i: number, j: number): P3 => {
    const q = lerp(-1, 1, j / cols);
    const [a, b] = (
      [
        [-1.3, 0.004],
        [-1.45, 0.012],
        [-1.6, 0.03],
        [-1.6, 0.005],
        [-1.44, -0.03],
      ] as const
    )[i]!;
    return [a + 0.05 * q * q, roof(-1.3, q * 0.5).p[1] + b, q * 0.53];
  };
  gridded(paint, 5, cols + 1, wing, [1, 1, 1]);
  // Three bands along the sides, as on every one that won something.
  for (const s of SIDES)
    for (const [k, color] of [rgb(0x1f3f86), rgb(0x4aa3d8), rgb(0xc8362b)].entries())
      sheet(
        trim,
        2,
        n(30, 8) + 1,
        (i, j) =>
          flank(
            lerp(D.axleR + D.archR + 0.1, D.axleF - D.archR - 0.1, j / n(30, 8)),
            0.42 + k * 0.05 + i * 0.045,
            s,
            0.004,
          ),
        color,
      );
}

/** Bright whiskers and a little shield at the front, slots for the engine behind, and a holiday on the roof. */
function pulce({ trim }: CarParts): void {
  for (const s of SIDES)
    bar(
      trim,
      steps(0.04, 0.3, 6).map((z) => across(s * z, 0.56 + 0.02 * z, true, 0.006).p),
      (t) => 0.009 - 0.005 * t,
      CHROME,
      6,
    );
  // A spear of chrome down the middle of the bonnet.
  bar(
    trim,
    steps(D.cabin.front[0] + 0.12, D.nose - 0.24, 8).map((x) => deck(x, 0, 0.004).p),
    0.007,
    CHROME,
    5,
  );
  for (const s of SIDES)
    for (let i = 0; i < 6; i++)
      ribbon(
        trim,
        steps(0.08, 0.34, 5).map((z) => across(s * z, 0.7 - i * 0.021, false)),
        0.009,
        shade(BLACK, 0.8),
        0.003,
      );
  const top = rack(trim, -0.76, 0.02, 0.34, 0.07, 5);
  suitcase(trim, -0.4, top(-0.4) + 0.012, 0, 0.56, 0.16, 0.42);
  suitcase(trim, -0.42, top(-0.4) + 0.18, 0.03, 0.42, 0.11, 0.3, rgb(0x3f6f8c));
}

/** A bright line round the waist, a big badge, a roof rack, and boards for a coast that is a long way off. */
function lumaca({ trim }: CarParts, n: Count): void {
  // The badge between the lamps.
  const badge = across(0, 0.9, true, 0.004);
  torus(trim, badge.p, badge.n, 0.145, 0.013, CREAM, n(28, 12), 6);
  for (const s of SIDES)
    bar(
      trim,
      [
        [0.02, -0.1],
        [0.055, 0.0],
        [0.1, 0.09],
      ].map(([z, y]) => across(s * z!, 0.9 + y!, true, 0.008).p),
      0.011,
      CREAM,
      6,
    );
  // Where the two colours meet.
  for (const s of SIDES)
    bar(
      trim,
      steps(0, 1.9, n(40, 14)).map((u) => skin(u, -0.02, s, 0.004).p),
      0.011,
      CHROME,
      n(6, 4),
    );
  // The split in the windscreen.
  bar(
    trim,
    steps(0.06, 0.93, 5).map((t) => cabin(2, t, 1, 0.006).p),
    0.017,
    CREAM,
    6,
  );
  // Air for the engine, high up behind.
  for (const s of SIDES)
    for (const x of steps(-1.85, -1.55, 6))
      ribbon(
        trim,
        steps(0.88, 1.03, 3).map((y) => flank(x, y, s)),
        0.018,
        shade(BLACK, 0.9),
        0.003,
      );
  const top = rack(trim, -1.5, 0.5, 0.5, 0.1, 8);
  // Two boards, pointed at both ends.
  const board = (z: number, long: number, color: ReturnType<typeof rgb>, up: number): void => {
    for (const under of [0, 1])
      gridded(
        trim,
        9,
        n(24, 10) + 1,
        (i, j) => {
          const t = lerp(-1, 1, j / n(24, 10));
          const q = lerp(-1, 1, (under ? 8 - i : i) / 8);
          const w = 0.235 * Math.max(0, 1 - Math.abs(t) ** 2.6) ** 0.6;
          const y = top(-0.5) + 0.03 + up + 0.09 * Math.max(0, t) ** 4 + (under ? 0 : 0.045 * (1 - q * q));
          return [-0.5 + t * long, y, z + q * w];
        },
        color,
      );
    bar(
      trim,
      steps(-0.94, 0.94, n(14, 6)).map((t) => [
        -0.5 + t * long,
        top(-0.5) + 0.077 + up + 0.09 * Math.max(0, t) ** 4,
        z,
      ]),
      0.006,
      CREAM,
      5,
    );
  };
  board(-0.24, 1.15, rgb(0x2f8f93), 0);
  board(0.25, 1.02, rgb(0xe0843a), 0);
}

const FITTINGS: Record<CarId, ((c: CarParts, n: Count) => void) | null> = {
  rondine,
  cicala,
  saetta,
  mulo,
  colosso: null,
  skyline,
  falco,
  lupo,
  pulce,
  lumaca,
};

export function fit(c: CarParts, n: Count): void {
  FITTINGS[D.id]?.(c, n);
}
