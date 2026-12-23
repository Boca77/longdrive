import type { BufferGeometry } from 'three';
import { lerp } from '../../core/math';
import { bar, ellipsoid, lens, roundBox, sheet, steps, torus, unit3 } from '../curves';
import { GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';

const WHITE: Rgb = [1, 1, 1];
const DARK = rgb(0x2d2935);
const CHROME = rgb(0xf1ebe0);
const SEAT = rgb(0x7a4a35);

/** Step-through scooter leaning on its stand. +x forward. Returns painted and unpainted parts. */
export function scooterGeometry(detail: number): { paint: BufferGeometry; trim: BufferGeometry } {
  const paint = new GeoBuilder();
  const trim = new GeoBuilder();
  const n = (c: number, least = 3): number => Math.max(least, Math.round(c * detail));
  for (const x of [0.6, -0.52]) {
    torus(trim, [x, 0.225, 0], [0, 0, 1], 0.165, 0.06, DARK, n(20, 8), n(8, 4));
    for (const f of [1, -1]) lens(trim, [x, 0.225, f * 0.02], [0, 0, f], 0.125, 0.035, CHROME, n(16, 8), 2);
  }
  // Rear bodywork: a teardrop with a bulge each side.
  ellipsoid(paint, [-0.4, 0.55, 0], [0.46, 0.2, 0.17], WHITE, n(18, 8), n(12, 5));
  for (const f of [1, -1]) {
    ellipsoid(paint, [-0.46, 0.46, f * 0.13], [0.33, 0.19, 0.12], WHITE, n(16, 8), n(10, 5));
    if (detail > 0.6) {
      for (let i = 0; i < 4; i++) {
        bar(
          trim,
          [
            [-0.42 - i * 0.05, 0.42, f * 0.247 - f * 0.004 * i],
            [-0.44 - i * 0.05, 0.52, f * 0.244 - f * 0.004 * i],
          ],
          0.006,
          DARK,
          4,
        );
      }
    }
  }
  // Floor, sweeping up into the leg shield.
  sheet(
    paint,
    n(9, 5),
    n(9, 5),
    (i, j) => {
      const t = i / (n(9, 5) - 1);
      const q = lerp(-1, 1, j / (n(9, 5) - 1));
      const up = Math.max(0, t - 0.4) / 0.6;
      const x = lerp(-0.12, 0.4, Math.min(1, t * 1.7)) + 0.02 * up - 0.1 * up * q * q;
      const y = 0.29 + 0.62 * up ** 1.3;
      const w = lerp(0.2, 0.27, Math.sin(Math.min(1, up * 1.3) * Math.PI * 0.6)) * (1 - 0.25 * up ** 4);
      return {
        p: [x, y, q * w],
        n: unit3([-0.9 * Math.min(1, up * 3), 1 - Math.min(0.8, up * 2), -q * 0.3 * up]),
      };
    },
    shade(WHITE, 0.92),
  );
  sheet(
    paint,
    n(9, 5),
    n(9, 5),
    (i, j) => {
      const up = i / (n(9, 5) - 1);
      const q = lerp(-1, 1, j / (n(9, 5) - 1));
      const x = 0.435 + 0.02 * up - 0.1 * up * q * q;
      const w = lerp(0.2, 0.27, Math.sin(Math.min(1, up * 1.3) * Math.PI * 0.6)) * (1 - 0.25 * up ** 4);
      return { p: [x, 0.27 + 0.64 * up ** 1.2, q * w], n: unit3([1, 0.1, q * 0.6]) };
    },
    WHITE,
  );
  roundBox(trim, -0.12, 0.23, -0.17, 0.42, 0.285, 0.17, 0.02, DARK);
  // Front mudguard and fork.
  ellipsoid(paint, [0.6, 0.29, 0], [0.27, 0.2, 0.095], WHITE, n(16, 8), n(8, 4), 0, Math.PI * 0.52);
  bar(
    paint,
    [
      [0.6, 0.3, 0],
      [0.5, 0.65, 0],
      [0.42, 0.98, 0],
    ],
    0.045,
    WHITE,
    n(8, 5),
  );
  // Handlebars and headlamp.
  ellipsoid(paint, [0.43, 1.02, 0], [0.12, 0.075, 0.085], WHITE, n(14, 6), n(8, 4));
  lens(trim, [0.51, 1.025, 0], [1, 0.05, 0], 0.062, 0.03, rgb(0xfff3d6), n(14, 6), n(3, 2));
  torus(trim, [0.515, 1.025, 0], [1, 0.05, 0], 0.063, 0.009, CHROME, n(16, 6), n(5, 3));
  bar(
    trim,
    steps(-1, 1, n(8, 4)).map((q): P3 => [0.4 - 0.09 * q * q, 1.03 + 0.03 * q * q, q * 0.32]),
    0.016,
    CHROME,
    n(6, 4),
  );
  for (const f of [1, -1]) {
    bar(
      trim,
      [
        [0.325, 1.05, f * 0.25],
        [0.3, 1.062, f * 0.345],
      ],
      0.024,
      DARK,
      n(6, 4),
    );
    bar(
      trim,
      [
        [0.36, 1.05, f * 0.2],
        [0.36, 1.2, f * 0.27],
      ],
      0.006,
      CHROME,
      4,
    );
    lens(trim, [0.355, 1.24, f * 0.28], [-1, 0, 0], 0.052, 0.012, rgb(0xb7cbd6), n(12, 6), 1);
    lens(trim, [0.357, 1.24, f * 0.28], [1, 0, 0], 0.052, 0.025, CHROME, n(12, 6), 2);
  }
  // Saddle, rack, tail lamp, stand.
  roundBox(trim, -0.62, 0.7, -0.125, -0.06, 0.8, 0.125, 0.05, SEAT, n(2, 1));
  bar(
    trim,
    [
      [-0.62, 0.78, 0.1],
      [-0.84, 0.76, 0.1],
      [-0.88, 0.76, 0],
      [-0.84, 0.76, -0.1],
      [-0.62, 0.78, -0.1],
    ],
    0.01,
    CHROME,
    n(5, 3),
  );
  lens(trim, [-0.845, 0.56, 0], [-1, 0.1, 0], 0.045, 0.025, rgb(0xb8281f), n(12, 6), 2);
  bar(
    trim,
    [
      [-0.05, 0.25, 0.1],
      [-0.16, 0.01, 0.2],
    ],
    0.012,
    DARK,
    4,
  );
  return { paint: paint.build(), trim: trim.build() };
}
