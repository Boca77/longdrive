/** Parked cars as one sees them from the pavement: rounded bodies, curved glass, lamps, gaps and wheels. */
import { clamp01, lerp } from '../core/math';
import {
  cross3,
  curve,
  ellipsoid,
  lathe,
  lens,
  lift,
  sheet,
  type Spot,
  steps,
  unit3,
} from '../render/curves';
import { GeoBuilder, type P3, rgb, type Rgb } from '../render/geo';
import type { Parked, Shape } from './parked';

const WHITE = rgb(0xffffff);
const GLASS = rgb(0x1b2831);
const TYRE = rgb(0x1c1c1d);
const RIM = rgb(0xaeb3ba);
const WELL = rgb(0x0d0d0e);
const PLASTIC = rgb(0x2b2c2e);
const LAMP = rgb(0xdfe5e6);
const AMBER = rgb(0xc9792a);
const RED = rgb(0x8f1713);
const PLATE = rgb(0xe6e6e0);
const CHROME = rgb(0xc6cbd2);

/** Across the side and over the top: how far out and how far up, from the sill to the middle of the bonnet. */
const ROUND: readonly (readonly [out: number, up: number])[] = [
  [0.9, 0],
  [0.965, 0.1],
  [0.995, 0.32],
  [1, 0.55],
  [0.985, 0.8],
  [0.945, 0.94],
  [0.86, 1],
  [0.5, 1.03],
  [0, 1.045],
];
const N = ROUND.length - 1;
const OUT = curve(ROUND.map(([o], i) => [i, o]));
const UP = curve(ROUND.map(([, u], i) => [i, u]));

/** What a car on the move has made apart: lamps that are lit, and what blinks on its left. */
export interface Lit {
  lamps: GeoBuilder;
  blink: GeoBuilder;
}

/** With `lit` it is out in traffic: its lamps go in there, and its wheels are left out, as they turn. */
export function bodywork(s: Shape, lit: Lit | null = null): Parked {
  const { long, half, hull, cabin, roof, posts, axles, blind } = s;
  const paint = new GeoBuilder();
  const rest = new GeoBuilder();
  const top = curve([...hull].reverse());
  /** 0 along the middle, 1 at either end. */
  const end = (x: number): number => clamp01((Math.abs(x) - (long - 0.5)) / 0.5);
  const wide = (x: number): number => half * (0.74 + 0.26 * Math.sqrt(1 - end(x) ** 2));
  const low = (x: number): number => 0.2 + 0.06 * end(x) ** 2;
  const high = (x: number): number => top(x) - 0.07 * end(x) ** 5;

  /** On the body: how far along, and how far up the left side (0 to N), over the top and down the right. */
  const skin = (x: number, v: number): P3 => {
    const [side, k] = v <= N ? [1, v] : [-1, 2 * N - v];
    return [x, lerp(low(x), high(x), UP(k)), side * OUT(k) * wide(x)];
  };
  const spot = (f: (a: number, b: number) => P3, a: number, b: number, from: P3): Spot => {
    const e = 2e-3;
    const p = f(a, b);
    const [a0, a1, b0, b1] = [f(a - e, b), f(a + e, b), f(a, b - e), f(a, b + e)];
    let n = unit3(
      cross3([a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]], [b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2]]),
    );
    if (n[0] * (p[0] - from[0]) + n[1] * (p[1] - from[1]) + n[2] * (p[2] - from[2]) < 0)
      n = [-n[0], -n[1], -n[2]];
    return { p, n };
  };
  const inner = (x: number): P3 => [x * 0.7, 0.45, 0];
  const onBody = (x: number, v: number): Spot => spot(skin, x, v, inner(x));
  /** A piece of the body, laid over it. */
  const over = (
    x0: number,
    x1: number,
    v0: number,
    v1: number,
    c: Rgb,
    out = 0.004,
    n = 5,
    to = rest,
    flips = [false, true],
  ): void => {
    for (const flip of flips)
      sheet(
        to,
        n,
        n,
        (i, j) => {
          const v = lerp(v0, v1, j / (n - 1));
          // Closer together towards the end of the car, where it curves in.
          const t = i / (n - 1);
          const u = x1 > long - 0.05 ? 1 - (1 - t) ** 2.4 : x0 < 0.05 - long ? t ** 2.4 : t;
          return lift(onBody(lerp(x0, x1, u), flip ? 2 * N - v : v), out);
        },
        c,
      );
  };

  // The body itself, with more rings where it curves in.
  const ease = [0, 0.03, 0.08, 0.16, 0.28, 0.42];
  const rings = [
    ...ease.map((d) => -long + d),
    ...steps(-long + 0.62, long - 0.62, 9),
    ...ease.map((d) => long - d).reverse(),
  ];
  const across = Array.from({ length: 2 * N * 2 + 1 }, (_, i) => i / 2);
  sheet(paint, rings.length, across.length, (i, j) => onBody(rings[i]!, across[j]!), WHITE);
  /** The face at either end, that bulges a little. */
  const face = (d: 1 | -1, z: number, y: number, out = 0): Spot => {
    const w = wide(long);
    return {
      p: [d * (long + 0.05 * (1 - (z / w) ** 2) + out), y, z],
      n: unit3([1 * d, 0.06, (z / w) * 0.4]),
    };
  };
  for (const d of [1, -1] as const) {
    sheet(
      paint,
      3,
      across.length,
      (i, j) => {
        const k = [1, 0.88, 0][i]!;
        const [, y, z] = skin(d * long, across[j]!);
        // Fanned out from the foot, so that nothing is left open below.
        const mid = low(long);
        const f = face(d, z * k, lerp(mid, y, k));
        return i ? f : { p: [d * long, y, z], n: unit3([f.n[0], f.n[1] + (y - 0.55) * 1.6, f.n[2] + z]) };
      },
      WHITE,
    );
    /** Something flat on that face. */
    const put = (z0: number, z1: number, y0: number, y1: number, c: Rgb, out = 0.006, to = rest): void =>
      sheet(to, 2, 5, (i, j) => face(d, lerp(z0, z1, j / 4), i ? y1 : y0, out), c);
    const w = wide(long);
    const lid = high(d * long);
    put(-w, w, low(long), 0.4, PLASTIC, 0.02);
    for (const side of [1, -1]) {
      if (lit && d < 0)
        put(side * w * 0.52, side * w * 0.97, lid - 0.19, lid - 0.05, WHITE, 0.006, lit.lamps);
      else {
        rest.glow = lit ? 1 : 0;
        put(side * w * 0.52, side * w * 0.97, lid - 0.19, lid - 0.05, d > 0 ? LAMP : RED);
        rest.glow = 0;
      }
      if (lit && side < 0)
        put(side * w * 0.8, side * w * 0.96, lid - 0.2, lid - 0.15, WHITE, 0.012, lit.blink);
      if (d > 0) put(side * w * 0.6, side * w * 0.8, 0.27, 0.35, WELL, 0.024);
    }
    if (d > 0) put(-w * 0.46, w * 0.46, lid - 0.17, lid - 0.07, WELL);
    put(-0.26, 0.26, d > 0 ? 0.3 : lid - 0.2, d > 0 ? 0.41 : lid - 0.09, PLATE, d > 0 ? 0.028 : 0.01);
    put(-0.05, 0.05, lid - 0.13 + (d > 0 ? 0 : 0.08), lid - 0.1 + (d > 0 ? 0.03 : 0.11), CHROME, 0.012);
  }
  // Lamps reach round the corners, plastic along the foot.
  over(long - 0.2, long - 0.005, 2.6, 5, LAMP, 0.005);
  over(long - 0.25, long - 0.2, 2.9, 4.7, AMBER, 0.005, 3);
  if (lit) over(-long + 0.005, -long + 0.17, 2.6, 5, WHITE, 0.005, 5, lit.lamps);
  else over(-long + 0.005, -long + 0.17, 2.6, 5, RED, 0.005);
  over(axles[1] + 0.36, axles[0] - 0.36, 0, 1.25, PLASTIC, 0.006, 4);
  over(axles[0] + 0.36, long - 0.004, 0, 1.6, PLASTIC, 0.008, 9);
  over(-long + 0.004, axles[1] - 0.36, 0, 1.6, PLASTIC, 0.008, 9);

  // The cabin: screens before and behind, sides that lean in, and the roof.
  const [f0, f1, r1, r0] = cabin;
  const belt = (x: number): number => high(x) - 0.015;
  const lean = (t: number): number => half * 0.93 - half * 0.17 * t - half * 0.05 * t ** 4;
  const front = (t: number): number => lerp(f0, f1, t);
  const back = (t: number): number => lerp(r0, r1, t);
  const crown = (w: number): number => 0.05 * (1 - w * w);
  const screen =
    (x: (t: number) => number, d: number) =>
    (t: number, w: number): P3 => [
      x(t) + d * 0.09 * (1 - w * w) * (1 - 0.6 * t),
      lerp(belt(x(0)), roof, t) + crown(w) * t,
      w * lean(t),
    ];
  const side =
    (d: number) =>
    (u: number, t: number): P3 => {
      const x = lerp(back(t), front(t), u);
      return [x, lerp(belt(x), roof, t), d * lean(t)];
    };
  const middle: P3 = [(f1 + r1) / 2, 0.9, 0];
  const grid = (
    g: GeoBuilder,
    f: (a: number, b: number) => P3,
    [a0, a1, b0, b1]: readonly number[],
    c: Rgb,
    out: number,
    n = 6,
    soften = 0,
  ): void =>
    sheet(
      g,
      n,
      n,
      (i, j) => {
        const [a, b] = [lerp(a0!, a1!, i / (n - 1)), lerp(b0!, b1!, j / (n - 1))];
        const s0 = spot(f, a, b, middle);
        // Towards its edges a panel turns over into the next.
        const z = Math.sign(s0.p[2]) * soften * Math.abs(b) ** 6;
        return lift({ p: s0.p, n: unit3([s0.n[0], s0.n[1], s0.n[2] + z]) }, out);
      },
      c,
    );
  for (const [x, d] of [
    [front, 1],
    [back, -1],
  ] as const) {
    const f = screen(x, d);
    grid(paint, f, [0, 1, -1, 1], WHITE, 0, 7, 0.5);
    grid(rest, f, d > 0 ? [0.04, 0.95, -0.92, 0.92] : [0.1, 0.92, -0.88, 0.88], GLASS, 0.006, 7);
  }
  const lid = (u: number, w: number): P3 => [
    lerp(r1, f1, u),
    roof + crown(w) + 0.012 * Math.sin(u * 3.14),
    w * lean(1),
  ];
  grid(paint, lid, [0, 1, -1, 1], WHITE, 0, 8, 0.7);
  for (const d of [1, -1]) {
    const f = side(d);
    grid(paint, f, [0, 1, 0, 1], WHITE, 0, 5);
    // Panes between the pillars.
    const cuts = [null, ...posts, null];
    for (let i = 0; i + 1 < cuts.length; i++) {
      if (blind && i > 0) break;
      const edge = (t: number, c: number | null, from: boolean): number =>
        c === null ? (from ? front(t) - 0.09 : back(t) + 0.12) : c + (from ? -0.03 : 0.03);
      const [p, q] = [cuts[i]!, cuts[i + 1]!];
      if (edge(0.88, p, true) - edge(0.88, q, false) < 0.1) continue;
      const pane = (u: number, t: number): P3 => {
        const x = lerp(edge(t, q, false), edge(t, p, true), u);
        return [x, lerp(belt(x), roof, t), d * lean(t)];
      };
      grid(rest, pane, [0, 1, 0.09, 0.9], GLASS, 0.006, 4);
      if (i === 0)
        ellipsoid(paint, [f0 - 0.36, belt(f0) + 0.09, d * (half + 0.05)], [0.07, 0.065, 0.1], WHITE);
    }
  }
  // The gaps round the doors, and their handles.
  const gap = (x: number): void => over(x - 0.006, x + 0.006, 1.3, 5.6, WELL, 0.003, 4);
  const doors = [f0 - 0.16, ...posts.filter((x) => x > axles[1] + 0.3)];
  doors.forEach(gap);
  if (!blind)
    for (const x of posts.filter((p) => p > axles[1] + 0.2))
      over(x + 0.08, x + 0.24, 3.9, 4.25, PLASTIC, 0.014, 3);

  for (const x of axles) {
    for (const d of [1, -1]) {
      const z = d * (half - 0.012);
      const turned = (list: readonly (readonly [number, number])[], c: Rgb, sides = 18): void =>
        lathe(rest, [x, 0.31, z], [0, 0, d], list, sides, c);
      if (lit) {
        // Only the hollow that the wheel turns in.
        turned(
          [
            [0.4, 0.014],
            [0.31, 0.016],
            [0, -0.06],
          ],
          WELL,
        );
        continue;
      }
      // A dark arch, the tyre, and a rim with spokes.
      turned(
        [
          [0.375, 0.016],
          [0.3, 0.018],
          [0.3, -0.02],
        ],
        WELL,
      );
      turned(
        [
          [0.31, -0.18],
          [0.312, 0.0],
          [0.3, 0.02],
          [0.27, 0.034],
          [0.215, 0.026],
        ],
        TYRE,
      );
      turned(
        [
          [0.215, 0.026],
          [0.205, 0.03],
          [0.19, 0.012],
        ],
        RIM,
      );
      turned(
        [
          [0.19, 0.004],
          [0, 0.004],
        ],
        WELL,
        10,
      );
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + x;
        const [c, n] = [Math.cos(a), Math.sin(a)];
        const at = (r: number, w: number, o: number): P3 => [
          x + c * r - n * w,
          0.31 + n * r + c * w,
          z + d * o,
        ];
        const four = [
          at(0.03, -0.034, 0.026),
          at(0.2, -0.026, 0.016),
          at(0.2, 0.026, 0.016),
          at(0.03, 0.034, 0.026),
        ];
        if (d > 0) rest.quad(four[0]!, four[1]!, four[2]!, four[3]!, RIM);
        else rest.quad(four[3]!, four[2]!, four[1]!, four[0]!, RIM);
      }
      lens(rest, [x, 0.31, z + d * 0.024], [0, 0, d], 0.045, 0.012, RIM, 10, 2);
    }
  }
  return { paint: paint.build(), rest: rest.build() };
}
