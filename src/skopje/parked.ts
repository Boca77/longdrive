/** The cars that stand about in the streets of Skopje: hatchbacks, small ones, estates and vans, kept simple. */
import type { BufferGeometry } from 'three';
import { GeoBuilder, type P3, rgb, shade } from '../render/geo';

export const CARS = ['hatch', 'small', 'estate', 'van'] as const;
export type CarKind = (typeof CARS)[number];
export const isCar = (kind: string): kind is CarKind => (CARS as readonly string[]).includes(kind);

interface Shape {
  /** Half its length and width. */
  long: number;
  half: number;
  /** Along the bonnet, over the doors and over the tail: how far along, and how high. */
  hull: readonly (readonly [number, number])[];
  /** Foot and head of the windscreen, then head and foot of the rear window; and the roof. */
  cabin: readonly [number, number, number, number];
  roof: number;
  /** Where the pillars between the side windows are. */
  posts: readonly number[];
  axles: readonly [number, number];
  /** Windows only in front. */
  blind?: boolean;
}

const SHAPES: Record<CarKind, Shape> = {
  hatch: {
    long: 2.05,
    half: 0.86,
    hull: [
      [2.05, 0.66],
      [1.95, 0.76],
      [1.05, 0.95],
      [-1.8, 1.0],
      [-2.05, 0.92],
    ],
    cabin: [1.02, 0.28, -1.42, -1.98],
    roof: 1.47,
    posts: [-0.38, -1.12],
    axles: [1.3, -1.28],
  },
  small: {
    long: 1.8,
    half: 0.79,
    hull: [
      [1.8, 0.68],
      [1.72, 0.76],
      [0.98, 0.93],
      [-1.6, 0.97],
      [-1.8, 0.9],
    ],
    cabin: [0.96, 0.36, -1.28, -1.76],
    roof: 1.43,
    posts: [-0.34],
    axles: [1.15, -1.13],
  },
  estate: {
    long: 2.24,
    half: 0.87,
    hull: [
      [2.24, 0.64],
      [2.12, 0.74],
      [1.12, 0.93],
      [-2.05, 0.98],
      [-2.24, 0.9],
    ],
    cabin: [1.08, 0.3, -1.86, -2.18],
    roof: 1.46,
    posts: [-0.42, -1.2],
    axles: [1.38, -1.36],
  },
  van: {
    long: 2.2,
    half: 0.92,
    hull: [
      [2.2, 0.78],
      [2.12, 0.9],
      [1.42, 1.12],
      [-2.1, 1.12],
      [-2.2, 1.05],
    ],
    cabin: [1.4, 0.82, -2.08, -2.18],
    roof: 1.86,
    posts: [-0.02],
    axles: [1.42, -1.3],
    blind: true,
  },
};

const WHITE = rgb(0xffffff);
const GLASS = rgb(0x26313a);
const GLINT = rgb(0x5f7480);
const TYRE = rgb(0x202124);
const HUB = rgb(0x9da2a6);
const PLASTIC = rgb(0x34373a);
const LAMP = rgb(0xe9ecea);
const RED = rgb(0xa3221d);
const PLATE = rgb(0xf0efe9);
const SILL = 0.3;

export interface Parked {
  /** White, for each to be painted in its own colour. */
  paint: BufferGeometry;
  rest: BufferGeometry;
}

export function parkedCar(kind: CarKind, fine: boolean): Parked {
  const { long, half, hull, cabin, roof, posts, axles, blind } = SHAPES[kind];
  const paint = new GeoBuilder();
  const rest = new GeoBuilder();
  const low = shade(WHITE, 0.72);
  const shoulder = (x: number): number => {
    for (let i = 0; i + 1 < hull.length; i++) {
      const [[a, u], [b, v]] = [hull[i]!, hull[i + 1]!];
      if (x <= a && x >= b) return u + ((v - u) * (a - x)) / (a - b);
    }
    return hull.at(-1)![1];
  };
  /** Both sides of something: the same corners on the left and, the other way round, on the right. */
  const sides = (
    g: GeoBuilder,
    [a, b, c, d]: readonly [P3, P3, P3, P3],
    color = WHITE,
    lit = color,
  ): void => {
    g.quad(a, b, c, d, color, lit);
    const flip = ([x, y, z]: P3): P3 => [x, y, -z];
    g.quad(flip(b), flip(a), flip(d), flip(c), color, lit);
  };
  // The hull, drawn in towards the nose and the tail.
  const w = (x: number): number => half - Math.max(0, Math.abs(x) - long + 0.35) * 0.28;
  for (let i = 0; i + 1 < hull.length; i++) {
    const [[a, u], [b, v]] = [hull[i]!, hull[i + 1]!];
    sides(
      paint,
      [
        [b, SILL, w(b)],
        [a, SILL, w(a)],
        [a, u, w(a) - 0.02],
        [b, v, w(b) - 0.02],
      ],
      low,
      WHITE,
    );
    paint.quad([b, v, w(b) - 0.02], [a, u, w(a) - 0.02], [a, u, 0.02 - w(a)], [b, v, 0.02 - w(b)], WHITE);
  }
  const [nose, tail] = [hull[0]!, hull.at(-1)!];
  const [wn, wt] = [w(nose[0]), w(tail[0])];
  paint.quad(
    [nose[0], SILL, wn],
    [nose[0], SILL, -wn],
    [nose[0], nose[1], -wn],
    [nose[0], nose[1], wn],
    low,
    WHITE,
  );
  paint.quad(
    [tail[0], SILL, -wt],
    [tail[0], SILL, wt],
    [tail[0], tail[1], wt],
    [tail[0], tail[1], -wt],
    low,
    WHITE,
  );
  // The cabin leans in towards its roof.
  const [f0, f1, r1, r0] = cabin;
  const [foot, head] = [half - 0.05, half - 0.2];
  const at = (x: number, t: number, z: number): P3 => {
    const y = shoulder(x);
    return [x, y + (roof - y) * t, z];
  };
  paint.quad([r1, roof, head], [f1, roof, head], [f1, roof, -head], [r1, roof, -head], WHITE);
  sides(paint, [at(r0, 0, foot), at(f0, 0, foot), [f1, roof, head], [r1, roof, head]]);
  const screen = (x0: number, x1: number, s: 1 | -1): void => {
    const [y0, m] = [shoulder(x0), 0.07];
    const [a, b]: P3[] = [
      [x0, y0, foot],
      [x1, roof, head],
    ];
    if (s > 0) paint.quad([x0, y0, foot], [x0, y0, -foot], [x1, roof, -head], [x1, roof, head], WHITE);
    else paint.quad([x0, y0, -foot], [x0, y0, foot], [x1, roof, head], [x1, roof, -head], WHITE);
    const p = (t: number, z: number): P3 => [
      a![0] + (b![0] - a![0]) * t + 0.012 * s,
      a![1] + (b![1] - a![1]) * t + 0.012,
      (foot + (head - foot) * t - m) * z,
    ];
    if (s > 0) rest.quad(p(0.05, 1), p(0.05, -1), p(0.92, -1), p(0.92, 1), GLASS, GLINT);
    else rest.quad(p(0.08, -1), p(0.08, 1), p(0.9, 1), p(0.9, -1), GLASS, GLINT);
  };
  screen(f0, f1, 1);
  screen(r0, r1, -1);
  // Side windows, between the pillars.
  const edge = (t: number, front: boolean): number =>
    front ? f0 + (f1 - f0) * t - 0.1 : r0 + (r1 - r0) * t + 0.1;
  const cuts = [null, ...posts, null];
  for (let i = 0; i + 1 < cuts.length; i++) {
    if (blind && i > 0) break;
    const [p, q] = [cuts[i], cuts[i + 1]];
    const x = (t: number, front: boolean): number => {
      const c = front ? p : q;
      return c === null || c === undefined ? edge(t, front) : c + (front ? -0.035 : 0.035);
    };
    const v = (t: number, front: boolean): P3 => {
      const [, y] = at(x(0.1, front), t, 0);
      return [x(t, front), y, foot + (head - foot) * t + 0.012];
    };
    if (x(0.86, true) - x(0.86, false) < 0.12) continue;
    sides(rest, [v(0.1, false), v(0.1, true), v(0.86, true), v(0.86, false)], GLASS, GLINT);
  }
  // Bumpers, lamps and plates.
  rest.box(nose[0] - 0.12, SILL - 0.05, -wn - 0.01, nose[0] + 0.05, 0.5, wn + 0.01, PLASTIC, {
    bottom: true,
  });
  rest.box(tail[0] - 0.05, SILL - 0.05, -wt - 0.01, tail[0] + 0.12, 0.5, wt + 0.01, PLASTIC, {
    bottom: true,
  });
  sides(
    rest,
    [
      [r0 + 0.3, SILL - 0.08, half - 0.03],
      [f0 + 0.4, SILL - 0.08, half - 0.03],
      [f0 + 0.4, SILL + 0.06, half + 0.008],
      [r0 + 0.3, SILL + 0.06, half + 0.008],
    ],
    PLASTIC,
  );
  const [fx, bx] = [nose[0] + 0.012, tail[0] - 0.012];
  for (const s of [1, -1]) {
    const [a, b] = s > 0 ? [wn - 0.02, wn - 0.4] : [0.4 - wn, 0.02 - wn];
    rest.quad([fx, 0.54, a!], [fx, 0.54, b!], [fx, nose[1] - 0.02, b!], [fx, nose[1] - 0.02, a!], LAMP);
    const [c, d] = s > 0 ? [wt - 0.24, wt - 0.02] : [0.02 - wt, 0.24 - wt];
    rest.quad([bx, 0.6, c!], [bx, 0.6, d!], [bx, tail[1] - 0.03, d!], [bx, tail[1] - 0.03, c!], RED);
  }
  if (fine) {
    rest.quad(
      [fx + 0.05, 0.34, 0.26],
      [fx + 0.05, 0.34, -0.26],
      [fx + 0.05, 0.45, -0.26],
      [fx + 0.05, 0.45, 0.26],
      PLATE,
    );
    rest.quad([bx, 0.62, -0.26], [bx, 0.62, 0.26], [bx, 0.73, 0.26], [bx, 0.73, -0.26], PLATE);
    rest.quad([fx, 0.54, 0.36], [fx, 0.54, -0.36], [fx, 0.63, -0.36], [fx, 0.63, 0.36], PLASTIC);
    // Mirrors, and the gaps round the doors.
    for (const s of [1, -1]) {
      const z = s * (half + 0.04);
      paint.box(
        f0 - 0.42,
        shoulder(f0) + 0.02,
        Math.min(z, z + s * 0.1),
        f0 - 0.28,
        shoulder(f0) + 0.15,
        Math.max(z, z + s * 0.1),
        WHITE,
        { bottom: true },
      );
    }
    for (const x of [f0 - 0.32, ...posts])
      sides(
        rest,
        [
          [x - 0.01, SILL + 0.08, half + 0.004],
          [x + 0.01, SILL + 0.08, half + 0.004],
          [x + 0.01, shoulder(x) - 0.02, half - 0.014],
          [x - 0.01, shoulder(x) - 0.02, half - 0.014],
        ],
        PLASTIC,
      );
  }
  // Wheels, in dark arches.
  const n = fine ? 12 : 6;
  for (const x of axles) {
    for (const s of [1, -1] as const) {
      const disc = (r: number, z: number, c = TYRE, from = 0, to = n): void => {
        for (let k = from; k < to; k++) {
          const [a, b] = [k, k + 1].map((v) => (v / n) * Math.PI * 2);
          const p: P3 = [x + Math.cos(a!) * r, 0.31 + Math.sin(a!) * r, z];
          const q: P3 = [x + Math.cos(b!) * r, 0.31 + Math.sin(b!) * r, z];
          if (s > 0) rest.tri([x, 0.31, z], p, q, c);
          else rest.tri([x, 0.31, z], q, p, c);
        }
      };
      const z = s * (half + 0.006);
      disc(0.37, z, PLASTIC, 0, n / 2);
      disc(0.31, z + s * 0.012);
      disc(0.19, z + s * 0.02, HUB);
      // The tread, where it shows under the sill.
      for (let k = n / 2; k < n; k++) {
        const [a, b] = [k, k + 1].map((v) => (v / n) * Math.PI * 2);
        const p = (v: number, side: number): P3 => [x + Math.cos(v) * 0.31, 0.31 + Math.sin(v) * 0.31, side];
        const [o, i] = [z + s * 0.012, z - s * 0.2];
        if (s > 0) rest.quad(p(b!, o), p(a!, o), p(a!, i), p(b!, i), TYRE);
        else rest.quad(p(a!, o), p(b!, o), p(b!, i), p(a!, i), TYRE);
      }
    }
  }
  return { paint: paint.build(), rest: rest.build() };
}
