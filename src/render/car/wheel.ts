import type { BufferGeometry } from 'three';
import { lerp, TAU } from '../../core/math';
import { SPEC } from '../../vehicle/car';
import { add3, bar, lathe, lens, sheet, torus, unit3 } from '../curves';
import { GeoBuilder, type P3, rgb, shade } from '../geo';
import { BLACK, CHROME, CREAM, RUBBER } from './body';

const R = SPEC.wheelRadius;
const GOLD = rgb(0xf0dfba);

/** Tyre and eight-spoke alloy. Axle along z, outer face at +z. */
export function wheelGeometry(): BufferGeometry {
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
    GOLD,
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
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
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
        const w = 0.021 - 0.03 * t * (1 - t) + 0.016 * t ** 3;
        const z = 0.082 - 0.02 * Math.sin(Math.PI * t) - 0.004 * t;
        const drop = 0.034 * (1 - Math.sqrt(Math.max(0, 1 - q * q * 0.96)));
        return {
          p: [c * r - s * q * w, s * r + c * q * w, z - drop],
          n: unit3([-s * q, c * q, Math.sqrt(1 - q * q * 0.8)]),
        };
      },
      GOLD,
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
    GOLD,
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
  return g.build();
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
  const at: P3 = [x, R, side * SPEC.halfTrack];
  const dir: P3 = [0, 0, side];
  lathe(
    g,
    at,
    dir,
    [
      [0.21, -0.08],
      [0.29, -0.09],
      [R, -0.05],
      [R, 0.05],
      [0.3, 0.085],
      [0.262, 0.1],
      [0.215, 0.09],
    ],
    n,
    RUBBER,
  );
  lathe(
    g,
    at,
    dir,
    [
      [0.215, 0.09],
      [0.205, 0.094],
      [0.19, 0.07],
      [0.125, 0.06],
      [0.125, 0.06],
      [0.118, 0.08],
      [0.07, 0.096],
      [0, 0.1],
    ],
    n,
    [GOLD, GOLD, shade(GOLD, 0.7), shade(GOLD, 0.7), CHROME, CHROME, CHROME, CHROME],
  );
  if (detail > 0.7) torus(g, add3(at, dir, 0.093), dir, 0.205, 0.006, CHROME, n, 5);
}
