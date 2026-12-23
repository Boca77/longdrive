import type { BufferGeometry } from 'three';
import { lerp, TAU } from '../../core/math';
import { CARS } from '../../vehicle/specs';
import { add3, bar, lathe, lens, sheet, torus, unit3 } from '../curves';
import { GeoBuilder, type P3, rgb, shade } from '../geo';
import { RUBBER } from './body';
import { BLACK, CHROME, CREAM, GOLD, type WheelStyle } from './design';
import { D } from './shape';

/** The wheel is drawn at the coupe's size and scaled to the others. */
const R = CARS.rondine.spec.wheelRadius;

/** Tyre and alloy or steel rim. Axle along z, outer face at +z. */
export function wheelGeometry(radius: number, style: WheelStyle): BufferGeometry {
  const { color, spokes, thick, wide, cap, knobbly, lugs = 0 } = style;
  const g = new GeoBuilder();
  const O: P3 = [0, 0, 0];
  const Z: P3 = [0, 0, 1];
  // Plump sidewalls and a tread with three grooves.
  lathe(
    g,
    O,
    Z,
    [
      [0.2, -0.082],
      [0.222, -0.098],
      [0.262, -0.106],
      [0.294, -0.096],
      [0.309, -0.078],
      [R - 0.001, -0.058],
      [R, -0.042],
      [R - 0.009, -0.039],
      [R - 0.009, -0.033],
      [R, -0.03],
      [R, -0.005],
      [R - 0.009, -0.003],
      [R - 0.009, 0.003],
      [R, 0.005],
      [R, 0.03],
      [R - 0.009, 0.033],
      [R - 0.009, 0.039],
      [R, 0.042],
      [R - 0.001, 0.058],
      [0.309, 0.078],
      [0.294, 0.096],
      [0.262, 0.106],
      [0.222, 0.098],
      [0.206, 0.084],
    ],
    36,
    RUBBER,
  );
  // White tyre lettering, abstracted to curved dashes.
  for (let i = 0; i < 4; i++) {
    for (let k = 0; k < 3; k++) {
      const a = (i / 4) * TAU + 0.2 + k * 0.14;
      sheet(
        g,
        3,
        4,
        (m, j) => {
          const t = lerp(a, a + 0.1, j / 3);
          const r = lerp(0.24, 0.268, m / 2);
          return { p: [Math.cos(t) * r, Math.sin(t) * r, 0.1035 + (m === 1 ? 0.0032 : 0.0012)], n: Z };
        },
        shade(CREAM, 0.85),
      );
    }
  }
  // Rolled rim, then a deep dish.
  lathe(
    g,
    O,
    Z,
    [
      [0.205, 0.08],
      [0.214, 0.092],
      [0.211, 0.101],
      [0.202, 0.102],
      [0.194, 0.092],
      [0.188, 0.06],
      [0.184, 0.012],
    ],
    36,
    color,
  );
  lens(g, [0, 0, 0.004], Z, 0.19, 0.002, shade(BLACK, 0.7), 28, 1);
  // Brake disc behind the spokes.
  lathe(
    g,
    O,
    Z,
    [
      [0.142, 0.012],
      [0.142, 0.02],
      [0.142, 0.02],
      [0.07, 0.02],
    ],
    28,
    rgb(0x8f8a92),
  );
  // Spokes with rounded backs, flaring into the rim and the hub.
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * TAU;
    const c = Math.cos(a);
    const s = Math.sin(a);
    sheet(
      g,
      8,
      7,
      (m, j) => {
        const t = m / 7;
        const q = lerp(-1, 1, j / 6);
        const r = lerp(0.036, 0.19, t);
        const w = (0.021 - 0.03 * t * (1 - t) + 0.016 * t ** 3) * thick;
        const z = 0.082 - 0.02 * Math.sin(Math.PI * t) - 0.004 * t;
        const drop = 0.034 * (1 - Math.sqrt(Math.max(0, 1 - q * q * 0.96)));
        return {
          p: [c * r - s * q * w, s * r + c * q * w, z - drop],
          n: unit3([-s * q, c * q, Math.sqrt(1 - q * q * 0.8)]),
        };
      },
      color,
    );
  }
  // Pressed steel instead of spokes.
  if (!spokes)
    lathe(
      g,
      O,
      Z,
      [
        [0.19, 0.06],
        [0.17, 0.05],
        [0.15, 0.062],
        [0.12, 0.074],
        [0, 0.076],
      ],
      32,
      color,
    );
  if (cap) lens(g, [0, 0, 0.078], Z, cap, 0.026 + cap * 0.1, CHROME, 26, 5);
  if (knobbly) {
    // Staggered blocks round the tread, wrapping the shoulders.
    for (let i = 0; i < 56; i++) {
      const a = (i / 56) * TAU;
      const z = i % 2 ? 0.047 : -0.047;
      const c = Math.cos(a);
      const s = Math.sin(a);
      bar(
        g,
        [
          [c * (R - 0.012), s * (R - 0.012), z * 1.75],
          [c * (R + 0.002), s * (R + 0.002), z * 1.25],
          [c * (R + 0.003), s * (R + 0.003), z * 0.1],
        ],
        0.0105,
        shade(RUBBER, 1.15),
        5,
      );
    }
  }
  // Bars in a herringbone, from the middle of the tread out over the shoulders.
  for (let i = 0; i < lugs * 2; i++) {
    const side = i % 2 ? 1 : -1;
    const a = (i / (lugs * 2)) * TAU;
    const at = (turn: number, r: number, z: number): P3 => [
      Math.cos(a + turn) * r,
      Math.sin(a + turn) * r,
      z * side,
    ];
    bar(
      g,
      [
        at(0.13, R + 0.004, -0.004),
        at(0.07, R + 0.006, 0.03),
        at(0, R + 0.004, 0.066),
        at(-0.03, R - 0.014, 0.09),
        at(-0.03, R - 0.045, 0.1),
      ],
      0.0145,
      shade(RUBBER, 1.18),
      5,
    );
  }
  lathe(
    g,
    O,
    Z,
    [
      [0.062, 0.05],
      [0.061, 0.08],
      [0.052, 0.092],
      [0.034, 0.096],
      [0.034, 0.096],
      [0.032, 0.104],
      [0.022, 0.11],
      [0, 0.112],
    ],
    22,
    color,
  );
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.39;
    lens(g, [Math.cos(a) * 0.046, Math.sin(a) * 0.046, 0.091], Z, 0.0065, 0.008, CHROME, 7, 2);
  }
  bar(
    g,
    [
      [0.17, 0.05, 0.07],
      [0.176, 0.052, 0.1],
    ],
    0.004,
    BLACK,
    5,
  );
  // Inner face.
  lens(g, [0, 0, -0.08], [0, 0, -1], 0.2, 0.004, shade(BLACK, 0.7), 24, 1);
  return g.build().scale(radius / R, radius / R, wide);
}

/** Brake caliper: stays put while the wheel turns. */
export function caliperGeometry(): BufferGeometry {
  const g = new GeoBuilder();
  const red = rgb(0xd9543f);
  bar(
    g,
    [-0.42, -0.21, 0, 0.21, 0.42].map((a) => [Math.cos(a) * -0.142, Math.sin(a) * 0.142, 0.03]),
    0.022,
    red,
    7,
  );
  return g.build();
}

/** Plain steel wheels with hubcaps, merged into a parked car. */
export function kerbWheel(g: GeoBuilder, x: number, side: 1 | -1, detail: number): void {
  const n = Math.max(8, Math.round(24 * detail));
  const { wheelRadius, halfTrack } = CARS[D.id].spec;
  const k = wheelRadius / R;
  // Only the very widest tyres are any wider here.
  const w = Math.max(1, D.wheels.wide / 1.3);
  const at: P3 = [x, wheelRadius, side * halfTrack];
  const dir: P3 = [0, 0, side];
  lathe(
    g,
    at,
    dir,
    [
      [0.21 * k, -0.08 * w],
      [0.29 * k, -0.09 * w],
      [R * k, -0.05 * w],
      [R * k, 0.05 * w],
      [0.3 * k, 0.085 * w],
      [0.262 * k, 0.1 * w],
      [0.215 * k, 0.09 * w],
    ],
    n,
    RUBBER,
  );
  lathe(
    g,
    at,
    dir,
    [
      [0.215 * k, 0.09],
      [0.205 * k, 0.094],
      [0.19 * k, 0.07],
      [0.125 * k, 0.06],
      [0.125 * k, 0.06],
      [0.118 * k, 0.08],
      [0.07 * k, 0.096],
      [0, 0.1],
    ],
    n,
    [GOLD, GOLD, shade(GOLD, 0.7), shade(GOLD, 0.7), CHROME, CHROME, CHROME, CHROME],
  );
  if (detail > 0.7) torus(g, add3(at, dir, 0.093), dir, 0.205 * k, 0.006, CHROME, n, 5);
}
